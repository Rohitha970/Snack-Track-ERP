from datetime import date
from decimal import Decimal
from sqlalchemy import text, func
from flask import Blueprint, request, jsonify
from ..extensions import db
from ..models import (
    FactorySettings,
    InventoryItem,
    ItemBatch,
    Purchase,
    PurchaseItem,
    PurchaseOrder,
    PurchaseOrderItem,
    StockLedger,
    Supplier,
    SupplierPayment,
)
from ..utils import D, q_money, q_qty, q_rate, convert_unit, get_current_user, role_required, log_audit
from ..services.inventory_service import record_stock_movement, get_item_reconciliation, _ensure_low_stock_alert
from ..services.document_sequence import next_document_sequence

inventory_bp = Blueprint("inventory", __name__, url_prefix="/api")


def _next_purchase_number() -> str:
    year = date.today().year
    prefix = f"PUR-{year}"
    count = next_document_sequence(
        f"purchase:{year}", Purchase.query.count() + 1,
        lambda value: Purchase.query.filter_by(purchase_number=f"{prefix}-{value:04d}").first() is not None,
    )
    return f"{prefix}-{count:04d}"


def _next_po_number() -> str:
    year = date.today().year
    prefix = f"PO-{year}"
    count = next_document_sequence(
        f"purchase_order:{year}", PurchaseOrder.query.count() + 1,
        lambda value: PurchaseOrder.query.filter_by(po_number=f"{prefix}-{value:04d}").first() is not None,
    )
    return f"{prefix}-{count:04d}"


def _next_supplier_payment_number() -> str:
    year = date.today().year
    prefix = f"SPAY-{year}"
    count = next_document_sequence(
        f"supplier_payment:{year}", SupplierPayment.query.count() + 1,
        lambda value: SupplierPayment.query.filter_by(payment_number=f"{prefix}-{value:04d}").first() is not None,
    )
    return f"{prefix}-{count:04d}"


@inventory_bp.get("/inventory/items")
@role_required("owner", "admin", "production_supervisor", "auditor")
def list_inventory_items():
    item_type = request.args.get("item_type")
    q = InventoryItem.query
    if item_type:
        q = q.filter_by(item_type=item_type)
    items = q.order_by(InventoryItem.item_type.asc(), InventoryItem.id.asc()).all()
    return jsonify({"items": [i.to_dict() for i in items]})


@inventory_bp.post("/inventory/items")
@role_required("owner", "admin", "production_supervisor")
def create_inventory_item():
    user = get_current_user()
    data = request.get_json(silent=True) or {}
    if not data.get("name") or not data.get("base_unit") or not data.get("item_type"):
        return jsonify({"error": "name, item_type, and base_unit are required"}), 400
    if data["item_type"] not in ("RAW_MATERIAL", "PACKAGING", "FINISHED_GOOD"):
        return jsonify({"error": "item_type must be RAW_MATERIAL, PACKAGING, or FINISHED_GOOD"}), 400

    try:
        opening_qty = q_qty(data.get("opening_qty", 0))
        opening_rate = q_rate(data.get("opening_rate", 0))
        reorder_level = q_qty(data.get("reorder_level", 0))
        gst_rate = D(data.get("gst_rate", 5))
    except Exception:
        return jsonify({"error": "Opening quantity, rates, reorder level, and GST rate must be numeric"}), 400
    if opening_qty < 0 or opening_rate < 0 or reorder_level < 0 or gst_rate < 0 or gst_rate > 100:
        return jsonify({"error": "Quantities and rates cannot be negative; GST rate must be between 0 and 100"}), 400

    sku = data.get("sku")
    if not sku:
        sku_number = next_document_sequence(
            "material_sku", InventoryItem.query.count() + 1,
            lambda value: InventoryItem.query.filter_by(sku=f"MAT-{value:03d}").first() is not None,
        )
        sku = f"MAT-{sku_number:03d}"
    if InventoryItem.query.filter_by(sku=sku).first():
        return jsonify({"error": f"SKU '{sku}' already exists"}), 400
    duplicate_name = InventoryItem.query.filter(
        InventoryItem.item_type == data["item_type"],
        func.lower(InventoryItem.name) == data["name"].strip().lower(),
    ).first()
    if duplicate_name:
        return jsonify({"error": f"An item named '{duplicate_name.name}' already exists for this item type"}), 409

    item = InventoryItem(
        sku=sku,
        name=data["name"].strip(),
        item_type=data["item_type"],
        base_unit=data["base_unit"].strip().lower(),
        conversion_json=data.get("conversion_json") or {},
        current_qty=Decimal("0"),
        weighted_avg_rate=opening_rate,
        last_purchase_rate=opening_rate,
        reorder_level=reorder_level,
        hsn_code=data.get("hsn_code"),
        gst_rate=gst_rate,
    )
    db.session.add(item)
    db.session.flush()

    if opening_qty > 0:
        record_stock_movement(
            item_id=item.id,
            movement_type="OPENING",
            delta_qty=opening_qty,
            unit_cost=opening_rate,
            source_type="OPENING",
            source_id=item.id,
            source_ref=f"OPEN-{item.sku}",
            user=user,
            notes="Opening stock balance",
            batch_number=f"{item.sku}-OPEN",
        )

    log_audit("INVENTORY_ITEM", item.id, "CREATE", user, after_data=item.to_dict())
    db.session.commit()
    return jsonify({"item": item.to_dict()}), 201


@inventory_bp.put("/inventory/items/<int:iid>")
@role_required("owner", "admin", "production_supervisor")
def update_inventory_item(iid):
    user = get_current_user()
    item = db.session.get(InventoryItem, iid)
    if not item:
        return jsonify({"error": "Inventory item not found"}), 404
    data = request.get_json(silent=True) or {}
    new_name = (data.get("name", item.name) or "").strip()
    if InventoryItem.query.filter(
        InventoryItem.id != item.id,
        InventoryItem.item_type == item.item_type,
        func.lower(InventoryItem.name) == new_name.lower(),
    ).first():
        return jsonify({"error": "An inventory item with this name and type already exists"}), 409
    before = item.to_dict()
    for f in ("name", "hsn_code", "is_active"):
        if f in data:
            setattr(item, f, data[f])
    if "reorder_level" in data:
        rl = q_qty(data["reorder_level"])
        if rl < Decimal("0"):
            return jsonify({"error": "reorder_level cannot be negative"}), 400
        item.reorder_level = rl
    if "gst_rate" in data:
        item.gst_rate = D(data["gst_rate"])
    _ensure_low_stock_alert(item)
    log_audit("INVENTORY_ITEM", item.id, "UPDATE", user, before_data=before, after_data=item.to_dict())
    db.session.commit()
    return jsonify({"item": item.to_dict()})


@inventory_bp.get("/inventory/ledger")
@role_required("owner", "admin", "production_supervisor", "auditor")
def list_stock_ledger():
    item_id = request.args.get("item_id", type=int)
    movement_type = request.args.get("movement_type")
    q = StockLedger.query
    if item_id:
        q = q.filter_by(item_id=item_id)
    if movement_type:
        q = q.filter_by(movement_type=movement_type)
    rows = q.order_by(StockLedger.id.desc()).limit(300).all()
    return jsonify({"ledger": [r.to_dict() for r in rows]})


@inventory_bp.get("/inventory/reconciliation")
@role_required("owner", "admin", "production_supervisor", "auditor")
def stock_reconciliation():
    items = InventoryItem.query.order_by(InventoryItem.item_type.asc(), InventoryItem.id.asc()).all()
    return jsonify({"reconciliation": [get_item_reconciliation(i.id) for i in items]})


@inventory_bp.get("/inventory/batches")
@role_required("owner", "admin", "production_supervisor", "auditor")
def list_batches():
    include_empty = request.args.get("include_empty", "false").lower() == "true"
    q = ItemBatch.query
    if not include_empty:
        q = q.filter(ItemBatch.remaining_qty > 0)
    batches = q.order_by(ItemBatch.expiry_date.asc().nullslast(), ItemBatch.id.desc()).all()
    return jsonify({"batches": [b.to_dict() for b in batches]})


@inventory_bp.post("/inventory/adjust")
@role_required("owner", "admin", "production_supervisor")
def adjust_stock():
    user = get_current_user()
    data = request.get_json(silent=True) or {}
    item_id = data.get("item_id")
    delta_qty = data.get("delta_qty")
    reason = data.get("reason") or "Manual stock adjustment"
    movement_type = data.get("movement_type", "ADJUSTMENT")
    if not item_id or delta_qty is None:
        return jsonify({"error": "item_id and delta_qty are required"}), 400
    if D(delta_qty) == Decimal("0"):
        return jsonify({"error": "delta_qty cannot be zero"}), 400

    try:
        exp_date = date.fromisoformat(data["expiry_date"]) if data.get("expiry_date") else None
        ledger = record_stock_movement(
            item_id=int(item_id),
            movement_type=movement_type,
            delta_qty=D(delta_qty),
            unit_cost=data.get("unit_cost"),
            source_type="ADJUSTMENT",
            source_id=None,
            source_ref=f"ADJ-{date.today().strftime('%Y%m%d')}",
            user=user,
            notes=reason,
            batch_number=data.get("batch_number"),
            expiry_date=exp_date,
        )
        log_audit("STOCK_ADJUSTMENT", ledger.item_id, movement_type, user, after_data={"delta": float(delta_qty), "reason": reason})
        db.session.commit()
        return jsonify({"ledger_entry": ledger.to_dict()})
    except ValueError as e:
        db.session.rollback()
        return jsonify({"error": str(e)}), 400


def _create_purchase_from_lines(
    supplier: Supplier,
    items: list[dict],
    user,
    supplier_invoice_no: str | None = None,
    purchase_date_val: date | None = None,
    notes: str | None = None,
    purchase_order_id: int | None = None,
) -> Purchase:
    supplier_invoice_no = (supplier_invoice_no or "").strip() or None
    if supplier_invoice_no and Purchase.query.filter(
        Purchase.supplier_id == supplier.id,
        func.lower(Purchase.supplier_invoice_no) == supplier_invoice_no.lower(),
    ).first():
        raise ValueError("This supplier invoice number has already been recorded for the supplier")
    settings = FactorySettings.query.first()
    is_interstate = settings and supplier.state_code != settings.state_code

    p_number = _next_purchase_number()
    p_date = purchase_date_val or date.today()
    p_count = int(p_number.rsplit("-", 1)[-1])

    purchase = Purchase(
        purchase_number=p_number,
        supplier_id=supplier.id,
        purchase_order_id=purchase_order_id,
        supplier_invoice_no=supplier_invoice_no,
        purchase_date=p_date,
        paid_amount=Decimal("0.00"),
        balance_due=Decimal("0.00"),
        payment_status="UNPAID",
        notes=notes,
        created_by=user.id,
    )
    db.session.add(purchase)
    db.session.flush()

    subtotal = Decimal("0.00")
    total_cgst = Decimal("0.00")
    total_sgst = Decimal("0.00")
    total_igst = Decimal("0.00")

    for line in items:
        inv_item = db.session.get(InventoryItem, int(line["item_id"]))
        if not inv_item:
            raise ValueError(f"Item {line['item_id']} not found")
        qty = q_qty(line["qty"])
        if qty <= Decimal("0"):
            raise ValueError("Purchase quantity must be positive")
        unit = (line.get("unit") or inv_item.base_unit).lower()
        base_qty = convert_unit(qty, unit, inv_item.base_unit, inv_item.conversion_json)
        rate = q_rate(line["rate"])
        if rate < Decimal("0"):
            raise ValueError("Purchase rate cannot be negative")
        base_rate = q_rate((qty * rate) / base_qty) if base_qty > 0 else rate
        gst_rate = D(line.get("gst_rate", inv_item.gst_rate or 0))
        taxable = q_money(qty * rate)
        tax_amt = q_money(taxable * gst_rate / Decimal("100"))
        total_amt = q_money(taxable + tax_amt)

        subtotal += taxable
        if is_interstate:
            total_igst += tax_amt
        else:
            half = q_money(tax_amt / Decimal("2"))
            total_cgst += half
            total_sgst += (tax_amt - half)

        batch_no = line.get("batch_number") or f"{inv_item.sku}-{p_date.strftime('%y%m%d')}-{p_count}"
        exp_date = date.fromisoformat(line["expiry_date"]) if line.get("expiry_date") else None

        db.session.add(
            PurchaseItem(
                purchase_id=purchase.id,
                item_id=inv_item.id,
                qty=qty,
                unit=unit,
                base_qty=base_qty,
                rate=rate,
                gst_rate=gst_rate,
                taxable_amount=taxable,
                tax_amount=tax_amt,
                total_amount=total_amt,
                batch_number=batch_no,
                expiry_date=exp_date,
            )
        )

        record_stock_movement(
            item_id=inv_item.id,
            movement_type="PURCHASE",
            delta_qty=base_qty,
            unit_cost=base_rate,
            source_type="PURCHASE",
            source_id=purchase.id,
            source_ref=purchase.purchase_number,
            user=user,
            notes=f"Purchased from {supplier.name}",
            batch_number=batch_no,
            mfg_date=p_date,
            expiry_date=exp_date,
        )

    purchase.subtotal = q_money(subtotal)
    purchase.cgst_amount = q_money(total_cgst)
    purchase.sgst_amount = q_money(total_sgst)
    purchase.igst_amount = q_money(total_igst)
    purchase.total_amount = q_money(subtotal + total_cgst + total_sgst + total_igst)
    purchase.balance_due = purchase.total_amount
    purchase.payment_status = "PAID" if purchase.balance_due == Decimal("0.00") else "UNPAID"

    log_audit(
        "PURCHASE",
        purchase.id,
        "CREATE",
        user,
        after_data={
            "purchase_number": purchase.purchase_number,
            "po_id": purchase_order_id,
            "total": float(purchase.total_amount),
        },
    )
    return purchase


@inventory_bp.get("/purchases")
@role_required("owner", "admin", "production_supervisor", "auditor")
def list_purchases():
    purchases = Purchase.query.order_by(Purchase.purchase_date.desc(), Purchase.id.desc()).all()
    return jsonify({"purchases": [p.to_dict() for p in purchases]})


@inventory_bp.post("/purchases")
@role_required("owner", "admin", "production_supervisor")
def create_purchase():
    user = get_current_user()
    data = request.get_json(silent=True) or {}
    supplier_id = data.get("supplier_id")
    items = data.get("items") or []
    if not supplier_id or not items:
        return jsonify({"error": "supplier_id and items are required"}), 400

    supplier = db.session.get(Supplier, int(supplier_id))
    if not supplier:
        return jsonify({"error": "Supplier not found"}), 404

    try:
        p_date = date.fromisoformat(data["purchase_date"]) if data.get("purchase_date") else date.today()
        purchase = _create_purchase_from_lines(
            supplier=supplier,
            items=items,
            user=user,
            supplier_invoice_no=data.get("supplier_invoice_no"),
            purchase_date_val=p_date,
            notes=data.get("notes"),
        )
        db.session.commit()
        return jsonify({"purchase": purchase.to_dict()}), 201
    except ValueError as e:
        db.session.rollback()
        return jsonify({"error": str(e)}), 400


@inventory_bp.get("/purchase-orders")
@role_required("owner", "admin", "production_supervisor", "auditor")
def list_purchase_orders():
    pos = PurchaseOrder.query.order_by(PurchaseOrder.id.desc()).all()
    return jsonify({"purchase_orders": [p.to_dict() for p in pos]})


@inventory_bp.post("/purchase-orders")
@role_required("owner", "admin", "production_supervisor")
def create_purchase_order():
    user = get_current_user()
    data = request.get_json(silent=True) or {}
    supplier_id = data.get("supplier_id")
    items = data.get("items") or []
    if not supplier_id or not items:
        return jsonify({"error": "supplier_id and items are required"}), 400

    supplier = db.session.get(Supplier, int(supplier_id))
    if not supplier:
        return jsonify({"error": "Supplier not found"}), 404

    try:
        po_date = date.fromisoformat(data["po_date"]) if data.get("po_date") else date.today()
        exp_date = date.fromisoformat(data["expected_date"]) if data.get("expected_date") else None
        po = PurchaseOrder(
            po_number=_next_po_number(),
            supplier_id=supplier.id,
            po_date=po_date,
            expected_date=exp_date,
            status="ORDERED",
            notes=data.get("notes"),
            created_by=user.id,
        )
        db.session.add(po)
        db.session.flush()

        sub = Decimal("0.00")
        tax_total = Decimal("0.00")
        for line in items:
            inv_item = db.session.get(InventoryItem, int(line["item_id"]))
            if not inv_item:
                raise ValueError(f"Item {line['item_id']} not found")
            qty = q_qty(line["qty"])
            if qty <= Decimal("0"):
                raise ValueError("PO quantity must be positive")
            unit = (line.get("unit") or inv_item.base_unit).lower()
            base_qty = convert_unit(qty, unit, inv_item.base_unit, inv_item.conversion_json)
            rate = q_rate(line["rate"])
            if rate < Decimal("0"):
                raise ValueError("PO rate cannot be negative")
            gst_rate = D(line.get("gst_rate", inv_item.gst_rate or 0))
            taxable = q_money(qty * rate)
            tax_amt = q_money(taxable * gst_rate / Decimal("100"))
            total_amt = q_money(taxable + tax_amt)
            sub += taxable
            tax_total += tax_amt

            db.session.add(
                PurchaseOrderItem(
                    po_id=po.id,
                    item_id=inv_item.id,
                    ordered_qty=qty,
                    received_qty=Decimal("0"),
                    unit=unit,
                    base_qty=base_qty,
                    rate=rate,
                    gst_rate=gst_rate,
                    taxable_amount=taxable,
                    tax_amount=tax_amt,
                    total_amount=total_amt,
                )
            )

        po.subtotal = q_money(sub)
        po.tax_amount = q_money(tax_total)
        po.total_amount = q_money(sub + tax_total)
        log_audit("PURCHASE_ORDER", po.id, "CREATE", user, after_data={"po_number": po.po_number, "total": float(po.total_amount)})
        db.session.commit()
        return jsonify({"purchase_order": po.to_dict()}), 201
    except ValueError as e:
        db.session.rollback()
        return jsonify({"error": str(e)}), 400


@inventory_bp.post("/purchase-orders/<int:poid>/receive")
@role_required("owner", "admin", "production_supervisor")
def receive_purchase_order(poid):
    user = get_current_user()
    if db.engine.dialect.name == "sqlite":
        db.session.execute(text("UPDATE purchase_orders SET status = status WHERE id = :id"), {"id": poid})
    else:
        db.session.query(PurchaseOrder).filter_by(id=poid).with_for_update().all()
    db.session.expire_all()
    po = db.session.get(PurchaseOrder, poid)
    if not po:
        return jsonify({"error": "Purchase order not found"}), 404
    if po.status in ("RECEIVED", "CANCELLED"):
        return jsonify({"error": f"Cannot receive PO in status {po.status}"}), 400

    data = request.get_json(silent=True) or {}
    req_lines = data.get("items") or []
    req_map = {int(x["po_item_id"]): x for x in req_lines if "po_item_id" in x}

    try:
        grn_lines = []
        for poi in po.items:
            remaining = q_qty(D(poi.ordered_qty) - D(poi.received_qty))
            if remaining <= Decimal("0"):
                continue
            override = req_map.get(poi.id)
            rec_qty = q_qty(override["qty"]) if (override and "qty" in override) else remaining
            if rec_qty <= Decimal("0"):
                continue
            if rec_qty > remaining:
                raise ValueError(f"Cannot receive {float(rec_qty)} of {poi.item.name}; only {float(remaining)} pending")
            poi.received_qty = q_qty(D(poi.received_qty) + rec_qty)
            grn_lines.append({
                "item_id": poi.item_id,
                "qty": float(rec_qty),
                "unit": poi.unit,
                "rate": float(override["rate"]) if (override and "rate" in override) else float(poi.rate),
                "gst_rate": float(poi.gst_rate),
                "batch_number": override.get("batch_number") if override else None,
                "expiry_date": override.get("expiry_date") if override else None,
            })

        if not grn_lines:
            return jsonify({"error": "No pending PO items to receive"}), 400

        purchase = _create_purchase_from_lines(
            supplier=po.supplier,
            items=grn_lines,
            user=user,
            supplier_invoice_no=data.get("supplier_invoice_no"),
            purchase_date_val=date.fromisoformat(data["receive_date"]) if data.get("receive_date") else date.today(),
            notes=data.get("notes") or f"GRN against {po.po_number}",
            purchase_order_id=po.id,
        )

        all_received = all(D(i.received_qty) >= D(i.ordered_qty) for i in po.items)
        po.status = "RECEIVED" if all_received else "PARTIAL"
        log_audit("PURCHASE_ORDER", po.id, "GOODS_RECEIPT", user, after_data={"status": po.status, "purchase_number": purchase.purchase_number})
        db.session.commit()
        return jsonify({"purchase_order": po.to_dict(), "purchase": purchase.to_dict()}), 201
    except ValueError as e:
        db.session.rollback()
        return jsonify({"error": str(e)}), 400


@inventory_bp.post("/purchase-orders/<int:poid>/cancel")
@role_required("owner", "admin")
def cancel_purchase_order(poid):
    user = get_current_user()
    po = db.session.get(PurchaseOrder, poid)
    if not po:
        return jsonify({"error": "Purchase order not found"}), 404
    if po.status in ("RECEIVED", "PARTIAL", "CANCELLED"):
        return jsonify({"error": f"Cannot cancel PO in status {po.status}"}), 400
    po.status = "CANCELLED"
    log_audit("PURCHASE_ORDER", po.id, "CANCEL", user, after_data={"status": "CANCELLED"})
    db.session.commit()
    return jsonify({"purchase_order": po.to_dict()})


@inventory_bp.get("/supplier-payments")
@role_required("owner", "admin", "auditor")
def list_supplier_payments():
    pays = SupplierPayment.query.order_by(SupplierPayment.id.desc()).all()
    return jsonify({"supplier_payments": [p.to_dict() for p in pays]})


@inventory_bp.post("/supplier-payments")
@role_required("owner", "admin")
def create_supplier_payment():
    user = get_current_user()
    data = request.get_json(silent=True) or {}
    purchase_id = data.get("purchase_id")
    amount = data.get("amount")
    if not purchase_id or amount is None:
        return jsonify({"error": "purchase_id and amount are required"}), 400

    if db.engine.dialect.name == "sqlite":
        db.session.execute(text("UPDATE purchases SET balance_due = balance_due WHERE id = :id"), {"id": int(purchase_id)})
    else:
        db.session.query(Purchase).filter_by(id=int(purchase_id)).with_for_update().all()
    db.session.expire_all()
    purchase = db.session.get(Purchase, int(purchase_id))
    if not purchase:
        return jsonify({"error": "Purchase invoice not found"}), 404

    amt = q_money(amount)
    if amt <= Decimal("0"):
        return jsonify({"error": "Payment amount must be positive"}), 400

    due = D(purchase.balance_due if purchase.balance_due is not None else purchase.total_amount)
    reference_no = (data.get("reference_no") or "").strip()
    if reference_no and SupplierPayment.query.filter(
        SupplierPayment.supplier_id == purchase.supplier_id,
        func.lower(SupplierPayment.reference_no) == reference_no.lower(),
    ).first():
        return jsonify({"error": "A supplier payment with this reference number is already recorded"}), 409
    if amt > due:
        return jsonify({"error": f"Payment ₹{float(amt)} exceeds balance due ₹{float(due)}"}), 400

    p_date = date.fromisoformat(data["payment_date"]) if data.get("payment_date") else date.today()
    spay = SupplierPayment(
        payment_number=_next_supplier_payment_number(),
        supplier_id=purchase.supplier_id,
        purchase_id=purchase.id,
        payment_date=p_date,
        amount=amt,
        mode=data.get("mode", "NEFT_RTGS"),
        reference_no=reference_no or None,
        notes=data.get("notes"),
        recorded_by=user.id,
    )
    db.session.add(spay)

    purchase.paid_amount = q_money(D(purchase.paid_amount or 0) + amt)
    purchase.balance_due = q_money(D(purchase.total_amount) - D(purchase.paid_amount))
    purchase.payment_status = "PAID" if purchase.balance_due == Decimal("0.00") else "PARTIAL"

    log_audit(
        "SUPPLIER_PAYMENT",
        purchase.id,
        "RECORD_PAYMENT",
        user,
        before_data={"balance_due": float(due)},
        after_data={"paid": float(amt), "new_balance_due": float(purchase.balance_due), "payment_no": spay.payment_number},
    )
    db.session.commit()
    return jsonify({"supplier_payment": spay.to_dict(), "purchase": purchase.to_dict()}), 201
