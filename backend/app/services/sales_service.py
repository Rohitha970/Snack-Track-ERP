from datetime import datetime, date, timedelta
from decimal import Decimal
import hashlib
from sqlalchemy import text
from ..extensions import db
from ..models import (
    CreditNote,
    Customer,
    CustomerPrice,
    DispatchRecord,
    FactorySettings,
    InventoryItem,
    Invoice,
    InvoiceItem,
    Payment,
    Product,
    SalesOrder,
    SalesOrderItem,
)
from ..utils import D, q_money, q_qty, log_audit
from .inventory_service import record_stock_movement
from .document_sequence import next_document_sequence


def _next_order_number() -> str:
    year = date.today().year
    prefix = f"SO-{year}"
    count = next_document_sequence(
        f"sales_order:{year}", SalesOrder.query.count() + 1,
        lambda value: SalesOrder.query.filter_by(order_number=f"{prefix}-{value:04d}").first() is not None,
    )
    return f"{prefix}-{count:04d}"


def _next_payment_number() -> str:
    year = date.today().year
    prefix = f"PAY-{year}"
    count = next_document_sequence(
        f"customer_payment:{year}", Payment.query.count() + 1,
        lambda value: Payment.query.filter_by(payment_number=f"{prefix}-{value:04d}").first() is not None,
    )
    return f"{prefix}-{count:04d}"


def _next_dispatch_number() -> str:
    year = date.today().year
    prefix = f"DSP-{year}"
    count = next_document_sequence(
        f"dispatch:{year}", DispatchRecord.query.count() + 1,
        lambda value: DispatchRecord.query.filter_by(dispatch_number=f"{prefix}-{value:04d}").first() is not None,
    )
    return f"{prefix}-{count:04d}"


def _next_invoice_number(settings: FactorySettings) -> str:
    settings = db.session.query(FactorySettings).filter_by(id=settings.id).with_for_update().populate_existing().one()
    seq = settings.next_invoice_seq
    settings.next_invoice_seq = seq + 1
    return f"{settings.invoice_prefix}/{settings.financial_year}/{seq:04d}"


def get_effective_price(customer_id: int, product: Product) -> Decimal:
    cp = CustomerPrice.query.filter_by(customer_id=customer_id, product_id=product.id).first()
    return q_money(cp.custom_price) if cp else q_money(product.selling_price)


def _acquire_product_stock_locks(product_ids: list[int]):
    """
    Serialize concurrent approvals/dispatches by acquiring row/write locks on
    the underlying finished-goods InventoryItem rows before checking FIFO availability.
    """
    if not product_ids:
        return
    item_ids = [
        p.item_id
        for p in Product.query.filter(Product.id.in_(product_ids)).all()
        if p.item_id
    ]
    if not item_ids:
        return
    if db.engine.dialect.name == "sqlite":
        # Force SQLite write-lock escalation immediately inside the transaction
        for iid in sorted(set(item_ids)):
            db.session.execute(
                text("UPDATE inventory_items SET is_active = is_active WHERE id = :iid"),
                {"iid": iid},
            )
    else:
        db.session.query(InventoryItem).filter(InventoryItem.id.in_(item_ids)).with_for_update().all()


def _get_undispatched_invoiced_map() -> dict[int, Decimal]:
    """
    Returns product_id -> remaining un-dispatched quantity on active (non-cancelled)
    invoices that have not yet been fully dispatched. Because stock is deducted on
    dispatch, these quantities are already committed and unavailable to pending orders.
    """
    rows = (
        db.session.query(
            InvoiceItem.product_id,
            InvoiceItem.qty,
            InvoiceItem.dispatched_qty,
        )
        .join(Invoice, InvoiceItem.invoice_id == Invoice.id)
        .filter(
            Invoice.payment_status != "CANCELLED",
            Invoice.dispatch_status != "DISPATCHED",
        )
        .all()
    )
    committed: dict[int, Decimal] = {}
    for pid, qty, disp in rows:
        rem = max(Decimal("0"), D(qty) - D(disp or 0))
        if rem > Decimal("0"):
            committed[pid] = committed.get(pid, Decimal("0")) + rem
    return committed


def get_product_reservation_summary(product_id: int | None = None, item_id: int | None = None) -> dict:
    """Returns physical stock, total reserved/committed qty, and free available qty for a finished good."""
    product = None
    if product_id is not None:
        product = db.session.get(Product, product_id)
    elif item_id is not None:
        product = Product.query.filter_by(item_id=item_id).first()

    if not product or not product.inventory_item:
        return {"physical_qty": 0.0, "reserved_qty": 0.0, "pending_demand_qty": 0.0, "free_available_qty": 0.0}

    physical = D(product.inventory_item.current_qty)
    undispatched_invoiced = _get_undispatched_invoiced_map().get(product.id, Decimal("0"))
    pending_sum = (
        db.session.query(db.func.coalesce(db.func.sum(SalesOrderItem.base_packets_qty), 0))
        .join(SalesOrder, SalesOrderItem.order_id == SalesOrder.id)
        .filter(
            SalesOrderItem.product_id == product.id,
            SalesOrder.status.in_(["SUBMITTED", "APPROVED"]),
        )
        .scalar()
    )
    pending_demand = D(pending_sum)
    total_committed = undispatched_invoiced + pending_demand
    reserved_from_stock = min(physical, total_committed)
    free_avail = max(Decimal("0"), physical - total_committed)
    return {
        "physical_qty": float(physical),
        "reserved_qty": float(reserved_from_stock),
        "pending_demand_qty": float(total_committed),
        "free_available_qty": float(free_avail),
    }


def compute_all_pending_fifo_allocations() -> dict[int, list[dict]]:
    """
    Computes strict FIFO stock allocation across all pending orders (APPROVED first, then
    SUBMITTED sorted oldest first by order_date ASC, id ASC).
    DISPATCHED, INVOICED, REJECTED, and CANCELLED orders are excluded from the pending queue,
    while un-dispatched active invoices are deducted first because their stock is committed.
    """
    pending_orders = (
        SalesOrder.query.filter(SalesOrder.status.in_(["APPROVED", "SUBMITTED"]))
        .order_by(
            db.case((SalesOrder.status == "APPROVED", 0), else_=1),
            SalesOrder.order_date.asc(),
            SalesOrder.id.asc(),
        )
        .all()
    )

    undispatched_invoiced = _get_undispatched_invoiced_map()
    physical_map: dict[int, Decimal] = {}
    remaining_pool: dict[int, Decimal] = {}
    reserved_cumulative: dict[int, Decimal] = {}

    for po in pending_orders:
        for line in po.items:
            pid = line.product_id
            if pid not in physical_map:
                phys = (
                    D(line.product.inventory_item.current_qty)
                    if line.product and line.product.inventory_item
                    else Decimal("0")
                )
                physical_map[pid] = phys
                inv_held = undispatched_invoiced.get(pid, Decimal("0"))
                remaining_pool[pid] = max(Decimal("0"), phys - inv_held)
                reserved_cumulative[pid] = inv_held

    allocations: dict[int, list[dict]] = {}
    for po in pending_orders:
        line_results = []
        for line in po.items:
            pid = line.product_id
            required = D(line.base_packets_qty)
            phys = physical_map.get(pid, Decimal("0"))
            avail_before = remaining_pool.get(pid, Decimal("0"))
            reserved_before = reserved_cumulative.get(pid, Decimal("0"))

            allocated = min(avail_before, required)
            shortage = max(Decimal("0"), required - allocated)

            remaining_pool[pid] = max(Decimal("0"), avail_before - allocated)
            reserved_cumulative[pid] = reserved_before + required

            line_results.append({
                "product_id": pid,
                "product_name": line.product.name if line.product else None,
                "physical_stock": float(phys),
                "required_packets": float(required),
                "reserved_packets": float(min(phys, reserved_before)),
                "available_packets": float(avail_before),
                "shortage_packets": float(shortage),
                "covered": shortage == Decimal("0"),
            })
        allocations[po.id] = line_results
    return allocations


def get_order_fifo_coverage(order: SalesOrder) -> dict:
    """
    Returns standardized stock coverage for any SalesOrder.
    - Pending orders (SUBMITTED / APPROVED) use live FIFO allocation across the queue.
    - Fulfilled/invoiced orders (INVOICED / PARTIAL_DISPATCH / DISPATCHED) report covered=True.
    - Rejected/cancelled orders report zero shortage and non-reserved status.
    """
    if order.status in ("SUBMITTED", "APPROVED"):
        allocations = compute_all_pending_fifo_allocations()
        lines = allocations.get(order.id, [])
        all_covered = all(l["covered"] for l in lines) if lines else True
        total_shortage = round(sum(l["shortage_packets"] for l in lines), 4)
        return {
            "all_covered": all_covered,
            "total_shortage_packets": total_shortage,
            "lines": lines,
        }

    # For DISPATCHED / INVOICED / REJECTED / CANCELLED orders: no shortage blocker
    lines = []
    for line in order.items:
        phys = (
            float(line.product.inventory_item.current_qty)
            if line.product and line.product.inventory_item
            else 0.0
        )
        req = float(line.base_packets_qty)
        lines.append({
            "product_id": line.product_id,
            "product_name": line.product.name if line.product else None,
            "physical_stock": phys,
            "required_packets": req,
            "reserved_packets": 0.0,
            "available_packets": phys,
            "shortage_packets": 0.0,
            "covered": True if order.status in ("INVOICED", "DISPATCHED", "PARTIAL_DISPATCH") else False,
        })
    return {
        "all_covered": True if order.status in ("INVOICED", "DISPATCHED", "PARTIAL_DISPATCH") else False,
        "total_shortage_packets": 0.0,
        "lines": lines,
    }


def check_order_stock(order: SalesOrder) -> dict:
    """
    Validates whether `order` can be covered under strict FIFO stock allocation.
    Returns { all_covered: bool, shortages: [...], lines: [...] }.
    """
    coverage = get_order_fifo_coverage(order)
    shortages = []
    for l in coverage["lines"]:
        if l["shortage_packets"] > 0:
            shortages.append({
                "product_id": l["product_id"],
                "product_name": l["product_name"],
                "required": l["required_packets"],
                "available": l["available_packets"],
                "reserved": l["reserved_packets"],
                "physical_stock": l["physical_stock"],
                "shortage": l["shortage_packets"],
            })
    return {
        "all_covered": coverage["all_covered"],
        "shortages": shortages,
        "lines": coverage["lines"],
    }


def create_sales_order(
    customer_id: int,
    salesman_id: int,
    items: list[dict],
    notes: str | None = None,
    client_offline_id: str | None = None,
    user=None,
) -> SalesOrder:
    if client_offline_id:
        existing = SalesOrder.query.filter_by(client_offline_id=client_offline_id).first()
        if existing:
            return existing

    customer = db.session.get(Customer, customer_id)
    if not customer:
        raise ValueError("Customer not found")
    if not items:
        raise ValueError("Order must contain at least one product line")

    order = SalesOrder(
        order_number=_next_order_number(),
        customer_id=customer.id,
        salesman_id=salesman_id,
        order_date=date.today(),
        status="SUBMITTED",
        client_offline_id=client_offline_id,
        synced_from_offline=bool(client_offline_id),
        notes=notes,
    )
    db.session.add(order)
    db.session.flush()

    subtotal = Decimal("0.00")
    est_tax = Decimal("0.00")

    for line in items:
        product = db.session.get(Product, int(line["product_id"]))
        if not product:
            raise ValueError(f"Product {line['product_id']} not found")

        qty = q_qty(line["qty"])
        if qty <= Decimal("0"):
            raise ValueError("Order item quantity must be positive")
        unit = (line.get("unit") or "packet").lower()
        base_packets = qty * Decimal(product.packets_per_carton) if unit == "carton" else qty

        unit_price = q_money(line["unit_price"]) if line.get("unit_price") is not None else get_effective_price(customer.id, product)
        if unit_price < Decimal("0"):
            raise ValueError("Unit price cannot be negative")
        line_total = q_money(base_packets * unit_price)
        line_tax = q_money(line_total * (D(product.gst_rate) / Decimal("100")))

        subtotal += line_total
        est_tax += line_tax

        db.session.add(
            SalesOrderItem(
                order_id=order.id,
                product_id=product.id,
                qty=qty,
                unit=unit,
                base_packets_qty=base_packets,
                unit_price=unit_price,
                line_total=line_total,
            )
        )

    order.subtotal = q_money(subtotal)
    order.estimated_tax = q_money(est_tax)
    order.estimated_total = q_money(subtotal + est_tax)

    log_audit(
        "SALES_ORDER",
        order.id,
        "CREATE",
        user,
        after_data={"order_number": order.order_number, "customer": customer.name, "total": float(order.estimated_total)},
    )
    return order


def update_sales_order(
    order_id: int,
    user,
    item_overrides: list[dict] | None = None,
    notes: str | None = None,
) -> SalesOrder:
    order = db.session.get(SalesOrder, order_id)
    if not order:
        raise ValueError("Sales order not found")
    if order.status not in ("SUBMITTED", "APPROVED"):
        raise ValueError(f"Cannot edit order in status {order.status}")

    before = {
        "subtotal": float(order.subtotal),
        "estimated_total": float(order.estimated_total),
        "items": [{"id": i.id, "qty": float(i.qty), "unit_price": float(i.unit_price)} for i in order.items],
    }

    if notes is not None:
        order.notes = notes

    if item_overrides:
        override_map = {int(x["id"]): x for x in item_overrides if "id" in x}
        new_sub = Decimal("0.00")
        new_tax = Decimal("0.00")
        for line in order.items:
            if line.id in override_map:
                ov = override_map[line.id]
                if "qty" in ov:
                    new_qty = q_qty(ov["qty"])
                    if new_qty <= Decimal("0"):
                        raise ValueError("Order item quantity must be positive")
                    line.qty = new_qty
                    line.base_packets_qty = (
                        line.qty * Decimal(line.product.packets_per_carton) if line.unit == "carton" else line.qty
                    )
                if "unit_price" in ov:
                    new_price = q_money(ov["unit_price"])
                    if new_price < Decimal("0"):
                        raise ValueError("Unit price cannot be negative")
                    line.unit_price = new_price
                line.line_total = q_money(D(line.base_packets_qty) * D(line.unit_price))
            new_sub += D(line.line_total)
            new_tax += q_money(D(line.line_total) * (D(line.product.gst_rate) / Decimal("100")))
        order.subtotal = q_money(new_sub)
        order.estimated_tax = q_money(new_tax)
        order.estimated_total = q_money(new_sub + new_tax)

    db.session.flush()
    log_audit(
        "SALES_ORDER",
        order.id,
        "UPDATE",
        user,
        before_data=before,
        after_data={
            "subtotal": float(order.subtotal),
            "estimated_total": float(order.estimated_total),
            "items": [{"id": i.id, "qty": float(i.qty), "unit_price": float(i.unit_price)} for i in order.items],
        },
    )
    return order


def approve_order_only(order_id: int, user) -> SalesOrder:
    order = db.session.get(SalesOrder, order_id)
    if not order:
        raise ValueError("Sales order not found")
    if order.status != "SUBMITTED":
        raise ValueError(f"Only SUBMITTED orders can be approved (current: {order.status})")

    _acquire_product_stock_locks([i.product_id for i in order.items])
    stock_status = check_order_stock(order)
    if not stock_status["all_covered"]:
        err = ValueError("Insufficient finished-goods stock under FIFO reservation to approve this order")
        err.shortages = stock_status["shortages"]  # type: ignore[attr-defined]
        raise err

    before = {"status": order.status}
    order.status = "APPROVED"
    order.approved_by = user.id if user else None
    order.approved_at = datetime.utcnow()
    log_audit("SALES_ORDER", order.id, "APPROVE", user, before_data=before, after_data={"status": "APPROVED"})
    return order


def approve_and_invoice_order(
    order_id: int,
    user,
    item_overrides: list[dict] | None = None,
    allow_partial: bool = False,
) -> tuple[SalesOrder, Invoice]:
    """
    Admin verifies order (with optional qty/price edits), enforces FIFO finished-goods
    stock coverage with concurrency locking, approves order, and raises a GST-compliant
    invoice (CGST+SGST intra-state vs IGST inter-state).
    """
    order = db.session.get(SalesOrder, order_id)
    if not order:
        raise ValueError("Sales order not found")
    if order.status in ("INVOICED", "DISPATCHED", "PARTIAL_DISPATCH", "REJECTED", "CANCELLED"):
        raise ValueError(f"Cannot invoice order in status {order.status}")

    _acquire_product_stock_locks([i.product_id for i in order.items])
    before_snap = {"status": order.status, "subtotal": float(order.subtotal)}

    if item_overrides:
        override_map = {int(x["id"]): x for x in item_overrides if "id" in x}
        new_sub = Decimal("0.00")
        new_tax = Decimal("0.00")
        for line in order.items:
            if line.id in override_map:
                ov = override_map[line.id]
                if "qty" in ov:
                    new_qty = q_qty(ov["qty"])
                    if new_qty <= Decimal("0"):
                        raise ValueError("Order item quantity must be positive")
                    line.qty = new_qty
                    line.base_packets_qty = (
                        line.qty * Decimal(line.product.packets_per_carton) if line.unit == "carton" else line.qty
                    )
                if "unit_price" in ov:
                    new_price = q_money(ov["unit_price"])
                    if new_price < Decimal("0"):
                        raise ValueError("Unit price cannot be negative")
                    line.unit_price = new_price
                line.line_total = q_money(D(line.base_packets_qty) * D(line.unit_price))
            new_sub += D(line.line_total)
            new_tax += q_money(D(line.line_total) * (D(line.product.gst_rate) / Decimal("100")))
        order.subtotal = q_money(new_sub)
        order.estimated_tax = q_money(new_tax)
        order.estimated_total = q_money(new_sub + new_tax)
        db.session.flush()

    stock_status = check_order_stock(order)
    if not stock_status["all_covered"] and not allow_partial:
        err = ValueError("Insufficient finished-goods stock to cover this order under FIFO reservation")
        err.shortages = stock_status["shortages"]  # type: ignore[attr-defined]
        raise err

    fifo_avail_map = {l["product_id"]: D(l["available_packets"]) for l in stock_status["lines"]}

    settings = FactorySettings.query.first()
    if not settings:
        raise ValueError("Factory settings not configured")

    customer = order.customer
    is_interstate = (customer.state_code or "").strip() != (settings.state_code or "").strip()
    invoice_number = _next_invoice_number(settings)

    inv = Invoice(
        invoice_number=invoice_number,
        financial_year=settings.financial_year,
        order_id=order.id,
        customer_id=customer.id,
        customer_snapshot={
            "name": customer.name,
            "gstin": customer.gstin,
            "phone": customer.phone,
            "email": customer.email,
            "address": customer.address,
            "city": customer.city,
        },
        company_snapshot={
            "name": settings.company_name,
            "gstin": settings.gstin,
            "address": settings.address,
            "state_name": settings.state_name,
            "state_code": settings.state_code,
        },
        invoice_date=date.today(),
        due_date=date.today() + timedelta(days=15),
        place_of_supply_state=customer.state_name,
        place_of_supply_code=customer.state_code,
        is_interstate=is_interstate,
        taxable_value=Decimal("0.00"),
        cgst_amount=Decimal("0.00"),
        sgst_amount=Decimal("0.00"),
        igst_amount=Decimal("0.00"),
        total_amount=Decimal("0.00"),
        paid_amount=Decimal("0.00"),
        balance_due=Decimal("0.00"),
        payment_status="UNPAID",
        dispatch_status="PENDING",
        delivery_status="PENDING",
        created_by=user.id if user else None,
    )
    db.session.add(inv)
    db.session.flush()

    total_taxable = Decimal("0.00")
    total_cgst = Decimal("0.00")
    total_sgst = Decimal("0.00")
    total_igst = Decimal("0.00")
    total_billed_qty = Decimal("0.00")

    for line in order.items:
        avail = fifo_avail_map.get(line.product_id, Decimal("0"))
        bill_qty = min(D(line.base_packets_qty), avail) if allow_partial else D(line.base_packets_qty)
        if bill_qty <= Decimal("0"):
            continue
        total_billed_qty += bill_qty
        taxable = q_money(bill_qty * D(line.unit_price))
        gst_rate = D(line.product.gst_rate)

        if is_interstate:
            igst_rate = gst_rate
            igst_amt = q_money(taxable * igst_rate / Decimal("100"))
            cgst_rate = sgst_rate = Decimal("0.00")
            cgst_amt = sgst_amt = Decimal("0.00")
        else:
            cgst_rate = (gst_rate / Decimal("2")).quantize(Decimal("0.01"))
            sgst_rate = (gst_rate / Decimal("2")).quantize(Decimal("0.01"))
            cgst_amt = q_money(taxable * cgst_rate / Decimal("100"))
            sgst_amt = q_money(taxable * sgst_rate / Decimal("100"))
            igst_rate = Decimal("0.00")
            igst_amt = Decimal("0.00")

        line_total = q_money(taxable + cgst_amt + sgst_amt + igst_amt)
        total_taxable += taxable
        total_cgst += cgst_amt
        total_sgst += sgst_amt
        total_igst += igst_amt

        db.session.add(
            InvoiceItem(
                invoice_id=inv.id,
                product_id=line.product_id,
                product_name_snapshot=line.product.name,
                hsn_code=line.product.hsn_code,
                qty=bill_qty,
                dispatched_qty=Decimal("0.0000"),
                unit_price=line.unit_price,
                taxable_value=taxable,
                gst_rate=gst_rate,
                cgst_rate=cgst_rate,
                cgst_amount=cgst_amt,
                sgst_rate=sgst_rate,
                sgst_amount=sgst_amt,
                igst_rate=igst_rate,
                igst_amount=igst_amt,
                total_amount=line_total,
            )
        )

    if total_billed_qty <= Decimal("0"):
        err = ValueError("Zero packets available under FIFO reservation to create invoice")
        err.shortages = stock_status["shortages"]  # type: ignore[attr-defined]
        raise err

    inv.taxable_value = q_money(total_taxable)
    inv.cgst_amount = q_money(total_cgst)
    inv.sgst_amount = q_money(total_sgst)
    inv.igst_amount = q_money(total_igst)
    inv.total_amount = q_money(total_taxable + total_cgst + total_sgst + total_igst)
    inv.balance_due = inv.total_amount
    inv.irn_mock_hash = hashlib.sha256(f"{inv.invoice_number}:{settings.gstin}:{inv.total_amount}".encode()).hexdigest()[:32].upper()
    inv.eway_bill_json = {
        "supplyType": "O",
        "subSupplyType": "1",
        "docType": "INV",
        "docNo": inv.invoice_number,
        "docDate": inv.invoice_date.strftime("%d/%m/%Y"),
        "fromGstin": settings.gstin,
        "fromStateCode": int(settings.state_code),
        "toGstin": customer.gstin or "URP",
        "toStateCode": int(customer.state_code),
        "totalValue": float(inv.taxable_value),
        "cgstValue": float(inv.cgst_amount),
        "sgstValue": float(inv.sgst_amount),
        "igstValue": float(inv.igst_amount),
        "totInvValue": float(inv.total_amount),
    }

    order.status = "INVOICED"
    order.approved_by = user.id if user else None
    order.approved_at = datetime.utcnow()

    log_audit(
        "INVOICE",
        inv.id,
        "CREATE_FROM_ORDER",
        user,
        before_data=before_snap,
        after_data={
            "invoice_number": inv.invoice_number,
            "taxable": float(inv.taxable_value),
            "cgst": float(inv.cgst_amount),
            "sgst": float(inv.sgst_amount),
            "igst": float(inv.igst_amount),
            "total": float(inv.total_amount),
        },
    )
    return order, inv


def dispatch_invoice(
    invoice_id: int,
    user,
    items: list[dict] | None = None,
    vehicle_no: str | None = None,
    driver_name: str | None = None,
    tracking_ref: str | None = None,
    notes: str | None = None,
) -> Invoice:
    inv = db.session.get(Invoice, invoice_id)
    if not inv:
        raise ValueError("Invoice not found")
    if inv.payment_status == "CANCELLED":
        raise ValueError("Cannot dispatch a cancelled invoice")
    if inv.dispatch_status == "DISPATCHED":
        raise ValueError("Invoice is already fully dispatched")

    _acquire_product_stock_locks([line.product_id for line in inv.items])

    dispatch_map: dict[int, Decimal] = {}
    if items:
        for entry in items:
            qty_val = q_qty(entry.get("qty", 0))
            if qty_val <= Decimal("0"):
                continue
            if "invoice_item_id" in entry:
                dispatch_map[int(entry["invoice_item_id"])] = qty_val
            elif "product_id" in entry:
                matched = next((ii for ii in inv.items if ii.product_id == int(entry["product_id"])), None)
                if matched:
                    dispatch_map[matched.id] = qty_val
        if not dispatch_map:
            raise ValueError("Specify at least one positive quantity to dispatch")
    else:
        for line in inv.items:
            rem = q_qty(D(line.qty) - D(line.dispatched_qty or 0))
            if rem > Decimal("0"):
                dispatch_map[line.id] = rem

    dispatched_lines = []
    for line in inv.items:
        req_disp = dispatch_map.get(line.id, Decimal("0"))
        if req_disp <= Decimal("0"):
            continue
        remaining = q_qty(D(line.qty) - D(line.dispatched_qty or 0))
        if req_disp > remaining:
            raise ValueError(
                f"Cannot dispatch {float(req_disp)} of {line.product.name}; only {float(remaining)} remaining on invoice"
            )

        product = db.session.get(Product, line.product_id)
        record_stock_movement(
            item_id=product.item_id,
            movement_type="SALES_DISPATCH",
            delta_qty=-req_disp,
            unit_cost=product.inventory_item.weighted_avg_rate,
            source_type="INVOICE",
            source_id=inv.id,
            source_ref=inv.invoice_number,
            user=user,
            notes=f"Dispatched {float(req_disp)} pkts to {inv.customer.name} ({inv.invoice_number})",
        )
        line.dispatched_qty = q_qty(D(line.dispatched_qty or 0) + req_disp)
        dispatched_lines.append({
            "invoice_item_id": line.id,
            "product_id": line.product_id,
            "product_name": product.name,
            "qty": float(req_disp),
        })

    if not dispatched_lines:
        raise ValueError("No remaining items to dispatch on this invoice")

    all_dispatched = all(D(ii.dispatched_qty or 0) >= D(ii.qty) for ii in inv.items)
    prev_dispatch_status = inv.dispatch_status
    inv.dispatch_status = "DISPATCHED" if all_dispatched else "PARTIAL"
    inv.dispatched_at = datetime.utcnow()
    inv.dispatched_by = user.id if user else None
    if vehicle_no is not None:
        inv.vehicle_no = vehicle_no
    if driver_name is not None:
        inv.driver_name = driver_name
    if tracking_ref is not None:
        inv.tracking_ref = tracking_ref
    if notes is not None:
        inv.dispatch_notes = notes
    inv.delivery_status = "IN_TRANSIT"

    dsp = DispatchRecord(
        dispatch_number=_next_dispatch_number(),
        invoice_id=inv.id,
        dispatch_date=date.today(),
        vehicle_no=vehicle_no,
        driver_name=driver_name,
        tracking_ref=tracking_ref,
        notes=notes,
        items_json=dispatched_lines,
        delivery_status="IN_TRANSIT",
        dispatched_by=user.id if user else None,
    )
    db.session.add(dsp)

    if inv.order:
        inv.order.status = "DISPATCHED" if all_dispatched else "PARTIAL_DISPATCH"
        for oi in inv.order.items:
            inv_item = next((ii for ii in inv.items if ii.product_id == oi.product_id), None)
            if inv_item:
                oi.dispatched_qty = inv_item.dispatched_qty

    log_audit(
        "INVOICE",
        inv.id,
        "DISPATCH",
        user,
        before_data={"dispatch_status": prev_dispatch_status},
        after_data={
            "dispatch_status": inv.dispatch_status,
            "dispatch_number": dsp.dispatch_number,
            "vehicle_no": vehicle_no,
            "lines": dispatched_lines,
        },
    )
    return inv


def mark_invoice_delivered(invoice_id: int, user, notes: str | None = None) -> Invoice:
    inv = db.session.get(Invoice, invoice_id)
    if not inv:
        raise ValueError("Invoice not found")
    if inv.dispatch_status == "PENDING":
        raise ValueError("Invoice must be dispatched before marking delivered")

    now = datetime.utcnow()
    before = {"delivery_status": inv.delivery_status}
    inv.delivery_status = "DELIVERED"
    inv.delivered_at = now
    if notes:
        inv.dispatch_notes = f"{inv.dispatch_notes or ''}\nDelivered: {notes}".strip()
    for d in inv.dispatches:
        if d.delivery_status != "DELIVERED":
            d.delivery_status = "DELIVERED"
            d.delivered_at = now

    log_audit(
        "INVOICE",
        inv.id,
        "DELIVERED",
        user,
        before_data=before,
        after_data={"delivery_status": "DELIVERED"},
    )
    return inv


def cancel_invoice_with_credit_note(invoice_id: int, reason: str, restock_goods: bool, user) -> CreditNote:
    inv = db.session.get(Invoice, invoice_id)
    if not inv:
        raise ValueError("Invoice not found")
    if inv.payment_status == "CANCELLED":
        raise ValueError("Invoice is already cancelled")
    if D(inv.paid_amount) > Decimal("0"):
        raise ValueError("Cannot cancel an invoice that has payments recorded")

    settings = FactorySettings.query.first()
    financial_year = settings.financial_year
    cn_seq = next_document_sequence(
        f"credit_note:{financial_year}", CreditNote.query.count() + 1,
        lambda value: CreditNote.query.filter_by(credit_note_number=f"CN/{financial_year}/{value:04d}").first() is not None,
    )
    cn_num = f"CN/{financial_year}/{cn_seq:04d}"

    cn = CreditNote(
        credit_note_number=cn_num,
        invoice_id=inv.id,
        reason=reason or "Cancelled by Admin",
        taxable_value=inv.taxable_value,
        cgst_amount=inv.cgst_amount,
        sgst_amount=inv.sgst_amount,
        igst_amount=inv.igst_amount,
        total_amount=inv.total_amount,
        restock_goods=restock_goods,
        created_by=user.id if user else None,
    )
    db.session.add(cn)
    db.session.flush()

    if restock_goods and inv.dispatch_status in ("DISPATCHED", "PARTIAL"):
        for line in inv.items:
            restock_qty = D(line.dispatched_qty or 0) if inv.dispatch_status == "PARTIAL" else D(line.qty)
            if restock_qty <= Decimal("0"):
                continue
            product = db.session.get(Product, line.product_id)
            record_stock_movement(
                item_id=product.item_id,
                movement_type="SALES_RETURN",
                delta_qty=restock_qty,
                unit_cost=product.inventory_item.weighted_avg_rate,
                source_type="CREDIT_NOTE",
                source_id=cn.id,
                source_ref=cn.credit_note_number,
                user=user,
                notes=f"Restocked from cancelled invoice {inv.invoice_number}",
            )

    inv.payment_status = "CANCELLED"
    inv.balance_due = Decimal("0.00")
    if inv.order:
        inv.order.status = "CANCELLED"

    log_audit(
        "INVOICE",
        inv.id,
        "CANCEL_WITH_CREDIT_NOTE",
        user,
        before_data={"payment_status": "UNPAID", "total": float(inv.total_amount)},
        after_data={"payment_status": "CANCELLED", "credit_note": cn.credit_note_number},
        reason=reason,
    )
    return cn


def record_payment(
    invoice_id: int,
    amount,
    mode: str = "UPI",
    reference_no: str | None = None,
    payment_date=None,
    notes: str | None = None,
    user=None,
) -> Payment:
    # SQLite has no row-level FOR UPDATE; a no-op write serializes balance checks
    # with concurrent payment transactions. Other supported databases use row locks.
    if db.engine.dialect.name == "sqlite":
        db.session.execute(text("UPDATE invoices SET balance_due = balance_due WHERE id = :id"), {"id": invoice_id})
    else:
        db.session.query(Invoice).filter_by(id=invoice_id).with_for_update().all()
    inv = db.session.get(Invoice, invoice_id)
    if not inv:
        raise ValueError("Invoice not found")
    if inv.payment_status == "CANCELLED":
        raise ValueError("Cannot record payment on a cancelled invoice")

    ref = (reference_no or "").strip()
    if ref and Payment.query.filter(
        Payment.invoice_id == inv.id,
        db.func.lower(Payment.reference_no) == ref.lower(),
    ).first():
        raise ValueError("A payment with this reference number is already recorded for the invoice")

    amt = q_money(amount)
    if amt <= Decimal("0"):
        raise ValueError("Payment amount must be positive")
    if amt > D(inv.balance_due):
        raise ValueError(f"Payment ₹{float(amt)} exceeds balance due ₹{float(inv.balance_due)}")

    before_due = float(inv.balance_due)
    pay = Payment(
        payment_number=_next_payment_number(),
        customer_id=inv.customer_id,
        invoice_id=inv.id,
        payment_date=payment_date or date.today(),
        amount=amt,
        mode=mode,
        reference_no=ref or None,
        notes=notes,
        recorded_by=user.id if user else None,
    )
    db.session.add(pay)

    inv.paid_amount = q_money(D(inv.paid_amount) + amt)
    inv.balance_due = q_money(D(inv.total_amount) - D(inv.paid_amount))
    inv.payment_status = "PAID" if inv.balance_due == Decimal("0.00") else "PARTIAL"

    log_audit(
        "PAYMENT",
        inv.id,
        "RECORD_PAYMENT",
        user,
        before_data={"balance_due": before_due},
        after_data={"paid": float(amt), "new_balance_due": float(inv.balance_due), "payment_no": pay.payment_number},
    )
    return pay
