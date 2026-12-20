import os
from datetime import timedelta
from dotenv import load_dotenv

load_dotenv()


class Config:
    FLASK_ENV = os.getenv("FLASK_ENV", "development")
    SECRET_KEY = os.getenv("SECRET_KEY", "snacktrack-dev-secret-key-2026-nit-trichy")
    JWT_SECRET_KEY = os.getenv("JWT_SECRET_KEY", "snacktrack-jwt-secret-key-2026-nit-trichy-prod")
    JWT_ACCESS_TOKEN_EXPIRES = timedelta(hours=int(os.getenv("JWT_ACCESS_TOKEN_HOURS", "8" if os.getenv("FLASK_ENV") == "production" else "24")))
    SQLALCHEMY_DATABASE_URI = os.getenv(
        "DATABASE_URL", "sqlite:///snacktrack.db"
    )
    PGPASSWORD = os.getenv("PGPASSWORD", "")
    SQLALCHEMY_TRACK_MODIFICATIONS = False
    SQLALCHEMY_ENGINE_OPTIONS = {
        "pool_pre_ping": True,
    }
    CORS_ORIGINS = [origin.strip() for origin in os.getenv("CORS_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173").split(",") if origin.strip()]
    JSON_SORT_KEYS = False
    DEMO_ENABLED = os.getenv("DEMO_ENABLED", "true").lower() == "true"
    MAX_CONTENT_LENGTH = int(os.getenv("MAX_CONTENT_LENGTH", str(2 * 1024 * 1024)))
    BOOTSTRAP_OWNER_EMAIL = os.getenv("BOOTSTRAP_OWNER_EMAIL", "").strip().lower()
    BOOTSTRAP_OWNER_NAME = os.getenv("BOOTSTRAP_OWNER_NAME", "").strip()
    BOOTSTRAP_OWNER_PASSWORD = os.getenv("BOOTSTRAP_OWNER_PASSWORD", "")
    FACTORY_NAME = os.getenv("FACTORY_NAME", "").strip()
    FACTORY_GSTIN = os.getenv("FACTORY_GSTIN", "").strip()
    FACTORY_STATE = os.getenv("FACTORY_STATE", "").strip()
    FACTORY_STATE_CODE = os.getenv("FACTORY_STATE_CODE", "").strip()
    FACTORY_ADDRESS = os.getenv("FACTORY_ADDRESS", "").strip()
    FACTORY_PHONE = os.getenv("FACTORY_PHONE", "").strip()
    FACTORY_EMAIL = os.getenv("FACTORY_EMAIL", "").strip()
