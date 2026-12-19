from pathlib import Path
import re
import unittest


COMPOSE = Path(__file__).resolve().parents[2] / "docker-compose.yml"


def service_block(compose_text: str, service_name: str) -> str:
    marker = f"  {service_name}:\n"
    start = compose_text.index(marker)
    rest = compose_text[start + len(marker):]
    next_service = re.search(r"\n  [A-Za-z][A-Za-z0-9_-]*:\n|\nvolumes:\n", rest)
    return rest[:next_service.start()] if next_service else rest


class ComposeDatabaseSecurityTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.compose_text = COMPOSE.read_text(encoding="utf-8")

    def test_migration_job_uses_admin_credentials_and_application_role(self):
        migrate = service_block(self.compose_text, "migrate")
        self.assertIn("DATABASE_ADMIN_PASSWORD:", migrate)
        self.assertIn("DATABASE_URL: postgresql://postgres@", migrate)
        self.assertIn("app.provision_database_role", migrate)
        self.assertIn("app.seed", migrate)

        backend = service_block(self.compose_text, "backend")
        self.assertIn("DATABASE_URL: postgresql://snacktrack_app@", backend)
        self.assertIn("APP_DB_PASSWORD:", backend)
        self.assertNotIn("DATABASE_ADMIN_PASSWORD", backend)
        self.assertNotIn("postgresql://postgres@", backend)

    def test_backup_service_keeps_admin_access_separate_from_backend(self):
        backup = service_block(self.compose_text, "backup")
        self.assertIn("PGUSER: postgres", backup)
        self.assertIn("pg_dump", backup)
        self.assertIn("pg_restore --list", backup)
        self.assertIn("TABLE public users", backup)
        self.assertIn("migrate:", backup)
        self.assertIn("condition: service_completed_successfully", backup)


if __name__ == "__main__":
    unittest.main()
