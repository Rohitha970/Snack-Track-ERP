from decimal import Decimal
from sqlalchemy import func
from flask import Blueprint, request, jsonify
from ..extensions import db
from ..models import (
    BOM,
    BOMItem,
    Customer,
    CustomerPrice,
    FactorySettings,
    InventoryItem,
    Product,
    Supplier,
)
from ..utils import D, q_money, q_qty, convert_unit, get_current_user, role_required, log_audit
from ..services.document_sequence import next_document_sequence

masters_bp = Blueprint("masters", __name__, url_prefix="/api")


def _duplicate_party(query, name, gstin, exclude_id=None):
    """Check business identifiers without requiring a destructive legacy-data migration."""
    name_key = (name or "").strip().casefold()
    gstin_key = (gstin or "").strip().upper()
    rows = query.all()
    for row in rows:
        if exclude_id is not None and row.id == exclude_id:
            continue
        if name_key and row.name.strip().casefold() == name_key:
            return "A record with this name already exists"
        if gstin_key and (row.gstin or "").strip().upper() == gstin_key:
            return "A record with this GSTIN already exists"
    return None


@masters_bp.get("/settings")
@role_required()
def get_settings():
    s = FactorySettings.query.first()
    return jsonify({"settings": s.to_dict() if s else None})


@masters_bp.put("/settings")
@role_required("owner", "admin")
def update_settings():
    user = get_current_user()
    s = FactorySettings.query.first()
    data = request.get_json(silent=True) or {}
    before = s.to_dict()
    for field in ("company_name", "gstin", "state_name", "state_code", "address", "phone", "email", "financial_year", "costing_method", "overhead_rule"):
        if field in data:
            setattr(s, field, data[field])
    if "variance_tolerance_pct" in data:
        s.variance_tolerance_pct = D(data["variance_tolerance_pct"])
    log_audit("SETTINGS", s.id, "UPDATE", user, before_data=before, after_data=s.to_dict())
    db.session.commit()
    return jsonify({"settings": s.to_dict()})


@masters_bp.get("/customers")
@role_required()
def list_customers():
    user = get_current_user()
    q = Customer.query
    if user.role == "salesman":
        q = q.filter(db.or_(Customer.assigned_salesman_id == user.id, Customer.assigned_salesman_id.is_(None)))
    customers = q.order_by(Customer.id.asc()).all()
    return jsonify({"customers": [c.to_dict() for c in customers]})


@masters_bp.post("/customers")
@role_required("owner", "admin", "salesman")
def create_customer():
    user = get_current_user()
    data = request.get_json(silent=True) or {}
    if not data.get("name"):
        return jsonify({"error": "Customer name is required"}), 400
    duplicate = _duplicate_party(Customer.query, data["name"], data.get("gstin"))
    if duplicate:
        return jsonify({"error": duplicate}), 409
    c = Customer(
        name=data["name"].strip(),
        customer_type=data.get("customer_type", "RETAILER"),
        gstin=data.get("gstin"),
        state_name=data.get("state_name", "Tamil Nadu"),
        state_code=str(data.get("state_code", "33")),
        city=data.get("city"),
        address=data.get("address"),
        phone=data.get("phone"),
        email=data.get("email"),
        credit_limit=q_money(data.get("credit_limit", 100000)),
        assigned_salesman_id=data.get("assigned_salesman_id") or (user.id if user.role == "salesman" else None),
    )
    db.session.add(c)
    db.session.flush()
    log_audit("CUSTOMER", c.id, "CREATE", user, after_data=c.to_dict())
    db.session.commit()
    return jsonify({"customer": c.to_dict()}), 201


@masters_bp.put("/customers/<int:cid>")
@role_required("owner", "admin")
def update_customer(cid):
    user = get_current_user()
    c = db.session.get(Customer, cid)
    if not c:
        return jsonify({"error": "Customer not found"}), 404
    data = request.get_json(silent=True) or {}
    before = c.to_dict()
    duplicate = _duplicate_party(Customer.query, data.get("name", c.name), data.get("gstin", c.gstin), exclude_id=c.id)
    if duplicate:
        return jsonify({"error": duplicate}), 409
    for f in ("name", "customer_type", "gstin", "state_name", "state_code", "city", "address", "phone", "email", "is_active"):
        if f in data:
            setattr(c, f, data[f])
    if "credit_limit" in data:
        c.credit_limit = q_money(data["credit_limit"])
    log_audit("CUSTOMER", c.id, "UPDATE", user, before_data=before, after_data=c.to_dict())
    db.session.commit()
    return jsonify({"customer": c.to_dict()})


@masters_bp.get("/customer-prices")
@role_required()
def list_customer_prices():
    user = get_current_user()
    if user.role not in ("owner", "admin"):
        return jsonify({"error": "Access denied"}), 403
    customer_id = request.args.get("customer_id", type=int)
    q = CustomerPrice.query
    if customer_id:
        q = q.filter_by(customer_id=customer_id)
    rows = q.order_by(CustomerPrice.id.desc()).all()
    return jsonify({"customer_prices": [r.to_dict() for r in rows]})


@masters_bp.post("/customer-prices")
@role_required("owner", "admin")
def upsert_customer_price():
    user = get_current_user()
    data = request.get_json(silent=True) or {}
    cid = data.get("customer_id")
    pid = data.get("product_id")
    price = data.get("custom_price")
    if not cid or not pid or price is None:
        return jsonify({"error": "customer_id, product_id, and custom_price are required"}), 400
    c_price = q_money(price)
    if c_price <= Decimal("0"):
        return jsonify({"error": "custom_price must be positive"}), 400

    existing = CustomerPrice.query.filter_by(customer_id=int(cid), product_id=int(pid)).first()
    if existing:
        before = existing.to_dict()
        existing.custom_price = c_price
        log_audit("CUSTOMER_PRICE", existing.id, "UPDATE", user, before_data=before, after_data=existing.to_dict())
        db.session.commit()
        return jsonify({"customer_price": existing.to_dict()})

    cp = CustomerPrice(customer_id=int(cid), product_id=int(pid), custom_price=c_price)
    db.session.add(cp)
    db.session.flush()
    log_audit("CUSTOMER_PRICE", cp.id, "CREATE", user, after_data=cp.to_dict())
    db.session.commit()
    return jsonify({"customer_price": cp.to_dict()}), 201


@masters_bp.delete("/customer-prices/<int:cpid>")
@role_required("owner", "admin")
def delete_customer_price(cpid):
    user = get_current_user()
    cp = db.session.get(CustomerPrice, cpid)
    if not cp:
        return jsonify({"error": "Customer price not found"}), 404
    snap = cp.to_dict()
    db.session.delete(cp)
    log_audit("CUSTOMER_PRICE", cpid, "DELETE", user, before_data=snap)
    db.session.commit()
    return jsonify({"deleted": True})


@masters_bp.get("/suppliers")
@role_required()
def list_suppliers():
    user = get_current_user()
    if user.role not in ("owner", "admin", "production_supervisor", "auditor"):
        return jsonify({"error": "Access denied"}), 403
    suppliers = Supplier.query.order_by(Supplier.id.asc()).all()
    return jsonify({"suppliers": [s.to_dict() for s in suppliers]})


@masters_bp.post("/suppliers")
@role_required("owner", "admin", "production_supervisor")
def create_supplier():
    user = get_current_user()
    data = request.get_json(silent=True) or {}
    if not data.get("name"):
        return jsonify({"error": "Supplier name is required"}), 400
    duplicate = _duplicate_party(Supplier.query, data["name"], data.get("gstin"))
    if duplicate:
        return jsonify({"error": duplicate}), 409
    s = Supplier(
        name=data["name"].strip(),
        gstin=data.get("gstin"),
        state_name=data.get("state_name", "Tamil Nadu"),
        state_code=str(data.get("state_code", "33")),
        city=data.get("city"),
        address=data.get("address"),
        phone=data.get("phone"),
        email=data.get("email"),
    )
    db.session.add(s)
    db.session.flush()
    log_audit("SUPPLIER", s.id, "CREATE", user, after_data=s.to_dict())
    db.session.commit()
    return jsonify({"supplier": s.to_dict()}), 201


@masters_bp.put("/suppliers/<int:sid>")
@role_required("owner", "admin", "production_supervisor")
def update_supplier(sid):
    user = get_current_user()
    s = db.session.get(Supplier, sid)
    if not s:
        return jsonify({"error": "Supplier not found"}), 404
    data = request.get_json(silent=True) or {}
    before = s.to_dict()
    duplicate = _duplicate_party(Supplier.query, data.get("name", s.name), data.get("gstin", s.gstin), exclude_id=s.id)
    if duplicate:
        return jsonify({"error": duplicate}), 409
    for f in ("name", "gstin", "state_name", "state_code", "city", "address", "phone", "email", "is_active"):
        if f in data:
            setattr(s, f, data[f])
    log_audit("SUPPLIER", s.id, "UPDATE", user, before_data=before, after_data=s.to_dict())
    db.session.commit()
    return jsonify({"supplier": s.to_dict()})


@masters_bp.get("/products")
@role_required()
def list_products():
    user = get_current_user()
    customer_id = request.args.get("customer_id", type=int)
    if user.role == "salesman" and customer_id:
        customer = db.session.get(Customer, customer_id)
        if not customer or customer.assigned_salesman_id not in (None, user.id):
            return jsonify({"error": "Access denied to this customer's pricing"}), 403
    products = Product.query.order_by(Product.id.asc()).all()
    custom_map = {}
    if customer_id:
        for cp in CustomerPrice.query.filter_by(customer_id=customer_id).all():
            custom_map[cp.product_id] = float(cp.custom_price)
    result = []
    for p in products:
        d = p.to_dict()
        d["effective_price"] = custom_map.get(p.id, d["selling_price"])
        if user.role == "salesman":
            for key in ("weighted_avg_cost",):
                d.pop(key, None)
        result.append(d)
    return jsonify({"products": result})


@masters_bp.post("/products")
@role_required("owner", "admin")
def create_product():
    user = get_current_user()
    data = request.get_json(silent=True) or {}
    if not data.get("name") or not data.get("selling_price"):
        return jsonify({"error": "Product name and selling_price are required"}), 400
    if Product.query.filter(func.lower(Product.name) == data["name"].strip().lower()).first():
        return jsonify({"error": "A product with this name already exists"}), 409

    sku = data.get("sku")
    if not sku:
        sku_number = next_document_sequence(
            "finished_good_sku", Product.query.count() + 1,
            lambda value: InventoryItem.query.filter_by(sku=f"FG-{value:03d}").first() is not None,
        )
        sku = f"FG-{sku_number:03d}"
    if InventoryItem.query.filter_by(sku=sku).first():
        return jsonify({"error": f"SKU '{sku}' already exists"}), 400

    inv_item = InventoryItem(
        sku=sku,
        name=data["name"].strip(),
        item_type="FINISHED_GOOD",
        base_unit="packet",
        conversion_json={"carton": int(data.get("packets_per_carton", 20))},
        current_qty=Decimal("0"),
        weighted_avg_rate=Decimal("0"),
        reorder_level=q_qty(data.get("reorder_level", 40)),
        hsn_code=data.get("hsn_code", "19059090"),
        gst_rate=D(data.get("gst_rate", 5)),
    )
    db.session.add(inv_item)
    db.session.flush()

    p = Product(
        item_id=inv_item.id,
        name=data["name"].strip(),
        pack_size_label=data.get("pack_size_label", "200 g"),
        pack_weight_grams=D(data.get("pack_weight_grams", 200)),
        packets_per_carton=int(data.get("packets_per_carton", 20)),
        selling_price=q_money(data["selling_price"]),
        hsn_code=data.get("hsn_code", "19059090"),
        gst_rate=D(data.get("gst_rate", 5)),
    )
    db.session.add(p)
    db.session.flush()
    log_audit("PRODUCT", p.id, "CREATE", user, after_data=p.to_dict())
    db.session.commit()
    return jsonify({"product": p.to_dict()}), 201


@masters_bp.put("/products/<int:pid>")
@role_required("owner", "admin")
def update_product(pid):
    user = get_current_user()
    p = db.session.get(Product, pid)
    if not p:
        return jsonify({"error": "Product not found"}), 404
    data = request.get_json(silent=True) or {}
    new_name = (data.get("name", p.name) or "").strip()
    duplicate = Product.query.filter(
        Product.id != p.id, func.lower(Product.name) == new_name.lower()
    ).first()
    if duplicate:
        return jsonify({"error": "A product with this name already exists"}), 409
    before = p.to_dict()
    for f in ("name", "pack_size_label", "hsn_code", "is_active"):
        if f in data:
            setattr(p, f, data[f])
    if "selling_price" in data:
        p.selling_price = q_money(data["selling_price"])
    if "gst_rate" in data:
        p.gst_rate = D(data["gst_rate"])
        p.inventory_item.gst_rate = D(data["gst_rate"])
    if "packets_per_carton" in data:
        p.packets_per_carton = int(data["packets_per_carton"])
        p.inventory_item.conversion_json = {"carton": p.packets_per_carton}
    log_audit("PRODUCT", p.id, "UPDATE", user, before_data=before, after_data=p.to_dict())
    db.session.commit()
    return jsonify({"product": p.to_dict()})


@masters_bp.get("/boms")
@role_required("owner", "admin", "production_supervisor", "auditor")
def list_boms():
    boms = BOM.query.order_by(BOM.id.asc()).all()
    return jsonify({"boms": [b.to_dict() for b in boms]})


@masters_bp.post("/boms")
@role_required("owner", "admin", "production_supervisor")
def create_or_update_bom():
    user = get_current_user()
    data = request.get_json(silent=True) or {}
    product_id = data.get("product_id")
    items = data.get("items") or []
    if not product_id or not items:
        return jsonify({"error": "product_id and BOM items are required"}), 400

    try:
        product_id = int(product_id)
        expected_qty = q_qty(data.get("expected_output_qty", 200))
    except (TypeError, ValueError):
        return jsonify({"error": "product_id and expected_output_qty must be valid numbers"}), 400
    if not db.session.get(Product, product_id):
        return jsonify({"error": "Product not found"}), 404
    if expected_qty <= 0:
        return jsonify({"error": "expected_output_qty must be positive"}), 400

    prepared_lines = []
    seen_items = set()
    for line in items:
        try:
            inv_item = db.session.get(InventoryItem, int(line["item_id"]))
            qty_per_batch = q_qty(line["qty_per_batch"])
        except (KeyError, TypeError, ValueError):
            return jsonify({"error": "Each BOM line requires a valid item_id and qty_per_batch"}), 400
        if not inv_item:
            return jsonify({"error": f"Inventory item {line.get('item_id')} not found"}), 400
        if inv_item.item_type not in ("RAW_MATERIAL", "PACKAGING"):
            return jsonify({"error": f"{inv_item.name} cannot be used as a BOM input"}), 400
        if inv_item.id in seen_items:
            return jsonify({"error": f"{inv_item.name} appears more than once in this BOM"}), 400
        if qty_per_batch <= 0:
            return jsonify({"error": "BOM item qty_per_batch must be positive"}), 400
        role = line.get("role") or ("PACKAGING" if inv_item.item_type == "PACKAGING" else "RAW_MATERIAL")
        if role != ("PACKAGING" if inv_item.item_type == "PACKAGING" else "RAW_MATERIAL"):
            return jsonify({"error": f"BOM role does not match item type for {inv_item.name}"}), 400
        unit = (line.get("unit") or inv_item.base_unit).strip().lower()
        try:
            convert_unit(qty_per_batch, unit, inv_item.base_unit, inv_item.conversion_json)
        except ValueError as error:
            return jsonify({"error": str(error)}), 400
        prepared_lines.append((inv_item, qty_per_batch, unit, role))
        seen_items.add(inv_item.id)

    for old in BOM.query.filter_by(product_id=product_id, is_active=True).all():
        old.is_active = False

    bom = BOM(
        product_id=int(product_id),
        version=data.get("version", f"v{BOM.query.filter_by(product_id=product_id).count() + 1}.0"),
        batch_name=data.get("batch_name", "Standard Production Batch"),
        expected_output_qty=expected_qty,
        expected_unit=data.get("expected_unit", "packet"),
        is_active=True,
        notes=data.get("notes"),
    )
    db.session.add(bom)
    db.session.flush()

    for inv_item, qty_per_batch, unit, role in prepared_lines:
        db.session.add(
            BOMItem(
                bom_id=bom.id,
                item_id=inv_item.id,
                qty_per_batch=qty_per_batch,
                unit=unit,
                role=role,
            )
        )

    db.session.flush()
    log_audit("BOM", bom.id, "CREATE", user, after_data=bom.to_dict())
    db.session.commit()
    return jsonify({"bom": bom.to_dict()}), 201
