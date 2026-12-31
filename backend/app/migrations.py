from sqlalchemy import inspect, text
from .extensions import db


def _existing_columns(table_name: str) -> set[str]:
    inspector = inspect(db.engine)
    if not inspector.has_table(table_name):
        return set()
    return {col["name"] for col in inspector.get_columns(table_name)}


def run_safe_migrations():
    """
    Idempotently create new tables and safely add new columns to existing SQLite/PostgreSQL
    tables without modifying, deleting, or resetting existing records.
    """
    db.create_all()

    user_cols = _existing_columns("users")
    if user_cols and "auth_version" not in user_cols:
        db.session.execute(text("ALTER TABLE users ADD COLUMN auth_version INTEGER NOT NULL DEFAULT 0"))
        db.session.commit()

    user_cols = _existing_columns("users")
    if user_cols and "approval_status" not in user_cols:
        # Existing accounts are approved by default; public registrations opt into pending.
        db.session.execute(text("ALTER TABLE users ADD COLUMN approval_status VARCHAR(20) NOT NULL DEFAULT 'approved'"))
        db.session.commit()

    # 0. Preserve customer, company and product identity on issued invoices.
    inv_cols = _existing_columns("invoices")
    if inv_cols:
        if "customer_snapshot" not in inv_cols:
            db.session.execute(text("ALTER TABLE invoices ADD COLUMN customer_snapshot JSON"))
        if "company_snapshot" not in inv_cols:
            db.session.execute(text("ALTER TABLE invoices ADD COLUMN company_snapshot JSON"))
    ii_cols = _existing_columns("invoice_items")
    if ii_cols and "product_name_snapshot" not in ii_cols:
        db.session.execute(text("ALTER TABLE invoice_items ADD COLUMN product_name_snapshot VARCHAR(160)"))
    db.session.commit()

    # Legacy documents have no historical snapshot; preserve their current linked
    # master values once, while all newly issued invoices capture values at issue time.
    from .models import FactorySettings, Invoice, InvoiceItem
    settings = FactorySettings.query.first()
    for invoice in Invoice.query.all():
        changed = False
        if invoice.customer_snapshot is None and invoice.customer:
            c = invoice.customer
            invoice.customer_snapshot = {
                "name": c.name, "gstin": c.gstin, "phone": c.phone, "email": c.email,
                "address": c.address, "city": c.city,
            }
            changed = True
        if invoice.company_snapshot is None and settings:
            invoice.company_snapshot = {
                "name": settings.company_name, "gstin": settings.gstin, "address": settings.address,
                "state_name": settings.state_name, "state_code": settings.state_code,
            }
            changed = True
        if changed:
            db.session.add(invoice)
    for line in InvoiceItem.query.filter(InvoiceItem.product_name_snapshot.is_(None)).all():
        if line.product:
            line.product_name_snapshot = line.product.name
    db.session.commit()

    # 1. Extend purchases table for PO linkage and supplier payables tracking
    p_cols = _existing_columns("purchases")
    if p_cols:
        stmts = []
        if "purchase_order_id" not in p_cols:
            stmts.append("ALTER TABLE purchases ADD COLUMN purchase_order_id INTEGER")
        if "paid_amount" not in p_cols:
            stmts.append("ALTER TABLE purchases ADD COLUMN paid_amount NUMERIC(14, 2) NOT NULL DEFAULT 0.00")
        if "balance_due" not in p_cols:
            stmts.append("ALTER TABLE purchases ADD COLUMN balance_due NUMERIC(14, 2) NOT NULL DEFAULT 0.00")
        if "payment_status" not in p_cols:
            stmts.append("ALTER TABLE purchases ADD COLUMN payment_status VARCHAR(30) NOT NULL DEFAULT 'UNPAID'")
        for sql in stmts:
            db.session.execute(text(sql))
        if stmts:
            # Backfill balance_due for existing purchases that had balance_due=0 when total_amount > 0 and paid_amount=0
            db.session.execute(
                text(
                    "UPDATE purchases SET balance_due = total_amount, payment_status = 'UNPAID' "
                    "WHERE paid_amount = 0 AND balance_due = 0 AND total_amount > 0"
                )
            )

    # 2. Extend invoices table for delivery tracking
    inv_cols = _existing_columns("invoices")
    if inv_cols:
        stmts = []
        if "vehicle_no" not in inv_cols:
            stmts.append("ALTER TABLE invoices ADD COLUMN vehicle_no VARCHAR(50)")
        if "driver_name" not in inv_cols:
            stmts.append("ALTER TABLE invoices ADD COLUMN driver_name VARCHAR(100)")
        if "tracking_ref" not in inv_cols:
            stmts.append("ALTER TABLE invoices ADD COLUMN tracking_ref VARCHAR(100)")
        if "delivery_status" not in inv_cols:
            stmts.append("ALTER TABLE invoices ADD COLUMN delivery_status VARCHAR(30) NOT NULL DEFAULT 'PENDING'")
        if "delivered_at" not in inv_cols:
            stmts.append("ALTER TABLE invoices ADD COLUMN delivered_at TIMESTAMP")
        if "dispatch_notes" not in inv_cols:
            stmts.append("ALTER TABLE invoices ADD COLUMN dispatch_notes TEXT")
        for sql in stmts:
            db.session.execute(text(sql))
        if "delivery_status" not in inv_cols:
            db.session.execute(
                text(
                    "UPDATE invoices SET delivery_status = 'DELIVERED', delivered_at = dispatched_at "
                    "WHERE dispatch_status = 'DISPATCHED'"
                )
            )

    # 3. Extend invoice_items table for partial dispatch tracking
    ii_cols = _existing_columns("invoice_items")
    if ii_cols and "dispatched_qty" not in ii_cols:
        db.session.execute(text("ALTER TABLE invoice_items ADD COLUMN dispatched_qty NUMERIC(14, 4) NOT NULL DEFAULT 0.0000"))
        db.session.execute(
            text(
                "UPDATE invoice_items SET dispatched_qty = qty "
                "WHERE invoice_id IN (SELECT id FROM invoices WHERE dispatch_status = 'DISPATCHED')"
            )
        )

    db.session.commit()
