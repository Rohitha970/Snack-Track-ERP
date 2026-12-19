import os
import unittest

from flask_jwt_extended import create_access_token
from app import create_app
from app.extensions import bcrypt, db
from app.models import User


TEST_PASSWORD = "NewSecurePass2026"


class UserManagementTests(unittest.TestCase):
    def setUp(self):
        # TEST_DATABASE_URL is reserved for an isolated test database. Never fall back
        # to DATABASE_URL or the project .env, which may point at production data.
        database_url = os.getenv("TEST_DATABASE_URL", "sqlite:///:memory:")
        self.app = create_app({
            "SQLALCHEMY_DATABASE_URI": database_url,
            "TESTING": True,
            "SECRET_KEY": "test-only-secret-value-long-enough-32",
            "JWT_SECRET_KEY": "test-only-jwt-secret-value-long-enough-32",
            "JWT_ACCESS_TOKEN_EXPIRES": False,
            "BCRYPT_LOG_ROUNDS": 4,
        })
        self.ctx = self.app.app_context()
        self.ctx.push()
        db.drop_all()
        db.create_all()
        owner = User(
            name="Existing Owner",
            email="owner@example.test",
            password_hash=bcrypt.generate_password_hash("ExistingOwnerPass2026").decode(),
            role="owner",
            is_active=True,
        )
        db.session.add(owner)
        db.session.commit()
        self.client = self.app.test_client()
        self.owner_token = self.login("owner@example.test", "ExistingOwnerPass2026").json["access_token"]

    def tearDown(self):
        db.session.remove()
        db.drop_all()
        self.ctx.pop()

    def headers(self, token=None):
        return {"Authorization": f"Bearer {token or self.owner_token}"}

    def login(self, email, password):
        return self.client.post("/api/auth/login", json={"email": email, "password": password})

    def owner_create(self, name, email, role, password=TEST_PASSWORD):
        return self.client.post(
            "/api/auth/users",
            headers=self.headers(),
            json={"name": name, "email": email, "role": role, "password": password},
        )

    def register_salesman(self, name, email):
        return self.client.post(
            "/api/auth/register",
            json={"name": name, "email": email, "password": TEST_PASSWORD},
        )

    def test_existing_owner_and_all_four_other_roles_can_authenticate(self):
        owner = self.login("OWNER@example.test", "ExistingOwnerPass2026")
        self.assertEqual(owner.status_code, 200)
        self.assertEqual(owner.json["user"]["role"], "owner")

        accounts = [
            ("Admin", "admin@example.test", "admin"),
            ("Supervisor", "supervisor@example.test", "production_supervisor"),
            ("Auditor", "auditor@example.test", "auditor"),
            ("Sales TN", "sales.tn@example.test", "salesman"),
            ("Sales KA", "sales.ka@example.test", "salesman"),
        ]
        for name, email, role in accounts:
            created = self.owner_create(name, email, role)
            self.assertEqual(created.status_code, 201, created.get_json())
            logged_in = self.login(email, TEST_PASSWORD)
            self.assertEqual(logged_in.status_code, 200, email)
            self.assertEqual(logged_in.json["user"]["role"], role)
            self.assertEqual(logged_in.json["user"]["approval_status"], "approved")
            self.assertNotIn("password_hash", logged_in.json["user"])
        self.assertEqual(User.query.filter_by(role="salesman").count(), 2)

    def test_public_registration_forces_pending_salesman_and_requires_approval(self):
        result = self.client.post(
            "/api/auth/register",
            json={"name": "New Sales", "email": "new.sales@example.test", "password": TEST_PASSWORD, "role": "owner"},
        )
        self.assertEqual(result.status_code, 201)
        user = User.query.filter_by(email="new.sales@example.test").one()
        self.assertEqual(user.role, "salesman")
        self.assertEqual(user.approval_status, "pending")
        self.assertFalse(user.is_active)
        self.assertNotEqual(user.password_hash, TEST_PASSWORD)
        self.assertEqual(self.login(user.email, TEST_PASSWORD).status_code, 403)
        pending_token = create_access_token(
            identity=str(user.id),
            additional_claims={"role": "salesman", "auth_version": user.auth_version},
        )
        self.assertEqual(self.client.get("/api/settings", headers=self.headers(pending_token)).status_code, 401)

        admin_result = self.owner_create("Admin", "admin@example.test", "admin")
        admin_token = self.login("admin@example.test", TEST_PASSWORD).json["access_token"]
        pending_list = self.client.get("/api/auth/users", headers=self.headers(admin_token))
        self.assertEqual(pending_list.status_code, 200)
        self.assertEqual([row["id"] for row in pending_list.json["users"]], [user.id])
        self.assertEqual(admin_result.status_code, 201)
        approved = self.client.post(
            f"/api/auth/users/{user.id}/approval",
            headers=self.headers(admin_token),
            json={"action": "approve"},
        )
        self.assertEqual(approved.status_code, 200)
        logged_in = self.login(user.email, TEST_PASSWORD)
        self.assertEqual(logged_in.status_code, 200)
        self.assertEqual(logged_in.json["user"]["approval_status"], "approved")

    def test_registration_rejection_and_duplicate_email_validation(self):
        created = self.register_salesman("Pending", "pending@example.test")
        self.assertEqual(created.status_code, 201)
        user = User.query.filter_by(email="pending@example.test").one()
        rejected = self.client.post(
            f"/api/auth/users/{user.id}/approval",
            headers=self.headers(),
            json={"action": "reject"},
        )
        self.assertEqual(rejected.status_code, 200)
        self.assertEqual(user.approval_status, "rejected")
        self.assertFalse(user.is_active)
        self.assertEqual(self.login(user.email, TEST_PASSWORD).status_code, 403)

        duplicate = self.register_salesman("Duplicate", "PENDING@example.test")
        self.assertEqual(duplicate.status_code, 409)
        invalid = self.client.post(
            "/api/auth/register",
            json={"name": "Invalid", "email": "not-an-email", "password": "weak"},
        )
        self.assertEqual(invalid.status_code, 400)

    def test_owner_only_management_and_owner_account_protection(self):
        admin_created = self.owner_create("Admin", "admin@example.test", "admin")
        admin_id = admin_created.json["user"]["id"]
        admin_token = self.login("admin@example.test", TEST_PASSWORD).json["access_token"]

        self.assertEqual(self.client.post("/api/auth/users", headers=self.headers(admin_token), json={}).status_code, 403)
        self.assertEqual(self.client.patch(f"/api/auth/users/{admin_id}", headers=self.headers(admin_token), json={"role": "owner"}).status_code, 403)
        owner_id = self.login("owner@example.test", "ExistingOwnerPass2026").json["user"]["id"]
        protected = self.client.patch(f"/api/auth/users/{owner_id}", headers=self.headers(), json={"name": "Changed"})
        self.assertEqual(protected.status_code, 403)
        cannot_create_owner = self.owner_create("Second Owner", "second@example.test", "owner")
        self.assertEqual(cannot_create_owner.status_code, 400)

    def test_deactivation_and_password_reset_revoke_existing_tokens(self):
        created = self.owner_create("Admin", "admin@example.test", "admin")
        user_id = created.json["user"]["id"]
        login = self.login("admin@example.test", TEST_PASSWORD)
        token = login.json["access_token"]
        disabled = self.client.patch(
            f"/api/auth/users/{user_id}", headers=self.headers(), json={"is_active": False}
        )
        self.assertEqual(disabled.status_code, 200)
        self.assertEqual(self.login("admin@example.test", TEST_PASSWORD).status_code, 403)
        self.assertEqual(self.client.get("/api/auth/me", headers=self.headers(token)).status_code, 401)

        self.client.patch(f"/api/auth/users/{user_id}", headers=self.headers(), json={"is_active": True})
        active_login = self.login("admin@example.test", TEST_PASSWORD)
        token = active_login.json["access_token"]
        reset = self.client.post(
            f"/api/auth/users/{user_id}/password",
            headers=self.headers(),
            json={"password": "AnotherSecurePass2026"},
        )
        self.assertEqual(reset.status_code, 200)
        self.assertEqual(self.client.get("/api/auth/me", headers=self.headers(token)).status_code, 401)
        self.assertEqual(self.login("admin@example.test", TEST_PASSWORD).status_code, 401)
        self.assertEqual(self.login("admin@example.test", "AnotherSecurePass2026").status_code, 200)

    def test_admin_can_only_approve_pending_salesmen_and_auditor_is_read_only(self):
        self.owner_create("Admin", "admin@example.test", "admin")
        admin_token = self.login("admin@example.test", TEST_PASSWORD).json["access_token"]
        self.owner_create("Auditor", "auditor@example.test", "auditor")
        auditor_token = self.login("auditor@example.test", TEST_PASSWORD).json["access_token"]

        self.assertEqual(self.client.post("/api/auth/users", headers=self.headers(admin_token), json={}).status_code, 403)
        self.assertEqual(self.client.post("/api/auth/register", json={"name": "Pending", "email": "pending@example.test", "password": TEST_PASSWORD}).status_code, 201)
        pending = User.query.filter_by(email="pending@example.test").one()
        self.assertEqual(self.client.post(f"/api/auth/users/{pending.id}/approval", headers=self.headers(auditor_token), json={"action": "approve"}).status_code, 403)
        self.assertEqual(self.client.post(f"/api/auth/users/{pending.id}/approval", headers=self.headers(admin_token), json={"action": "reject"}).status_code, 403)
        admin_approved = self.client.post(f"/api/auth/users/{pending.id}/approval", headers=self.headers(admin_token), json={"action": "approve"})
        self.assertEqual(admin_approved.status_code, 200)
        self.assertEqual(self.client.post("/api/settings", headers=self.headers(auditor_token), json={}).status_code, 405)
        self.assertEqual(self.client.put("/api/settings", headers=self.headers(auditor_token), json={}).status_code, 403)


if __name__ == "__main__":
    unittest.main()
