from flask import Flask, jsonify
from .config import Config
from .extensions import db, jwt, bcrypt, cors


def create_app(config_override: dict | None = None) -> Flask:
    app = Flask(__name__)
    app.config.from_object(Config)
    if config_override:
        app.config.update(config_override)

    if app.config.get("FLASK_ENV") == "production":
        secret = app.config.get("SECRET_KEY", "")
        jwt_secret = app.config.get("JWT_SECRET_KEY", "")
        origins = app.config.get("CORS_ORIGINS", [])
        if (
            not secret or len(secret) < 32 or secret == "snacktrack-dev-secret-key-2026-nit-trichy"
            or not jwt_secret or len(jwt_secret) < 32
            or jwt_secret == "snacktrack-jwt-secret-key-2026-nit-trichy-prod"
            or "replace-with" in secret.lower() or "replace-with" in jwt_secret.lower()
            or secret == jwt_secret
        ):
            raise RuntimeError("Production SECRET_KEY and JWT_SECRET_KEY must be distinct private random values of at least 32 characters")
        if not origins or "*" in origins:
            raise RuntimeError("Production CORS_ORIGINS must list approved frontend origins")
        database_uri = app.config.get("SQLALCHEMY_DATABASE_URI", "")
        if not database_uri.startswith(("postgresql://", "postgresql+psycopg2://")):
            raise RuntimeError("Production deployments require PostgreSQL; SQLite is not supported for concurrent production use")
        database_password = app.config.get("PGPASSWORD", "")
        if database_password and "replace-with" in database_password.lower():
            raise RuntimeError("Production PGPASSWORD must not contain an example placeholder")

    db.init_app(app)
    jwt.init_app(app)
    bcrypt.init_app(app)
    cors.init_app(app, resources={r"/api/*": {"origins": app.config["CORS_ORIGINS"]}})

    from .routes.auth import auth_bp
    from .routes.masters import masters_bp
    from .routes.inventory import inventory_bp
    from .routes.production import production_bp
    from .routes.sales import sales_bp
    from .routes.reports import reports_bp
    from .routes.demo import demo_bp

    app.register_blueprint(auth_bp)
    app.register_blueprint(masters_bp)
    app.register_blueprint(inventory_bp)
    app.register_blueprint(production_bp)
    app.register_blueprint(sales_bp)
    app.register_blueprint(reports_bp)
    app.register_blueprint(demo_bp)

    @app.get("/api/health")
    def health():
        return jsonify({"status": "ok", "service": "snacktrack-api"})

    if not app.config.get("DEMO_INTERNAL_APP", False):
        from .demo_workspaces import DemoWorkspaceMiddleware
        app.wsgi_app = DemoWorkspaceMiddleware(app.wsgi_app)

    return app
