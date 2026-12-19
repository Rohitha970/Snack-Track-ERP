"""Provision the dedicated least-privilege PostgreSQL application role."""

import argparse
import os

import psycopg2
from psycopg2 import sql
from sqlalchemy.engine import make_url


APP_ROLE = "snacktrack_app"


def validate_app_password(app_password: str, admin_password: str = "") -> None:
    if len(app_password) < 32 or "replace-with" in app_password.lower():
        raise RuntimeError("APP_DB_PASSWORD must be a private value of at least 32 characters")
    if admin_password and app_password == admin_password:
        raise RuntimeError("APP_DB_PASSWORD must differ from the PostgreSQL administrative password")


def provision_application_role(admin_url: str, admin_password: str, app_password: str) -> None:
    validate_app_password(app_password, admin_password)

    url = make_url(admin_url)
    if url.drivername not in ("postgresql", "postgresql+psycopg2"):
        raise RuntimeError("DATABASE_ADMIN_URL must point to PostgreSQL")

    connect_args = {
        "host": url.host,
        "port": url.port or 5432,
        "dbname": url.database,
        "user": url.username,
        "password": admin_password,
    }
    connect_args.update(url.query)

    with psycopg2.connect(**connect_args) as connection:
        with connection.cursor() as cursor:
            cursor.execute("SELECT pg_advisory_lock(hashtext('snacktrack-app-role-provision'))")
            cursor.execute(
                "SELECT rolsuper, rolcreatedb, rolcreaterole, rolreplication, "
                "rolbypassrls FROM pg_roles WHERE rolname = %s",
                (APP_ROLE,),
            )
            role_flags = cursor.fetchone()
            if role_flags is None:
                cursor.execute(
                    sql.SQL(
                        "CREATE ROLE {} LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE "
                        "NOINHERIT NOREPLICATION NOBYPASSRLS PASSWORD {}"
                    ).format(sql.Identifier(APP_ROLE), sql.Literal(app_password))
                )
            elif any(role_flags):
                raise RuntimeError(
                    f"Existing {APP_ROLE} role has elevated PostgreSQL privileges; "
                    "review it manually instead of changing its grants automatically"
                )

            cursor.execute(
                "SELECT EXISTS (SELECT 1 FROM pg_auth_members "
                "WHERE member = %s::regrole OR roleid = %s::regrole)",
                (APP_ROLE, APP_ROLE),
            )
            if cursor.fetchone()[0]:
                raise RuntimeError(
                    f"Existing {APP_ROLE} role has role memberships; remove or review them manually"
                )

            cursor.execute(
                "SELECT EXISTS (SELECT 1 FROM pg_database d "
                "JOIN pg_roles r ON r.oid = d.datdba WHERE r.rolname = %s) "
                "OR EXISTS (SELECT 1 FROM pg_class c "
                "JOIN pg_roles r ON r.oid = c.relowner "
                "JOIN pg_namespace n ON n.oid = c.relnamespace "
                "WHERE r.rolname = %s AND n.nspname NOT IN ('pg_catalog', 'information_schema'))",
                (APP_ROLE, APP_ROLE),
            )
            if cursor.fetchone()[0]:
                raise RuntimeError(
                    f"Existing {APP_ROLE} role owns database objects; review ownership manually"
                )

            cursor.execute(
                sql.SQL(
                    "ALTER ROLE {} WITH LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE "
                    "NOINHERIT NOREPLICATION NOBYPASSRLS PASSWORD {}"
                ).format(sql.Identifier(APP_ROLE), sql.Literal(app_password))
            )
            cursor.execute(
                sql.SQL("GRANT CONNECT ON DATABASE {} TO {}").format(
                    sql.Identifier(url.database), sql.Identifier(APP_ROLE)
                )
            )
            cursor.execute(
                sql.SQL("REVOKE CREATE ON DATABASE {} FROM {}").format(
                    sql.Identifier(url.database), sql.Identifier(APP_ROLE)
                )
            )
            cursor.execute(
                sql.SQL("GRANT USAGE ON SCHEMA public TO {}").format(sql.Identifier(APP_ROLE))
            )
            cursor.execute(
                sql.SQL("REVOKE CREATE ON SCHEMA public FROM {}").format(sql.Identifier(APP_ROLE))
            )
            cursor.execute(
                "SELECT has_database_privilege(CAST(%s AS name), current_database(), 'CREATE') "
                "OR has_schema_privilege(CAST(%s AS name), 'public', 'CREATE')",
                (APP_ROLE, APP_ROLE),
            )
            if cursor.fetchone()[0]:
                raise RuntimeError(
                    f"{APP_ROLE} still receives DDL privileges from another grant; "
                    "review database and public-schema grants manually"
                )
            cursor.execute(
                sql.SQL("GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO {}")
                .format(sql.Identifier(APP_ROLE))
            )
            cursor.execute(
                sql.SQL("GRANT USAGE, SELECT, UPDATE ON ALL SEQUENCES IN SCHEMA public TO {}")
                .format(sql.Identifier(APP_ROLE))
            )
            cursor.execute(
                sql.SQL("REVOKE TRUNCATE, REFERENCES, TRIGGER ON ALL TABLES IN SCHEMA public FROM {}")
                .format(sql.Identifier(APP_ROLE))
            )
            cursor.execute(
                sql.SQL(
                    "ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT "
                    "SELECT, INSERT, UPDATE, DELETE ON TABLES TO {}"
                ).format(sql.Identifier(APP_ROLE))
            )
            cursor.execute(
                sql.SQL(
                    "ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT "
                    "USAGE, SELECT, UPDATE ON SEQUENCES TO {}"
                ).format(sql.Identifier(APP_ROLE))
            )
            # Keep append-only records writable for inserts, never edits or deletion.
            cursor.execute(
                "SELECT c.relname FROM pg_class c "
                "WHERE c.relnamespace = 'public'::regnamespace "
                "AND c.relkind IN ('r', 'p') AND c.relname = ANY(%s)",
                (["audit_logs", "stock_ledger"],),
            )
            for (table_name,) in cursor.fetchall():
                cursor.execute(
                    sql.SQL("REVOKE UPDATE, DELETE, TRUNCATE ON TABLE {}.{} FROM {}")
                    .format(sql.Identifier("public"), sql.Identifier(table_name), sql.Identifier(APP_ROLE))
                )


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--validate-only", action="store_true", help="validate the app password without connecting")
    args = parser.parse_args()
    app_password = os.getenv("APP_DB_PASSWORD", "")
    admin_password = os.getenv("DATABASE_ADMIN_PASSWORD", "")
    validate_app_password(app_password, admin_password)
    if args.validate_only:
        print("Application database password configuration is valid.")
        return 0

    admin_url = os.getenv("DATABASE_ADMIN_URL", "")
    if not admin_url or not admin_password:
        raise RuntimeError("DATABASE_ADMIN_URL and DATABASE_ADMIN_PASSWORD are required")
    provision_application_role(admin_url, admin_password, app_password)
    print(f"PostgreSQL role {APP_ROLE} provisioned with application-only privileges.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
