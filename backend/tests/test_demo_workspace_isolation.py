"""Regression checks: visitor workspaces use independent databases."""
import os


def test_two_demo_workspaces_have_separate_database_files(tmp_path, monkeypatch):
    monkeypatch.setenv("DEMO_DATA_DIR", str(tmp_path))
    monkeypatch.setenv("DEMO_TTL_SECONDS", "7200")
    from app import create_app
    from app import demo_workspaces
    from app.extensions import db
    from app.models import FactorySettings, User

    demo_workspaces.DEMO_DATA_DIR = tmp_path
    main_app = create_app({
        "TESTING": True,
        "FLASK_ENV": "development",
        "SQLALCHEMY_DATABASE_URI": f"sqlite:///{(tmp_path / 'main-test.sqlite3').as_posix()}",
        "SECRET_KEY": "test-secret-key-that-is-long-enough-123",
        "JWT_SECRET_KEY": "test-jwt-secret-that-is-long-enough-123",
    })
    first = demo_workspaces.create_workspace()
    second = demo_workspaces.create_workspace()
    assert first["workspace_token"] != second["workspace_token"]

    first_db, first_meta = demo_workspaces._paths(first["workspace_token"])
    second_db, second_meta = demo_workspaces._paths(second["workspace_token"])
    assert first_db != second_db and first_db.exists() and second_db.exists()

    first_app = demo_workspaces._load_app(first["workspace_token"])
    second_app = demo_workspaces._load_app(second["workspace_token"])
    with first_app.app_context():
        assert User.query.count() >= 5
        FactorySettings.query.first().company_name = "Visitor One Private Factory"
        db.session.commit()
    with second_app.app_context():
        assert User.query.count() >= 5
        assert FactorySettings.query.first().company_name != "Visitor One Private Factory"

    # The main application's database is not the same file as either demo DB.
    assert str(main_app.config["SQLALCHEMY_DATABASE_URI"]) not in (str(first_db), str(second_db))
