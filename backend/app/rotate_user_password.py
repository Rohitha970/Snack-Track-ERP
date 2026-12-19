"""Rotate one user's password and invalidate all of that user's existing JWTs."""

import argparse
from getpass import getpass

from . import create_app
from .extensions import bcrypt, db
from .models import User
from .utils import log_audit


def rotate_password(user: User, password: str) -> None:
    """Rotate a user's password, audit the change, and invalidate their JWTs."""
    if len(password) < 16 or "replace-with" in password.lower():
        raise ValueError("password must be private and at least 16 characters")
    previous_version = int(user.auth_version or 0)
    user.password_hash = bcrypt.generate_password_hash(password).decode("utf-8")
    user.auth_version = previous_version + 1
    log_audit(
        "USER", user.id, "PASSWORD_ROTATE", user,
        before_data={"auth_version": previous_version},
        after_data={"auth_version": user.auth_version},
        reason="Operator-initiated password rotation",
    )
    db.session.commit()


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("email", help="Account email to rotate")
    args = parser.parse_args()
    password = getpass("New password (minimum 16 characters): ")
    confirmation = getpass("Confirm new password: ")
    if password != confirmation:
        parser.error("passwords do not match")
    if len(password) < 16 or "replace-with" in password.lower():
        parser.error("password must be private and at least 16 characters")

    app = create_app()
    with app.app_context():
        user = User.query.filter(db.func.lower(User.email) == args.email.strip().lower()).first()
        if not user:
            parser.error("account not found")
        rotate_password(user, password)
    print(f"Password rotated for {args.email}; previous access tokens have been invalidated.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
