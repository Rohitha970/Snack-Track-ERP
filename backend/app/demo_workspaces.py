"""Short-lived demo workspaces, each backed by its own isolated SQLite file."""
import base64
import hashlib
import json
import os
import secrets
import time
from pathlib import Path

DEMO_TTL_SECONDS = int(os.getenv('DEMO_TTL_SECONDS', '7200'))
DEMO_DATA_DIR = Path(os.getenv('DEMO_DATA_DIR', '/tmp/snacktrack-demo-workspaces'))
ROLE_ACCOUNTS = {
    'owner': 'owner@snacktrack.in', 'admin': 'admin@snacktrack.in',
    'salesman': 'salesman.a@snacktrack.in',
    'production_supervisor': 'supervisor@snacktrack.in',
    'auditor': 'auditor@snacktrack.in',
}
DEMO_PASSWORD = 'snack123'
_APP_CACHE = {}


def _key(token):
    return hashlib.sha256(token.encode()).hexdigest()


def _paths(token):
    key = _key(token)
    return DEMO_DATA_DIR / f'workspace_{key}.sqlite3', DEMO_DATA_DIR / f'workspace_{key}.json'


def _token_from_request(environ):
    if environ.get('PATH_INFO') == '/api/auth/login':
        token = environ.get('HTTP_X_DEMO_WORKSPACE', '')
        return token or None
    auth = environ.get('HTTP_AUTHORIZATION', '')
    if not auth.startswith('Bearer '):
        return None
    try:
        payload = auth.split(' ', 1)[1].split('.')[1]
        payload += '=' * (-len(payload) % 4)
        claims = json.loads(base64.urlsafe_b64decode(payload.encode()).decode())
        token = claims.get('demo_workspace')
        return token if isinstance(token, str) else None
    except Exception:
        return None


def cleanup_expired():
    DEMO_DATA_DIR.mkdir(parents=True, exist_ok=True)
    now = time.time()
    for meta_path in DEMO_DATA_DIR.glob('workspace_*.json'):
        key = meta_path.stem.removeprefix('workspace_')
        try:
            meta = json.loads(meta_path.read_text(encoding='utf-8'))
            expired = now - float(meta['created_at']) > DEMO_TTL_SECONDS
        except Exception:
            expired = True
        if expired:
            cached = _APP_CACHE.pop(key, None)
            if cached is not None:
                with cached.app_context():
                    from .extensions import db
                    db.session.remove()
                    db.engine.dispose()
            meta_path.unlink(missing_ok=True)
            (DEMO_DATA_DIR / f'workspace_{key}.sqlite3').unlink(missing_ok=True)


def _make_app(token, database_path):
    from . import create_app
    from datetime import timedelta
    return create_app({
        'SQLALCHEMY_DATABASE_URI': f'sqlite:///{database_path.as_posix()}',
        'FLASK_ENV': 'development', 'DEMO_INTERNAL_APP': True,
        'DEMO_WORKSPACE_ID': token,
        'JWT_ACCESS_TOKEN_EXPIRES': timedelta(seconds=DEMO_TTL_SECONDS),
    })


def create_workspace():
    cleanup_expired()
    if len(list(DEMO_DATA_DIR.glob('workspace_*.json'))) >= int(os.getenv('DEMO_MAX_WORKSPACES', '50')):
        raise RuntimeError('Demo capacity is temporarily full. Please try again shortly.')
    token = secrets.token_urlsafe(32)
    database_path, meta_path = _paths(token)
    meta_path.write_text(json.dumps({'created_at': time.time()}), encoding='utf-8')
    try:
        from .extensions import db
        app = _make_app(token, database_path)
        with app.app_context():
            db.create_all()
            from .seed import seed_benchmark_data
            seed_benchmark_data(reset=False)
        _APP_CACHE[_key(token)] = app
    except Exception:
        meta_path.unlink(missing_ok=True)
        database_path.unlink(missing_ok=True)
        raise
    return {'workspace_token': token, 'expires_in_seconds': DEMO_TTL_SECONDS,
            'accounts': ROLE_ACCOUNTS, 'password': DEMO_PASSWORD,
            'message': 'Private demo ready. All five roles share this workspace.'}


def _load_app(token):
    db_path, meta_path = _paths(token)
    if not meta_path.is_file() or not db_path.is_file():
        return None
    try:
        meta = json.loads(meta_path.read_text(encoding='utf-8'))
        if time.time() - float(meta['created_at']) > DEMO_TTL_SECONDS:
            cleanup_expired()
            return None
    except Exception:
        return None
    key = _key(token)
    if key not in _APP_CACHE:
        _APP_CACHE[key] = _make_app(token, db_path)
    return _APP_CACHE[key]


class DemoWorkspaceMiddleware:
    def __init__(self, app):
        self.app = app

    def __call__(self, environ, start_response):
        cleanup_expired()
        token = _token_from_request(environ)
        if not token:
            return self.app(environ, start_response)
        app = _load_app(token)
        if app is None:
            body = json.dumps({'error': 'Demo expired. Start a new demo.'}).encode()
            start_response('410 Gone', [('Content-Type', 'application/json'), ('Content-Length', str(len(body)))])
            return [body]
        environ['snacktrack.demo_workspace'] = token
        ending = environ.get('PATH_INFO') == '/api/demo/end' and environ.get('REQUEST_METHOD') == 'POST'
        result = app.wsgi_app(environ, start_response)
        if not ending:
            return result
        def generate():
            try:
                yield from result
            finally:
                key = _key(token)
                cached = _APP_CACHE.pop(key, None)
                if cached is not None:
                    with cached.app_context():
                        from .extensions import db
                        db.session.remove()
                        db.engine.dispose()
                db_path, meta_path = _paths(token)
                meta_path.unlink(missing_ok=True)
                db_path.unlink(missing_ok=True)
        return generate()
