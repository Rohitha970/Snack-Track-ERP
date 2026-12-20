from datetime import date, timedelta
from decimal import Decimal
import os

from .extensions import db, bcrypt
from .models import (
    AuditLog,
    BOM,
    BOMItem,
    CreditNote,
    Customer,
    CustomerPrice,
    DispatchRecord,
    DocumentSequence,
    FactorySettings,
    InventoryItem,
    Invoice,
    InvoiceItem,
    ItemBatch,
    Payment,
    Product,
    ProductionConsumption,
    ProductionOverhead,
    ProductionRun,
    Purchase,
    PurchaseItem,
    PurchaseOrder,
    PurchaseOrderItem,
    SalesOrder,
    SalesOrderItem,
    StockLedger,
    Supplier,
    SupplierPayment,
    User,
    VarianceAlert,
)
from .services.inventory_service import record_stock_movement


def seed_benchmark_data(reset: bool = False):
    """
    Loads the exact NIT Trichy Section 5 Benchmark Master Data and opening balances.
    Safe to run repeatedly: if data already exists and reset=False, skips seeding.
    """
    if not reset and User.query.first() is not None:
        return

    if reset and os.getenv("FLASK_ENV", "development").lower() == "production":
        raise RuntimeError(
            "Benchmark reset is disabled in production to protect business records"
        )

    if reset:
        for model in (
            DocumentSequence,
            AuditLog,
            VarianceAlert,
            ProductionOverhead,
            ProductionConsumption,
            ProductionRun,
            Payment,
            SupplierPayment,
            CreditNote,
            DispatchRecord,
            InvoiceItem,
            Invoice,
            SalesOrderItem,
            SalesOrder,
            PurchaseItem,
            Purchase,
            PurchaseOrderItem,
            PurchaseOrder,
            StockLedger,
            ItemBatch,
            BOMItem,
            BOM,
            CustomerPrice,
            Product,
            InventoryItem,
            Customer,
            Supplier,
            FactorySettings,
            User,
        ):
            db.session.query(model).delete()

        db.session.commit()

    pw = bcrypt.generate_password_hash("snack123").decode("utf-8")

    users = {
        "owner": User(
            name="Raghavan Nair",
            email="owner@snacktrack.in",
            password_hash=pw,
            role="owner",
            phone="9842400001",
            territory="HQ Tiruchirappalli",
        ),
        "admin": User(
            name="Karthik Subramanian",
            email="admin@snacktrack.in",
            password_hash=pw,
            role="admin",
            phone="9842400002",
            territory="Billing & Dispatch Desk",
        ),
        "salesman_a": User(
            name="Arun Kumar (Salesman A)",
            email="salesman.a@snacktrack.in",
            password_hash=pw,
            role="salesman",
            phone="9842400003",
            territory="Tamil Nadu Zone",
        ),
        "salesman_b": User(
            name="Balaji S (Salesman B)",
            email="salesman.b@snacktrack.in",
            password_hash=pw,
            role="salesman",
            phone="9842400004",
            territory="Karnataka Zone",
        ),
        "supervisor": User(
            name="Meenakshi Sundaram",
            email="supervisor@snacktrack.in",
            password_hash=pw,
            role="production_supervisor",
            phone="9842400005",
            territory="Production Floor",
        ),
        "auditor": User(
            name="CA Venkataraman",
            email="auditor@snacktrack.in",
            password_hash=pw,
            role="auditor",
            phone="9842400006",
            territory="External Audit & Accounts",
        ),
    }

    for u in users.values():
        db.session.add(u)

    db.session.flush()

    settings = FactorySettings(
        company_name="SnackTrack Foods Pvt. Ltd.",
        gstin="33AABCS1429B1Z5",
        state_name="Tamil Nadu",
        state_code="33",
        address="Plot 42, SIDCO Industrial Estate, Tiruchirappalli, Tamil Nadu - 620015",
        phone="+91 431 2458900",
        email="accounts@snacktrack.in",
        financial_year="2026-27",
        variance_tolerance_pct=Decimal("3.00"),
        costing_method="WEIGHTED_AVERAGE",
        overhead_rule=(
            "Direct labour & gas/power assigned 100% to each production run "
            "divided by actual good packets"
        ),
        invoice_prefix="ST",
        next_invoice_seq=1,
    )

    db.session.add(settings)

    suppliers = [
        Supplier(
            name="Sri Lakshmi Flour Mills",
            gstin="33AAACS1111A1Z1",
            state_name="Tamil Nadu",
            state_code="33",
            city="Tiruchirappalli",
            phone="9443111101",
        ),
        Supplier(
            name="Cauvery Oil Traders",
            gstin="33AAACC2222B1Z2",
            state_name="Tamil Nadu",
            state_code="33",
            city="Erode",
            phone="9443111102",
        ),
        Supplier(
            name="Madurai Spice House",
            gstin="33AAACM3333C1Z3",
            state_name="Tamil Nadu",
            state_code="33",
            city="Madurai",
            phone="9443111103",
        ),
        Supplier(
            name="Coimbatore PackTech",
            gstin="33AAACP4444D1Z4",
            state_name="Tamil Nadu",
            state_code="33",
            city="Coimbatore",
            phone="9443111104",
        ),
    ]

    for s in suppliers:
        db.session.add(s)

    customers = [
        Customer(
            name="Retailer A",
            customer_type="RETAILER",
            gstin="33AABCR2222B1Z2",
            state_name="Tamil Nadu",
            state_code="33",
            city="Chennai",
            address="14 T. Nagar Main Road, Chennai",
            phone="9840123451",
            email="retailera@example.in",
            assigned_salesman_id=users["salesman_a"].id,
        ),
        Customer(
            name="Distributor B",
            customer_type="DISTRIBUTOR",
            gstin="29AABCN3333C1Z3",
            state_name="Karnataka",
            state_code="29",
            city="Bengaluru",
            address="88 APMC Yard, Yeshwanthpur, Bengaluru",
            phone="9845123452",
            email="distributorb@example.in",
            assigned_salesman_id=users["salesman_b"].id,
        ),
        Customer(
            name="Kaveri Provision Stores",
            customer_type="RETAILER",
            gstin="33AABCK4444D1Z4",
            state_name="Tamil Nadu",
            state_code="33",
            city="Tiruchirappalli",
            address="21 Thillai Nagar, Trichy",
            phone="9842123453",
            assigned_salesman_id=users["salesman_a"].id,
        ),
        Customer(
            name="Deccan Mart Agencies",
            customer_type="DISTRIBUTOR",
            gstin="29AABCD5555E1Z5",
            state_name="Karnataka",
            state_code="29",
            city="Mysuru",
            address="5 Sayyaji Rao Road, Mysuru",
            phone="9845123454",
            assigned_salesman_id=users["salesman_b"].id,
        ),
    ]

    for c in customers:
        db.session.add(c)

    db.session.flush()

    flour = InventoryItem(
        sku="RM-FLR-001",
        name="Flour",
        item_type="RAW_MATERIAL",
        base_unit="kg",
        conversion_json={"g": 0.001, "kg": 1},
        reorder_level=Decimal("50"),
        hsn_code="11010000",
        gst_rate=Decimal("0"),
    )

    oil = InventoryItem(
        sku="RM-OIL-001",
        name="Cooking oil",
        item_type="RAW_MATERIAL",
        base_unit="litre",
        conversion_json={"ml": 0.001, "litre": 1},
        reorder_level=Decimal("15"),
        hsn_code="15121910",
        gst_rate=Decimal("5"),
    )

    spice = InventoryItem(
        sku="RM-SPC-001",
        name="Salt and spice mix",
        item_type="RAW_MATERIAL",
        base_unit="kg",
        conversion_json={"g": 0.001, "kg": 1},
        reorder_level=Decimal("3"),
        hsn_code="09109100",
        gst_rate=Decimal("5"),
    )

    pouch_200 = InventoryItem(
        sku="PKG-PCH-200",
        name="200 g pouch",
        item_type="PACKAGING",
        base_unit="piece",
        reorder_level=Decimal("200"),
        hsn_code="39232100",
        gst_rate=Decimal("18"),
    )

    carton = InventoryItem(
        sku="PKG-CTN-020",
        name="Carton (holds 20 packets)",
        item_type="PACKAGING",
        base_unit="piece",
        reorder_level=Decimal("15"),
        hsn_code="48191010",
        gst_rate=Decimal("18"),
    )

    besan = InventoryItem(
        sku="RM-BES-001",
        name="Besan (Gram Flour)",
        item_type="RAW_MATERIAL",
        base_unit="kg",
        reorder_level=Decimal("20"),
        hsn_code="11061000",
        gst_rate=Decimal("0"),
    )

    banana = InventoryItem(
        sku="RM-BAN-001",
        name="Raw Nendran Banana",
        item_type="RAW_MATERIAL",
        base_unit="kg",
        reorder_level=Decimal("20"),
        hsn_code="08039010",
        gst_rate=Decimal("0"),
    )

    pouch_250 = InventoryItem(
        sku="PKG-PCH-250",
        name="250 g pouch",
        item_type="PACKAGING",
        base_unit="piece",
        reorder_level=Decimal("100"),
        hsn_code="39232100",
        gst_rate=Decimal("18"),
    )

    fg_murukku = InventoryItem(
        sku="FG-MRK-200",
        name="Murukku 200 g",
        item_type="FINISHED_GOOD",
        base_unit="packet",
        conversion_json={"carton": 20},
        reorder_level=Decimal("60"),
        hsn_code="19059090",
        gst_rate=Decimal("5"),
    )

    fg_mixture = InventoryItem(
        sku="FG-MIX-250",
        name="Madras Mixture 250 g",
        item_type="FINISHED_GOOD",
        base_unit="packet",
        conversion_json={"carton": 20},
        reorder_level=Decimal("40"),
        hsn_code="19059090",
        gst_rate=Decimal("5"),
    )

    fg_chips = InventoryItem(
        sku="FG-CHP-150",
        name="Nendran Banana Chips 150 g",
        item_type="FINISHED_GOOD",
        base_unit="packet",
        conversion_json={"carton": 24},
        reorder_level=Decimal("40"),
        hsn_code="20089999",
        gst_rate=Decimal("5"),
    )

    for item in (
        flour,
        oil,
        spice,
        pouch_200,
        carton,
        besan,
        banana,
        pouch_250,
        fg_murukku,
        fg_mixture,
        fg_chips,
    ):
        db.session.add(item)

    db.session.flush()

    today = date.today()

    openings = [
        (flour, "100", "42.00", "FLR-OPEN-01", today + timedelta(days=150)),
        (oil, "30", "140.00", "OIL-OPEN-01", today + timedelta(days=180)),
        (spice, "5", "200.00", "SPC-OPEN-01", today + timedelta(days=240)),
        (pouch_200, "500", "2.50", "PCH200-OPEN-01", None),
        (carton, "30", "15.00", "CTN-OPEN-01", None),
        (besan, "60", "75.00", "BES-OPEN-01", today + timedelta(days=120)),
        (banana, "50", "55.00", "BAN-OPEN-01", today + timedelta(days=14)),
        (pouch_250, "300", "3.00", "PCH250-OPEN-01", None),
        (fg_murukku, "50", "31.50", "MRK-OPEN-01", today + timedelta(days=90)),
        (fg_mixture, "40", "40.00", "MIX-OPEN-01", today + timedelta(days=90)),
        (fg_chips, "30", "34.00", "CHP-OPEN-01", today + timedelta(days=60)),
    ]

    for item, qty, rate, batch_no, exp in openings:
        record_stock_movement(
            item_id=item.id,
            movement_type="OPENING",
            delta_qty=Decimal(qty),
            unit_cost=Decimal(rate),
            source_type="OPENING",
            source_id=item.id,
            source_ref=f"OPEN-{item.sku}",
            user=users["admin"],
            notes="Section 5 opening stock balance",
            batch_number=batch_no,
            mfg_date=today,
            expiry_date=exp,
        )

    p_murukku = Product(
        item_id=fg_murukku.id,
        name="Murukku 200 g",
        pack_size_label="200 g",
        pack_weight_grams=Decimal("200"),
        packets_per_carton=20,
        selling_price=Decimal("50.00"),
        hsn_code="19059090",
        gst_rate=Decimal("5.00"),
    )

    p_mixture = Product(
        item_id=fg_mixture.id,
        name="Madras Mixture 250 g",
        pack_size_label="250 g",
        pack_weight_grams=Decimal("250"),
        packets_per_carton=20,
        selling_price=Decimal("65.00"),
        hsn_code="19059090",
        gst_rate=Decimal("5.00"),
    )

    p_chips = Product(
        item_id=fg_chips.id,
        name="Nendran Banana Chips 150 g",
        pack_size_label="150 g",
        pack_weight_grams=Decimal("150"),
        packets_per_carton=24,
        selling_price=Decimal("55.00"),
        hsn_code="20089999",
        gst_rate=Decimal("5.00"),
    )

    for p in (p_murukku, p_mixture, p_chips):
        db.session.add(p)

    db.session.flush()

    bom_murukku = BOM(
        product_id=p_murukku.id,
        version="v1.0",
        batch_name="Standard 40kg Flour Batch",
        expected_output_qty=Decimal("200"),
        expected_unit="packet",
        is_active=True,
        notes=(
            "Benchmark BOM: 40 kg flour + 10 L oil + 1.2 kg spice mix "
            "+ 200 pouches + 10 cartons -> 200 packets"
        ),
    )

    db.session.add(bom_murukku)
    db.session.flush()

    for inv_i, qty, unit, role in (
        (flour, "40", "kg", "RAW_MATERIAL"),
        (oil, "10", "litre", "RAW_MATERIAL"),
        (spice, "1.2", "kg", "RAW_MATERIAL"),
        (pouch_200, "200", "piece", "PACKAGING"),
        (carton, "10", "piece", "PACKAGING"),
    ):
        db.session.add(
            BOMItem(
                bom_id=bom_murukku.id,
                item_id=inv_i.id,
                qty_per_batch=Decimal(qty),
                unit=unit,
                role=role,
            )
        )

    bom_mixture = BOM(
        product_id=p_mixture.id,
        version="v1.0",
        batch_name="Standard 30kg Besan Mixture Batch",
        expected_output_qty=Decimal("160"),
        expected_unit="packet",
        is_active=True,
    )

    db.session.add(bom_mixture)
    db.session.flush()

    for inv_i, qty, unit, role in (
        (besan, "30", "kg", "RAW_MATERIAL"),
        (oil, "8", "litre", "RAW_MATERIAL"),
        (spice, "2", "kg", "RAW_MATERIAL"),
        (pouch_250, "160", "piece", "PACKAGING"),
        (carton, "8", "piece", "PACKAGING"),
    ):
        db.session.add(
            BOMItem(
                bom_id=bom_mixture.id,
                item_id=inv_i.id,
                qty_per_batch=Decimal(qty),
                unit=unit,
                role=role,
            )
        )

    db.session.commit()


def bootstrap_production_database(app):
    """
    Creates the initial owner and academic demo factory settings
    on a new production database.
    Existing records are preserved.
    """

    has_users = User.query.first() is not None
    has_settings = FactorySettings.query.first() is not None

    if not has_users:
        email = app.config.get("BOOTSTRAP_OWNER_EMAIL", "").strip().lower()
        name = app.config.get("BOOTSTRAP_OWNER_NAME", "").strip()
        password = app.config.get("BOOTSTRAP_OWNER_PASSWORD", "")

        if (
            not email
            or not name
            or len(password) < 16
            or "replace-with" in password.lower()
        ):
            raise RuntimeError(
                "A new production database requires BOOTSTRAP_OWNER_EMAIL, "
                "BOOTSTRAP_OWNER_NAME, and a private BOOTSTRAP_OWNER_PASSWORD "
                "of at least 16 characters"
            )

    settings_values = {
        "company_name": app.config.get(
            "FACTORY_NAME", "SnackTrack Foods - Academic Demo"
        ).strip(),
        "gstin": "NOT REGISTERED",
        "state_name": app.config.get("FACTORY_STATE", "Tamil Nadu").strip(),
        "state_code": app.config.get("FACTORY_STATE_CODE", "33").strip(),
        "address": "Academic project - demonstration only",
    }

    if not has_users:
        db.session.add(
            User(
                name=name,
                email=email,
                password_hash=bcrypt.generate_password_hash(password).decode("utf-8"),
                role="owner",
                is_active=True,
            )
        )

    if not has_settings:
        db.session.add(
            FactorySettings(
                **settings_values,
                phone=None,
                email=None,
            )
        )

    db.session.commit()


def initialize_database(app):
    from .migrations import run_safe_migrations

    with app.app_context():
        run_safe_migrations()

        if app.config.get("FLASK_ENV", "development").lower() == "production":
            bootstrap_production_database(app)
            print(
                "Production schema verified; existing business records preserved."
            )
        else:
            seed_benchmark_data(reset=False)
            print(
                "Development benchmark data verified; existing records preserved."
            )


if __name__ == "__main__":
    from . import create_app

    app = create_app()
    initialize_database(app)