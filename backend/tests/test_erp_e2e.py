import unittest
from datetime import date, timedelta
from app import create_app
from app.extensions import db
from app.models import DocumentSequence, FactorySettings, User
from app.seed import bootstrap_production_database, seed_benchmark_data
from app.services.document_sequence import next_document_sequence


class SnackTrackE2ETest(unittest.TestCase):
    def setUp(self):
        self.app = create_app({"SQLALCHEMY_DATABASE_URI": "sqlite:///:memory:", "TESTING": True})
        self.client = self.app.test_client()
        with self.app.app_context():
            db.create_all()
            seed_benchmark_data(reset=True)

    def _login(self, email):
        resp = self.client.post("/api/auth/login", json={"email": email, "password": "snack123"})
        self.assertEqual(resp.status_code, 200, resp.get_data(as_text=True))
        return resp.get_json()["access_token"]

    def _h(self, token):
        return {"Authorization": f"Bearer {token}"}

    def test_fifo_reservation_and_oversell_prevention(self):
        admin_tok = self._login("admin@snacktrack.in")
        sup_tok = self._login("supervisor@snacktrack.in")
        sa_tok = self._login("salesman.a@snacktrack.in")
        sb_tok = self._login("salesman.b@snacktrack.in")

        products = self.client.get("/api/products", headers=self._h(admin_tok)).get_json()["products"]
        murukku = next(p for p in products if p["name"] == "Murukku 200 g")
        customers = self.client.get("/api/customers", headers=self._h(admin_tok)).get_json()["customers"]
        ret_a = next(c for c in customers if c["name"] == "Retailer A")
        dist_b = next(c for c in customers if c["name"] == "Distributor B")

        # Produce +200 packets (using benchmark BOM 1 batch, actual output 200) -> physical stock becomes 50 + 200 = 250
        r_run = self.client.post(
            "/api/production/runs",
            json={"product_id": murukku["id"], "batch_count": 1, "actual_output_qty": 200},
            headers=self._h(sup_tok),
        )
        self.assertEqual(r_run.status_code, 201, r_run.get_data(as_text=True))

        # Place SO-3 (20 pkts) and immediately invoice+dispatch it -> physical drops to 230
        o_disp = self.client.post(
            "/api/orders",
            json={"customer_id": ret_a["id"], "items": [{"product_id": murukku["id"], "qty": 20, "unit": "packet"}]},
            headers=self._h(sa_tok),
        ).get_json()["order"]
        inv_disp = self.client.post(f"/api/orders/{o_disp['id']}/approve-invoice", json={}, headers=self._h(admin_tok)).get_json()["invoice"]
        self.assertEqual(self.client.post(f"/api/invoices/{inv_disp['id']}/dispatch", json={}, headers=self._h(admin_tok)).status_code, 200)

        # Now physical = 230. Submit FIFO orders: 200, 20, 150
        o1 = self.client.post("/api/orders", json={"customer_id": ret_a["id"], "items": [{"product_id": murukku["id"], "qty": 200, "unit": "packet"}]}, headers=self._h(sa_tok)).get_json()["order"]
        o2 = self.client.post("/api/orders", json={"customer_id": ret_a["id"], "items": [{"product_id": murukku["id"], "qty": 20, "unit": "packet"}]}, headers=self._h(sa_tok)).get_json()["order"]
        o4 = self.client.post("/api/orders", json={"customer_id": dist_b["id"], "items": [{"product_id": murukku["id"], "qty": 150, "unit": "packet"}]}, headers=self._h(sb_tok)).get_json()["order"]

        s1 = self.client.get(f"/api/orders/{o1['id']}/stock", headers=self._h(admin_tok)).get_json()
        s2 = self.client.get(f"/api/orders/{o2['id']}/stock", headers=self._h(admin_tok)).get_json()
        s4 = self.client.get(f"/api/orders/{o4['id']}/stock", headers=self._h(admin_tok)).get_json()

        self.assertTrue(s1["all_covered"])
        self.assertEqual(s1["lines"][0]["available"], 230.0)
        self.assertEqual(s1["lines"][0]["reserved"], 0.0)

        self.assertTrue(s2["all_covered"])
        self.assertEqual(s2["lines"][0]["available"], 30.0)
        self.assertEqual(s2["lines"][0]["reserved"], 200.0)

        self.assertFalse(s4["all_covered"])
        self.assertEqual(s4["lines"][0]["available"], 10.0)
        self.assertEqual(s4["lines"][0]["reserved"], 220.0)
        self.assertEqual(s4["lines"][0]["shortage"], 140.0)

        # Backend rejects approval of o4 (409 Conflict)
        r_fail = self.client.post(f"/api/orders/{o4['id']}/approve-invoice", json={}, headers=self._h(admin_tok))
        self.assertEqual(r_fail.status_code, 409)

        # Rejecting o1 immediately frees 200 packets -> o4 becomes covered (210 available after o2's 20)!
        self.assertEqual(self.client.post(f"/api/orders/{o1['id']}/reject", json={"reason": "Test release"}, headers=self._h(admin_tok)).status_code, 200)
        s4_after = self.client.get(f"/api/orders/{o4['id']}/stock", headers=self._h(admin_tok)).get_json()
        self.assertTrue(s4_after["all_covered"])
        self.assertEqual(s4_after["lines"][0]["available"], 210.0)

        # Editing o2 from 20 -> 100 packets reduces o4 available from 210 -> 130 (short by 20)
        o2_line_id = o2["items"][0]["id"]
        self.assertEqual(self.client.put(f"/api/orders/{o2['id']}", json={"item_overrides": [{"id": o2_line_id, "qty": 100}]}, headers=self._h(admin_tok)).status_code, 200)
        s4_edited = self.client.get(f"/api/orders/{o4['id']}/stock", headers=self._h(admin_tok)).get_json()
        self.assertFalse(s4_edited["all_covered"])
        self.assertEqual(s4_edited["lines"][0]["available"], 130.0)
        self.assertEqual(s4_edited["lines"][0]["shortage"], 20.0)

    def test_procurement_po_grn_supplier_pay_partial_dispatch_and_rbac(self):
        owner_tok = self._login("owner@snacktrack.in")
        admin_tok = self._login("admin@snacktrack.in")
        sup_tok = self._login("supervisor@snacktrack.in")
        sa_tok = self._login("salesman.a@snacktrack.in")
        aud_tok = self._login("auditor@snacktrack.in")

        # Sync state endpoint works
        v1 = self.client.get("/api/sync/state", headers=self._h(owner_tok)).get_json()["version"]
        self.assertTrue(len(v1) > 0)

        # Salesman cannot view other salesman's orders or payments or approve orders
        self.assertEqual(self.client.post("/api/orders/1/approve-invoice", json={}, headers=self._h(sa_tok)).status_code, 403)
        self.assertEqual(self.client.get("/api/payments", headers=self._h(sup_tok)).status_code, 403)
        self.assertEqual(self.client.post("/api/purchase-orders", json={}, headers=self._h(aud_tok)).status_code, 403)
        self.assertEqual(self.client.get("/api/reports/financial", headers=self._h(sa_tok)).status_code, 403)
        self.assertEqual(self.client.get("/api/reports/purchases", headers=self._h(sup_tok)).status_code, 403)
        self.assertEqual(self.client.get("/api/reports/stock", headers=self._h(sup_tok)).status_code, 200)
        self.assertEqual(self.client.get("/api/supplier-payments", headers=self._h(sup_tok)).status_code, 403)
        self.assertEqual(self.client.get("/api/inventory/items", headers=self._h(sa_tok)).status_code, 403)
        cust_rows = self.client.get("/api/customers", headers=self._h(admin_tok)).get_json()["customers"]
        distributor = next(c for c in cust_rows if c["name"] == "Distributor B")
        self.assertEqual(self.client.get(f"/api/products?customer_id={distributor['id']}", headers=self._h(sa_tok)).status_code, 403)
        visible_customers = self.client.get("/api/customers", headers=self._h(sa_tok)).get_json()["customers"]
        self.assertNotIn(distributor["id"], [c["id"] for c in visible_customers])

        items = self.client.get("/api/inventory/items", headers=self._h(sup_tok)).get_json()["items"]
        flour = next(i for i in items if i["sku"] == "RM-FLR-001")
        suppliers = self.client.get("/api/suppliers", headers=self._h(sup_tok)).get_json()["suppliers"]
        sup = suppliers[0]

        # Create Purchase Order for 50 kg flour
        r_po = self.client.post(
            "/api/purchase-orders",
            json={
                "supplier_id": sup["id"],
                "expected_date": (date.today() + timedelta(days=2)).isoformat(),
                "items": [{"item_id": flour["id"], "qty": 50, "unit": "kg", "rate": 44, "gst_rate": 0}],
            },
            headers=self._h(sup_tok),
        )
        self.assertEqual(r_po.status_code, 201, r_po.get_data(as_text=True))
        po = r_po.get_json()["purchase_order"]
        po_item_id = po["items"][0]["id"]

        # Partial GRN (30 kg)
        r_grn1 = self.client.post(
            f"/api/purchase-orders/{po['id']}/receive",
            json={"supplier_invoice_no": "INV-P1", "items": [{"po_item_id": po_item_id, "qty": 30, "batch_number": "FLR-NEW-1", "expiry_date": (date.today() + timedelta(days=20)).isoformat()}]},
            headers=self._h(sup_tok),
        )
        self.assertEqual(r_grn1.status_code, 201, r_grn1.get_data(as_text=True))
        self.assertEqual(r_grn1.get_json()["purchase_order"]["status"], "PARTIAL")
        pur1 = r_grn1.get_json()["purchase"]
        self.assertEqual(pur1["balance_due"], 1320.0)

        # Supplier payment against purchase
        r_spay = self.client.post(
            "/api/supplier-payments",
            json={"purchase_id": pur1["id"], "amount": 1000, "mode": "NEFT_RTGS", "reference_no": "UTR123"},
            headers=self._h(admin_tok),
        )
        self.assertEqual(r_spay.status_code, 201)
        self.assertEqual(r_spay.get_json()["purchase"]["balance_due"], 320.0)
        self.assertEqual(r_spay.get_json()["purchase"]["payment_status"], "PARTIAL")
        duplicate_spay = self.client.post(
            "/api/supplier-payments",
            json={"purchase_id": pur1["id"], "amount": 1000, "mode": "NEFT_RTGS", "reference_no": "UTR123"},
            headers=self._h(admin_tok),
        )
        self.assertEqual(duplicate_spay.status_code, 409)
        self.assertEqual(
            next(p for p in self.client.get("/api/purchases", headers=self._h(admin_tok)).get_json()["purchases"] if p["id"] == pur1["id"])["balance_due"],
            320.0,
        )

        # Start & Cancel an IN_PROGRESS production run -> stock returns to original
        products = self.client.get("/api/products", headers=self._h(admin_tok)).get_json()["products"]
        murukku = next(p for p in products if p["name"] == "Murukku 200 g")
        r_start = self.client.post("/api/production/runs", json={"product_id": murukku["id"], "batch_count": 1}, headers=self._h(sup_tok))
        self.assertEqual(r_start.status_code, 201)
        run_id = r_start.get_json()["run"]["id"]
        r_cancel = self.client.post(f"/api/production/runs/{run_id}/cancel", json={"reason": "Power cut"}, headers=self._h(sup_tok))
        self.assertEqual(r_cancel.status_code, 200)
        self.assertEqual(r_cancel.get_json()["run"]["status"], "CANCELLED")

        # Customer-specific pricing + Partial Dispatch + Mark Delivered
        customers = self.client.get("/api/customers", headers=self._h(admin_tok)).get_json()["customers"]
        ret_a = next(c for c in customers if c["name"] == "Retailer A")
        self.assertEqual(self.client.post("/api/customer-prices", json={"customer_id": ret_a["id"], "product_id": murukku["id"], "custom_price": 48}, headers=self._h(admin_tok)).status_code, 201)

        o_custom = self.client.post("/api/orders", json={"customer_id": ret_a["id"], "items": [{"product_id": murukku["id"], "qty": 30, "unit": "packet"}]}, headers=self._h(sa_tok)).get_json()["order"]
        self.assertEqual(o_custom["items"][0]["unit_price"], 48.0)

        inv_res = self.client.post(f"/api/orders/{o_custom['id']}/approve-invoice", json={}, headers=self._h(admin_tok)).get_json()["invoice"]
        ii_id = inv_res["items"][0]["id"]

        # Partial dispatch 10 pkts -> PARTIAL, then 20 pkts -> DISPATCHED, then deliver
        d1 = self.client.post(f"/api/invoices/{inv_res['id']}/dispatch", json={"items": [{"invoice_item_id": ii_id, "qty": 10}], "vehicle_no": "TN45X1111"}, headers=self._h(admin_tok))
        self.assertEqual(d1.status_code, 200)
        self.assertEqual(d1.get_json()["invoice"]["dispatch_status"], "PARTIAL")

        d2 = self.client.post(f"/api/invoices/{inv_res['id']}/dispatch", json={"items": [{"invoice_item_id": ii_id, "qty": 20}]}, headers=self._h(admin_tok))
        self.assertEqual(d2.status_code, 200)
        self.assertEqual(d2.get_json()["invoice"]["dispatch_status"], "DISPATCHED")

        deliv = self.client.post(f"/api/invoices/{inv_res['id']}/deliver", json={}, headers=self._h(admin_tok))
        self.assertEqual(deliv.status_code, 200)
        self.assertEqual(deliv.get_json()["invoice"]["delivery_status"], "DELIVERED")

        # Financial report & sync state changed
        fin = self.client.get("/api/reports/financial", headers=self._h(aud_tok))
        self.assertEqual(fin.status_code, 200)
        self.assertGreater(fin.get_json()["summary"]["payables_outstanding"], 0)
        ledger = self.client.get("/api/inventory/ledger", headers=self._h(aud_tok)).get_json()["ledger"]
        dispatch_cost = round(sum(
            row["total_value"] * (1 if row["movement_type"] == "SALES_DISPATCH" else -1)
            for row in ledger if row["movement_type"] in ("SALES_DISPATCH", "SALES_RETURN")
        ), 2)
        self.assertEqual(fin.get_json()["summary"]["estimated_cogs"], dispatch_cost)
        v2 = self.client.get("/api/sync/state", headers=self._h(owner_tok)).get_json()["version"]
        self.assertNotEqual(v1, v2)

    def test_cancelled_production_cannot_complete_and_stock_reconciles(self):
        admin_tok = self._login("admin@snacktrack.in")
        sup_tok = self._login("supervisor@snacktrack.in")
        products = self.client.get("/api/products", headers=self._h(admin_tok)).get_json()["products"]
        product = next(p for p in products if p["name"] == "Murukku 200 g")
        before = self.client.get("/api/inventory/reconciliation", headers=self._h(admin_tok)).get_json()["reconciliation"]

        started = self.client.post(
            "/api/production/runs", json={"product_id": product["id"], "batch_count": 1}, headers=self._h(sup_tok)
        )
        self.assertEqual(started.status_code, 201, started.get_data(as_text=True))
        run_id = started.get_json()["run"]["id"]
        cancelled = self.client.post(f"/api/production/runs/{run_id}/cancel", json={}, headers=self._h(sup_tok))
        self.assertEqual(cancelled.status_code, 200)

        completed = self.client.post(
            f"/api/production/runs/{run_id}/complete", json={"actual_output_qty": 100}, headers=self._h(sup_tok)
        )
        self.assertEqual(completed.status_code, 400)
        self.assertIn("IN_PROGRESS", completed.get_json()["error"])
        after = self.client.get("/api/inventory/reconciliation", headers=self._h(admin_tok)).get_json()["reconciliation"]
        by_id = {row["item_id"]: row for row in after}
        self.assertTrue(all(row["reconciled"] for row in after))
        self.assertEqual(by_id[product["item_id"]]["current_balance_qty"], next(r for r in before if r["item_id"] == product["item_id"])["current_balance_qty"])

    def test_supplier_duplicate_and_invalid_customer_payment_are_rejected(self):
        admin_tok = self._login("admin@snacktrack.in")
        suppliers = self.client.get("/api/suppliers", headers=self._h(admin_tok)).get_json()["suppliers"]
        duplicate = self.client.post(
            "/api/suppliers", json={"name": suppliers[0]["name"].upper()}, headers=self._h(admin_tok)
        )
        self.assertEqual(duplicate.status_code, 409)

        payments = self.client.post(
            "/api/payments", json={"invoice_id": 1, "amount": 999999999}, headers=self._h(admin_tok)
        )
        self.assertEqual(payments.status_code, 400)

        customer_count = len(self.client.get("/api/customers", headers=self._h(admin_tok)).get_json()["customers"])
        reset = self.client.post("/api/benchmark/reset", headers=self._h(admin_tok))
        self.assertEqual(reset.status_code, 410)
        self.assertEqual(len(self.client.get("/api/customers", headers=self._h(admin_tok)).get_json()["customers"]), customer_count)

    def test_item_product_bom_and_production_input_validation(self):
        admin_tok = self._login("admin@snacktrack.in")
        sup_tok = self._login("supervisor@snacktrack.in")
        items = self.client.get("/api/inventory/items", headers=self._h(admin_tok)).get_json()["items"]
        flour = next(i for i in items if i["sku"] == "RM-FLR-001")
        duplicate_material = self.client.post(
            "/api/inventory/items",
            json={"name": flour["name"], "item_type": "RAW_MATERIAL", "base_unit": "kg"},
            headers=self._h(admin_tok),
        )
        self.assertEqual(duplicate_material.status_code, 409)
        negative_opening = self.client.post(
            "/api/inventory/items",
            json={"name": "Invalid Test Material", "item_type": "RAW_MATERIAL", "base_unit": "kg", "opening_qty": -1},
            headers=self._h(admin_tok),
        )
        self.assertEqual(negative_opening.status_code, 400)

        products = self.client.get("/api/products", headers=self._h(admin_tok)).get_json()["products"]
        product = products[0]
        duplicate_product = self.client.post(
            "/api/products", json={"name": product["name"], "selling_price": 55}, headers=self._h(admin_tok)
        )
        self.assertEqual(duplicate_product.status_code, 409)
        invalid_bom = self.client.post(
            "/api/boms",
            json={"product_id": product["id"], "items": [{"item_id": product["item_id"], "qty_per_batch": 1}]},
            headers=self._h(admin_tok),
        )
        self.assertEqual(invalid_bom.status_code, 400)

        invalid_waste = self.client.post(
            "/api/production/runs",
            json={
                "product_id": product["id"],
                "raw_issues": [{"item_id": flour["id"], "actual_qty": 1, "wastage_qty": 2, "unit": "kg"}],
            },
            headers=self._h(sup_tok),
        )
        self.assertEqual(invalid_waste.status_code, 400)

    def test_invoice_snapshots_survive_master_edits_and_migration_is_idempotent(self):
        from app.migrations import run_safe_migrations

        admin_tok = self._login("admin@snacktrack.in")
        salesman_tok = self._login("salesman.a@snacktrack.in")
        with self.app.app_context():
            run_safe_migrations()
            run_safe_migrations()

        customers = self.client.get("/api/customers", headers=self._h(admin_tok)).get_json()["customers"]
        products = self.client.get("/api/products", headers=self._h(admin_tok)).get_json()["products"]
        customer, product = customers[0], products[0]
        order_resp = self.client.post(
            "/api/orders",
            json={"customer_id": customer["id"], "items": [{"product_id": product["id"], "qty": 1, "unit": "packet"}]},
            headers=self._h(salesman_tok),
        )
        self.assertEqual(order_resp.status_code, 201, order_resp.get_data(as_text=True))
        order = order_resp.get_json()["order"]
        invoice_resp = self.client.post(f"/api/orders/{order['id']}/approve-invoice", json={}, headers=self._h(admin_tok))
        self.assertEqual(invoice_resp.status_code, 200, invoice_resp.get_data(as_text=True))
        invoice = invoice_resp.get_json()["invoice"]
        original_customer, original_product = invoice["customer_name"], invoice["items"][0]["product_name"]

        self.assertEqual(self.client.put(f"/api/customers/{customer['id']}", json={"name": "Changed Customer"}, headers=self._h(admin_tok)).status_code, 200)
        self.assertEqual(self.client.put(f"/api/products/{product['id']}", json={"name": "Changed Product"}, headers=self._h(admin_tok)).status_code, 200)
        self.assertEqual(self.client.put("/api/settings", json={"company_name": "Changed Company"}, headers=self._h(admin_tok)).status_code, 200)
        fetched = self.client.get(f"/api/invoices/{invoice['id']}", headers=self._h(admin_tok)).get_json()["invoice"]
        self.assertEqual(fetched["customer_name"], original_customer)
        self.assertEqual(fetched["items"][0]["product_name"], original_product)
        self.assertEqual(fetched["company_snapshot"]["name"], "SnackTrack Foods Pvt. Ltd.")
        pdf = self.client.get(f"/api/invoices/{invoice['id']}/pdf", headers=self._h(admin_tok))
        self.assertEqual(pdf.status_code, 200)
        self.assertTrue(pdf.data.startswith(b"%PDF"))
        payment = self.client.post(
            "/api/payments", json={"invoice_id": invoice["id"], "amount": 1, "reference_no": "CUSTOMER-UTR-1"},
            headers=self._h(admin_tok),
        )
        self.assertEqual(payment.status_code, 201, payment.get_data(as_text=True))
        repeated = self.client.post(
            "/api/payments", json={"invoice_id": invoice["id"], "amount": 1, "reference_no": "CUSTOMER-UTR-1"},
            headers=self._h(admin_tok),
        )
        self.assertEqual(repeated.status_code, 400)
        self.assertEqual(
            self.client.get(f"/api/invoices/{invoice['id']}", headers=self._h(admin_tok)).get_json()["invoice"]["paid_amount"],
            1.0,
        )

    def test_production_app_refuses_default_secrets(self):
        with self.assertRaises(RuntimeError):
            create_app({"FLASK_ENV": "production"})
        production_app = create_app({
            "FLASK_ENV": "production",
            "SECRET_KEY": "s" * 48,
            "JWT_SECRET_KEY": "j" * 48,
            "CORS_ORIGINS": ["https://erp.example"],
            "SQLALCHEMY_DATABASE_URI": "postgresql://postgres@db/snacktrack",
        })
        self.assertEqual(production_app.config["CORS_ORIGINS"], ["https://erp.example"])

        with self.assertRaisesRegex(RuntimeError, "require PostgreSQL"):
            create_app({
                "FLASK_ENV": "production",
                "SECRET_KEY": "s" * 48,
                "JWT_SECRET_KEY": "j" * 48,
                "CORS_ORIGINS": ["https://erp.example"],
                "SQLALCHEMY_DATABASE_URI": "sqlite:///unsafe-production.db",
            })

        with self.assertRaisesRegex(RuntimeError, "private random values"):
            create_app({
                "FLASK_ENV": "production",
                "SECRET_KEY": "replace-with-at-least-32-random-bytes",
                "JWT_SECRET_KEY": "a-different-example-secret-value-that-is-long-enough",
                "CORS_ORIGINS": ["https://erp.example"],
                "SQLALCHEMY_DATABASE_URI": "postgresql://postgres@db/snacktrack",
            })

        with self.assertRaisesRegex(RuntimeError, "PGPASSWORD"):
            create_app({
                "FLASK_ENV": "production",
                "SECRET_KEY": "s" * 48,
                "JWT_SECRET_KEY": "j" * 48,
                "PGPASSWORD": "replace-with-a-long-random-database-password",
                "CORS_ORIGINS": ["https://erp.example"],
                "SQLALCHEMY_DATABASE_URI": "postgresql://postgres@db/snacktrack",
            })

    def test_salesman_does_not_receive_factory_costs_or_financial_reports(self):
        token = self._login("salesman.a@snacktrack.in")
        headers = self._h(token)

        product_response = self.client.get("/api/products", headers=headers)
        self.assertEqual(product_response.status_code, 200)
        self.assertTrue(product_response.get_json()["products"])
        self.assertNotIn("weighted_avg_cost", product_response.get_json()["products"][0])

        dashboard = self.client.get("/api/reports/dashboard-summary", headers=headers)
        self.assertEqual(dashboard.status_code, 200)
        self.assertNotIn("weighted_avg_cost", dashboard.get_json()["stock_snapshot"][0])
        self.assertEqual(self.client.get("/api/reports/financial", headers=headers).status_code, 403)
        self.assertEqual(self.client.get("/api/suppliers", headers=headers).status_code, 403)

    def test_production_bootstrap_creates_only_owner_and_factory_settings(self):
        bootstrap_app = create_app({
            "SQLALCHEMY_DATABASE_URI": "sqlite:///:memory:",
            "TESTING": True,
            "BOOTSTRAP_OWNER_EMAIL": "owner@production.example",
            "BOOTSTRAP_OWNER_NAME": "Production Owner",
            "BOOTSTRAP_OWNER_PASSWORD": "a-strong-production-password",
            "FACTORY_NAME": "Production Factory",
            "FACTORY_GSTIN": "33AABCS1429B1Z5",
            "FACTORY_STATE": "Tamil Nadu",
            "FACTORY_STATE_CODE": "33",
            "FACTORY_ADDRESS": "Factory address",
        })
        with bootstrap_app.app_context():
            db.create_all()
            bootstrap_production_database(bootstrap_app)
            bootstrap_production_database(bootstrap_app)
            users = User.query.all()
            self.assertEqual(len(users), 1)
            self.assertEqual(users[0].role, "owner")
            self.assertEqual(FactorySettings.query.one().company_name, "Production Factory")

    def test_production_bootstrap_rejects_example_owner_password(self):
        unsafe_bootstrap_app = create_app({
            "SQLALCHEMY_DATABASE_URI": "sqlite:///:memory:",
            "TESTING": True,
            "BOOTSTRAP_OWNER_EMAIL": "owner@production.example",
            "BOOTSTRAP_OWNER_NAME": "Production Owner",
            "BOOTSTRAP_OWNER_PASSWORD": "replace-with-a-unique-password-of-at-least-16-characters",
            "FACTORY_NAME": "Production Factory",
            "FACTORY_GSTIN": "33AABCS1429B1Z5",
            "FACTORY_STATE": "Tamil Nadu",
            "FACTORY_STATE_CODE": "33",
            "FACTORY_ADDRESS": "Factory address",
        })
        with unsafe_bootstrap_app.app_context():
            db.create_all()
            with self.assertRaisesRegex(RuntimeError, "private BOOTSTRAP_OWNER_PASSWORD"):
                bootstrap_production_database(unsafe_bootstrap_app)

    def test_document_sequences_are_unique_and_skip_existing_legacy_numbers(self):
        with self.app.app_context():
            exists = lambda number: number in {1, 3}
            self.assertEqual(next_document_sequence("test:2026", 1, exists), 2)
            self.assertEqual(next_document_sequence("test:2026", 1, exists), 4)
            self.assertEqual(DocumentSequence.query.count(), 1)

    def test_sqlite_connections_enforce_foreign_keys(self):
        with self.app.app_context():
            enabled = db.engine.connect().exec_driver_sql("PRAGMA foreign_keys").scalar_one()
            self.assertEqual(enabled, 1)

    def test_password_rotation_invalidates_existing_access_tokens(self):
        from app.rotate_user_password import rotate_password

        token = self._login("owner@snacktrack.in")
        with self.app.app_context():
            owner = User.query.filter_by(email="owner@snacktrack.in").one()
            rotate_password(owner, "a-private-rotated-password-2026")
        response = self.client.get("/api/settings", headers=self._h(token))
        self.assertEqual(response.status_code, 401)
        old_password = self.client.post(
            "/api/auth/login", json={"email": "owner@snacktrack.in", "password": "snack123"}
        )
        new_password = self.client.post(
            "/api/auth/login", json={"email": "owner@snacktrack.in", "password": "a-private-rotated-password-2026"}
        )
        self.assertEqual(old_password.status_code, 401)
        self.assertEqual(new_password.status_code, 200)


if __name__ == "__main__":
    unittest.main(verbosity=2)
