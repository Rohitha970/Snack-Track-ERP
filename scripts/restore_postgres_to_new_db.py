"""Restore a backup into a new, isolated PostgreSQL database without overwriting data."""

import argparse
from pathlib import Path
import re
import subprocess


ROOT = Path(__file__).resolve().parents[1]
BACKUP_DIR = (ROOT / "backups").resolve()


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("backup", help="Backup filename located in the project backups directory")
    parser.add_argument("--database", required=True, help="New database name, e.g. snacktrack_restore_20261211")
    args = parser.parse_args()

    if not re.fullmatch(r"snacktrack_restore_[a-z0-9_]+", args.database):
        parser.error("--database must start with snacktrack_restore_ to prevent restoring over production")
    backup = (BACKUP_DIR / args.backup).resolve()
    if backup.parent != BACKUP_DIR or not backup.is_file():
        parser.error("backup must be an existing file directly inside the project backups directory")

    compose_path = f"/backups/{backup.name}"
    subprocess.run(
        ["docker", "compose", "exec", "-T", "db", "createdb", "-U", "postgres", args.database],
        cwd=ROOT,
        check=True,
    )
    subprocess.run(
        [
            "docker", "compose", "exec", "-T", "db", "pg_restore",
            "--exit-on-error", "--no-owner", "--no-privileges", "-U", "postgres",
            "-d", args.database, compose_path,
        ],
        cwd=ROOT,
        check=True,
    )
    permission_sql = (
        "GRANT CONNECT ON DATABASE \"{db}\" TO snacktrack_app; "
        "REVOKE CREATE ON DATABASE \"{db}\" FROM snacktrack_app; "
        "GRANT USAGE ON SCHEMA public TO snacktrack_app; "
        "REVOKE CREATE ON SCHEMA public FROM snacktrack_app; "
        "GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO snacktrack_app; "
        "GRANT USAGE, SELECT, UPDATE ON ALL SEQUENCES IN SCHEMA public TO snacktrack_app; "
        "ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE "
        "ON TABLES TO snacktrack_app; "
        "ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT, UPDATE "
        "ON SEQUENCES TO snacktrack_app; "
        "REVOKE UPDATE, DELETE, TRUNCATE ON TABLE public.audit_logs, public.stock_ledger "
        "FROM snacktrack_app;"
    ).format(db=args.database)
    subprocess.run(
        [
            "docker", "compose", "exec", "-T", "db", "psql", "-v", "ON_ERROR_STOP=1",
            "-U", "postgres", "-d", args.database, "-c", permission_sql,
        ],
        cwd=ROOT,
        check=True,
    )
    print(f"Restore completed into new database '{args.database}'. Verify it before changing application configuration.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
