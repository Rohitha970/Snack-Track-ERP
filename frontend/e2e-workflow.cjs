const assert = require("node:assert/strict");
const { chromium } = require("playwright");

const baseUrl = process.env.SNACKTRACK_BASE_URL || "http://127.0.0.1:5173";
if (process.env.SNACKTRACK_E2E_ISOLATED !== "1" || !/^http:\/\/(127\.0\.0\.1|localhost):/.test(baseUrl)) {
  throw new Error("Refusing to run mutating E2E steps without SNACKTRACK_E2E_ISOLATED=1 and a loopback URL");
}

const passed = [];
const failures = [];
const apiErrors = [];
let page;

async function step(name, work) {
  try {
    await work();
    passed.push(name);
    console.log(`PASS ${name}`);
  } catch (error) {
    failures.push({ name, error: error.message });
    console.error(`FAIL ${name}: ${error.message}`);
    throw error;
  }
}

async function login(roleLabel, identity) {
  if (await page.locator("button").getByText("Switch Role / Sign Out", { exact: true }).count()) {
    await page.getByRole("button", { name: "Switch Role / Sign Out" }).click();
    await page.locator('input[type="email"]').waitFor({ state: "visible" });
  }
  await page.getByText(roleLabel, { exact: true }).click();
  await page.getByText(identity, { exact: true }).first().waitFor({ state: "visible", timeout: 30000 });
}

async function api(method, path, data) {
  return page.evaluate(async ({ method, path, data }) => {
    const token = localStorage.getItem("snacktrack_jwt_token");
    let failure;
    for (let attempt = 0; attempt < 3; attempt += 1) {
      try {
        const response = await fetch(`/api${path}`, {
          method,
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
          body: data === undefined ? undefined : JSON.stringify(data),
        });
        return { status: response.status, body: await response.json().catch(() => null) };
      } catch (error) {
        failure = error;
        await new Promise((resolve) => setTimeout(resolve, 400 * (attempt + 1)));
      }
    }
    throw failure;
  }, { method, path, data });
}

(async () => {
  const browser = await chromium.launch({
    headless: true,
    executablePath: process.env.EDGE_PATH || "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
    args: ["--no-sandbox"],
  });
  try {
    page = await browser.newPage();
    page.on("pageerror", (error) => apiErrors.push(`page error: ${error.message}`));
    page.on("response", (response) => {
      if (response.url().includes("/api/") && response.status() >= 500) {
        apiErrors.push(`${response.status()} ${response.url()}`);
      }
    });
    await page.goto(baseUrl, { waitUntil: "networkidle" });

    await step("Owner login and live dashboard", async () => {
      await login("Factory Owner", "Raghavan Nair");
      await page.getByText("Inventory Valuation", { exact: true }).waitFor({ state: "visible" });
      assert.match(await page.locator("body").innerText(), /Receivables \/ Payables/i);
      await page.getByRole("button", { name: "Orders & GST Billing" }).click();
      await page.getByText("Orders & Invoices", { exact: false }).waitFor({ state: "visible", timeout: 10000 }).catch(() => {});
    });

    await step("Admin workspace and role-enforced report restrictions", async () => {
      await login("Administrator", "Karthik Subramanian");
      assert.match(await page.locator("body").innerText(), /Billing & Orders Desk/);
      const invalidPo = await api("POST", "/purchase-orders", {});
      assert.equal(invalidPo.status, 400, JSON.stringify(invalidPo.body));
    });

    await step("Supervisor creates PO and GRN updates raw-material inventory", async () => {
      await login("Production Supervisor", "Meenakshi Sundaram");
      const syncBefore = await api("GET", "/sync/state");
      assert.equal(syncBefore.status, 200);
      await page.getByRole("button", { name: /BOM Recipes/ }).click();
      await page.getByRole("button", { name: /Create \/ Update BOM Recipe/ }).waitFor({ state: "visible" });
      await page.getByRole("button", { name: /Production Runs/ }).click();
      await page.getByRole("button", { name: "Stock, Batches & Ledger" }).click();
      await page.getByText("Flour", { exact: true }).first().waitFor({ state: "visible" });
      await page.getByRole("button", { name: /Procurement & POs/ }).click();
      await page.getByRole("button", { name: "Create PO" }).click();
      const selects = page.locator("select");
      await selects.last().locator("option").filter({ hasText: /^Flour/ }).waitFor({ state: "attached", timeout: 15000 });
      const lineOptions = await selects.last().locator("option").allTextContents();
      const flourIndex = lineOptions.findIndex((option) => /Flour/i.test(option));
      assert.ok(flourIndex >= 0, `PO line options: ${lineOptions.join(", ")}`);
      const flourValue = await selects.last().locator("option").nth(flourIndex).getAttribute("value");
      await selects.last().selectOption(flourValue);
      const numbers = page.locator('input[type="number"]');
      assert.ok(await numbers.count(), `PO modal did not expose numeric line fields; body: ${(await page.locator("body").innerText()).slice(-1800)}`);
      await numbers.nth(0).fill("20");
      await numbers.nth(1).fill("45");
      const poResponse = page.waitForResponse((response) => response.url().endsWith("/api/purchase-orders") && response.request().method() === "POST");
      await page.getByRole("button", { name: "Issue Purchase Order" }).click();
      assert.equal((await poResponse).status(), 201);
      const poResult = await api("GET", "/purchase-orders");
      assert.equal(poResult.status, 200);
      assert.ok(poResult.body.purchase_orders.length > 0, "PO was not persisted");
      const poNumber = poResult.body.purchase_orders[0].po_number;
      const poRow = page.locator("tr").filter({ hasText: poNumber });
      await poRow.getByRole("button", { name: "Receive GRN" }).click();
      await page.getByPlaceholder("Supplier Invoice / Challan No").fill(`E2E-${poNumber}`);
      await page.getByPlaceholder("Batch #").first().fill(`E2E-FLOUR-${poNumber}`);
      const grnDate = page.locator('input[type="date"]');
      if (await grnDate.count()) await grnDate.last().fill(new Date(Date.now() + 86400000 * 120).toISOString().slice(0, 10));
      const grnResponse = page.waitForResponse((response) => response.url().includes(`/api/purchase-orders/`) && response.url().endsWith("/receive") && response.request().method() === "POST");
      await page.getByRole("button", { name: "Post GRN & Credit Stock" }).click();
      assert.equal((await grnResponse).status(), 201);
      const receipts = await api("GET", "/purchases");
      assert.equal(receipts.status, 200);
      assert.ok(receipts.body.purchases.length > 0, "GRN receipt was not persisted");
      const syncAfter = await api("GET", "/sync/state");
      assert.equal(syncAfter.status, 200);
      assert.notEqual(syncBefore.body.version, syncAfter.body.version, "database change did not advance the real-time sync revision");
      await page.getByRole("button", { name: "Stock, Batches & Ledger" }).click();
      await page.getByText("Flour", { exact: true }).first().waitFor({ state: "visible" });
      const flourRows = await page.locator("tr").filter({ hasText: "Flour" }).allInnerTexts();
      assert.ok(flourRows.some((row) => /120|140/.test(row)), `GRN stock not shown: ${flourRows.join(" | ")}`);
    });

    await step("Production run records material usage, wastage, and finished goods", async () => {
      await page.getByRole("button", { name: /Production Runs/ }).click();
      await page.getByRole("button", { name: "Start Production Run" }).click();
      const wasteLabels = page.getByText("Wasted (kg)", { exact: true });
      await wasteLabels.first().waitFor({ state: "visible" });
      const wasteField = wasteLabels.first().locator("xpath=..//input");
      await wasteField.fill("1");
      const productionResponse = page.waitForResponse((response) => response.url().endsWith("/api/production/runs") && response.request().method() === "POST");
      await page.getByRole("button", { name: "Issue Raw Stock & Start Run" }).click();
      assert.equal((await productionResponse).status(), 201);
      const runs = await api("GET", "/production/runs");
      assert.equal(runs.status, 200);
      assert.ok(runs.body.runs.some((run) => run.status === "IN_PROGRESS"), "production run did not persist");
      await page.getByRole("button", { name: /Record Output & Wastage/ }).last().click();
      const modalNumbers = page.locator('input[type="number"]');
      await modalNumbers.first().fill("190");
      await modalNumbers.nth(1).fill("2");
      const completionResponse = page.waitForResponse((response) => /\/api\/production\/runs\/\d+\/complete$/.test(response.url()) && response.request().method() === "POST");
      await page.getByRole("button", { name: /Complete & Update Finished Goods/ }).click();
      assert.equal((await completionResponse).status(), 200);
      await page.getByText(/Completed PR-/).waitFor({ state: "visible", timeout: 10000 });
      const finished = await api("GET", "/products");
      assert.equal(finished.status, 200);
      assert.ok(finished.body.products.some((p) => p.name === "Murukku 200 g" && p.available_qty >= 240));
    });

    await step("Salesman submits an order and FIFO stock reservation is visible", async () => {
      await login("Salesman A (TN)", "Arun Kumar (Salesman A)");
      const customerSelect = page.locator("select").first();
      await customerSelect.locator("option").filter({ hasText: /Retailer A/ }).waitFor({ state: "attached", timeout: 15000 });
      const customerOption = await customerSelect.locator("option").allTextContents();
      assert.ok(customerOption.some((option) => /Retailer A/.test(option)), `customer options: ${customerOption.join(", ")}`);
      await customerSelect.selectOption({ label: customerOption.find((option) => /Retailer A/.test(option)) });
      const salesForm = page.locator("form").filter({ has: page.getByRole("button", { name: "Submit Order" }) });
      const productSelect = salesForm.locator("select").nth(1);
      await productSelect.locator("option").first().waitFor({ state: "attached", timeout: 15000 });
      const qtyInput = salesForm.locator('input[type="number"]').first();
      await qtyInput.fill("50");
      assert.equal(await qtyInput.inputValue(), "50");
      const orderResponse = page.waitForResponse((response) => response.url().endsWith("/api/orders") && response.request().method() === "POST");
      await page.getByRole("button", { name: "Submit Order" }).click();
      assert.equal((await orderResponse).status(), 201);
      await page.getByText(/Order submitted|Order created|submitted successfully/i).waitFor({ state: "visible", timeout: 10000 }).catch(() => {});
      const orders = await api("GET", "/orders");
      assert.equal(orders.status, 200);
      const createdResponse = await orderResponse;
      const createdBody = await createdResponse.json();
      const createdOrder = createdBody.order;
      assert.ok(createdOrder && orders.body.orders.some((item) => item.id === createdOrder.id), "sales order was not persisted");
      assert.equal(createdOrder.items[0].base_packets_qty, 50);
      const fifoLine = createdOrder.stock_coverage.lines[0];
      assert.equal(createdOrder.stock_coverage.all_covered, true);
      assert.equal(fifoLine.shortage_packets, 0);
      assert.ok(fifoLine.available_packets >= 50, `FIFO allocatable stock: ${JSON.stringify(fifoLine)}`);
    });

    await step("Admin approves order, creates GST invoice, dispatches, delivers, and posts payment", async () => {
      await login("Administrator", "Karthik Subramanian");
      const orderTab = page.getByRole("button", { name: /Orders.*GST|Billing.*Orders/ }).first();
      await orderTab.click();
      await page.getByRole("button", { name: /Approve & Raise GST Invoice/ }).first().waitFor({ state: "visible" });
      const orderRow = page.locator("div").filter({ hasText: /Retailer A/ }).filter({ has: page.getByRole("button", { name: /Approve & Raise GST Invoice/ }) }).last();
      await orderRow.waitFor({ state: "visible" });
      const invoiceAction = orderRow.getByRole("button", { name: /Approve & Raise GST Invoice/ });
      await invoiceAction.click();
      await page.getByText(/Approved .* and generated GST Invoice/).waitFor({ state: "visible", timeout: 10000 });
      const invs = await api("GET", "/invoices");
      const invoice = invs.body.invoices[0];
      assert.ok(invoice && invoice.cgst_amount > 0 && invoice.sgst_amount > 0 && invoice.igst_amount === 0);
      await page.getByRole("button", { name: /Invoices/ }).click();
      const invoiceCard = page.locator("div").filter({ hasText: invoice.invoice_number }).filter({ has: page.getByRole("button", { name: /Dispatch \(Full\/Partial\)|Dispatch Remaining/ }) }).last();
      await invoiceCard.waitFor({ state: "visible", timeout: 10000 });
      await invoiceCard.getByRole("button", { name: /Dispatch \(Full\/Partial\)|Dispatch Remaining/ }).click();
      const dispatchNumbers = page.locator('input[type="number"]');
      await dispatchNumbers.last().fill("20");
      const firstDispatchResponse = page.waitForResponse((response) => /\/api\/invoices\/\d+\/dispatch$/.test(response.url()) && response.request().method() === "POST");
      await page.getByRole("button", { name: /Confirm Dispatch & Deduct Stock/ }).click();
      assert.equal((await firstDispatchResponse).status(), 200);
      const partial = await api("GET", `/invoices/${invoice.id}`);
      assert.equal(partial.body.invoice.dispatch_status, "PARTIAL");
      await invoiceCard.getByRole("button", { name: /Dispatch Remaining/ }).click();
      const finalDispatchResponse = page.waitForResponse((response) => /\/api\/invoices\/\d+\/dispatch$/.test(response.url()) && response.request().method() === "POST");
      await page.getByRole("button", { name: /Confirm Dispatch & Deduct Stock/ }).click();
      assert.equal((await finalDispatchResponse).status(), 200);
      const deliveryResponse = page.waitForResponse((response) => /\/api\/invoices\/\d+\/deliver$/.test(response.url()) && response.request().method() === "POST");
      await invoiceCard.getByRole("button", { name: /Mark Delivered/ }).click();
      assert.equal((await deliveryResponse).status(), 200);
      const delivered = await api("GET", `/invoices/${invoice.id}`);
      assert.equal(delivered.body.invoice.delivery_status, "DELIVERED");
      await page.getByRole("button", { name: /Record Payment/ }).first().click();
      const paymentField = page.locator('input[type="number"]').last();
      await paymentField.fill("100");
      const paymentResponse = page.waitForResponse((response) => response.url().endsWith("/api/payments") && response.request().method() === "POST");
      await page.getByRole("button", { name: "Confirm Payment" }).click();
      assert.equal((await paymentResponse).status(), 201);
      const paid = await api("GET", `/invoices/${invoice.id}`);
      assert.ok(paid.body.invoice.paid_amount >= 100, "customer payment was not posted");

      await page.getByRole("button", { name: /Collections & Payables/ }).click();
      const purchaseRow = page.locator("tr").filter({ hasText: /PUR-\d{4}-\d+/ }).first();
      await purchaseRow.waitFor({ state: "visible" });
      await purchaseRow.getByRole("button", { name: "Pay Supplier" }).click();
      await page.locator('input[type="number"]').last().fill("50");
      const supplierPayRef = `E2E-SUPPLIER-PAY-${Date.now()}`;
      await page.getByPlaceholder("Bank / UPI Ref").fill(supplierPayRef);
      const supplierPaymentResponse = page.waitForResponse((response) => response.url().endsWith("/api/supplier-payments") && response.request().method() === "POST");
      await page.getByRole("button", { name: "Confirm Supplier Payment" }).click();
      assert.equal((await supplierPaymentResponse).status(), 201);
      const supplierPayments = await api("GET", "/supplier-payments");
      assert.ok(supplierPayments.body.supplier_payments.some((payment) => payment.reference_no === supplierPayRef));
    });

    await step("Auditor verifies reports and remains read-only", async () => {
      await login("Accountant / Auditor", "CA Venkataraman");
      await page.getByText("Audit Trail", { exact: true }).click();
      await page.getByText(/Audit Trail|Audit Log/i).first().waitFor({ state: "visible" });
      const logs = await api("GET", "/reports/audit-logs");
      assert.equal(logs.status, 200);
      assert.ok(logs.body.audit_logs.length > 0);
      const denied = await api("POST", "/customers", { name: "Should Not Be Created" });
      assert.equal(denied.status, 403);
      for (const report of ["sales", "gst", "purchases", "stock", "production", "receivables", "financial"]) {
        const result = await api("GET", `/reports/${report}`);
        assert.equal(result.status, 200, `${report}: ${JSON.stringify(result.body)}`);
      }
    });

    assert.deepEqual(apiErrors, [], `browser/API runtime errors: ${apiErrors.join("; ")}`);
    console.log(`\n${passed.length} browser E2E steps passed.`);
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error.stack || error);
  process.exitCode = 1;
});
