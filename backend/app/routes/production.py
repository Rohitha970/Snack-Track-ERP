from datetime import date, datetime
from flask import Blueprint, request, jsonify
from ..extensions import db
from ..models import ProductionRun, VarianceAlert
from ..utils import get_current_user, role_required, log_audit
from ..services.production_service import (
    start_production_run,
    complete_production_run,
    cancel_production_run,
    add_overheads_to_run,
    get_production_plan_suggestions,
)

production_bp = Blueprint("production", __name__, url_prefix="/api/production")


@production_bp.get("/runs")
@role_required()
def list_runs():
    runs = ProductionRun.query.order_by(ProductionRun.id.desc()).all()
    return jsonify({"runs": [r.to_dict() for r in runs]})


@production_bp.get("/runs/<int:rid>")
@role_required()
def get_run(rid):
    run = db.session.get(ProductionRun, rid)
    if not run:
        return jsonify({"error": "Production run not found"}), 404
    return jsonify({"run": run.to_dict()})


@production_bp.post("/runs")
@role_required("owner", "admin", "production_supervisor")
def create_run():
    user = get_current_user()
    data = request.get_json(silent=True) or {}
    if not data.get("product_id"):
        return jsonify({"error": "product_id is required"}), 400

    try:
        exp_date = date.fromisoformat(data["expiry_date"]) if data.get("expiry_date") else None
        run = start_production_run(
            product_id=int(data["product_id"]),
            batch_count=data.get("batch_count", 1),
            raw_issues=data.get("raw_issues") or [],
            user=user,
            bom_id=data.get("bom_id"),
            notes=data.get("notes"),
            batch_code=data.get("batch_code"),
            expiry_date=exp_date,
            actual_output_qty=data.get("actual_output_qty"),
            damaged_pouches_qty=data.get("damaged_pouches_qty", 0),
            cartons_used_qty=data.get("cartons_used_qty", 0),
            scrap_weight_kg=data.get("scrap_weight_kg", 0),
            overheads=data.get("overheads"),
        )
        db.session.commit()
        return jsonify({"run": run.to_dict()}), 201
    except ValueError as e:
        db.session.rollback()
        return jsonify({"error": str(e)}), 400


@production_bp.post("/runs/<int:rid>/complete")
@role_required("owner", "admin", "production_supervisor")
def complete_run(rid):
    user = get_current_user()
    data = request.get_json(silent=True) or {}
    if data.get("actual_output_qty") is None:
        return jsonify({"error": "actual_output_qty is required"}), 400

    try:
        run = complete_production_run(
            run_id=rid,
            actual_output_qty=data["actual_output_qty"],
            damaged_pouches_qty=data.get("damaged_pouches_qty", 0),
            cartons_used_qty=data.get("cartons_used_qty", 0),
            scrap_weight_kg=data.get("scrap_weight_kg", 0),
            notes=data.get("notes"),
            user=user,
        )
        db.session.commit()
        return jsonify({"run": run.to_dict()})
    except ValueError as e:
        db.session.rollback()
        return jsonify({"error": str(e)}), 400


@production_bp.post("/runs/<int:rid>/cancel")
@role_required("owner", "admin", "production_supervisor")
def cancel_run(rid):
    user = get_current_user()
    data = request.get_json(silent=True) or {}
    try:
        run = cancel_production_run(rid, reason=data.get("reason", "Cancelled by Supervisor"), user=user)
        db.session.commit()
        return jsonify({"run": run.to_dict()})
    except ValueError as e:
        db.session.rollback()
        return jsonify({"error": str(e)}), 400


@production_bp.post("/runs/<int:rid>/overheads")
@role_required("owner", "admin", "production_supervisor")
def add_run_overheads(rid):
    user = get_current_user()
    data = request.get_json(silent=True) or {}
    overheads = data.get("overheads")
    if not overheads:
        if data.get("amount") is not None:
            overheads = [data]
        else:
            return jsonify({"error": "overheads list or amount is required"}), 400

    try:
        run = add_overheads_to_run(rid, overheads, user=user)
        db.session.commit()
        return jsonify({"run": run.to_dict()})
    except ValueError as e:
        db.session.rollback()
        return jsonify({"error": str(e)}), 400


@production_bp.get("/alerts")
@role_required()
def list_alerts():
    only_open = request.args.get("open", "false").lower() == "true"
    q = VarianceAlert.query
    if only_open:
        q = q.filter_by(is_resolved=False)
    alerts = q.order_by(VarianceAlert.created_at.desc(), VarianceAlert.id.desc()).all()
    return jsonify({"alerts": [a.to_dict() for a in alerts]})


@production_bp.post("/alerts/<int:aid>/resolve")
@role_required("owner", "admin", "production_supervisor")
def resolve_alert(aid):
    user = get_current_user()
    alert = db.session.get(VarianceAlert, aid)
    if not alert:
        return jsonify({"error": "Alert not found"}), 404
    alert.is_resolved = True
    alert.resolved_by = user.id
    alert.resolved_at = datetime.utcnow()
    log_audit("VARIANCE_ALERT", alert.id, "RESOLVE", user, after_data={"metric": alert.metric_label})
    db.session.commit()
    return jsonify({"alert": alert.to_dict()})


@production_bp.get("/plan-suggestions")
@role_required()
def plan_suggestions():
    return jsonify({"suggestions": get_production_plan_suggestions()})
