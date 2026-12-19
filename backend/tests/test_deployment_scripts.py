import importlib.util
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch


PROJECT_ROOT = Path(__file__).resolve().parents[2]


def load_script(name):
    path = PROJECT_ROOT / "scripts" / f"{name}.py"
    spec = importlib.util.spec_from_file_location(name, path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


backup = load_script("backup_postgres")
restore = load_script("restore_postgres_to_new_db")


class DeploymentScriptSafetyTests(unittest.TestCase):
    def test_manual_backup_dumps_to_temp_then_publishes_atomically(self):
        with tempfile.TemporaryDirectory() as temp_dir:
            with patch.object(backup, "BACKUP_DIR", Path(temp_dir)), patch.object(backup.subprocess, "run") as run:
                run.return_value.stdout = "218; 1259 16393 TABLE public users postgres"
                self.assertEqual(backup.main(), 0)
                calls = [call.args[0] for call in run.call_args_list]
                self.assertEqual(len(calls), 3)
                dump_call, validation_call, publish_call = calls
                self.assertIn("pg_dump", dump_call)
                temp_path = dump_call[-1]
                self.assertIn("pg_restore", validation_call)
                self.assertIn("--list", validation_call)
                self.assertIn(temp_path, validation_call)
                final_path = publish_call[-1]
                self.assertTrue(temp_path.startswith("/backups/.snacktrack-"))
                self.assertTrue(temp_path.endswith(".dump.tmp"))
                self.assertTrue(final_path.startswith("/backups/snacktrack-"))
                self.assertTrue(final_path.endswith(".dump"))

    def test_manual_backup_refuses_archive_without_application_schema(self):
        with tempfile.TemporaryDirectory() as temp_dir:
            with patch.object(backup, "BACKUP_DIR", Path(temp_dir)), patch.object(backup.subprocess, "run") as run:
                run.return_value.stdout = ""
                with self.assertRaisesRegex(RuntimeError, "missing the public.users table"):
                    backup.main()
                calls = [call.args[0] for call in run.call_args_list]
                self.assertEqual(len(calls), 3)
                self.assertIn("pg_dump", calls[0])
                self.assertIn("pg_restore", calls[1])
                self.assertIn("rm", calls[2])

    def test_restore_refuses_live_database_name_before_running_docker(self):
        with tempfile.TemporaryDirectory() as temp_dir:
            backup_file = Path(temp_dir) / "valid.dump"
            backup_file.touch()
            with patch.object(restore, "BACKUP_DIR", Path(temp_dir)), \
                 patch.object(restore.subprocess, "run") as run, \
                 patch.object(sys, "argv", ["restore", "valid.dump", "--database", "snacktrack"]):
                with self.assertRaises(SystemExit):
                    restore.main()
                run.assert_not_called()

    def test_restore_rejects_backup_path_escape_before_running_docker(self):
        with tempfile.TemporaryDirectory() as temp_dir:
            outside = Path(temp_dir).parent / "outside.dump"
            with patch.object(restore, "BACKUP_DIR", Path(temp_dir)), \
                 patch.object(restore.subprocess, "run") as run, \
                 patch.object(sys, "argv", ["restore", "..\\outside.dump", "--database", "snacktrack_restore_test"]):
                with self.assertRaises(SystemExit):
                    restore.main()
                run.assert_not_called()

    def test_restore_creates_only_a_separately_named_database(self):
        with tempfile.TemporaryDirectory() as temp_dir:
            backup_file = Path(temp_dir) / "verified.dump"
            backup_file.touch()
            with patch.object(restore, "BACKUP_DIR", Path(temp_dir)), \
                 patch.object(restore.subprocess, "run") as run, \
                 patch.object(sys, "argv", ["restore", "verified.dump", "--database", "snacktrack_restore_review"]):
                self.assertEqual(restore.main(), 0)
                calls = [call.args[0] for call in run.call_args_list]
                self.assertEqual(len(calls), 3)
                self.assertIn("createdb", calls[0])
                self.assertIn("snacktrack_restore_review", calls[0])
                self.assertIn("pg_restore", calls[1])
                self.assertIn("--exit-on-error", calls[1])
                self.assertIn("snacktrack_restore_review", calls[1])
                self.assertEqual(calls[1][-1], "/backups/verified.dump")
                self.assertIn("psql", calls[2])
                self.assertIn("snacktrack_app", calls[2][-1])
                self.assertIn("REVOKE UPDATE, DELETE, TRUNCATE", calls[2][-1])


if __name__ == "__main__":
    unittest.main()
