# SnackTrack public interactive demo

This is an additive demo mode. The normal SnackTrack PostgreSQL database, users,
login routes, and business workflows are not used as demo storage.

## How it works

- `POST /api/demo/start` creates a cryptographically random workspace capability.
- Every workspace is stored in its own SQLite database file. A visitor cannot
  select a file name or another visitor's workspace; the server hashes the
  random capability to derive the private file name.
- The existing benchmark seed is applied only to that new, empty demo database.
- The five demo accounts share that visitor's workspace. Role permissions and
  the auditor's read-only restriction remain those of the existing application.
- Demo JWTs carry the workspace capability. Middleware routes their API calls
  to the matching isolated Flask/SQLAlchemy app. The normal app token path is
  unchanged.
- Signing out removes only the role token. `POST /api/demo/end` disposes and
  deletes the visitor's workspace. Unended workspaces expire after two hours.
  Expired files are removed on the next API request/startup traffic.

## Demo credentials

All accounts use the password `snack123`:

| Role | Email |
| --- | --- |
| Owner | owner@snacktrack.in |
| Admin | admin@snacktrack.in |
| Salesman | salesman.a@snacktrack.in |
| Production Supervisor | supervisor@snacktrack.in |
| Internal Auditor | auditor@snacktrack.in |

These credentials exist only in each visitor's disposable demo database. Do not
reuse them for real accounts.

## Configuration

The Compose backend mounts the named volume `demo_workspaces` at
`/var/lib/snacktrack-demo` and sets:

- `DEMO_ENABLED=true` (set false to disable demo creation)
- `DEMO_TTL_SECONDS=7200` (two-hour lifetime)
- `DEMO_MAX_WORKSPACES=50` (capacity guard)

For local non-Docker development, `DEMO_DATA_DIR` defaults to
`/tmp/snacktrack-demo-workspaces`; set it to a persistent private directory if
workspaces must survive a process restart.

## Deployment / verification notes

This implementation uses one isolated SQLite file per visitor, not a separate
PostgreSQL server/database per visitor. It is suitable as an isolated demo
implementation for a single backend deployment with a shared persistent
volume. Before exposing it to a high-traffic or horizontally scaled public
production deployment, add a distributed workspace registry/cleanup lock,
request rate limiting, monitoring, backup/retention controls, and a load test.
Do not mount the demo volume into the normal database container. The demo files
must remain accessible only to the backend service.

The project archive was sanitized before modification: browser profiles,
`token.txt`, local database backups, `.env` files, and build caches were not
copied into this deliverable. Rotate any credential that was present in the
previously uploaded archive.
