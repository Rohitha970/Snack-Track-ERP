from datetime import date
import hashlib
from flask import Blueprint, request, jsonify, Response
from sqlalchemy import func
from ..extensions import db
from ..models import (
    AuditLog,
    InventoryItem,
    Invoice,
    Payment,
    Product,
    ProductionRun,
    Purchase,
    PurchaseOrder,
    SalesOrder,
    StockLedger,
    SupplierPayment,
    VarianceAlert,
)
from ..utils import get_current_user, role_required
from ..services.production_service import get_production_plan_suggestions
from ..services.report_service import (
    build_financial_report,
    build_gst_summary,
    build_production_report,
    build_purchase_register,
    build_receivables_report,
    build_sales_register,
    build_stock_report,
    export_report_csv,
    export_report_pdf,
    export_report_xlsx,
    export_tally_xml,
)

reports_bp = Blueprint("reports", __name__, url_prefix="/api")


@reports_bp.get("/sync/state")
@role_required()
def sync_state():
    """Lightweight revision fingerprint so dashboards auto-refresh on changes."""
    parts = [
        db.session.query(func.count(AuditLog.id), func.max(AuditLog.id)).first(),
        db.session.query(func.count(SalesOrder.id), func.max(SalesOrder.id)).first(),
        db.session.query(func.count(Invoice.id), func.max(Invoice.id)).first(),
        db.session.query(func.count(ProductionRun.id), func.max(ProductionRun.id)).first(),
        db.session.query(func.count(StockLedger.id), func.max(StockLedger.id)).first(),
        db.session.query(func.count(PurchaseOrder.id), func.max(PurchaseOrder.id)).first(),
        db.session.query(func.count(SupplierPayment.id), func.max(SupplierPayment.id)).first(),
        db.session.query(func.count(VarianceAlert.id), func.sum(db.case((VarianceAlert.is_resolved == False, 1), else_=0))).first(),
    ]
    raw = "|".join(f"{a}:{b}" for a, b in parts)
    version = hashlib.md5(raw.encode()).hexdigest()[:16]
    return jsonify({"version": version})


@reports_bp.get("/reports/dashboard-summary")
@role_required()
def dashboard_summary():
    user = get_current_user()
    today = date.today()

    orders_q = SalesOrder.query
    if user.role == "salesman":
        orders_q = orders_q.filter_by(salesman_id=user.id)
    all_orders = orders_q.all()
    todays_orders = [o for o in all_orders if o.order_date == today]

    invoices_q = Invoice.query.filter(Invoice.payment_status != "CANCELLED")
    if user.role == "salesman":
        invoices_q = invoices_q.join(SalesOrder, Invoice.order_id == SalesOrder.id).filter(SalesOrder.salesman_id == user.id)
    active_invoices = invoices_q.all()
    total_revenue = round(sum(float(i.total_amount) for i in active_invoices), 2)
    total_outstanding = round(sum(float(i.balance_due) for i in active_invoices), 2)
    total_collected = round(sum(float(i.paid_amount) for i in active_invoices), 2)

    all_purchases = Purchase.query.all() if user.role in ("owner", "admin", "auditor") else []
    total_payables = round(
        sum(float(p.balance_due if p.balance_due is not None else p.total_amount) for p in all_purchases), 2
    )
    open_po_count = PurchaseOrder.query.filter(PurchaseOrder.status.in_(["ORDERED", "PARTIAL"])).count() if user.role in ("owner", "admin", "auditor", "production_supervisor") else 0

    items = InventoryItem.query.all()
    low_stock_items = [i.to_dict() for i in items if i.reorder_level and float(i.current_qty) <= float(i.reorder_level)]

    open_alerts = VarianceAlert.query.filter_by(is_resolved=False).order_by(VarianceAlert.id.desc()).all()
    completed_runs = ProductionRun.query.filter_by(status="COMPLETED").order_by(ProductionRun.id.desc()).all()
    latest_run = completed_runs[0].to_dict() if completed_runs else None

    products = [p.to_dict() for p in Product.query.order_by(Product.id.asc()).all()]

    product_margins = []
    for p in products:
        prod_runs = [r for r in completed_runs if r.product_id == p["id"]]
        avg_cost = round(sum(float(r.cost_per_packet) for r in prod_runs) / len(prod_runs), 2) if prod_runs else round(p["weighted_avg_cost"], 2)
        margin = round(p["selling_price"] - avg_cost, 2) if avg_cost > 0 else 0.0
        product_margins.append({
            "product_id": p["id"],
            "product_name": p["name"],
            "selling_price": p["selling_price"],
            "cost_per_packet": avg_cost,
            "margin_per_packet": margin,
            "margin_pct": round((margin / p["selling_price"]) * 100, 2) if p["selling_price"] > 0 and avg_cost > 0 else 0.0,
            "available_qty": p["available_qty"],
            "free_available_qty": p["free_available_qty"],
        })

    if user.role == "salesman":
        # Sales workspaces need sellable availability, not factory cost or raw stock data.
        low_stock_items = []
        open_alerts = []
        completed_runs = []
        latest_run = None
        product_margins = []

    stock_snapshot = (
        [{key: value for key, value in product.items() if key != "weighted_avg_cost"} for product in products]
        if user.role == "salesman"
        else [i.to_dict() for i in items]
    )

    return jsonify({
        "kpis": {
            "todays_orders_count": len(todays_orders),
            "todays_orders_value": round(sum(float(o.estimated_total) for o in todays_orders), 2),
            "total_orders_count": len(all_orders),
            "pending_orders_count": sum(1 for o in all_orders if o.status in ("SUBMITTED", "APPROVED")),
            "total_revenue": total_revenue,
            "total_collected": total_collected,
            "total_outstanding": total_outstanding,
            "total_payables": total_payables,
            "open_po_count": open_po_count,
            "open_alerts_count": len(open_alerts),
            "low_stock_count": len(low_stock_items),
            "total_runs_count": ProductionRun.query.count() if user.role != "salesman" else None,
            "completed_runs_count": len(completed_runs) if user.role != "salesman" else None,
            "latest_cost_per_packet": latest_run["cost_per_packet"] if latest_run else None,
            "total_inventory_value": round(sum(float(i.current_qty) * float(i.weighted_avg_rate) for i in items), 2) if user.role != "salesman" else None,
        },
        "low_stock_items": low_stock_items,
        "open_alerts": [a.to_dict() for a in open_alerts[:10]],
        "latest_run": latest_run,
        "product_margins": product_margins,
        "plan_suggestions": get_production_plan_suggestions() if user.role != "salesman" else [],
        "stock_snapshot": stock_snapshot,
    })


@reports_bp.get("/reports/sales")
@role_required("owner", "admin", "auditor")
def report_sales():
    return jsonify(build_sales_register(request.args.get("start"), request.args.get("end")))


@reports_bp.get("/reports/gst")
@role_required("owner", "admin", "auditor")
def report_gst():
    return jsonify(build_gst_summary(request.args.get("start"), request.args.get("end")))


@reports_bp.get("/reports/purchases")
@role_required("owner", "admin", "auditor")
def report_purchases():
    return jsonify(build_purchase_register(request.args.get("start"), request.args.get("end")))


@reports_bp.get("/reports/stock")
@role_required("owner", "admin", "auditor", "production_supervisor")
def report_stock():
    return jsonify(build_stock_report(request.args.get("start"), request.args.get("end")))


@reports_bp.get("/reports/production")
@role_required("owner", "admin", "auditor", "production_supervisor")
def report_production():
    return jsonify(build_production_report(request.args.get("start"), request.args.get("end")))


@reports_bp.get("/reports/receivables")
@role_required("owner", "admin", "auditor")
def report_receivables():
    return jsonify(build_receivables_report(request.args.get("start"), request.args.get("end")))


@reports_bp.get("/reports/financial")
@role_required("owner", "admin", "auditor")
def report_financial():
    return jsonify(build_financial_report(request.args.get("start"), request.args.get("end")))


@reports_bp.get("/reports/export")
@role_required("owner", "admin", "auditor", "production_supervisor")
def export_report():
    report_type = request.args.get("type", "sales")
    fmt = request.args.get("format", "csv").lower()
    user = get_current_user()
    if user.role == "production_supervisor" and report_type not in ("stock", "production"):
        return jsonify({"error": "Access denied for this report"}), 403
    start = request.args.get("start")
    end = request.args.get("end")

    try:
        if fmt == "csv":
            csv_data = export_report_csv(report_type, start, end)
            return Response(
                csv_data,
                mimetype="text/csv",
                headers={"Content-Disposition": f"attachment; filename=snacktrack_{report_type}.csv"},
            )
        if fmt == "xlsx":
            xlsx_bytes = export_report_xlsx(report_type, start, end)
            return Response(
                xlsx_bytes,
                mimetype="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                headers={"Content-Disposition": f"attachment; filename=snacktrack_{report_type}.xlsx"},
            )
        if fmt == "pdf":
            pdf_bytes = export_report_pdf(report_type, start, end)
            return Response(
                pdf_bytes,
                mimetype="application/pdf",
                headers={"Content-Disposition": f"attachment; filename=snacktrack_{report_type}.pdf"},
            )
        return jsonify({"error": f"Unsupported format '{fmt}'"}), 400
    except ValueError as e:
        return jsonify({"error": str(e)}), 400


@reports_bp.get("/reports/tally-xml")
@role_required("owner", "admin", "auditor")
def tally_xml():
    xml_text = export_tally_xml(request.args.get("start"), request.args.get("end"))
    return Response(
        xml_text,
        mimetype="application/xml",
        headers={"Content-Disposition": "attachment; filename=snacktrack_tally_vouchers.xml"},
    )


@reports_bp.get("/reports/audit-logs")
@role_required("owner", "admin", "auditor")
def list_audit_logs():
    q = AuditLog.query
    entity_type = request.args.get("entity_type")
    action = request.args.get("action")
    user_role = request.args.get("user_role")
    search = (request.args.get("search") or "").strip().lower()
    if entity_type:
        q = q.filter(AuditLog.entity_type == entity_type)
    if action:
        q = q.filter(AuditLog.action == action)
    if user_role:
        q = q.filter(AuditLog.user_role == user_role)
    logs = q.order_by(AuditLog.id.desc()).limit(300).all()
    if search:
        logs = [
            l for l in logs
            if search in (l.user_email or "").lower()
            or search in (l.entity_type or "").lower()
            or search in (l.action or "").lower()
            or search in (l.reason or "").lower()
            or search in str(l.after_json or "").lower()
        ]
    return jsonify({"audit_logs": [l.to_dict() for l in logs]})


@reports_bp.post("/benchmark/reset")
@role_required("owner", "admin")
def reset_benchmark():
    return jsonify({"error": "Benchmark reset is disabled because it would overwrite business records."}), 410
