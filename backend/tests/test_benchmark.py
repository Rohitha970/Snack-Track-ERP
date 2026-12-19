import os
import unittest
from app import create_app
from app.extensions import db
from app.seed import seed_benchmark_data


class BenchmarkScenarioTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        db_url = os.getenv("TEST_DATABASE_URL") or os.getenv("DATABASE_URL") or "sqlite:///:memory:"
        cls.app = create_app({"SQLALCHEMY_DATABASE_URI": db_url, "TESTING": True})
        cls.client = cls.app.test_client()
        with cls.app.app_context():
            db.drop_all()
            db.create_all()
            seed_benchmark_data(reset=True)

    def _login(self, email):
        resp = self.client.post("/api/auth/login", json={"email": email, "password": "snack123"})
        self.assertEqual(resp.status_code, 200, resp.get_data(as_text=True))
        return resp.get_json()["access_token"]

    def _auth_header(self, token):
        return {"Authorization": f"Bearer {token}"}

    def test_full_nit_trichy_benchmark_scenario(self):
        admin_tok = self._login("admin@snacktrack.in")
        sup_tok = self._login("supervisor@snacktrack.in")
        sales_a_tok = self._login("salesman.a@snacktrack.in")
        sales_b_tok = self._login("salesman.b@snacktrack.in")
        auditor_tok = self._login("auditor@snacktrack.in")

        # Verify Auditor is strictly read-only
        r_aud = self.client.post(
            "/api/customers",
            json={"name": "Blocked"},
            headers=self._auth_header(auditor_tok),
        )
        self.assertEqual(r_aud.status_code, 403)

        # Fetch master IDs
        items = self.client.get("/api/inventory/items", headers=self._auth_header(admin_tok)).get_json()["items"]
        by_sku = {i["sku"]: i for i in items}
        flour_id = by_sku["RM-FLR-001"]["id"]
        oil_id = by_sku["RM-OIL-001"]["id"]
        spice_id = by_sku["RM-SPC-001"]["id"]

        products = self.client.get("/api/products", headers=self._auth_header(admin_tok)).get_json()["products"]
        murukku = next(p for p in products if p["name"] == "Murukku 200 g")

        suppliers = self.client.get("/api/suppliers", headers=self._auth_header(admin_tok)).get_json()["suppliers"]
        flour_mill = suppliers[0]

        customers = self.client.get("/api/customers", headers=self._auth_header(admin_tok)).get_json()["customers"]
        retailer_a = next(c for c in customers if c["name"] == "Retailer A")
        distributor_b = next(c for c in customers if c["name"] == "Distributor B")

        # STEP 1: Record a purchase of 60 kg flour at Rs. 45/kg
        r_pur = self.client.post(
            "/api/purchases",
            json={
                "supplier_id": flour_mill["id"],
                "supplier_invoice_no": "SLFM/26-27/101",
                "items": [{"item_id": flour_id, "qty": 60, "unit": "kg", "rate": 45, "gst_rate": 0}],
            },
            headers=self._auth_header(sup_tok),
        )
        self.assertEqual(r_pur.status_code, 201, r_pur.get_data(as_text=True))

        # STEP 2: Start one production run of Murukku 200 g. Issue 40 kg flour, 10.5 L oil, 1.2 kg spice mix
        r_run = self.client.post(
            "/api/production/runs",
            json={
                "product_id": murukku["id"],
                "batch_count": 1,
                "raw_issues": [
                    {"item_id": flour_id, "actual_qty": 40, "unit": "kg"},
                    {"item_id": oil_id, "actual_qty": 10.5, "unit": "litre"},
                    {"item_id": spice_id, "actual_qty": 1.2, "unit": "kg"},
                ],
            },
            headers=self._auth_header(sup_tok),
        )
        self.assertEqual(r_run.status_code, 201, r_run.get_data(as_text=True))
        run_id = r_run.get_json()["run"]["id"]

        # STEP 3: Record actual output of 188 good packets, 6 pouches damaged, 9 cartons used
        r_comp = self.client.post(
            f"/api/production/runs/{run_id}/complete",
            json={"actual_output_qty": 188, "damaged_pouches_qty": 6, "cartons_used_qty": 9},
            headers=self._auth_header(sup_tok),
        )
        self.assertEqual(r_comp.status_code, 200, r_comp.get_data(as_text=True))
        run_data = r_comp.get_json()["run"]
        self.assertEqual(run_data["yield_variance_pct"], -6.0)
        self.assertTrue(run_data["yield_flagged"])

        oil_cons = next(c for c in run_data["consumptions"] if c["item_id"] == oil_id)
        self.assertEqual(oil_cons["variance_pct"], 5.0)
        self.assertTrue(oil_cons["is_flagged"])

        # Check raw & finished balances right after run
        items_after_run = {
            i["sku"]: i
            for i in self.client.get("/api/inventory/items", headers=self._auth_header(admin_tok)).get_json()["items"]
        }
        self.assertEqual(items_after_run["RM-FLR-001"]["current_qty"], 120.0)
        self.assertEqual(items_after_run["RM-OIL-001"]["current_qty"], 19.5)
        self.assertEqual(items_after_run["PKG-PCH-200"]["current_qty"], 306.0)
        self.assertEqual(items_after_run["FG-MRK-200"]["current_qty"], 238.0)

        # STEP 4: Salesman A places order for Retailer A (TN): 150 packets
        r_ord_a = self.client.post(
            "/api/orders",
            json={"customer_id": retailer_a["id"], "items": [{"product_id": murukku["id"], "qty": 150, "unit": "packet"}]},
            headers=self._auth_header(sales_a_tok),
        )
        self.assertEqual(r_ord_a.status_code, 201, r_ord_a.get_data(as_text=True))
        order_a_id = r_ord_a.get_json()["order"]["id"]

        # STEP 5: Admin approves, raises GST invoice (CGST + SGST), and records dispatch
        r_inv_a = self.client.post(
            f"/api/orders/{order_a_id}/approve-invoice",
            json={},
            headers=self._auth_header(admin_tok),
        )
        self.assertEqual(r_inv_a.status_code, 200, r_inv_a.get_data(as_text=True))
        inv_a = r_inv_a.get_json()["invoice"]
        self.assertEqual(inv_a["taxable_value"], 7500.0)
        self.assertEqual(inv_a["cgst_amount"], 187.5)
        self.assertEqual(inv_a["sgst_amount"], 187.5)
        self.assertEqual(inv_a["igst_amount"], 0.0)
        self.assertEqual(inv_a["total_amount"], 7875.0)
        self.assertFalse(inv_a["is_interstate"])

        r_disp_a = self.client.post(
            f"/api/invoices/{inv_a['id']}/dispatch",
            json={},
            headers=self._auth_header(admin_tok),
        )
        self.assertEqual(r_disp_a.status_code, 200)

        # Check finished goods after dispatch: 238 - 150 = 88 packets
        items_after_disp = {
            i["sku"]: i
            for i in self.client.get("/api/inventory/items", headers=self._auth_header(admin_tok)).get_json()["items"]
        }
        self.assertEqual(items_after_disp["FG-MRK-200"]["current_qty"], 88.0)

        # STEP 6: Salesman B places order for Distributor B (Karnataka): 120 packets -> insufficient stock (32 short)
        r_ord_b = self.client.post(
            "/api/orders",
            json={"customer_id": distributor_b["id"], "items": [{"product_id": murukku["id"], "qty": 120, "unit": "packet"}]},
            headers=self._auth_header(sales_b_tok),
        )
        self.assertEqual(r_ord_b.status_code, 201)
        ord_b = r_ord_b.get_json()["order"]
        self.assertFalse(ord_b["stock_coverage"]["all_covered"])
        self.assertEqual(ord_b["stock_coverage"]["total_shortage_packets"], 32.0)

        r_inv_b_fail = self.client.post(
            f"/api/orders/{ord_b['id']}/approve-invoice",
            json={},
            headers=self._auth_header(admin_tok),
        )
        self.assertEqual(r_inv_b_fail.status_code, 409)
        self.assertEqual(r_inv_b_fail.get_json()["shortages"][0]["shortage"], 32.0)

        # STEP 7: Record payment of Rs. 4,000 from Retailer A -> Outstanding = 3,875
        r_pay = self.client.post(
            "/api/payments",
            json={"invoice_id": inv_a["id"], "amount": 4000, "mode": "UPI", "reference_no": "UPI-RET-A-001"},
            headers=self._auth_header(admin_tok),
        )
        self.assertEqual(r_pay.status_code, 201)
        self.assertEqual(r_pay.get_json()["invoice"]["balance_due"], 3875.0)

        # STEP 8: Add labour Rs. 1,200 + gas/power Rs. 600 -> Cost per packet = (4055 + 1800) / 188 = 31.14
        r_oh = self.client.post(
            f"/api/production/runs/{run_id}/overheads",
            json={
                "overheads": [
                    {"category": "LABOUR", "description": "Shift labour", "amount": 1200},
                    {"category": "GAS_POWER", "description": "LPG & fryer power", "amount": 600},
                ]
            },
            headers=self._auth_header(sup_tok),
        )
        self.assertEqual(r_oh.status_code, 200)
        final_run = r_oh.get_json()["run"]
        self.assertEqual(final_run["overhead_cost"], 1800.0)
        self.assertEqual(final_run["total_run_cost"], 5855.0)
        self.assertEqual(final_run["cost_per_packet"], 31.14)

        # STEP 9: Generate monthly reports and PDF invoice
        for ep in ("sales", "gst", "purchases", "stock", "production", "receivables"):
            rep = self.client.get(f"/api/reports/{ep}", headers=self._auth_header(auditor_tok))
            self.assertEqual(rep.status_code, 200)

        r_pdf = self.client.get(f"/api/invoices/{inv_a['id']}/pdf", headers=self._auth_header(auditor_tok))
        self.assertEqual(r_pdf.status_code, 200)
        self.assertTrue(r_pdf.data.startswith(b"%PDF"))

        r_csv = self.client.get("/api/reports/export?type=sales&format=csv", headers=self._auth_header(auditor_tok))
        self.assertEqual(r_csv.status_code, 200)

        r_tally = self.client.get("/api/reports/tally-xml", headers=self._auth_header(auditor_tok))
        self.assertEqual(r_tally.status_code, 200)
        self.assertIn("<ENVELOPE>", r_tally.get_data(as_text=True))

        r_audit = self.client.get("/api/reports/audit-logs", headers=self._auth_header(auditor_tok))
        self.assertEqual(r_audit.status_code, 200)
        self.assertTrue(r_audit.get_json()["audit_logs"])


if __name__ == "__main__":
    unittest.main(verbosity=2)
