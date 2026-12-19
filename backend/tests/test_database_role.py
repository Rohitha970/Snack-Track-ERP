import unittest
from unittest.mock import patch

from app.provision_database_role import provision_application_role


class FakeCursor:
    def __init__(self, fetchone_values=(), fetchall_value=()):
        self.statements = []
        self.fetchone_values = list(fetchone_values)
        self.fetchall_value = list(fetchall_value)

    def __enter__(self):
        return self

    def __exit__(self, *_args):
        return False

    def execute(self, statement, params=None):
        self.statements.append((statement, params))

    def fetchone(self):
        return self.fetchone_values.pop(0)

    def fetchall(self):
        return self.fetchall_value


class FakeConnection:
    def __init__(self, cursor):
        self.fake_cursor = cursor

    def __enter__(self):
        return self

    def __exit__(self, *_args):
        return False

    def cursor(self):
        return self.fake_cursor


class DatabaseRoleProvisionTests(unittest.TestCase):
    def test_creates_non_superuser_role_and_grants_only_runtime_access(self):
        cursor = FakeCursor(
            fetchone_values=[None, (False,), (False,), (False,)],
            fetchall_value=[("audit_logs",), ("stock_ledger",)],
        )
        connection = FakeConnection(cursor)
        with patch("app.provision_database_role.psycopg2.connect", return_value=connection):
            provision_application_role(
                "postgresql://postgres@db:5432/snacktrack",
                "administrative-password",
                "a-private-application-password-long-enough-32",
            )

        sql_text = "\n".join(str(statement) for statement, _ in cursor.statements)
        self.assertIn("CREATE ROLE", sql_text)
        self.assertIn("NOSUPERUSER", sql_text)
        self.assertIn("NOCREATEDB", sql_text)
        self.assertIn("NOCREATEROLE", sql_text)
        self.assertIn("ALTER DEFAULT PRIVILEGES", sql_text)
        self.assertIn("REVOKE UPDATE, DELETE, TRUNCATE", sql_text)
        self.assertIn("REVOKE CREATE ON SCHEMA", sql_text)
        self.assertNotIn("OWNER TO", sql_text)

    def test_refuses_to_repurpose_elevated_existing_role(self):
        cursor = FakeCursor(fetchone_values=[(True, False, False, False, False)])
        connection = FakeConnection(cursor)
        with patch("app.provision_database_role.psycopg2.connect", return_value=connection):
            with self.assertRaisesRegex(RuntimeError, "elevated PostgreSQL privileges"):
                provision_application_role(
                    "postgresql://postgres@db:5432/snacktrack",
                    "administrative-password",
                    "a-private-application-password-long-enough-32",
                )
        self.assertFalse(any("CREATE ROLE" in str(statement) for statement, _ in cursor.statements))

    def test_refuses_existing_role_memberships_without_rewriting_them(self):
        cursor = FakeCursor(fetchone_values=[(False, False, False, False, False), (True,)])
        connection = FakeConnection(cursor)
        with patch("app.provision_database_role.psycopg2.connect", return_value=connection):
            with self.assertRaisesRegex(RuntimeError, "role memberships"):
                provision_application_role(
                    "postgresql://postgres@db:5432/snacktrack",
                    "administrative-password",
                    "a-private-application-password-long-enough-32",
                )
        self.assertFalse(any("ALTER ROLE" in str(statement) for statement, _ in cursor.statements))

    def test_refuses_existing_role_ownership_without_changing_owners(self):
        cursor = FakeCursor(fetchone_values=[(False, False, False, False, False), (False,), (True,)])
        connection = FakeConnection(cursor)
        with patch("app.provision_database_role.psycopg2.connect", return_value=connection):
            with self.assertRaisesRegex(RuntimeError, "owns database objects"):
                provision_application_role(
                    "postgresql://postgres@db:5432/snacktrack",
                    "administrative-password",
                    "a-private-application-password-long-enough-32",
                )
        self.assertFalse(any("OWNER TO" in str(statement) for statement, _ in cursor.statements))

    def test_rejects_weak_or_sample_app_password_before_connecting(self):
        with patch("app.provision_database_role.psycopg2.connect") as connect:
            with self.assertRaisesRegex(RuntimeError, "APP_DB_PASSWORD"):
                provision_application_role(
                    "postgresql://postgres@db:5432/snacktrack",
                    "administrative-password",
                    "replace-with-a-long-sample-value-that-is-long-enough",
                )
            connect.assert_not_called()

    def test_rejects_reusing_the_database_administrator_password(self):
        password = "a-private-application-password-long-enough-32"
        with patch("app.provision_database_role.psycopg2.connect") as connect:
            with self.assertRaisesRegex(RuntimeError, "must differ"):
                provision_application_role(
                    "postgresql://postgres@db:5432/snacktrack", password, password
                )
            connect.assert_not_called()


if __name__ == "__main__":
    unittest.main()
