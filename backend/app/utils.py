from functools import wraps
from decimal import Decimal, ROUND_HALF_UP
from flask import request, jsonify
from flask_jwt_extended import verify_jwt_in_request, get_jwt, get_jwt_identity
from .extensions import db
from .models import User, AuditLog

VALID_ROLES = ("owner", "admin", "salesman", "production_supervisor", "auditor")


def D(value) -> Decimal:
    """Safely convert numeric or string values to Decimal without float drift."""
    if value is None:
        return Decimal("0")
    if isinstance(value, Decimal):
        return value
    return Decimal(str(value).strip())


def q_money(value) -> Decimal:
    return D(value).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)


def q_rate(value) -> Decimal:
    return D(value).quantize(Decimal("0.0001"), rounding=ROUND_HALF_UP)


def q_qty(value) -> Decimal:
    return D(value).quantize(Decimal("0.0001"), rounding=ROUND_HALF_UP)


def to_float(value, decimals=2):
    if value is None:
        return None
    d = D(value)
    if decimals == 2:
        return float(q_money(d))
    if decimals == 4:
        return float(q_qty(d))
    return float(d)


UNIT_CONVERSIONS = {
    ("g", "kg"): Decimal("0.001"),
    ("gram", "kg"): Decimal("0.001"),
    ("grams", "kg"): Decimal("0.001"),
    ("kg", "kg"): Decimal("1"),
    ("kg", "g"): Decimal("1000"),
    ("ml", "litre"): Decimal("0.001"),
    ("litre", "litre"): Decimal("1"),
    ("litres", "litre"): Decimal("1"),
    ("l", "litre"): Decimal("1"),
    ("litre", "ml"): Decimal("1000"),
    ("piece", "piece"): Decimal("1"),
    ("pieces", "piece"): Decimal("1"),
    ("pcs", "piece"): Decimal("1"),
    ("packet", "packet"): Decimal("1"),
    ("packets", "packet"): Decimal("1"),
    ("pkt", "packet"): Decimal("1"),
}


def convert_unit(qty, from_unit: str, to_unit: str, item_conversions: dict | None = None) -> Decimal:
    q = D(qty)
    src = (from_unit or "").strip().lower()
    dst = (to_unit or "").strip().lower()
    if src == dst or not src or not dst:
        return q_qty(q)
    if item_conversions:
        # Check custom per-item conversion map, e.g. {"carton": 20, "box": 20}
        if src in item_conversions and dst in ("packet", "packets", "piece", "pieces"):
            return q_qty(q * D(item_conversions[src]))
        if dst in item_conversions and src in ("packet", "packets", "piece", "pieces"):
            return q_qty(q / D(item_conversions[dst]))
    factor = UNIT_CONVERSIONS.get((src, dst))
    if factor is None:
        raise ValueError(f"Unsupported unit conversion from '{from_unit}' to '{to_unit}'")
    return q_qty(q * factor)


def get_current_user() -> User | None:
    identity = get_jwt_identity()
    if identity is None:
        return None
    user = db.session.get(User, int(identity))
    if user and int(get_jwt().get("auth_version", 0)) != int(user.auth_version or 0):
        return None
    return user


def role_required(*allowed_roles):
    def decorator(fn):
        @wraps(fn)
        def wrapper(*args, **kwargs):
            verify_jwt_in_request()
            user = get_current_user()
            if (
                not user
                or user.role not in VALID_ROLES
                or not user.is_active
                or user.approval_status != "approved"
            ):
                return jsonify({"error": "User account inactive or not found"}), 401
            # Auditor is strictly read-only across the entire system
            if user.role == "auditor" and request.method not in ("GET", "HEAD", "OPTIONS"):
                return jsonify({"error": "Accountant/Auditor role is strictly read-only"}), 403
            if allowed_roles and user.role not in allowed_roles:
                return jsonify({
                    "error": f"Access denied for role '{user.role}'. Required: {', '.join(allowed_roles)}"
                }), 403
            return fn(*args, **kwargs)
        return wrapper
    return decorator


def log_audit(entity_type: str, entity_id: int | None, action: str, user: User | None,
              before_data=None, after_data=None, reason: str | None = None):
    entry = AuditLog(
        entity_type=entity_type,
        entity_id=entity_id,
        action=action,
        user_id=user.id if user else None,
        user_email=user.email if user else "system",
        user_role=user.role if user else "system",
        before_json=before_data,
        after_json=after_data,
        reason=reason,
    )
    db.session.add(entry)
    return entry


_ONES = [
    "", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine",
    "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen",
    "Seventeen", "Eighteen", "Nineteen"
]
_TENS = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"]


def _two_digits(n: int) -> str:
    if n < 20:
        return _ONES[n]
    return (_TENS[n // 10] + (" " + _ONES[n % 10] if n % 10 else "")).strip()


def _indian_words(n: int) -> str:
    if n == 0:
        return "Zero"
    parts = []
    crore = n // 10000000
    n %= 10000000
    lakh = n // 100000
    n %= 100000
    thousand = n // 1000
    n %= 1000
    hundred = n // 100
    rest = n % 100
    if crore:
        parts.append(f"{_indian_words(crore)} Crore")
    if lakh:
        parts.append(f"{_two_digits(lakh)} Lakh")
    if thousand:
        parts.append(f"{_two_digits(thousand)} Thousand")
    if hundred:
        parts.append(f"{_ONES[hundred]} Hundred")
    if rest:
        parts.append(_two_digits(rest))
    return " ".join(parts).strip()


def amount_to_words_inr(amount) -> str:
    amt = q_money(amount)
    rupees = int(amt)
    paise = int((amt - rupees) * 100)
    words = f"INR {_indian_words(rupees)}"
    if paise:
        words += f" and {_two_digits(paise)} Paise"
    return words + " Only"
