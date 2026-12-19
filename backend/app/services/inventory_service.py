from datetime import datetime
from decimal import Decimal
from sqlalchemy import func
from ..extensions import db
from ..models import InventoryItem, ItemBatch, StockLedger, VarianceAlert, FactorySettings
from ..utils import D, q_qty, q_rate, q_money


def _ensure_low_stock_alert(item: InventoryItem):
    if item.reorder_level and D(item.reorder_level) > 0 and D(item.current_qty) <= D(item.reorder_level):
        existing = VarianceAlert.query.filter_by(
            alert_type="LOW_STOCK", item_id=item.id, is_resolved=False
        ).first()
        if not existing:
            deficit = q_qty(D(item.reorder_level) - D(item.current_qty))
            pct = (deficit / D(item.reorder_level) * Decimal("100")).quantize(Decimal("0.01"))
            alert = VarianceAlert(
                run_id=None,
                alert_type="LOW_STOCK",
                item_id=item.id,
                metric_label=f"Low Stock: {item.name} ({float(item.current_qty)} {item.base_unit} <= reorder {float(item.reorder_level)})",
                expected_val=D(item.reorder_level),
                actual_val=D(item.current_qty),
                variance_pct=-pct,
                tolerance_pct=Decimal("0.00"),
                severity="CRITICAL" if D(item.current_qty) <= 0 else "WARNING",
            )
            db.session.add(alert)
    else:
        # Resolve open low-stock alerts if replenished above reorder level
        open_alerts = VarianceAlert.query.filter_by(
            alert_type="LOW_STOCK", item_id=item.id, is_resolved=False
        ).all()
        for a in open_alerts:
            a.is_resolved = True
            a.resolved_at = datetime.utcnow()


def record_stock_movement(
    item_id: int,
    movement_type: str,
    delta_qty,
    unit_cost=None,
    source_type: str = "ADJUSTMENT",
    source_id: int | None = None,
    source_ref: str = "",
    user=None,
    notes: str | None = None,
    batch_number: str | None = None,
    expiry_date=None,
    mfg_date=None,
    allow_negative: bool = False,
) -> StockLedger:
    """
    Atomically updates InventoryItem balance, ItemBatch (FEFO on deductions),
    Weighted Average Cost on inflows, and writes an immutable StockLedger record.
    """
    item = db.session.query(InventoryItem).filter_by(id=item_id).with_for_update().first()
    if not item:
        raise ValueError(f"Inventory item {item_id} not found")

    delta = q_qty(delta_qty)
    old_qty = q_qty(item.current_qty)
    old_avg = q_rate(item.weighted_avg_rate)
    new_qty = q_qty(old_qty + delta)

    if not allow_negative and new_qty < Decimal("0"):
        raise ValueError(
            f"Insufficient stock for {item.name}: available {float(old_qty)} {item.base_unit}, "
            f"requested deduction {float(-delta)} {item.base_unit}"
        )

    effective_cost = q_rate(unit_cost) if unit_cost is not None else old_avg

    # Update weighted average cost on inflows (OPENING, PURCHASE, PRODUCTION_OUTPUT, SALES_RETURN)
    if delta > Decimal("0") and movement_type in ("OPENING", "PURCHASE", "PRODUCTION_OUTPUT", "SALES_RETURN", "ADJUSTMENT"):
        if new_qty > Decimal("0"):
            old_val = old_qty * old_avg
            inflow_val = delta * effective_cost
            new_avg = q_rate((old_val + inflow_val) / new_qty)
        else:
            new_avg = effective_cost
        item.weighted_avg_rate = new_avg
        if movement_type == "PURCHASE":
            item.last_purchase_rate = effective_cost

    item.current_qty = new_qty

    batch_obj = None
    if delta > Decimal("0") and batch_number:
        batch_obj = ItemBatch(
            item_id=item.id,
            batch_number=batch_number,
            mfg_date=mfg_date,
            expiry_date=expiry_date,
            initial_qty=delta,
            remaining_qty=delta,
            unit_cost=effective_cost,
            source_type=source_type,
            source_id=source_id,
        )
        db.session.add(batch_obj)
        db.session.flush()
    elif delta < Decimal("0"):
        # FEFO: deduct from earliest-expiring available batches
        to_deduct = -delta
        batches = (
            ItemBatch.query.filter(
                ItemBatch.item_id == item.id,
                ItemBatch.remaining_qty > 0,
            )
            .order_by(ItemBatch.expiry_date.asc().nullslast(), ItemBatch.created_at.asc())
            .all()
        )
        for b in batches:
            if to_deduct <= Decimal("0"):
                break
            if batch_obj is None:
                batch_obj = b
            take = min(D(b.remaining_qty), to_deduct)
            b.remaining_qty = q_qty(D(b.remaining_qty) - take)
            to_deduct = q_qty(to_deduct - take)

    total_val = q_money(abs(delta) * effective_cost)
    ledger = StockLedger(
        item_id=item.id,
        batch_id=batch_obj.id if batch_obj else None,
        movement_type=movement_type,
        delta_qty=delta,
        balance_after=new_qty,
        unit_cost=effective_cost,
        total_value=total_val,
        source_type=source_type,
        source_id=source_id,
        source_ref=source_ref,
        notes=notes,
        created_by=user.id if user else None,
    )
    db.session.add(ledger)
    _ensure_low_stock_alert(item)
    return ledger


def get_item_reconciliation(item_id: int, start_date=None, end_date=None) -> dict:
    """
    Computes opening + receipts - issues/sales +/- adjustments = closing balance
    directly from the immutable stock_ledger.
    """
    item = db.session.get(InventoryItem, item_id)
    if not item:
        raise ValueError("Item not found")

    q = StockLedger.query.filter(StockLedger.item_id == item_id)
    if start_date:
        opening_prior = (
            db.session.query(func.coalesce(func.sum(StockLedger.delta_qty), 0))
            .filter(StockLedger.item_id == item_id, StockLedger.created_at < start_date)
            .scalar()
        )
        opening = D(opening_prior)
        q = q.filter(StockLedger.created_at >= start_date)
    else:
        opening = Decimal("0")

    if end_date:
        q = q.filter(StockLedger.created_at <= end_date)

    rows = q.order_by(StockLedger.created_at.asc(), StockLedger.id.asc()).all()
    receipts = Decimal("0")
    issues_sales = Decimal("0")
    adjustments = Decimal("0")

    for r in rows:
        d = D(r.delta_qty)
        if r.movement_type == "OPENING" and not start_date:
            opening += d
        elif r.movement_type in ("PURCHASE", "PRODUCTION_OUTPUT", "SALES_RETURN"):
            receipts += d
        elif r.movement_type in ("PRODUCTION_ISSUE", "WASTAGE", "SALES_DISPATCH"):
            issues_sales += abs(d)
        else:
            adjustments += d

    closing = q_qty(opening + receipts - issues_sales + adjustments)
    return {
        "item_id": item.id,
        "sku": item.sku,
        "name": item.name,
        "item_type": item.item_type,
        "base_unit": item.base_unit,
        "opening_qty": float(q_qty(opening)),
        "receipts_qty": float(q_qty(receipts)),
        "issues_sales_qty": float(q_qty(issues_sales)),
        "adjustments_qty": float(q_qty(adjustments)),
        "closing_qty": float(closing),
        "current_balance_qty": float(item.current_qty),
        "reconciled": abs(closing - D(item.current_qty)) < Decimal("0.001"),
        "weighted_avg_rate": float(item.weighted_avg_rate),
        "closing_value": float(q_money(closing * D(item.weighted_avg_rate))),
    }
