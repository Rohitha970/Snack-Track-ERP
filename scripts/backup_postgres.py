"""Create a timestamped custom-format backup through the Compose PostgreSQL service."""

from datetime import datetime, timezone
from pathlib import Path
import subprocess


ROOT = Path(__file__).resolve().parents[1]
BACKUP_DIR = ROOT / "backups"


def main() -> int:
    BACKUP_DIR.mkdir(parents=True, exist_ok=True)
    stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%S.%fZ")
    filename = f"snacktrack-{stamp}.dump"
    temporary_filename = f".{filename}.tmp"
    target = BACKUP_DIR / filename
    command = [
        "docker", "compose", "exec", "-T", "db", "pg_dump",
        "-U", "postgres", "-d", "snacktrack", "-Fc", "-f", f"/backups/{temporary_filename}",
    ]
    try:
        subprocess.run(command, cwd=ROOT, check=True)
        listing = subprocess.run(
            ["docker", "compose", "exec", "-T", "db", "pg_restore", "--list", f"/backups/{temporary_filename}"],
            cwd=ROOT,
            check=True,
            capture_output=True,
            text=True,
        ).stdout
        if not any(" TABLE public users " in line for line in listing.splitlines()):
            raise RuntimeError("Backup archive is missing the public.users table; refusing to publish it")
        subprocess.run(
            ["docker", "compose", "exec", "-T", "db", "mv", f"/backups/{temporary_filename}", f"/backups/{filename}"],
            cwd=ROOT,
            check=True,
        )
    except Exception:
        subprocess.run(
            ["docker", "compose", "exec", "-T", "db", "rm", "-f", f"/backups/{temporary_filename}"],
            cwd=ROOT,
            check=False,
        )
        raise
    print(f"Backup created: {target}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
