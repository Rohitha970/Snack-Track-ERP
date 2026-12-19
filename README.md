# SnackTrack — Smart Food Manufacturing Management System

A full-stack manufacturing ERP built for South Indian packaged snack manufacturers (murukku, mixture, chips, sweets) linking **Sales & GST Billing** and **BOM Recipe Production & Costing** around a single immutable **Stock Ledger**.

## Stack & Justification
- **Frontend:** React 18 + TypeScript + Tailwind CSS + Framer Motion — enables responsive mobile-first field order entry (with offline local queue & sync) alongside rich desktop billing, production floor, owner, and read-only audit interfaces.
- **Backend:** Python Flask + SQLAlchemy 2.0 + Decimal arithmetic — provides clean transactional boundaries for atomic stock ledger updates, exact `Decimal` currency/quantity math (zero float drift), and server-side GST PDF, Excel (`.xlsx`), CSV, and Tally XML generation.
- **Database:** PostgreSQL 17 — enforces relational integrity, row-level locking (`SELECT ... FOR UPDATE`) during stock movements, and an immutable append-only `stock_ledger` and `audit_logs`.

## Five Role-Based Dashboards (JWT + Server RBAC)
The accounts below are development benchmark accounts only. Production startup never creates them.

| Role | Email | Password | Focus |
| :--- | :--- | :--- | :--- |
| **Factory Owner** | `owner@snacktrack.in` | `snack123` | Today's orders, stock valuation, variance alerts, cost/packet margins, outstanding dues |
| **Administrator** | `admin@snacktrack.in` | `snack123` | Order verification, stock coverage check, GST invoicing (CGST+SGST / IGST), PDF/WhatsApp, dispatch, payments, credit notes |
| **Salesman A (TN)** | `salesman.a@snacktrack.in` | `snack123` | Mobile-first order capture, weak-network offline queue & sync, order status & customer sales |
| **Salesman B (KA)** | `salesman.b@snacktrack.in` | `snack123` | Karnataka distributor order entry (triggers IGST & stock shortage checks) |
| **Production Supervisor** | `supervisor@snacktrack.in` | `snack123` | Raw material purchases, BOM issue, actual output & wastage, overheads, variance alerts |
| **Accountant / Auditor** | `auditor@snacktrack.in` | `snack123` | Strictly **read-only** (`403` on writes): Sales, GSTR-1/3B, Purchases, Stock Reconciliation, Production, Receivables Ageing, Audit Trail, CSV/XLSX/PDF/Tally XML |

## Costing & Overhead Methodology (Section 4.5 & 5)
1. **Material Valuation Method — Weighted Average Cost (WAC):**
   - Chosen because bulk food ingredients like flour and cooking oil are stored in shared silos/tanks where new receipts mix physically with opening stock.
   - Example from Benchmark Step 1: Opening Flour `100 kg @ ₹42.00 = ₹4,200` + Purchase `60 kg @ ₹45.00 = ₹2,700` → `160 kg` at WAC **`₹43.125/kg`**.
2. **Overhead Allocation Rule — Direct Run Allocation:**
   - Labour (`₹1,200`) and Gas/Power (`₹600`) entered for a production run are allocated **100% directly** to that run and divided by actual good packets (`188`) to produce exact unit economics:
     - Flour (`40 kg × ₹43.125`) = `₹1,725.00`
     - Cooking oil (`10.5 L × ₹140.00`) = `₹1,470.00`
     - Salt & spice mix (`1.2 kg × ₹200.00`) = `₹240.00`
     - 200 g pouches (`188 used + 6 damaged = 194 × ₹2.50`) = `₹485.00`
     - Cartons (`9 × ₹15.00`) = `₹135.00`
     - Overheads (`₹1,200 + ₹600`) = `₹1,800.00`
     - **Total Run Cost** = `₹5,855.00` ÷ `188 good packets` = **`₹31.14 / packet`** (Gross Margin **`₹18.86 / packet`** or **`37.72%`** against `₹50.00` selling price).

## Running Locally
### Option 1: Docker Compose (Single Command)
Copy `.env.example` to a project-root `.env`, then replace all example values. Generate independent random values for `POSTGRES_PASSWORD`, `APP_DB_PASSWORD`, `SECRET_KEY`, `JWT_SECRET_KEY`, and `BOOTSTRAP_OWNER_PASSWORD`. The DB passwords and signing keys must each be at least 32 characters; the two database passwords and two signing keys must differ. The bootstrap owner password must be at least 16 characters.

Compose keeps PostgreSQL private to its Docker network and binds the web/API ports to loopback. Put a TLS reverse proxy in front of the web port for external access. The Nginx frontend adds security headers and limits login requests. Do not publish the API or database ports directly to the internet.

The backend container runs as a non-root user. A one-shot `migrate` service uses PostgreSQL's `postgres` account for additive schema/data migrations and role provisioning; the long-running backend receives only the dedicated `snacktrack_app` login. Backup and restore use the administrative account. The application role receives DML privileges, has no role memberships or elevated attributes, and cannot update or delete audit-log or stock-ledger rows. Startup grants access on existing objects and configures default privileges for objects created by migrations; it does not transfer or change existing object ownership. It removes direct database/schema DDL grants from this role and refuses startup if another grant still permits DDL. If a pre-existing `snacktrack_app` role has elevated privileges, role memberships, or owns objects, startup refuses to repurpose it so an administrator can review it first. If the `public` schema grants `CREATE` to `PUBLIC`, provisioning also stops instead of changing permissions for other database users; this can occur on databases upgraded from PostgreSQL 14 or earlier, so review the [PostgreSQL schema privilege behavior](https://www.postgresql.org/docs/17/ddl-schemas.html) before migrating such a database. Verify grants with PostgreSQL before production use.

On a fresh production database, startup creates only the configured owner account and factory settings. It does not load benchmark users, demo passwords, sample inventory, or sample transactions. Existing records are preserved; migrations are additive. If an older database contains benchmark accounts with the public `snack123` password, rotate those credentials before exposing the deployment.

Compose writes a PostgreSQL custom-format backup daily to `./backups`. Backups use the PostgreSQL administrative account, are validated with `pg_restore --list` before publication, and are intentionally retained; monitor disk space and copy them to protected off-host storage. A manual backup can be triggered with `python scripts/backup_postgres.py`. To test recovery without overwriting the live database, run `python scripts/restore_postgres_to_new_db.py snacktrack-<timestamp>.dump --database snacktrack_restore_drill1`; the restore command refuses database names that do not start with `snacktrack_restore_`, restores without ownership changes, and grants the application role access to the restored database. Verify the restored database before changing application configuration. These commands require Docker Compose and must be tested against the deployment environment before relying on them for disaster recovery.

Rotate an account password from an interactive terminal inside the running backend container. This records an audit event and invalidates the account's existing JWTs:

```bash
docker compose exec backend python -m app.rotate_user_password owner@example.com
```

Run the command once for each account whose password needs rotation. Do not pass the new password as a command-line argument or store it in shell history; the CLI prompts for it interactively.

```bash
docker compose up --build
```
Access the frontend at `http://127.0.0.1:5173` and the loopback-only API at `http://127.0.0.1:5000`.

For a development benchmark deployment, use `FLASK_ENV=development` and the seeded sample accounts documented above. Never copy those accounts or the benchmark database into a production deployment.

### Option 2: Local PostgreSQL + Python + Vite
1. Ensure PostgreSQL is running and database `snacktrack` exists. Set `FLASK_ENV=development` and `DATABASE_URL=postgresql://<user>:<password>@localhost:5432/snacktrack` in the process environment (URL-encode special characters in the password); the backend otherwise defaults to SQLite.
2. Backend:
   ```bash
   cd backend
   pip install -r requirements.txt
   python -m app.seed
   python run.py
   ```
3. Frontend:
   ```bash
   cd frontend
   npm install
   npm run dev
   ```

## Running Automated Benchmark Verification
```bash
cd backend
python -m unittest tests/test_benchmark.py -v
```
