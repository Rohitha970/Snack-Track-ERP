import re

from flask import Blueprint, request, jsonify
from flask_jwt_extended import create_access_token, jwt_required
from sqlalchemy.exc import IntegrityError
from ..extensions import db, bcrypt
from ..models import User
from ..utils import VALID_ROLES, get_current_user, role_required, log_audit

auth_bp = Blueprint("auth", __name__, url_prefix="/api/auth")

_EMAIL_RE = re.compile(r"^[^\s@]+@[^\s@]+\.[^\s@]+$")
_MANAGEABLE_ROLES = tuple(role for role in VALID_ROLES if role != "owner")


def _request_data():
    data = request.get_json(silent=True)
    return data if isinstance(data, dict) else {}


def _validated_email(value):
    if not isinstance(value, str):
        return None
    email = value.strip().lower()
    if len(email) > 150 or not _EMAIL_RE.fullmatch(email):
        return None
    return email


def _valid_password(value):
    return (
        isinstance(value, str)
        and len(value) >= 12
        and len(value.encode("utf-8")) <= 72
        and any(ch.islower() for ch in value)
        and any(ch.isupper() for ch in value)
        and any(ch.isdigit() for ch in value)
    )


def _duplicate_email(email, exclude_id=None):
    query = User.query.filter(db.func.lower(User.email) == email)
    if exclude_id is not None:
        query = query.filter(User.id != exclude_id)
    return query.first() is not None


@auth_bp.post("/login")
def login():
    data = _request_data()
    email = _validated_email(data.get("email"))
    password = data.get("password")
    if not email or not password:
        return jsonify({"error": "Email and password are required"}), 400
    if not isinstance(password, str):
        return jsonify({"error": "Email and password are required"}), 400
    if len(password.encode("utf-8")) > 72:
        return jsonify({"error": "Invalid email or password"}), 401

    user = User.query.filter(db.func.lower(User.email) == email).first()
    if not user or not bcrypt.check_password_hash(user.password_hash, password):
        return jsonify({"error": "Invalid email or password"}), 401
    if user.role not in VALID_ROLES:
        return jsonify({"error": "Account role is not configured."}), 403
    if user.approval_status == "pending":
        return jsonify({"error": "Your registration is pending approval."}), 403
    if user.approval_status == "rejected":
        return jsonify({"error": "Your registration was not approved. Contact SnackTrack support."}), 403
    if not user.is_active:
        return jsonify({"error": "Account is deactivated"}), 403

    token = create_access_token(
        identity=str(user.id),
        additional_claims={"role": user.role, "auth_version": user.auth_version, **({"demo_workspace": request.environ["snacktrack.demo_workspace"]} if request.environ.get("snacktrack.demo_workspace") else {})},
    )
    return jsonify({"access_token": token, "user": user.to_dict()})


@auth_bp.get("/me")
@jwt_required()
def me():
    user = get_current_user()
    if not user or user.role not in VALID_ROLES or not user.is_active or user.approval_status != "approved":
        return jsonify({"error": "User account inactive or not found"}), 401
    return jsonify({"user": user.to_dict()})


@auth_bp.get("/users")
@role_required("owner", "admin")
def list_users():
    query = User.query
    if get_current_user().role == "admin":
        query = query.filter(User.role == "salesman", User.approval_status == "pending")
    users = query.order_by(User.id.asc()).all()
    return jsonify({"users": [u.to_dict() for u in users]})


@auth_bp.post("/register")
def register_salesman():
    data = _request_data()
    name_value = data.get("name")
    name = name_value.strip() if isinstance(name_value, str) else ""
    email = _validated_email(data.get("email"))
    password = data.get("password")
    if not name or len(name) > 120:
        return jsonify({"error": "Enter your full name (up to 120 characters)."}), 400
    if not email:
        return jsonify({"error": "Enter a valid email address."}), 400
    if not _valid_password(password):
        return jsonify({"error": "Password must be 12 to 72 UTF-8 bytes and include uppercase, lowercase, and a number."}), 400
    if _duplicate_email(email):
        return jsonify({"error": "An account with this email already exists."}), 409

    user = User(
        name=name,
        email=email,
        password_hash=bcrypt.generate_password_hash(password).decode("utf-8"),
        role="salesman",
        is_active=False,
        approval_status="pending",
    )
    try:
        db.session.add(user)
        db.session.flush()
        log_audit("user", user.id, "SALESMAN_REGISTERED_PENDING", user)
        db.session.commit()
    except IntegrityError:
        db.session.rollback()
        return jsonify({"error": "An account with this email already exists."}), 409
    return jsonify({"message": "Registration received. You can sign in after Owner or Admin approval.", "status": "pending"}), 201


@auth_bp.post("/users")
@role_required("owner")
def create_user():
    data = _request_data()
    name_value = data.get("name")
    name = name_value.strip() if isinstance(name_value, str) else ""
    email = _validated_email(data.get("email"))
    role = data.get("role")
    password = data.get("password")
    if not name or len(name) > 120:
        return jsonify({"error": "Enter a name of up to 120 characters."}), 400
    if not email:
        return jsonify({"error": "Enter a valid email address."}), 400
    if role not in _MANAGEABLE_ROLES:
        return jsonify({"error": "Select one of the four non-owner roles."}), 400
    if not _valid_password(password):
        return jsonify({"error": "Password must be 12 to 72 UTF-8 bytes and include uppercase, lowercase, and a number."}), 400
    if _duplicate_email(email):
        return jsonify({"error": "An account with this email already exists."}), 409

    phone = data.get("phone")
    territory = data.get("territory")
    if (phone is not None and not isinstance(phone, str)) or (territory is not None and not isinstance(territory, str)):
        return jsonify({"error": "Phone and territory must be text."}), 400
    phone = (phone or "").strip()
    territory = (territory or "").strip()
    if len(phone) > 30 or len(territory) > 100:
        return jsonify({"error": "Phone or territory is too long."}), 400

    user = User(
        name=name,
        email=email,
        role=role,
        phone=phone or None,
        territory=territory or None,
        password_hash=bcrypt.generate_password_hash(password).decode("utf-8"),
        is_active=True,
        approval_status="approved",
    )
    try:
        db.session.add(user)
        db.session.flush()
        log_audit("user", user.id, "USER_CREATED", get_current_user(), after_data=user.to_dict())
        db.session.commit()
    except IntegrityError:
        db.session.rollback()
        return jsonify({"error": "An account with this email already exists."}), 409
    return jsonify({"user": user.to_dict()}), 201


@auth_bp.patch("/users/<int:user_id>")
@role_required("owner")
def update_user(user_id):
    user = db.session.get(User, user_id)
    if not user:
        return jsonify({"error": "User not found"}), 404
    if user.role == "owner":
        return jsonify({"error": "Owner accounts cannot be modified here."}), 403

    data = _request_data()
    before = user.to_dict()
    auth_change = False
    if "name" in data:
        name_value = data.get("name")
        name = name_value.strip() if isinstance(name_value, str) else ""
        if not name or len(name) > 120:
            return jsonify({"error": "Enter a name of up to 120 characters."}), 400
        user.name = name
    if "email" in data:
        email = _validated_email(data.get("email"))
        if not email:
            return jsonify({"error": "Enter a valid email address."}), 400
        if _duplicate_email(email, exclude_id=user.id):
            return jsonify({"error": "An account with this email already exists."}), 409
        auth_change = auth_change or email != user.email
        user.email = email
    for field in ("phone", "territory"):
        if field in data:
            raw_value = data.get(field)
            if raw_value is not None and not isinstance(raw_value, str):
                return jsonify({"error": f"{field} must be text."}), 400
            value = (raw_value or "").strip()
            if len(value) > (30 if field == "phone" else 100):
                return jsonify({"error": f"{field} is too long."}), 400
            setattr(user, field, value or None)
    if "role" in data:
        if data["role"] not in _MANAGEABLE_ROLES:
            return jsonify({"error": "Owner role assignment is not allowed."}), 400
        if user.approval_status != "approved":
            return jsonify({"error": "Approve the pending registration before changing its role."}), 400
        auth_change = auth_change or user.role != data["role"]
        user.role = data["role"]
    if "is_active" in data:
        if not isinstance(data["is_active"], bool):
            return jsonify({"error": "is_active must be a boolean."}), 400
        if data["is_active"] and user.approval_status != "approved":
            return jsonify({"error": "Only approved accounts can be activated."}), 400
        auth_change = auth_change or user.is_active != data["is_active"]
        user.is_active = data["is_active"]
    if auth_change:
        user.auth_version += 1

    try:
        log_audit("user", user.id, "USER_UPDATED", get_current_user(), before_data=before, after_data=user.to_dict())
        db.session.commit()
    except IntegrityError:
        db.session.rollback()
        return jsonify({"error": "An account with this email already exists."}), 409
    return jsonify({"user": user.to_dict()})


@auth_bp.post("/users/<int:user_id>/password")
@role_required("owner")
def reset_user_password(user_id):
    user = db.session.get(User, user_id)
    if not user:
        return jsonify({"error": "User not found"}), 404
    if user.role == "owner":
        return jsonify({"error": "Owner credentials cannot be reset here."}), 403
    password = _request_data().get("password")
    if not _valid_password(password):
        return jsonify({"error": "Password must be 12–72 UTF-8 bytes and include uppercase, lowercase, and a number."}), 400
    user.password_hash = bcrypt.generate_password_hash(password).decode("utf-8")
    user.auth_version += 1
    log_audit("user", user.id, "USER_PASSWORD_RESET", get_current_user())
    db.session.commit()
    return jsonify({"message": "Password reset. The user must sign in with the new password."})


@auth_bp.post("/users/<int:user_id>/approval")
@role_required("owner", "admin")
def set_salesman_approval(user_id):
    user = db.session.get(User, user_id)
    if not user:
        return jsonify({"error": "User not found"}), 404
    if user.role != "salesman":
        return jsonify({"error": "Only Salesman registrations can be approved or rejected here."}), 400
    action = _request_data().get("action")
    if action not in ("approve", "reject"):
        return jsonify({"error": "Action must be approve or reject."}), 400
    actor = get_current_user()
    if action == "reject" and actor.role != "owner":
        return jsonify({"error": "Only the Owner can reject a registration."}), 403
    if user.approval_status not in (("pending", "rejected") if actor.role == "owner" else ("pending",)):
        return jsonify({"error": "This registration is not awaiting approval."}), 409

    before = user.to_dict()
    user.approval_status = "approved" if action == "approve" else "rejected"
    user.is_active = action == "approve"
    user.auth_version += 1
    audit_action = "SALESMAN_APPROVED" if action == "approve" else "SALESMAN_REJECTED"
    log_audit("user", user.id, audit_action, actor, before_data=before, after_data=user.to_dict())
    db.session.commit()
    return jsonify({"user": user.to_dict()})
