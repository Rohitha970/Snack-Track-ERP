from datetime import date
from flask import Blueprint, request, jsonify, Response
from ..extensions import db
from ..models import Invoice, Payment, SalesOrder
from ..utils import log_audit, get_current_user, role_required
from ..services.sales_service import (
    create_sales_order,
    update_sales_order,
    approve_order_only,
    approve_and_invoice_order,
    check_order_stock,
    dispatch_invoice,
    mark_invoice_delivered,
    cancel_invoice_with_credit_note,
    record_payment,
)
from ..services.report_service import generate_invoice_pdf

sales_bp = Blueprint("sales", __name__, url_prefix="/api")


@sales_bp.get("/orders/<int:oid>/stock")
@role_required()
def get_order_stock(oid):
    user = get_current_user()
    order = db.session.get(SalesOrder, oid)
    if not order:
        return jsonify({"error": "Order not found"}), 404
    if user.role == "salesman" and order.salesman_id != user.id:
        return jsonify({"error": "Access denied to another salesman's order"}), 403

    stock_status = check_order_stock(order)
    lines = []
    for l in stock_status["lines"]:
        lines.append({
            "product_id": l["product_id"],
            "product_name": l["product_name"],
            "physical_stock": l["physical_stock"],
            "required": l["required_packets"],
            "available": l["available_packets"],
            "reserved": l["reserved_packets"],
            "shortage": l["shortage_packets"],
            "covered": l["covered"],
        })
    return jsonify({
        "order_id": order.id,
        "order_number": order.order_number,
        "status": order.status,
        "all_covered": stock_status["all_covered"],
        "total_shortage_packets": round(sum(l["shortage"] for l in lines), 4),
        "lines": lines,
    })


@sales_bp.get("/orders")
@role_required()
def list_orders():
    user = get_current_user()
    q = SalesOrder.query
    if user.role == "salesman":
        q = q.filter_by(salesman_id=user.id)
    status = request.args.get("status")
    if status:
        q = q.filter_by(status=status)
    orders = q.order_by(SalesOrder.id.desc()).all()
    return jsonify({"orders": [o.to_dict() for o in orders]})


@sales_bp.post("/orders")
@role_required("owner", "admin", "salesman")
def create_order():
    user = get_current_user()
    data = request.get_json(silent=True) or {}
    if not data.get("customer_id") or not data.get("items"):
        return jsonify({"error": "customer_id and items are required"}), 400

    salesman_id = data.get("salesman_id") if user.role in ("owner", "admin") and data.get("salesman_id") else user.id
    try:
        order = create_sales_order(
            customer_id=int(data["customer_id"]),
            salesman_id=int(salesman_id),
            items=data["items"],
            notes=data.get("notes"),
            client_offline_id=data.get("client_offline_id"),
            user=user,
        )
        db.session.commit()
        return jsonify({"order": order.to_dict()}), 201
    except ValueError as e:
        db.session.rollback()
        return jsonify({"error": str(e)}), 400


@sales_bp.put("/orders/<int:oid>")
@role_required("owner", "admin")
def edit_order(oid):
    user = get_current_user()
    data = request.get_json(silent=True) or {}
    try:
        order = update_sales_order(
            order_id=oid,
            user=user,
            item_overrides=data.get("item_overrides"),
            notes=data.get("notes"),
        )
        db.session.commit()
        return jsonify({"order": order.to_dict()})
    except ValueError as e:
        db.session.rollback()
        return jsonify({"error": str(e)}), 400


@sales_bp.post("/orders/sync-offline")
@role_required("owner", "admin", "salesman")
def sync_offline_orders():
    user = get_current_user()
    data = request.get_json(silent=True) or {}
    batch = data.get("orders") or []
    synced = []
    errors = []
    for entry in batch:
        try:
            order = create_sales_order(
                customer_id=int(entry["customer_id"]),
                salesman_id=user.id,
                items=entry["items"],
                notes=entry.get("notes"),
                client_offline_id=entry.get("client_offline_id"),
                user=user,
            )
            db.session.commit()
            d = order.to_dict()
            d["client_offline_id"] = entry.get("client_offline_id")
            synced.append(d)
        except Exception as e:
            db.session.rollback()
            errors.append({"client_offline_id": entry.get("client_offline_id"), "error": str(e)})
    return jsonify({"synced": synced, "errors": errors})


@sales_bp.post("/orders/<int:oid>/approve")
@role_required("owner", "admin")
def approve_order(oid):
    user = get_current_user()
    try:
        order = approve_order_only(oid, user)
        db.session.commit()
        return jsonify({"order": order.to_dict()})
    except ValueError as e:
        db.session.rollback()
        payload = {"error": str(e)}
        if hasattr(e, "shortages"):
            payload["shortages"] = e.shortages
            return jsonify(payload), 409
        return jsonify(payload), 400


@sales_bp.post("/orders/<int:oid>/approve-invoice")
@role_required("owner", "admin")
def approve_and_invoice(oid):
    user = get_current_user()
    data = request.get_json(silent=True) or {}
    try:
        order, invoice = approve_and_invoice_order(
            order_id=oid,
            user=user,
            item_overrides=data.get("item_overrides"),
            allow_partial=bool(data.get("allow_partial", False)),
        )
        db.session.commit()
        return jsonify({"order": order.to_dict(), "invoice": invoice.to_dict()})
    except ValueError as e:
        db.session.rollback()
        payload = {"error": str(e)}
        if hasattr(e, "shortages"):
            payload["shortages"] = e.shortages
            return jsonify(payload), 409
        return jsonify(payload), 400


@sales_bp.post("/orders/<int:oid>/reject")
@role_required("owner", "admin")
def reject_order(oid):
    user = get_current_user()
    order = db.session.get(SalesOrder, oid)
    if not order:
        return jsonify({"error": "Order not found"}), 404
    if order.status in ("INVOICED", "DISPATCHED", "PARTIAL_DISPATCH"):
        return jsonify({"error": "Cannot reject an invoiced or dispatched order"}), 400
    data = request.get_json(silent=True) or {}
    reason = data.get("reason", "Rejected by Admin")
    before = {"status": order.status}
    order.status = "REJECTED"
    order.rejection_reason = reason
    log_audit("SALES_ORDER", order.id, "REJECT", user, before_data=before, after_data={"status": "REJECTED"}, reason=reason)
    db.session.commit()
    return jsonify({"order": order.to_dict()})


@sales_bp.get("/invoices")
@role_required()
def list_invoices():
    user = get_current_user()
    q = Invoice.query
    if user.role == "salesman":
        q = q.join(SalesOrder, Invoice.order_id == SalesOrder.id).filter(SalesOrder.salesman_id == user.id)
    invoices = q.order_by(Invoice.id.desc()).all()
    return jsonify({"invoices": [i.to_dict() for i in invoices]})


@sales_bp.get("/invoices/<int:iid>")
@role_required()
def get_invoice(iid):
    user = get_current_user()
    inv = db.session.get(Invoice, iid)
    if not inv:
        return jsonify({"error": "Invoice not found"}), 404
    if user.role == "salesman" and inv.order and inv.order.salesman_id != user.id:
        return jsonify({"error": "Access denied"}), 403
    return jsonify({"invoice": inv.to_dict()})


@sales_bp.post("/invoices/<int:iid>/dispatch")
@role_required("owner", "admin", "production_supervisor")
def dispatch(iid):
    user = get_current_user()
    data = request.get_json(silent=True) or {}
    try:
        inv = dispatch_invoice(
            invoice_id=iid,
            user=user,
            items=data.get("items"),
            vehicle_no=data.get("vehicle_no"),
            driver_name=data.get("driver_name"),
            tracking_ref=data.get("tracking_ref"),
            notes=data.get("notes"),
        )
        db.session.commit()
        return jsonify({"invoice": inv.to_dict()})
    except ValueError as e:
        db.session.rollback()
        return jsonify({"error": str(e)}), 400


@sales_bp.post("/invoices/<int:iid>/deliver")
@role_required("owner", "admin", "production_supervisor")
def mark_delivered(iid):
    user = get_current_user()
    data = request.get_json(silent=True) or {}
    try:
        inv = mark_invoice_delivered(iid, user, notes=data.get("notes"))
        db.session.commit()
        return jsonify({"invoice": inv.to_dict()})
    except ValueError as e:
        db.session.rollback()
        return jsonify({"error": str(e)}), 400


@sales_bp.post("/invoices/<int:iid>/cancel")
@role_required("owner", "admin")
def cancel_invoice(iid):
    user = get_current_user()
    data = request.get_json(silent=True) or {}
    try:
        cn = cancel_invoice_with_credit_note(
            invoice_id=iid,
            reason=data.get("reason", "Cancelled by Admin"),
            restock_goods=bool(data.get("restock_goods", True)),
            user=user,
        )
        db.session.commit()
        inv = db.session.get(Invoice, iid)
        return jsonify({"credit_note": cn.to_dict(), "invoice": inv.to_dict()})
    except ValueError as e:
        db.session.rollback()
        return jsonify({"error": str(e)}), 400


@sales_bp.get("/invoices/<int:iid>/pdf")
@role_required()
def download_invoice_pdf(iid):
    user = get_current_user()
    inv = db.session.get(Invoice, iid)
    if not inv:
        return jsonify({"error": "Invoice not found"}), 404
    if user.role == "salesman" and inv.order and inv.order.salesman_id != user.id:
        return jsonify({"error": "Access denied"}), 403
    pdf_bytes = generate_invoice_pdf(inv)
    safe_name = inv.invoice_number.replace("/", "_")
    return Response(
        pdf_bytes,
        mimetype="application/pdf",
        headers={"Content-Disposition": f"attachment; filename=Invoice_{safe_name}.pdf"},
    )


@sales_bp.get("/payments")
@role_required("owner", "admin", "auditor", "salesman")
def list_payments():
    user = get_current_user()
    q = Payment.query
    if user.role == "salesman":
        q = q.join(Invoice, Payment.invoice_id == Invoice.id).join(SalesOrder, Invoice.order_id == SalesOrder.id).filter(SalesOrder.salesman_id == user.id)
    payments = q.order_by(Payment.id.desc()).all()
    return jsonify({"payments": [p.to_dict() for p in payments]})


@sales_bp.post("/payments")
@role_required("owner", "admin")
def create_payment():
    user = get_current_user()
    data = request.get_json(silent=True) or {}
    if not data.get("invoice_id") or data.get("amount") is None:
        return jsonify({"error": "invoice_id and amount are required"}), 400
    try:
        p_date = date.fromisoformat(data["payment_date"]) if data.get("payment_date") else date.today()
        pay = record_payment(
            invoice_id=int(data["invoice_id"]),
            amount=data["amount"],
            mode=data.get("mode", "UPI"),
            reference_no=data.get("reference_no"),
            payment_date=p_date,
            notes=data.get("notes"),
            user=user,
        )
        db.session.commit()
        inv = db.session.get(Invoice, int(data["invoice_id"]))
        return jsonify({"payment": pay.to_dict(), "invoice": inv.to_dict()}), 201
    except ValueError as e:
        db.session.rollback()
        return jsonify({"error": str(e)}), 400
