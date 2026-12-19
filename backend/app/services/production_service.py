from datetime import datetime, date, timedelta
from decimal import Decimal
import math
from sqlalchemy import text
from ..extensions import db
from ..models import (
    BOM,
    BOMItem,
    FactorySettings,
    InventoryItem,
    Product,
    ProductionConsumption,
    ProductionOverhead,
    ProductionRun,
    SalesOrder,
    StockLedger,
    VarianceAlert,
)
from ..utils import D, q_money, q_qty, q_rate, convert_unit, log_audit
from .inventory_service import record_stock_movement
from .document_sequence import next_document_sequence


def _next_run_number() -> str:
    year = date.today().year
    prefix = f"PR-{year}"
    count = next_document_sequence(
        f"production_run:{year}", ProductionRun.query.count() + 1,
        lambda value: ProductionRun.query.filter_by(run_number=f"{prefix}-{value:04d}").first() is not None,
    )
    return f"{prefix}-{count:04d}"


def _get_tolerance() -> Decimal:
    settings = FactorySettings.query.first()
    return D(settings.variance_tolerance_pct) if settings else Decimal("3.00")


def _recalculate_run_costing(run: ProductionRun):
    raw_cost = Decimal("0")
    pkg_cost = Decimal("0")
    for c in run.consumptions:
        if c.role == "RAW_MATERIAL":
            raw_cost += D(c.total_cost)
        else:
            pkg_cost += D(c.total_cost)

    overhead_cost = sum((D(o.amount) for o in run.overheads), Decimal("0"))
    run.raw_material_cost = q_money(raw_cost)
    run.packaging_cost = q_money(pkg_cost)
    run.overhead_cost = q_money(overhead_cost)
    run.total_run_cost = q_money(raw_cost + pkg_cost + overhead_cost)

    if run.actual_output_qty and D(run.actual_output_qty) > Decimal("0"):
        run.cost_per_packet = q_rate(D(run.total_run_cost) / D(run.actual_output_qty))
    else:
        run.cost_per_packet = Decimal("0.0000")


def start_production_run(
    product_id: int,
    batch_count,
    raw_issues: list[dict],
    user=None,
    bom_id: int | None = None,
    notes: str | None = None,
    batch_code: str | None = None,
    expiry_date=None,
    actual_output_qty=None,
    damaged_pouches_qty=0,
    cartons_used_qty=0,
    scrap_weight_kg=0,
    overheads: list[dict] | None = None,
) -> ProductionRun:
    """
    Starts a production run: issues raw materials against the BOM, records planned vs actual
    material variance, and optionally completes the run immediately if actual_output_qty is supplied.
    """
    product = db.session.get(Product, product_id)
    if not product:
        raise ValueError("Product not found")

    if bom_id:
        bom = db.session.get(BOM, bom_id)
    else:
        bom = BOM.query.filter_by(product_id=product_id, is_active=True).first()
    if not bom:
        raise ValueError(f"No active BOM found for {product.name}")

    batches = q_qty(batch_count or 1)
    if batches <= Decimal("0"):
        raise ValueError("batch_count must be greater than 0")

    tolerance = _get_tolerance()
    run_number = _next_run_number()
    planned_output = q_qty(D(bom.expected_output_qty) * batches)

    if not batch_code:
        batch_code = f"{product.inventory_item.sku}-{date.today().strftime('%y%m%d')}-{run_number.rsplit('-', 1)[-1]}"
    if not expiry_date:
        expiry_date = date.today() + timedelta(days=90)

    run = ProductionRun(
        run_number=run_number,
        product_id=product.id,
        bom_id=bom.id,
        batch_count=batches,
        planned_output_qty=planned_output,
        status="IN_PROGRESS",
        batch_code=batch_code,
        expiry_date=expiry_date,
        notes=notes,
        created_by=user.id if user else None,
    )
    db.session.add(run)
    db.session.flush()

    issue_map = {}
    for entry in (raw_issues or []):
        try:
            entry_id = int(entry["item_id"])
        except (KeyError, TypeError, ValueError):
            raise ValueError("Each material issue requires a valid item_id")
        if entry_id in issue_map:
            raise ValueError(f"Duplicate material issue for item {entry_id}")
        issue_map[entry_id] = entry
    valid_raw_ids = {line.item_id for line in bom.items if line.role == "RAW_MATERIAL"}
    unexpected_ids = set(issue_map) - valid_raw_ids
    if unexpected_ids:
        raise ValueError(f"Material issue contains item(s) not in the BOM: {', '.join(map(str, sorted(unexpected_ids)))}")

    # Issue RAW_MATERIAL lines immediately
    for bi in bom.items:
        if bi.role != "RAW_MATERIAL":
            continue
        item = db.session.get(InventoryItem, bi.item_id)
        planned_in_base = convert_unit(D(bi.qty_per_batch) * batches, bi.unit, item.base_unit, item.conversion_json)

        provided = issue_map.get(bi.item_id)
        if provided is not None:
            actual_unit = provided.get("unit") or item.base_unit
            actual_in_base = convert_unit(provided["actual_qty"], actual_unit, item.base_unit, item.conversion_json)
            if actual_in_base <= Decimal("0"):
                raise ValueError(f"Issued quantity for {item.name} must be positive")
            wastage_in_base = convert_unit(
                provided.get("wastage_qty", 0), actual_unit, item.base_unit, item.conversion_json
            )
            if wastage_in_base < Decimal("0"):
                raise ValueError(f"Wastage quantity for {item.name} cannot be negative")
            if wastage_in_base > actual_in_base:
                raise ValueError(f"Wastage quantity for {item.name} cannot exceed actual consumption")
        else:
            actual_in_base = planned_in_base
            wastage_in_base = Decimal("0")

        unit_cost = q_rate(item.weighted_avg_rate)
        total_cost = q_money(actual_in_base * unit_cost)
        var_qty = q_qty(actual_in_base - planned_in_base)
        var_pct = (
            ((var_qty / planned_in_base) * Decimal("100")).quantize(Decimal("0.01"))
            if planned_in_base > Decimal("0")
            else Decimal("0.00")
        )
        flagged = abs(var_pct) > tolerance

        record_stock_movement(
            item_id=item.id,
            movement_type="PRODUCTION_ISSUE",
            delta_qty=-actual_in_base,
            unit_cost=unit_cost,
            source_type="PRODUCTION_RUN",
            source_id=run.id,
            source_ref=run.run_number,
            user=user,
            notes=f"Issued for {product.name} ({run.run_number})",
        )

        cons = ProductionConsumption(
            run_id=run.id,
            item_id=item.id,
            role="RAW_MATERIAL",
            planned_qty=planned_in_base,
            actual_qty=actual_in_base,
            wastage_qty=wastage_in_base,
            unit=item.base_unit,
            variance_qty=var_qty,
            variance_pct=var_pct,
            is_flagged=flagged,
            unit_cost=unit_cost,
            total_cost=total_cost,
        )
        db.session.add(cons)

        if flagged:
            db.session.add(
                VarianceAlert(
                    run_id=run.id,
                    alert_type="MATERIAL_VARIANCE",
                    item_id=item.id,
                    metric_label=f"{item.name} consumption variance ({float(actual_in_base)} vs {float(planned_in_base)} {item.base_unit})",
                    expected_val=planned_in_base,
                    actual_val=actual_in_base,
                    variance_pct=var_pct,
                    tolerance_pct=tolerance,
                    severity="CRITICAL" if abs(var_pct) >= tolerance * 2 else "WARNING",
                )
            )

    if overheads:
        for oh in overheads:
            amt = q_money(oh.get("amount", 0))
            if amt > Decimal("0"):
                db.session.add(
                    ProductionOverhead(
                        run_id=run.id,
                        category=oh.get("category", "OTHER"),
                        description=oh.get("description", ""),
                        amount=amt,
                        allocation_rule=oh.get("allocation_rule", "100% direct to run"),
                        created_by=user.id if user else None,
                    )
                )

    db.session.flush()
    _recalculate_run_costing(run)

    log_audit(
        "PRODUCTION_RUN",
        run.id,
        "START_RUN",
        user,
        before_data=None,
        after_data={"run_number": run.run_number, "product": product.name, "batch_count": float(batches)},
    )

    if actual_output_qty is not None:
        return complete_production_run(
            run_id=run.id,
            actual_output_qty=actual_output_qty,
            damaged_pouches_qty=damaged_pouches_qty,
            cartons_used_qty=cartons_used_qty,
            scrap_weight_kg=scrap_weight_kg,
            notes=notes,
            user=user,
        )

    return run


def complete_production_run(
    run_id: int,
    actual_output_qty,
    damaged_pouches_qty=0,
    cartons_used_qty=0,
    scrap_weight_kg=0,
    notes: str | None = None,
    user=None,
) -> ProductionRun:
    """
    Completes an IN_PROGRESS production run: records actual good packets, damaged pouches,
    cartons used, deducts packaging stock, adds finished goods stock, flags yield variance,
    and calculates cost per packet.
    """
    if db.engine.dialect.name == "sqlite":
        db.session.execute(text("UPDATE production_runs SET status = status WHERE id = :id"), {"id": run_id})
    else:
        db.session.query(ProductionRun).filter_by(id=run_id).with_for_update().all()
    run = db.session.get(ProductionRun, run_id)
    if not run:
        raise ValueError("Production run not found")
    if run.status != "IN_PROGRESS":
        raise ValueError(f"Only IN_PROGRESS runs can be completed (current status: {run.status})")

    actual_out = q_qty(actual_output_qty)
    if actual_out <= Decimal("0"):
        raise ValueError("actual_output_qty must be positive")

    damaged_pouches = q_qty(damaged_pouches_qty or 0)
    cartons_used = q_qty(cartons_used_qty or 0)
    scrap_kg = q_qty(scrap_weight_kg or 0)
    if damaged_pouches < 0 or cartons_used < 0 or scrap_kg < 0:
        raise ValueError("Wastage, cartons used, and scrap quantities cannot be negative")
    tolerance = _get_tolerance()

    before_snap = {"status": run.status, "actual_output_qty": None}

    run.actual_output_qty = actual_out
    run.damaged_pouches_qty = damaged_pouches
    run.cartons_used_qty = cartons_used
    run.scrap_weight_kg = scrap_kg
    if notes:
        run.notes = f"{run.notes}\n{notes}".strip() if run.notes else notes

    planned_out = D(run.planned_output_qty)
    yield_var_pct = (
        (((actual_out - planned_out) / planned_out) * Decimal("100")).quantize(Decimal("0.01"))
        if planned_out > Decimal("0")
        else Decimal("0.00")
    )
    run.yield_variance_pct = yield_var_pct
    run.yield_flagged = abs(yield_var_pct) > tolerance

    if run.yield_flagged:
        db.session.add(
            VarianceAlert(
                run_id=run.id,
                alert_type="YIELD_VARIANCE",
                item_id=run.product.item_id,
                metric_label=f"{run.product.name} yield variance ({float(actual_out)} vs {float(planned_out)} expected packets)",
                expected_val=planned_out,
                actual_val=actual_out,
                variance_pct=yield_var_pct,
                tolerance_pct=tolerance,
                severity="CRITICAL" if yield_var_pct < -tolerance else "WARNING",
            )
        )

    # Deduct PACKAGING BOM items
    bom = run.bom
    batches = D(run.batch_count)
    for bi in bom.items:
        if bi.role != "PACKAGING":
            continue
        item = db.session.get(InventoryItem, bi.item_id)
        planned_pkg = convert_unit(D(bi.qty_per_batch) * batches, bi.unit, item.base_unit, item.conversion_json)
        unit_cost = q_rate(item.weighted_avg_rate)

        is_carton = "carton" in item.name.lower() or "box" in item.name.lower()
        if is_carton:
            used_qty = cartons_used if cartons_used > Decimal("0") else Decimal(math.floor(actual_out / D(run.product.packets_per_carton or 20)))
            wastage_qty = Decimal("0")
            total_deduct = used_qty
            if total_deduct > Decimal("0"):
                record_stock_movement(
                    item_id=item.id,
                    movement_type="PRODUCTION_ISSUE",
                    delta_qty=-total_deduct,
                    unit_cost=unit_cost,
                    source_type="PRODUCTION_RUN",
                    source_id=run.id,
                    source_ref=run.run_number,
                    user=user,
                    notes=f"Cartons used for {run.run_number}",
                )
        else:
            # Primary pouch/pack: good packets + damaged pouches
            used_qty = actual_out
            wastage_qty = damaged_pouches
            total_deduct = q_qty(used_qty + wastage_qty)
            if used_qty > Decimal("0"):
                record_stock_movement(
                    item_id=item.id,
                    movement_type="PRODUCTION_ISSUE",
                    delta_qty=-used_qty,
                    unit_cost=unit_cost,
                    source_type="PRODUCTION_RUN",
                    source_id=run.id,
                    source_ref=run.run_number,
                    user=user,
                    notes=f"Pouches packed for {run.run_number}",
                )
            if wastage_qty > Decimal("0"):
                record_stock_movement(
                    item_id=item.id,
                    movement_type="WASTAGE",
                    delta_qty=-wastage_qty,
                    unit_cost=unit_cost,
                    source_type="PRODUCTION_RUN",
                    source_id=run.id,
                    source_ref=run.run_number,
                    user=user,
                    notes=f"Damaged pouches during {run.run_number}",
                )

        var_qty = q_qty(total_deduct - planned_pkg)
        var_pct = (
            ((var_qty / planned_pkg) * Decimal("100")).quantize(Decimal("0.01"))
            if planned_pkg > Decimal("0")
            else Decimal("0.00")
        )
        scrap_pct = (
            ((wastage_qty / total_deduct) * Decimal("100")).quantize(Decimal("0.01"))
            if total_deduct > Decimal("0")
            else Decimal("0.00")
        )
        pkg_flagged = wastage_qty > Decimal("0") and scrap_pct > tolerance

        cons = ProductionConsumption(
            run_id=run.id,
            item_id=item.id,
            role="PACKAGING",
            planned_qty=planned_pkg,
            actual_qty=total_deduct,
            wastage_qty=wastage_qty,
            unit=item.base_unit,
            variance_qty=var_qty,
            variance_pct=var_pct,
            is_flagged=pkg_flagged,
            unit_cost=unit_cost,
            total_cost=q_money(total_deduct * unit_cost),
        )
        db.session.add(cons)

        if pkg_flagged:
            db.session.add(
                VarianceAlert(
                    run_id=run.id,
                    alert_type="PACKAGING_SCRAP",
                    item_id=item.id,
                    metric_label=f"{item.name} damage/scrap ({float(wastage_qty)} damaged out of {float(total_deduct)})",
                    expected_val=Decimal("0"),
                    actual_val=wastage_qty,
                    variance_pct=scrap_pct,
                    tolerance_pct=tolerance,
                    severity="WARNING",
                )
            )

    db.session.flush()
    _recalculate_run_costing(run)

    # Credit finished goods stock with exact cost_per_packet
    record_stock_movement(
        item_id=run.product.item_id,
        movement_type="PRODUCTION_OUTPUT",
        delta_qty=actual_out,
        unit_cost=run.cost_per_packet,
        source_type="PRODUCTION_RUN",
        source_id=run.id,
        source_ref=run.run_number,
        user=user,
        notes=f"Produced {float(actual_out)} packets of {run.product.name}",
        batch_number=run.batch_code,
        mfg_date=date.today(),
        expiry_date=run.expiry_date,
    )

    run.status = "COMPLETED"
    run.completed_at = datetime.utcnow()

    log_audit(
        "PRODUCTION_RUN",
        run.id,
        "COMPLETE_RUN",
        user,
        before_data=before_snap,
        after_data={
            "status": "COMPLETED",
            "actual_output_qty": float(actual_out),
            "yield_variance_pct": float(yield_var_pct),
            "cost_per_packet": float(run.cost_per_packet),
        },
    )
    return run


def add_overheads_to_run(run_id: int, overheads: list[dict], user=None) -> ProductionRun:
    run = db.session.get(ProductionRun, run_id)
    if not run:
        raise ValueError("Production run not found")

    before_cost = {
        "overhead_cost": float(run.overhead_cost),
        "total_run_cost": float(run.total_run_cost),
        "cost_per_packet": float(run.cost_per_packet),
    }

    for oh in overheads:
        amt = q_money(oh.get("amount", 0))
        if amt <= Decimal("0"):
            continue
        db.session.add(
            ProductionOverhead(
                run_id=run.id,
                category=oh.get("category", "OTHER"),
                description=oh.get("description", ""),
                amount=amt,
                allocation_rule=oh.get("allocation_rule", "100% direct to run"),
                created_by=user.id if user else None,
            )
        )

    db.session.flush()
    _recalculate_run_costing(run)

    # Sync finished goods ledger valuation if run already completed
    if run.status == "COMPLETED" and run.actual_output_qty and D(run.actual_output_qty) > 0:
        out_ledger = StockLedger.query.filter_by(
            source_type="PRODUCTION_RUN",
            source_id=run.id,
            movement_type="PRODUCTION_OUTPUT",
        ).first()
        if out_ledger:
            old_rate = D(out_ledger.unit_cost)
            new_rate = D(run.cost_per_packet)
            out_ledger.unit_cost = new_rate
            out_ledger.total_value = q_money(D(out_ledger.delta_qty) * new_rate)
            fg_item = db.session.get(InventoryItem, run.product.item_id)
            if fg_item and D(fg_item.current_qty) > 0:
                # Re-adjust weighted avg rate cleanly for added overhead value
                added_value = (new_rate - old_rate) * D(out_ledger.delta_qty)
                current_val = D(fg_item.current_qty) * D(fg_item.weighted_avg_rate) + added_value
                fg_item.weighted_avg_rate = q_rate(max(Decimal("0"), current_val / D(fg_item.current_qty)))

    log_audit(
        "PRODUCTION_RUN",
        run.id,
        "ADD_OVERHEADS",
        user,
        before_data=before_cost,
        after_data={
            "overhead_cost": float(run.overhead_cost),
            "total_run_cost": float(run.total_run_cost),
            "cost_per_packet": float(run.cost_per_packet),
        },
    )
    return run


def cancel_production_run(run_id: int, reason: str = "Cancelled by Supervisor", user=None) -> ProductionRun:
    """Cancels an IN_PROGRESS production run and returns issued raw materials back to stock."""
    if db.engine.dialect.name == "sqlite":
        db.session.execute(text("UPDATE production_runs SET status = status WHERE id = :id"), {"id": run_id})
    else:
        db.session.query(ProductionRun).filter_by(id=run_id).with_for_update().all()
    run = db.session.get(ProductionRun, run_id)
    if not run:
        raise ValueError("Production run not found")
    if run.status != "IN_PROGRESS":
        raise ValueError(f"Only IN_PROGRESS runs can be cancelled (current status: {run.status})")

    before = {"status": run.status}
    for cons in run.consumptions:
        if D(cons.actual_qty) > Decimal("0"):
            record_stock_movement(
                item_id=cons.item_id,
                movement_type="ADJUSTMENT",
                delta_qty=D(cons.actual_qty),
                unit_cost=D(cons.unit_cost),
                source_type="PRODUCTION_RUN",
                source_id=run.id,
                source_ref=run.run_number,
                user=user,
                notes=f"Returned to stock on cancellation of {run.run_number}: {reason}",
                batch_number=f"{run.run_number}-RET",
            )
    for alert in run.alerts:
        alert.is_resolved = True
        alert.resolved_by = user.id if user else None
        alert.resolved_at = datetime.utcnow()

    run.status = "CANCELLED"
    run.notes = f"{run.notes or ''}\nCancelled: {reason}".strip()
    log_audit("PRODUCTION_RUN", run.id, "CANCEL_RUN", user, before_data=before, after_data={"status": "CANCELLED"}, reason=reason)
    return run


def get_production_plan_suggestions() -> list[dict]:
    """
    Stretch goal: Production planning from pending orders ('to fulfil today's orders, make X batches').
    """
    pending_orders = SalesOrder.query.filter(SalesOrder.status.in_(["SUBMITTED", "APPROVED"])).all()
    demand_by_product = {}
    for o in pending_orders:
        for item in o.items:
            demand_by_product[item.product_id] = demand_by_product.get(item.product_id, Decimal("0")) + D(item.base_packets_qty)

    suggestions = []
    for product_id, demand in demand_by_product.items():
        product = db.session.get(Product, product_id)
        if not product:
            continue
        available = D(product.inventory_item.current_qty) if product.inventory_item else Decimal("0")
        shortage = max(Decimal("0"), demand - available)
        if shortage > Decimal("0"):
            bom = BOM.query.filter_by(product_id=product_id, is_active=True).first()
            batch_yield = D(bom.expected_output_qty) if bom else Decimal("200")
            batches_needed = math.ceil(shortage / batch_yield)
            suggestions.append({
                "product_id": product.id,
                "product_name": product.name,
                "pending_demand_packets": float(demand),
                "available_packets": float(available),
                "shortage_packets": float(shortage),
                "batch_yield_packets": float(batch_yield),
                "recommended_batches": batches_needed,
                "message": f"To fulfil pending orders for {product.name} (short by {int(shortage)} packets), produce {batches_needed} batch(es) (~{int(batches_needed * batch_yield)} packets).",
            })
    return suggestions
