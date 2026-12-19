from datetime import datetime, date
from decimal import Decimal
from sqlalchemy import Numeric, Boolean, Date, DateTime, ForeignKey, Integer, String, Text, JSON, UniqueConstraint
from .extensions import db


class User(db.Model):
    __tablename__ = "users"

    id = db.Column(Integer, primary_key=True)
    name = db.Column(String(120), nullable=False)
    email = db.Column(String(150), unique=True, nullable=False, index=True)
    password_hash = db.Column(String(255), nullable=False)
    role = db.Column(String(40), nullable=False, index=True)  # owner, admin, salesman, production_supervisor, auditor
    phone = db.Column(String(30), nullable=True)
    territory = db.Column(String(100), nullable=True)
    is_active = db.Column(Boolean, default=True, nullable=False)
    approval_status = db.Column(String(20), nullable=False, default="approved")
    auth_version = db.Column(Integer, nullable=False, default=0)
    created_at = db.Column(DateTime, default=datetime.utcnow, nullable=False)

    def to_dict(self):
        return {
            "id": self.id,
            "name": self.name,
            "email": self.email,
            "role": self.role,
            "phone": self.phone,
            "territory": self.territory,
            "is_active": self.is_active,
            "approval_status": self.approval_status,
            "created_at": self.created_at.isoformat(),
        }


class FactorySettings(db.Model):
    __tablename__ = "factory_settings"

    id = db.Column(Integer, primary_key=True)
    company_name = db.Column(String(200), nullable=False, default="SnackTrack Foods Pvt. Ltd.")
    gstin = db.Column(String(20), nullable=False, default="33AABCS1429B1Z5")
    state_name = db.Column(String(80), nullable=False, default="Tamil Nadu")
    state_code = db.Column(String(5), nullable=False, default="33")
    address = db.Column(Text, nullable=False, default="Plot 42, SIDCO Industrial Estate, Tiruchirappalli, Tamil Nadu - 620015")
    phone = db.Column(String(30), default="+91 431 2458900")
    email = db.Column(String(120), default="accounts@snacktrack.in")
    financial_year = db.Column(String(20), nullable=False, default="2026-27")
    variance_tolerance_pct = db.Column(Numeric(6, 2), nullable=False, default=Decimal("3.00"))
    costing_method = db.Column(String(40), nullable=False, default="WEIGHTED_AVERAGE")
    overhead_rule = db.Column(
        String(255),
        nullable=False,
        default="Direct run labour + gas/power allocated 100% to the production run divided by actual good packets",
    )
    invoice_prefix = db.Column(String(20), nullable=False, default="ST")
    next_invoice_seq = db.Column(Integer, nullable=False, default=1)
    updated_at = db.Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow, nullable=False)

    def to_dict(self):
        return {
            "id": self.id,
            "company_name": self.company_name,
            "gstin": self.gstin,
            "state_name": self.state_name,
            "state_code": self.state_code,
            "address": self.address,
            "phone": self.phone,
            "email": self.email,
            "financial_year": self.financial_year,
            "variance_tolerance_pct": float(self.variance_tolerance_pct),
            "costing_method": self.costing_method,
            "overhead_rule": self.overhead_rule,
            "invoice_prefix": self.invoice_prefix,
            "next_invoice_seq": self.next_invoice_seq,
        }


class Customer(db.Model):
    __tablename__ = "customers"

    id = db.Column(Integer, primary_key=True)
    name = db.Column(String(160), nullable=False)
    customer_type = db.Column(String(30), nullable=False, default="RETAILER")  # RETAILER, DISTRIBUTOR
    gstin = db.Column(String(20), nullable=True)
    state_name = db.Column(String(80), nullable=False, default="Tamil Nadu")
    state_code = db.Column(String(5), nullable=False, default="33")
    city = db.Column(String(100), nullable=True)
    address = db.Column(Text, nullable=True)
    phone = db.Column(String(30), nullable=True)
    email = db.Column(String(120), nullable=True)
    credit_limit = db.Column(Numeric(14, 2), nullable=False, default=Decimal("100000.00"))
    assigned_salesman_id = db.Column(Integer, ForeignKey("users.id"), nullable=True)
    is_active = db.Column(Boolean, default=True, nullable=False)
    created_at = db.Column(DateTime, default=datetime.utcnow, nullable=False)

    assigned_salesman = db.relationship("User", foreign_keys=[assigned_salesman_id])

    def to_dict(self):
        return {
            "id": self.id,
            "name": self.name,
            "customer_type": self.customer_type,
            "gstin": self.gstin,
            "state_name": self.state_name,
            "state_code": self.state_code,
            "city": self.city,
            "address": self.address,
            "phone": self.phone,
            "email": self.email,
            "credit_limit": float(self.credit_limit),
            "assigned_salesman_id": self.assigned_salesman_id,
            "assigned_salesman_name": self.assigned_salesman.name if self.assigned_salesman else None,
            "is_active": self.is_active,
            "created_at": self.created_at.isoformat(),
        }


class Supplier(db.Model):
    __tablename__ = "suppliers"

    id = db.Column(Integer, primary_key=True)
    name = db.Column(String(160), nullable=False)
    gstin = db.Column(String(20), nullable=True)
    state_name = db.Column(String(80), nullable=False, default="Tamil Nadu")
    state_code = db.Column(String(5), nullable=False, default="33")
    city = db.Column(String(100), nullable=True)
    address = db.Column(Text, nullable=True)
    phone = db.Column(String(30), nullable=True)
    email = db.Column(String(120), nullable=True)
    is_active = db.Column(Boolean, default=True, nullable=False)
    created_at = db.Column(DateTime, default=datetime.utcnow, nullable=False)

    def to_dict(self):
        return {
            "id": self.id,
            "name": self.name,
            "gstin": self.gstin,
            "state_name": self.state_name,
            "state_code": self.state_code,
            "city": self.city,
            "address": self.address,
            "phone": self.phone,
            "email": self.email,
            "is_active": self.is_active,
            "created_at": self.created_at.isoformat(),
        }


class InventoryItem(db.Model):
    __tablename__ = "inventory_items"

    id = db.Column(Integer, primary_key=True)
    sku = db.Column(String(50), unique=True, nullable=False, index=True)
    name = db.Column(String(160), nullable=False)
    item_type = db.Column(String(30), nullable=False, index=True)  # RAW_MATERIAL, PACKAGING, FINISHED_GOOD
    base_unit = db.Column(String(30), nullable=False)  # kg, litre, piece, packet
    conversion_json = db.Column(JSON, nullable=True)  # e.g. {"carton": 20}
    current_qty = db.Column(Numeric(14, 4), nullable=False, default=Decimal("0.0000"))
    weighted_avg_rate = db.Column(Numeric(14, 4), nullable=False, default=Decimal("0.0000"))
    last_purchase_rate = db.Column(Numeric(14, 4), nullable=False, default=Decimal("0.0000"))
    reorder_level = db.Column(Numeric(14, 4), nullable=False, default=Decimal("0.0000"))
    hsn_code = db.Column(String(20), nullable=True)
    gst_rate = db.Column(Numeric(5, 2), nullable=False, default=Decimal("5.00"))
    is_active = db.Column(Boolean, default=True, nullable=False)
    created_at = db.Column(DateTime, default=datetime.utcnow, nullable=False)

    def to_dict(self):
        qty = float(self.current_qty)
        rate = float(self.weighted_avg_rate)
        reserved_qty = 0.0
        free_qty = qty
        if self.item_type == "FINISHED_GOOD":
            from .services.sales_service import get_product_reservation_summary
            summary = get_product_reservation_summary(item_id=self.id)
            reserved_qty = summary["reserved_qty"]
            free_qty = summary["free_available_qty"]
        return {
            "id": self.id,
            "sku": self.sku,
            "name": self.name,
            "item_type": self.item_type,
            "base_unit": self.base_unit,
            "conversion_json": self.conversion_json or {},
            "current_qty": qty,
            "reserved_qty": reserved_qty,
            "free_available_qty": free_qty,
            "weighted_avg_rate": rate,
            "last_purchase_rate": float(self.last_purchase_rate),
            "stock_value": round(qty * rate, 2),
            "reorder_level": float(self.reorder_level),
            "is_low_stock": qty <= float(self.reorder_level) and float(self.reorder_level) > 0,
            "hsn_code": self.hsn_code,
            "gst_rate": float(self.gst_rate),
            "is_active": self.is_active,
        }


class ItemBatch(db.Model):
    __tablename__ = "item_batches"

    id = db.Column(Integer, primary_key=True)
    item_id = db.Column(Integer, ForeignKey("inventory_items.id"), nullable=False, index=True)
    batch_number = db.Column(String(80), nullable=False, index=True)
    mfg_date = db.Column(Date, nullable=True)
    expiry_date = db.Column(Date, nullable=True, index=True)
    initial_qty = db.Column(Numeric(14, 4), nullable=False)
    remaining_qty = db.Column(Numeric(14, 4), nullable=False)
    unit_cost = db.Column(Numeric(14, 4), nullable=False, default=Decimal("0.0000"))
    source_type = db.Column(String(40), nullable=False)
    source_id = db.Column(Integer, nullable=True)
    created_at = db.Column(DateTime, default=datetime.utcnow, nullable=False)

    item = db.relationship("InventoryItem")

    def to_dict(self):
        today = date.today()
        days_left = (self.expiry_date - today).days if self.expiry_date else None
        return {
            "id": self.id,
            "item_id": self.item_id,
            "item_name": self.item.name if self.item else None,
            "item_sku": self.item.sku if self.item else None,
            "item_type": self.item.item_type if self.item else None,
            "base_unit": self.item.base_unit if self.item else None,
            "batch_number": self.batch_number,
            "mfg_date": self.mfg_date.isoformat() if self.mfg_date else None,
            "expiry_date": self.expiry_date.isoformat() if self.expiry_date else None,
            "days_to_expiry": days_left,
            "is_expired": days_left is not None and days_left < 0,
            "is_expiring_soon": days_left is not None and 0 <= days_left <= 30,
            "initial_qty": float(self.initial_qty),
            "remaining_qty": float(self.remaining_qty),
            "unit_cost": float(self.unit_cost),
            "source_type": self.source_type,
            "source_id": self.source_id,
        }


class StockLedger(db.Model):
    __tablename__ = "stock_ledger"

    id = db.Column(Integer, primary_key=True)
    item_id = db.Column(Integer, ForeignKey("inventory_items.id"), nullable=False, index=True)
    batch_id = db.Column(Integer, ForeignKey("item_batches.id"), nullable=True)
    movement_type = db.Column(String(40), nullable=False, index=True)
    # OPENING, PURCHASE, PRODUCTION_ISSUE, PRODUCTION_OUTPUT, WASTAGE, SALES_DISPATCH, SALES_RETURN, ADJUSTMENT
    delta_qty = db.Column(Numeric(14, 4), nullable=False)
    balance_after = db.Column(Numeric(14, 4), nullable=False)
    unit_cost = db.Column(Numeric(14, 4), nullable=False, default=Decimal("0.0000"))
    total_value = db.Column(Numeric(14, 2), nullable=False, default=Decimal("0.00"))
    source_type = db.Column(String(40), nullable=False)  # OPENING, PURCHASE, PRODUCTION_RUN, INVOICE, CREDIT_NOTE, ADJUSTMENT
    source_id = db.Column(Integer, nullable=True)
    source_ref = db.Column(String(80), nullable=False)
    notes = db.Column(Text, nullable=True)
    created_by = db.Column(Integer, ForeignKey("users.id"), nullable=True)
    created_at = db.Column(DateTime, default=datetime.utcnow, nullable=False, index=True)

    item = db.relationship("InventoryItem")
    batch = db.relationship("ItemBatch")
    creator = db.relationship("User")

    def to_dict(self):
        return {
            "id": self.id,
            "item_id": self.item_id,
            "item_name": self.item.name if self.item else None,
            "item_sku": self.item.sku if self.item else None,
            "item_type": self.item.item_type if self.item else None,
            "base_unit": self.item.base_unit if self.item else None,
            "batch_id": self.batch_id,
            "batch_number": self.batch.batch_number if self.batch else None,
            "movement_type": self.movement_type,
            "delta_qty": float(self.delta_qty),
            "balance_after": float(self.balance_after),
            "unit_cost": float(self.unit_cost),
            "total_value": float(self.total_value),
            "source_type": self.source_type,
            "source_id": self.source_id,
            "source_ref": self.source_ref,
            "notes": self.notes,
            "created_by_name": self.creator.name if self.creator else "System",
            "created_at": self.created_at.isoformat(),
        }


class Product(db.Model):
    __tablename__ = "products"

    id = db.Column(Integer, primary_key=True)
    item_id = db.Column(Integer, ForeignKey("inventory_items.id"), unique=True, nullable=False)
    name = db.Column(String(160), nullable=False)
    pack_size_label = db.Column(String(40), nullable=False)
    pack_weight_grams = db.Column(Numeric(10, 2), nullable=False, default=Decimal("200.00"))
    packets_per_carton = db.Column(Integer, nullable=False, default=20)
    selling_price = db.Column(Numeric(12, 2), nullable=False)
    hsn_code = db.Column(String(20), nullable=False, default="19059090")
    gst_rate = db.Column(Numeric(5, 2), nullable=False, default=Decimal("5.00"))
    is_active = db.Column(Boolean, default=True, nullable=False)
    created_at = db.Column(DateTime, default=datetime.utcnow, nullable=False)

    inventory_item = db.relationship("InventoryItem")

    def to_dict(self):
        from .services.sales_service import get_product_reservation_summary
        summary = get_product_reservation_summary(product_id=self.id)
        return {
            "id": self.id,
            "item_id": self.item_id,
            "sku": self.inventory_item.sku if self.inventory_item else None,
            "name": self.name,
            "pack_size_label": self.pack_size_label,
            "pack_weight_grams": float(self.pack_weight_grams),
            "packets_per_carton": self.packets_per_carton,
            "selling_price": float(self.selling_price),
            "hsn_code": self.hsn_code,
            "gst_rate": float(self.gst_rate),
            "available_qty": float(self.inventory_item.current_qty) if self.inventory_item else 0.0,
            "reserved_qty": summary["reserved_qty"],
            "free_available_qty": summary["free_available_qty"],
            "weighted_avg_cost": float(self.inventory_item.weighted_avg_rate) if self.inventory_item else 0.0,
            "is_active": self.is_active,
        }


class CustomerPrice(db.Model):
    __tablename__ = "customer_prices"
    __table_args__ = (UniqueConstraint("customer_id", "product_id", name="uq_customer_product_price"),)

    id = db.Column(Integer, primary_key=True)
    customer_id = db.Column(Integer, ForeignKey("customers.id"), nullable=False)
    product_id = db.Column(Integer, ForeignKey("products.id"), nullable=False)
    custom_price = db.Column(Numeric(12, 2), nullable=False)
    created_at = db.Column(DateTime, default=datetime.utcnow, nullable=False)

    customer = db.relationship("Customer")
    product = db.relationship("Product")

    def to_dict(self):
        return {
            "id": self.id,
            "customer_id": self.customer_id,
            "customer_name": self.customer.name if self.customer else None,
            "product_id": self.product_id,
            "product_name": self.product.name if self.product else None,
            "default_price": float(self.product.selling_price) if self.product else None,
            "custom_price": float(self.custom_price),
            "created_at": self.created_at.isoformat(),
        }


class BOM(db.Model):
    __tablename__ = "boms"

    id = db.Column(Integer, primary_key=True)
    product_id = db.Column(Integer, ForeignKey("products.id"), nullable=False, index=True)
    version = db.Column(String(20), nullable=False, default="v1.0")
    batch_name = db.Column(String(120), nullable=False, default="Standard Batch")
    expected_output_qty = db.Column(Numeric(14, 4), nullable=False)
    expected_unit = db.Column(String(30), nullable=False, default="packet")
    is_active = db.Column(Boolean, default=True, nullable=False)
    notes = db.Column(Text, nullable=True)
    created_at = db.Column(DateTime, default=datetime.utcnow, nullable=False)

    product = db.relationship("Product")
    items = db.relationship("BOMItem", back_populates="bom", cascade="all, delete-orphan")

    def to_dict(self):
        items_data = [i.to_dict() for i in self.items]
        std_batch_cost = round(sum(i["line_standard_cost"] for i in items_data), 2)
        exp_qty = float(self.expected_output_qty)
        std_cost_per_pkt = round(std_batch_cost / exp_qty, 2) if exp_qty > 0 else 0.0
        return {
            "id": self.id,
            "product_id": self.product_id,
            "product_name": self.product.name if self.product else None,
            "version": self.version,
            "batch_name": self.batch_name,
            "expected_output_qty": exp_qty,
            "expected_unit": self.expected_unit,
            "is_active": self.is_active,
            "notes": self.notes,
            "standard_batch_cost": std_batch_cost,
            "standard_cost_per_packet": std_cost_per_pkt,
            "items": items_data,
        }


class BOMItem(db.Model):
    __tablename__ = "bom_items"

    id = db.Column(Integer, primary_key=True)
    bom_id = db.Column(Integer, ForeignKey("boms.id"), nullable=False, index=True)
    item_id = db.Column(Integer, ForeignKey("inventory_items.id"), nullable=False)
    qty_per_batch = db.Column(Numeric(14, 4), nullable=False)
    unit = db.Column(String(30), nullable=False)
    role = db.Column(String(30), nullable=False)  # RAW_MATERIAL, PACKAGING

    bom = db.relationship("BOM", back_populates="items")
    item = db.relationship("InventoryItem")

    def to_dict(self):
        from .utils import convert_unit, D
        rate = float(self.item.weighted_avg_rate) if self.item else 0.0
        base_qty = float(self.qty_per_batch)
        if self.item:
            try:
                base_qty = float(convert_unit(D(self.qty_per_batch), self.unit, self.item.base_unit, self.item.conversion_json))
            except Exception:
                base_qty = float(self.qty_per_batch)
        return {
            "id": self.id,
            "bom_id": self.bom_id,
            "item_id": self.item_id,
            "item_name": self.item.name if self.item else None,
            "item_sku": self.item.sku if self.item else None,
            "qty_per_batch": float(self.qty_per_batch),
            "unit": self.unit,
            "base_unit": self.item.base_unit if self.item else self.unit,
            "role": self.role,
            "current_stock": float(self.item.current_qty) if self.item else 0.0,
            "current_rate": rate,
            "line_standard_cost": round(base_qty * rate, 2),
        }


class PurchaseOrder(db.Model):
    __tablename__ = "purchase_orders"

    id = db.Column(Integer, primary_key=True)
    po_number = db.Column(String(60), unique=True, nullable=False, index=True)
    supplier_id = db.Column(Integer, ForeignKey("suppliers.id"), nullable=False, index=True)
    po_date = db.Column(Date, default=date.today, nullable=False, index=True)
    expected_date = db.Column(Date, nullable=True)
    status = db.Column(String(30), nullable=False, default="ORDERED", index=True)  # DRAFT, ORDERED, PARTIAL, RECEIVED, CANCELLED
    subtotal = db.Column(Numeric(14, 2), nullable=False, default=Decimal("0.00"))
    tax_amount = db.Column(Numeric(14, 2), nullable=False, default=Decimal("0.00"))
    total_amount = db.Column(Numeric(14, 2), nullable=False, default=Decimal("0.00"))
    notes = db.Column(Text, nullable=True)
    created_by = db.Column(Integer, ForeignKey("users.id"), nullable=True)
    created_at = db.Column(DateTime, default=datetime.utcnow, nullable=False)

    supplier = db.relationship("Supplier")
    creator = db.relationship("User")
    items = db.relationship("PurchaseOrderItem", back_populates="po", cascade="all, delete-orphan")
    purchases = db.relationship("Purchase", back_populates="purchase_order")

    def to_dict(self):
        return {
            "id": self.id,
            "po_number": self.po_number,
            "supplier_id": self.supplier_id,
            "supplier_name": self.supplier.name if self.supplier else None,
            "po_date": self.po_date.isoformat(),
            "expected_date": self.expected_date.isoformat() if self.expected_date else None,
            "status": self.status,
            "subtotal": float(self.subtotal),
            "tax_amount": float(self.tax_amount),
            "total_amount": float(self.total_amount),
            "notes": self.notes,
            "created_by_name": self.creator.name if self.creator else None,
            "created_at": self.created_at.isoformat(),
            "items": [i.to_dict() for i in self.items],
        }


class PurchaseOrderItem(db.Model):
    __tablename__ = "purchase_order_items"

    id = db.Column(Integer, primary_key=True)
    po_id = db.Column(Integer, ForeignKey("purchase_orders.id"), nullable=False, index=True)
    item_id = db.Column(Integer, ForeignKey("inventory_items.id"), nullable=False)
    ordered_qty = db.Column(Numeric(14, 4), nullable=False)
    received_qty = db.Column(Numeric(14, 4), nullable=False, default=Decimal("0.0000"))
    unit = db.Column(String(30), nullable=False)
    base_qty = db.Column(Numeric(14, 4), nullable=False)
    rate = db.Column(Numeric(14, 4), nullable=False)
    gst_rate = db.Column(Numeric(5, 2), nullable=False, default=Decimal("0.00"))
    taxable_amount = db.Column(Numeric(14, 2), nullable=False)
    tax_amount = db.Column(Numeric(14, 2), nullable=False, default=Decimal("0.00"))
    total_amount = db.Column(Numeric(14, 2), nullable=False)

    po = db.relationship("PurchaseOrder", back_populates="items")
    item = db.relationship("InventoryItem")

    def to_dict(self):
        return {
            "id": self.id,
            "item_id": self.item_id,
            "item_name": self.item.name if self.item else None,
            "item_sku": self.item.sku if self.item else None,
            "ordered_qty": float(self.ordered_qty),
            "received_qty": float(self.received_qty),
            "pending_qty": float(max(Decimal("0"), Decimal(self.ordered_qty) - Decimal(self.received_qty))),
            "unit": self.unit,
            "base_qty": float(self.base_qty),
            "rate": float(self.rate),
            "gst_rate": float(self.gst_rate),
            "taxable_amount": float(self.taxable_amount),
            "tax_amount": float(self.tax_amount),
            "total_amount": float(self.total_amount),
        }


class Purchase(db.Model):
    __tablename__ = "purchases"

    id = db.Column(Integer, primary_key=True)
    purchase_number = db.Column(String(60), unique=True, nullable=False, index=True)
    supplier_id = db.Column(Integer, ForeignKey("suppliers.id"), nullable=False)
    purchase_order_id = db.Column(Integer, ForeignKey("purchase_orders.id"), nullable=True)
    supplier_invoice_no = db.Column(String(80), nullable=True)
    purchase_date = db.Column(Date, default=date.today, nullable=False, index=True)
    subtotal = db.Column(Numeric(14, 2), nullable=False, default=Decimal("0.00"))
    cgst_amount = db.Column(Numeric(14, 2), nullable=False, default=Decimal("0.00"))
    sgst_amount = db.Column(Numeric(14, 2), nullable=False, default=Decimal("0.00"))
    igst_amount = db.Column(Numeric(14, 2), nullable=False, default=Decimal("0.00"))
    total_amount = db.Column(Numeric(14, 2), nullable=False, default=Decimal("0.00"))
    paid_amount = db.Column(Numeric(14, 2), nullable=False, default=Decimal("0.00"))
    balance_due = db.Column(Numeric(14, 2), nullable=False, default=Decimal("0.00"))
    payment_status = db.Column(String(30), nullable=False, default="UNPAID")  # UNPAID, PARTIAL, PAID
    notes = db.Column(Text, nullable=True)
    created_by = db.Column(Integer, ForeignKey("users.id"), nullable=True)
    created_at = db.Column(DateTime, default=datetime.utcnow, nullable=False)

    supplier = db.relationship("Supplier")
    purchase_order = db.relationship("PurchaseOrder", back_populates="purchases")
    items = db.relationship("PurchaseItem", back_populates="purchase", cascade="all, delete-orphan")
    payments = db.relationship("SupplierPayment", back_populates="purchase", cascade="all, delete-orphan")
    creator = db.relationship("User")

    def to_dict(self):
        return {
            "id": self.id,
            "purchase_number": self.purchase_number,
            "purchase_order_id": self.purchase_order_id,
            "po_number": self.purchase_order.po_number if self.purchase_order else None,
            "supplier_id": self.supplier_id,
            "supplier_name": self.supplier.name if self.supplier else None,
            "supplier_gstin": self.supplier.gstin if self.supplier else None,
            "supplier_invoice_no": self.supplier_invoice_no,
            "purchase_date": self.purchase_date.isoformat(),
            "subtotal": float(self.subtotal),
            "cgst_amount": float(self.cgst_amount),
            "sgst_amount": float(self.sgst_amount),
            "igst_amount": float(self.igst_amount),
            "total_amount": float(self.total_amount),
            "paid_amount": float(self.paid_amount or 0),
            "balance_due": float(self.balance_due if self.balance_due is not None else self.total_amount),
            "payment_status": self.payment_status or "UNPAID",
            "notes": self.notes,
            "created_by_name": self.creator.name if self.creator else None,
            "created_at": self.created_at.isoformat(),
            "items": [i.to_dict() for i in self.items],
        }


class PurchaseItem(db.Model):
    __tablename__ = "purchase_items"

    id = db.Column(Integer, primary_key=True)
    purchase_id = db.Column(Integer, ForeignKey("purchases.id"), nullable=False, index=True)
    item_id = db.Column(Integer, ForeignKey("inventory_items.id"), nullable=False)
    qty = db.Column(Numeric(14, 4), nullable=False)
    unit = db.Column(String(30), nullable=False)
    base_qty = db.Column(Numeric(14, 4), nullable=False)
    rate = db.Column(Numeric(14, 4), nullable=False)
    gst_rate = db.Column(Numeric(5, 2), nullable=False, default=Decimal("0.00"))
    taxable_amount = db.Column(Numeric(14, 2), nullable=False)
    tax_amount = db.Column(Numeric(14, 2), nullable=False, default=Decimal("0.00"))
    total_amount = db.Column(Numeric(14, 2), nullable=False)
    batch_number = db.Column(String(80), nullable=True)
    expiry_date = db.Column(Date, nullable=True)

    purchase = db.relationship("Purchase", back_populates="items")
    item = db.relationship("InventoryItem")

    def to_dict(self):
        return {
            "id": self.id,
            "item_id": self.item_id,
            "item_name": self.item.name if self.item else None,
            "item_sku": self.item.sku if self.item else None,
            "qty": float(self.qty),
            "unit": self.unit,
            "base_qty": float(self.base_qty),
            "rate": float(self.rate),
            "gst_rate": float(self.gst_rate),
            "taxable_amount": float(self.taxable_amount),
            "tax_amount": float(self.tax_amount),
            "total_amount": float(self.total_amount),
            "batch_number": self.batch_number,
            "expiry_date": self.expiry_date.isoformat() if self.expiry_date else None,
        }


class SupplierPayment(db.Model):
    __tablename__ = "supplier_payments"

    id = db.Column(Integer, primary_key=True)
    payment_number = db.Column(String(60), unique=True, nullable=False, index=True)
    supplier_id = db.Column(Integer, ForeignKey("suppliers.id"), nullable=False, index=True)
    purchase_id = db.Column(Integer, ForeignKey("purchases.id"), nullable=False, index=True)
    payment_date = db.Column(Date, default=date.today, nullable=False)
    amount = db.Column(Numeric(14, 2), nullable=False)
    mode = db.Column(String(30), nullable=False, default="NEFT_RTGS")
    reference_no = db.Column(String(80), nullable=True)
    notes = db.Column(Text, nullable=True)
    recorded_by = db.Column(Integer, ForeignKey("users.id"), nullable=True)
    created_at = db.Column(DateTime, default=datetime.utcnow, nullable=False)

    supplier = db.relationship("Supplier")
    purchase = db.relationship("Purchase", back_populates="payments")
    recorder = db.relationship("User")

    def to_dict(self):
        return {
            "id": self.id,
            "payment_number": self.payment_number,
            "supplier_id": self.supplier_id,
            "supplier_name": self.supplier.name if self.supplier else None,
            "purchase_id": self.purchase_id,
            "purchase_number": self.purchase.purchase_number if self.purchase else None,
            "payment_date": self.payment_date.isoformat(),
            "amount": float(self.amount),
            "mode": self.mode,
            "reference_no": self.reference_no,
            "notes": self.notes,
            "recorded_by_name": self.recorder.name if self.recorder else None,
            "created_at": self.created_at.isoformat(),
        }


class ProductionRun(db.Model):
    __tablename__ = "production_runs"

    id = db.Column(Integer, primary_key=True)
    run_number = db.Column(String(60), unique=True, nullable=False, index=True)
    product_id = db.Column(Integer, ForeignKey("products.id"), nullable=False)
    bom_id = db.Column(Integer, ForeignKey("boms.id"), nullable=False)
    batch_count = db.Column(Numeric(10, 4), nullable=False, default=Decimal("1.0000"))
    planned_output_qty = db.Column(Numeric(14, 4), nullable=False)
    actual_output_qty = db.Column(Numeric(14, 4), nullable=True)
    damaged_pouches_qty = db.Column(Numeric(14, 4), nullable=False, default=Decimal("0.0000"))
    cartons_used_qty = db.Column(Numeric(14, 4), nullable=False, default=Decimal("0.0000"))
    scrap_weight_kg = db.Column(Numeric(14, 4), nullable=False, default=Decimal("0.0000"))
    yield_variance_pct = db.Column(Numeric(8, 2), nullable=True)
    yield_flagged = db.Column(Boolean, default=False, nullable=False)
    raw_material_cost = db.Column(Numeric(14, 2), nullable=False, default=Decimal("0.00"))
    packaging_cost = db.Column(Numeric(14, 2), nullable=False, default=Decimal("0.00"))
    overhead_cost = db.Column(Numeric(14, 2), nullable=False, default=Decimal("0.00"))
    total_run_cost = db.Column(Numeric(14, 2), nullable=False, default=Decimal("0.00"))
    cost_per_packet = db.Column(Numeric(14, 4), nullable=False, default=Decimal("0.0000"))
    status = db.Column(String(30), nullable=False, default="IN_PROGRESS", index=True)
    batch_code = db.Column(String(80), nullable=True)
    expiry_date = db.Column(Date, nullable=True)
    started_at = db.Column(DateTime, default=datetime.utcnow, nullable=False)
    completed_at = db.Column(DateTime, nullable=True)
    notes = db.Column(Text, nullable=True)
    created_by = db.Column(Integer, ForeignKey("users.id"), nullable=True)

    product = db.relationship("Product")
    bom = db.relationship("BOM")
    creator = db.relationship("User")
    consumptions = db.relationship("ProductionConsumption", back_populates="run", cascade="all, delete-orphan")
    overheads = db.relationship("ProductionOverhead", back_populates="run", cascade="all, delete-orphan")
    alerts = db.relationship("VarianceAlert", back_populates="run", cascade="all, delete-orphan")

    def to_dict(self):
        selling_price = float(self.product.selling_price) if self.product else 0.0
        cpp = float(self.cost_per_packet)
        margin = round(selling_price - cpp, 2) if cpp > 0 else 0.0
        margin_pct = round((margin / selling_price) * 100, 2) if selling_price > 0 and cpp > 0 else 0.0
        return {
            "id": self.id,
            "run_number": self.run_number,
            "product_id": self.product_id,
            "product_name": self.product.name if self.product else None,
            "packets_per_carton": self.product.packets_per_carton if self.product else 20,
            "bom_id": self.bom_id,
            "batch_count": float(self.batch_count),
            "planned_output_qty": float(self.planned_output_qty),
            "actual_output_qty": float(self.actual_output_qty) if self.actual_output_qty is not None else None,
            "damaged_pouches_qty": float(self.damaged_pouches_qty),
            "cartons_used_qty": float(self.cartons_used_qty),
            "scrap_weight_kg": float(self.scrap_weight_kg),
            "yield_variance_pct": float(self.yield_variance_pct) if self.yield_variance_pct is not None else None,
            "yield_flagged": self.yield_flagged,
            "raw_material_cost": float(self.raw_material_cost),
            "packaging_cost": float(self.packaging_cost),
            "overhead_cost": float(self.overhead_cost),
            "total_run_cost": float(self.total_run_cost),
            "cost_per_packet": round(cpp, 2),
            "cost_per_packet_exact": round(cpp, 4),
            "selling_price": selling_price,
            "gross_margin_per_packet": margin,
            "gross_margin_pct": margin_pct,
            "status": self.status,
            "batch_code": self.batch_code,
            "expiry_date": self.expiry_date.isoformat() if self.expiry_date else None,
            "started_at": self.started_at.isoformat(),
            "completed_at": self.completed_at.isoformat() if self.completed_at else None,
            "notes": self.notes,
            "created_by_name": self.creator.name if self.creator else None,
            "consumptions": [c.to_dict() for c in self.consumptions],
            "overheads": [o.to_dict() for o in self.overheads],
            "alerts": [a.to_dict() for a in self.alerts],
        }


class ProductionConsumption(db.Model):
    __tablename__ = "production_consumptions"

    id = db.Column(Integer, primary_key=True)
    run_id = db.Column(Integer, ForeignKey("production_runs.id"), nullable=False, index=True)
    item_id = db.Column(Integer, ForeignKey("inventory_items.id"), nullable=False)
    role = db.Column(String(30), nullable=False)  # RAW_MATERIAL, PACKAGING
    planned_qty = db.Column(Numeric(14, 4), nullable=False)
    actual_qty = db.Column(Numeric(14, 4), nullable=False)
    wastage_qty = db.Column(Numeric(14, 4), nullable=False, default=Decimal("0.0000"))
    unit = db.Column(String(30), nullable=False)
    variance_qty = db.Column(Numeric(14, 4), nullable=False, default=Decimal("0.0000"))
    variance_pct = db.Column(Numeric(8, 2), nullable=False, default=Decimal("0.00"))
    is_flagged = db.Column(Boolean, default=False, nullable=False)
    unit_cost = db.Column(Numeric(14, 4), nullable=False, default=Decimal("0.0000"))
    total_cost = db.Column(Numeric(14, 2), nullable=False, default=Decimal("0.00"))

    run = db.relationship("ProductionRun", back_populates="consumptions")
    item = db.relationship("InventoryItem")

    def to_dict(self):
        return {
            "id": self.id,
            "item_id": self.item_id,
            "item_name": self.item.name if self.item else None,
            "role": self.role,
            "planned_qty": float(self.planned_qty),
            "actual_qty": float(self.actual_qty),
            "wastage_qty": float(self.wastage_qty),
            "unit": self.unit,
            "variance_qty": float(self.variance_qty),
            "variance_pct": float(self.variance_pct),
            "is_flagged": self.is_flagged,
            "unit_cost": float(self.unit_cost),
            "total_cost": float(self.total_cost),
        }


class ProductionOverhead(db.Model):
    __tablename__ = "production_overheads"

    id = db.Column(Integer, primary_key=True)
    run_id = db.Column(Integer, ForeignKey("production_runs.id"), nullable=False, index=True)
    category = db.Column(String(40), nullable=False)  # LABOUR, GAS_POWER, PACKAGING_OVERHEAD, OTHER
    description = db.Column(String(200), nullable=True)
    amount = db.Column(Numeric(14, 2), nullable=False)
    allocation_rule = db.Column(String(160), nullable=False, default="100% direct to run")
    created_by = db.Column(Integer, ForeignKey("users.id"), nullable=True)
    created_at = db.Column(DateTime, default=datetime.utcnow, nullable=False)

    run = db.relationship("ProductionRun", back_populates="overheads")

    def to_dict(self):
        return {
            "id": self.id,
            "run_id": self.run_id,
            "category": self.category,
            "description": self.description,
            "amount": float(self.amount),
            "allocation_rule": self.allocation_rule,
            "created_at": self.created_at.isoformat(),
        }


class VarianceAlert(db.Model):
    __tablename__ = "variance_alerts"

    id = db.Column(Integer, primary_key=True)
    run_id = db.Column(Integer, ForeignKey("production_runs.id"), nullable=True, index=True)
    alert_type = db.Column(String(40), nullable=False)  # YIELD_VARIANCE, MATERIAL_VARIANCE, PACKAGING_SCRAP, LOW_STOCK
    item_id = db.Column(Integer, ForeignKey("inventory_items.id"), nullable=True)
    metric_label = db.Column(String(160), nullable=False)
    expected_val = db.Column(Numeric(14, 4), nullable=False)
    actual_val = db.Column(Numeric(14, 4), nullable=False)
    variance_pct = db.Column(Numeric(8, 2), nullable=False)
    tolerance_pct = db.Column(Numeric(6, 2), nullable=False, default=Decimal("3.00"))
    severity = db.Column(String(20), nullable=False, default="WARNING")  # WARNING, CRITICAL
    is_resolved = db.Column(Boolean, default=False, nullable=False)
    resolved_by = db.Column(Integer, ForeignKey("users.id"), nullable=True)
    resolved_at = db.Column(DateTime, nullable=True)
    created_at = db.Column(DateTime, default=datetime.utcnow, nullable=False)

    run = db.relationship("ProductionRun", back_populates="alerts")
    item = db.relationship("InventoryItem")

    def to_dict(self):
        return {
            "id": self.id,
            "run_id": self.run_id,
            "run_number": self.run.run_number if self.run else None,
            "alert_type": self.alert_type,
            "item_id": self.item_id,
            "item_name": self.item.name if self.item else None,
            "metric_label": self.metric_label,
            "expected_val": float(self.expected_val),
            "actual_val": float(self.actual_val),
            "variance_pct": float(self.variance_pct),
            "tolerance_pct": float(self.tolerance_pct),
            "severity": self.severity,
            "is_resolved": self.is_resolved,
            "created_at": self.created_at.isoformat(),
        }


class SalesOrder(db.Model):
    __tablename__ = "sales_orders"

    id = db.Column(Integer, primary_key=True)
    order_number = db.Column(String(60), unique=True, nullable=False, index=True)
    customer_id = db.Column(Integer, ForeignKey("customers.id"), nullable=False, index=True)
    salesman_id = db.Column(Integer, ForeignKey("users.id"), nullable=False, index=True)
    order_date = db.Column(Date, default=date.today, nullable=False, index=True)
    status = db.Column(String(30), nullable=False, default="SUBMITTED", index=True)
    # SUBMITTED, APPROVED, REJECTED, INVOICED, DISPATCHED, PARTIAL_DISPATCH, CANCELLED
    subtotal = db.Column(Numeric(14, 2), nullable=False, default=Decimal("0.00"))
    estimated_tax = db.Column(Numeric(14, 2), nullable=False, default=Decimal("0.00"))
    estimated_total = db.Column(Numeric(14, 2), nullable=False, default=Decimal("0.00"))
    client_offline_id = db.Column(String(100), unique=True, nullable=True)
    synced_from_offline = db.Column(Boolean, default=False, nullable=False)
    notes = db.Column(Text, nullable=True)
    rejection_reason = db.Column(Text, nullable=True)
    approved_by = db.Column(Integer, ForeignKey("users.id"), nullable=True)
    approved_at = db.Column(DateTime, nullable=True)
    created_at = db.Column(DateTime, default=datetime.utcnow, nullable=False)

    customer = db.relationship("Customer")
    salesman = db.relationship("User", foreign_keys=[salesman_id])
    approver = db.relationship("User", foreign_keys=[approved_by])
    items = db.relationship("SalesOrderItem", back_populates="order", cascade="all, delete-orphan")
    invoices = db.relationship("Invoice", back_populates="order")

    def to_dict(self):
        from .services.sales_service import get_order_fifo_coverage
        coverage = get_order_fifo_coverage(self)
        line_cov_map = {l["product_id"]: l for l in coverage["lines"]}

        serialized_items = []
        for item in self.items:
            d = item.to_dict()
            cov = line_cov_map.get(item.product_id)
            if cov:
                d["available_stock"] = cov["available_packets"]
                d["reserved_stock"] = cov["reserved_packets"]
                d["shortage_qty"] = cov["shortage_packets"]
            serialized_items.append(d)

        inv = self.invoices[0] if self.invoices else None
        return {
            "id": self.id,
            "order_number": self.order_number,
            "customer_id": self.customer_id,
            "customer_name": self.customer.name if self.customer else None,
            "customer_type": self.customer.customer_type if self.customer else None,
            "customer_state": self.customer.state_name if self.customer else None,
            "customer_state_code": self.customer.state_code if self.customer else None,
            "salesman_id": self.salesman_id,
            "salesman_name": self.salesman.name if self.salesman else None,
            "order_date": self.order_date.isoformat(),
            "status": self.status,
            "subtotal": float(self.subtotal),
            "estimated_tax": float(self.estimated_tax),
            "estimated_total": float(self.estimated_total),
            "synced_from_offline": self.synced_from_offline,
            "notes": self.notes,
            "rejection_reason": self.rejection_reason,
            "approved_by_name": self.approver.name if self.approver else None,
            "approved_at": self.approved_at.isoformat() if self.approved_at else None,
            "created_at": self.created_at.isoformat(),
            "items": serialized_items,
            "stock_coverage": coverage,
            "invoice_id": inv.id if inv else None,
            "invoice_number": inv.invoice_number if inv else None,
        }


class SalesOrderItem(db.Model):
    __tablename__ = "sales_order_items"

    id = db.Column(Integer, primary_key=True)
    order_id = db.Column(Integer, ForeignKey("sales_orders.id"), nullable=False, index=True)
    product_id = db.Column(Integer, ForeignKey("products.id"), nullable=False)
    qty = db.Column(Numeric(14, 4), nullable=False)
    unit = db.Column(String(30), nullable=False, default="packet")  # packet, carton
    base_packets_qty = db.Column(Numeric(14, 4), nullable=False)
    unit_price = db.Column(Numeric(12, 2), nullable=False)
    line_total = db.Column(Numeric(14, 2), nullable=False)
    dispatched_qty = db.Column(Numeric(14, 4), nullable=False, default=Decimal("0.0000"))

    order = db.relationship("SalesOrder", back_populates="items")
    product = db.relationship("Product")

    def to_dict(self):
        avail = float(self.product.inventory_item.current_qty) if self.product and self.product.inventory_item else 0.0
        req = float(self.base_packets_qty)
        return {
            "id": self.id,
            "product_id": self.product_id,
            "product_name": self.product.name if self.product else None,
            "hsn_code": self.product.hsn_code if self.product else None,
            "gst_rate": float(self.product.gst_rate) if self.product else 5.0,
            "qty": float(self.qty),
            "unit": self.unit,
            "base_packets_qty": req,
            "unit_price": float(self.unit_price),
            "line_total": float(self.line_total),
            "dispatched_qty": float(self.dispatched_qty),
            "available_stock": avail,
            "shortage_qty": max(0.0, req - avail),
        }


class Invoice(db.Model):
    __tablename__ = "invoices"

    id = db.Column(Integer, primary_key=True)
    invoice_number = db.Column(String(60), unique=True, nullable=False, index=True)
    financial_year = db.Column(String(20), nullable=False)
    order_id = db.Column(Integer, ForeignKey("sales_orders.id"), nullable=True, index=True)
    customer_id = db.Column(Integer, ForeignKey("customers.id"), nullable=False, index=True)
    customer_snapshot = db.Column(JSON, nullable=True)
    company_snapshot = db.Column(JSON, nullable=True)
    invoice_date = db.Column(Date, default=date.today, nullable=False, index=True)
    due_date = db.Column(Date, nullable=True)
    place_of_supply_state = db.Column(String(80), nullable=False)
    place_of_supply_code = db.Column(String(5), nullable=False)
    is_interstate = db.Column(Boolean, nullable=False, default=False)
    taxable_value = db.Column(Numeric(14, 2), nullable=False)
    cgst_amount = db.Column(Numeric(14, 2), nullable=False, default=Decimal("0.00"))
    sgst_amount = db.Column(Numeric(14, 2), nullable=False, default=Decimal("0.00"))
    igst_amount = db.Column(Numeric(14, 2), nullable=False, default=Decimal("0.00"))
    total_amount = db.Column(Numeric(14, 2), nullable=False)
    paid_amount = db.Column(Numeric(14, 2), nullable=False, default=Decimal("0.00"))
    balance_due = db.Column(Numeric(14, 2), nullable=False)
    payment_status = db.Column(String(30), nullable=False, default="UNPAID")  # UNPAID, PARTIAL, PAID, CANCELLED
    dispatch_status = db.Column(String(30), nullable=False, default="PENDING")  # PENDING, PARTIAL, DISPATCHED
    dispatched_at = db.Column(DateTime, nullable=True)
    dispatched_by = db.Column(Integer, ForeignKey("users.id"), nullable=True)
    vehicle_no = db.Column(String(50), nullable=True)
    driver_name = db.Column(String(100), nullable=True)
    tracking_ref = db.Column(String(100), nullable=True)
    delivery_status = db.Column(String(30), nullable=False, default="PENDING")  # PENDING, IN_TRANSIT, DELIVERED
    delivered_at = db.Column(DateTime, nullable=True)
    dispatch_notes = db.Column(Text, nullable=True)
    eway_bill_json = db.Column(JSON, nullable=True)
    irn_mock_hash = db.Column(String(120), nullable=True)
    created_by = db.Column(Integer, ForeignKey("users.id"), nullable=True)
    created_at = db.Column(DateTime, default=datetime.utcnow, nullable=False)

    order = db.relationship("SalesOrder", back_populates="invoices")
    customer = db.relationship("Customer")
    items = db.relationship("InvoiceItem", back_populates="invoice", cascade="all, delete-orphan")
    payments = db.relationship("Payment", back_populates="invoice")
    credit_notes = db.relationship("CreditNote", back_populates="invoice")
    dispatches = db.relationship("DispatchRecord", back_populates="invoice", cascade="all, delete-orphan")

    @property
    def billed_customer(self):
        snap = self.customer_snapshot or {}
        customer = self.customer
        return {
            "name": snap.get("name") or (customer.name if customer else "Unknown"),
            "gstin": snap.get("gstin") if "gstin" in snap else (customer.gstin if customer else None),
            "phone": snap.get("phone") if "phone" in snap else (customer.phone if customer else None),
            "email": snap.get("email") if "email" in snap else (customer.email if customer else None),
            "address": snap.get("address") if "address" in snap else (customer.address if customer else None),
            "city": snap.get("city") if "city" in snap else (customer.city if customer else None),
        }

    def to_dict(self):
        return {
            "id": self.id,
            "invoice_number": self.invoice_number,
            "financial_year": self.financial_year,
            "order_id": self.order_id,
            "order_number": self.order.order_number if self.order else None,
            "customer_id": self.customer_id,
            "customer_name": self.billed_customer["name"],
            "customer_gstin": self.billed_customer["gstin"],
            "customer_phone": self.billed_customer["phone"],
            "customer_email": self.billed_customer["email"],
            "customer_address": self.billed_customer["address"],
            "company_snapshot": self.company_snapshot,
            "invoice_date": self.invoice_date.isoformat(),
            "due_date": self.due_date.isoformat() if self.due_date else None,
            "place_of_supply_state": self.place_of_supply_state,
            "place_of_supply_code": self.place_of_supply_code,
            "is_interstate": self.is_interstate,
            "taxable_value": float(self.taxable_value),
            "cgst_amount": float(self.cgst_amount),
            "sgst_amount": float(self.sgst_amount),
            "igst_amount": float(self.igst_amount),
            "total_amount": float(self.total_amount),
            "paid_amount": float(self.paid_amount),
            "balance_due": float(self.balance_due),
            "payment_status": self.payment_status,
            "dispatch_status": self.dispatch_status,
            "dispatched_at": self.dispatched_at.isoformat() if self.dispatched_at else None,
            "vehicle_no": self.vehicle_no,
            "driver_name": self.driver_name,
            "tracking_ref": self.tracking_ref,
            "delivery_status": self.delivery_status or "PENDING",
            "delivered_at": self.delivered_at.isoformat() if self.delivered_at else None,
            "dispatch_notes": self.dispatch_notes,
            "eway_bill_json": self.eway_bill_json,
            "irn_mock_hash": self.irn_mock_hash,
            "created_at": self.created_at.isoformat(),
            "items": [i.to_dict() for i in self.items],
            "credit_notes": [cn.to_dict() for cn in self.credit_notes],
            "dispatches": [d.to_dict() for d in self.dispatches],
        }


class InvoiceItem(db.Model):
    __tablename__ = "invoice_items"

    id = db.Column(Integer, primary_key=True)
    invoice_id = db.Column(Integer, ForeignKey("invoices.id"), nullable=False, index=True)
    product_id = db.Column(Integer, ForeignKey("products.id"), nullable=False)
    product_name_snapshot = db.Column(String(160), nullable=True)
    hsn_code = db.Column(String(20), nullable=False)
    qty = db.Column(Numeric(14, 4), nullable=False)
    dispatched_qty = db.Column(Numeric(14, 4), nullable=False, default=Decimal("0.0000"))
    unit_price = db.Column(Numeric(12, 2), nullable=False)
    taxable_value = db.Column(Numeric(14, 2), nullable=False)
    gst_rate = db.Column(Numeric(5, 2), nullable=False)
    cgst_rate = db.Column(Numeric(5, 2), nullable=False, default=Decimal("0.00"))
    cgst_amount = db.Column(Numeric(14, 2), nullable=False, default=Decimal("0.00"))
    sgst_rate = db.Column(Numeric(5, 2), nullable=False, default=Decimal("0.00"))
    sgst_amount = db.Column(Numeric(14, 2), nullable=False, default=Decimal("0.00"))
    igst_rate = db.Column(Numeric(5, 2), nullable=False, default=Decimal("0.00"))
    igst_amount = db.Column(Numeric(14, 2), nullable=False, default=Decimal("0.00"))
    total_amount = db.Column(Numeric(14, 2), nullable=False)

    invoice = db.relationship("Invoice", back_populates="items")
    product = db.relationship("Product")

    @property
    def billed_product_name(self):
        return self.product_name_snapshot or (self.product.name if self.product else f"Product #{self.product_id}")

    def to_dict(self):
        dispatched = float(self.dispatched_qty or 0)
        qty_f = float(self.qty)
        return {
            "id": self.id,
            "product_id": self.product_id,
            "product_name": self.billed_product_name,
            "hsn_code": self.hsn_code,
            "qty": qty_f,
            "dispatched_qty": dispatched,
            "remaining_dispatch_qty": max(0.0, round(qty_f - dispatched, 4)),
            "unit_price": float(self.unit_price),
            "taxable_value": float(self.taxable_value),
            "gst_rate": float(self.gst_rate),
            "cgst_rate": float(self.cgst_rate),
            "cgst_amount": float(self.cgst_amount),
            "sgst_rate": float(self.sgst_rate),
            "sgst_amount": float(self.sgst_amount),
            "igst_rate": float(self.igst_rate),
            "igst_amount": float(self.igst_amount),
            "total_amount": float(self.total_amount),
        }


class DispatchRecord(db.Model):
    __tablename__ = "dispatch_records"

    id = db.Column(Integer, primary_key=True)
    dispatch_number = db.Column(String(60), unique=True, nullable=False, index=True)
    invoice_id = db.Column(Integer, ForeignKey("invoices.id"), nullable=False, index=True)
    dispatch_date = db.Column(Date, default=date.today, nullable=False)
    vehicle_no = db.Column(String(50), nullable=True)
    driver_name = db.Column(String(100), nullable=True)
    tracking_ref = db.Column(String(100), nullable=True)
    notes = db.Column(Text, nullable=True)
    items_json = db.Column(JSON, nullable=False)
    delivery_status = db.Column(String(30), nullable=False, default="IN_TRANSIT")
    delivered_at = db.Column(DateTime, nullable=True)
    dispatched_by = db.Column(Integer, ForeignKey("users.id"), nullable=True)
    created_at = db.Column(DateTime, default=datetime.utcnow, nullable=False)

    invoice = db.relationship("Invoice", back_populates="dispatches")
    dispatcher = db.relationship("User")

    def to_dict(self):
        return {
            "id": self.id,
            "dispatch_number": self.dispatch_number,
            "invoice_id": self.invoice_id,
            "dispatch_date": self.dispatch_date.isoformat(),
            "vehicle_no": self.vehicle_no,
            "driver_name": self.driver_name,
            "tracking_ref": self.tracking_ref,
            "notes": self.notes,
            "items": self.items_json,
            "delivery_status": self.delivery_status,
            "delivered_at": self.delivered_at.isoformat() if self.delivered_at else None,
            "dispatched_by_name": self.dispatcher.name if self.dispatcher else None,
            "created_at": self.created_at.isoformat(),
        }


class CreditNote(db.Model):
    __tablename__ = "credit_notes"

    id = db.Column(Integer, primary_key=True)
    credit_note_number = db.Column(String(60), unique=True, nullable=False)
    invoice_id = db.Column(Integer, ForeignKey("invoices.id"), nullable=False, index=True)
    reason = db.Column(Text, nullable=False)
    taxable_value = db.Column(Numeric(14, 2), nullable=False)
    cgst_amount = db.Column(Numeric(14, 2), nullable=False, default=Decimal("0.00"))
    sgst_amount = db.Column(Numeric(14, 2), nullable=False, default=Decimal("0.00"))
    igst_amount = db.Column(Numeric(14, 2), nullable=False, default=Decimal("0.00"))
    total_amount = db.Column(Numeric(14, 2), nullable=False)
    restock_goods = db.Column(Boolean, default=True, nullable=False)
    created_by = db.Column(Integer, ForeignKey("users.id"), nullable=True)
    created_at = db.Column(DateTime, default=datetime.utcnow, nullable=False)

    invoice = db.relationship("Invoice", back_populates="credit_notes")

    def to_dict(self):
        return {
            "id": self.id,
            "credit_note_number": self.credit_note_number,
            "invoice_id": self.invoice_id,
            "reason": self.reason,
            "taxable_value": float(self.taxable_value),
            "cgst_amount": float(self.cgst_amount),
            "sgst_amount": float(self.sgst_amount),
            "igst_amount": float(self.igst_amount),
            "total_amount": float(self.total_amount),
            "restock_goods": self.restock_goods,
            "created_at": self.created_at.isoformat(),
        }


class Payment(db.Model):
    __tablename__ = "payments"

    id = db.Column(Integer, primary_key=True)
    payment_number = db.Column(String(60), unique=True, nullable=False, index=True)
    customer_id = db.Column(Integer, ForeignKey("customers.id"), nullable=False, index=True)
    invoice_id = db.Column(Integer, ForeignKey("invoices.id"), nullable=False, index=True)
    payment_date = db.Column(Date, default=date.today, nullable=False)
    amount = db.Column(Numeric(14, 2), nullable=False)
    mode = db.Column(String(30), nullable=False, default="UPI")  # UPI, NEFT_RTGS, CASH, CHEQUE
    reference_no = db.Column(String(80), nullable=True)
    notes = db.Column(Text, nullable=True)
    recorded_by = db.Column(Integer, ForeignKey("users.id"), nullable=True)
    created_at = db.Column(DateTime, default=datetime.utcnow, nullable=False)

    customer = db.relationship("Customer")
    invoice = db.relationship("Invoice", back_populates="payments")
    recorder = db.relationship("User")

    def to_dict(self):
        return {
            "id": self.id,
            "payment_number": self.payment_number,
            "customer_id": self.customer_id,
            "customer_name": self.customer.name if self.customer else None,
            "invoice_id": self.invoice_id,
            "invoice_number": self.invoice.invoice_number if self.invoice else None,
            "payment_date": self.payment_date.isoformat(),
            "amount": float(self.amount),
            "mode": self.mode,
            "reference_no": self.reference_no,
            "notes": self.notes,
            "recorded_by_name": self.recorder.name if self.recorder else None,
            "created_at": self.created_at.isoformat(),
        }


class AuditLog(db.Model):
    __tablename__ = "audit_logs"

    id = db.Column(Integer, primary_key=True)
    entity_type = db.Column(String(50), nullable=False, index=True)
    entity_id = db.Column(Integer, nullable=True)
    action = db.Column(String(50), nullable=False)
    user_id = db.Column(Integer, ForeignKey("users.id"), nullable=True)
    user_email = db.Column(String(150), nullable=True)
    user_role = db.Column(String(40), nullable=True)
    before_json = db.Column(JSON, nullable=True)
    after_json = db.Column(JSON, nullable=True)
    reason = db.Column(Text, nullable=True)
    created_at = db.Column(DateTime, default=datetime.utcnow, nullable=False, index=True)

    def to_dict(self):
        return {
            "id": self.id,
            "entity_type": self.entity_type,
            "entity_id": self.entity_id,
            "action": self.action,
            "user_id": self.user_id,
            "user_email": self.user_email,
            "user_role": self.user_role,
            "before_json": self.before_json,
            "after_json": self.after_json,
            "reason": self.reason,
            "created_at": self.created_at.isoformat(),
        }


class DocumentSequence(db.Model):
    """Transactional counters for unique business document numbers across workers."""

    __tablename__ = "document_sequences"

    key = db.Column(String(80), primary_key=True)
    next_value = db.Column(Integer, nullable=False)
