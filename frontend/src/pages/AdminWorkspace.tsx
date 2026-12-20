import React, { useEffect, useState } from "react";
import {
  CheckCircle2,
  XCircle,
  Truck,
  FileText,
  IndianRupee,
  Share2,
  AlertTriangle,
  Users,
  Plus,
  Edit3,
  Ban,
  Search,
  PackageCheck,
  Settings,
  Tag,
  Package,
  Printer,
} from "lucide-react";
import { apiFetch, ApiError, downloadFile, formatINR } from "../api/client";
import { Modal, MotionCard, StatusBadge } from "../components/UI";
import { TaxInvoiceModal } from "../components/TaxInvoiceModal";
import { EInvoiceModal } from "../components/EInvoiceModal";
import {
  Customer,
  CustomerPrice,
  FactorySettings,
  Invoice,
  Payment,
  Product,
  Purchase,
  SalesOrder,
  Supplier,
  SupplierPayment,
} from "../types";

interface OrderStockApiResponse {
  order_id: number;
  all_covered: boolean;
  total_shortage_packets: number;
  lines: Array<{
    product_id: number;
    product_name: string;
    physical_stock: number;
    required: number;
    available: number;
    reserved: number;
    shortage: number;
    covered: boolean;
  }>;
}

type ProductRow = Product & {
  reorder_level?: number;
  is_active?: boolean;
};

export const AdminWorkspace: React.FC<{ onNavigate?: (tab: string) => void; refreshTrigger?: number }> = ({
  onNavigate,
  refreshTrigger,
}) => {
  const [subTab, setSubTab] = useState<"orders" | "invoices" | "payments" | "masters">("orders");
  const [orders, setOrders] = useState<SalesOrder[]>([]);
  const [orderStockMap, setOrderStockMap] = useState<Record<number, OrderStockApiResponse>>({});
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [purchases, setPurchases] = useState<Purchase[]>([]);
  const [supplierPayments, setSupplierPayments] = useState<SupplierPayment[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [products, setProducts] = useState<ProductRow[]>([]);
  const [customerPrices, setCustomerPrices] = useState<CustomerPrice[]>([]);
  const [settings, setSettings] = useState<FactorySettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);
  const [editingProdId, setEditingProdId] = useState<number | null>(null);

  // Filters
  const [orderSearch, setOrderSearch] = useState("");
  const [orderStatusFilter, setOrderStatusFilter] = useState("ALL");
  const [invoiceSearch, setInvoiceSearch] = useState("");

  // Edit / Verify Order Modal
  const [verifyingOrder, setVerifyingOrder] = useState<SalesOrder | null>(null);
  const [editLines, setEditLines] = useState<
    Array<{ id: number; product_name: string; qty: number; unit_price: number; available_stock: number }>
  >([]);
  const [editNotes, setEditNotes] = useState("");
  const [shortageAlert, setShortageAlert] = useState<{ order: SalesOrder; shortages: any[] } | null>(null);

  // Dispatch Modal
  const [dispatchInv, setDispatchInv] = useState<Invoice | null>(null);
  const [dispatchLines, setDispatchLines] = useState<
    Array<{ invoice_item_id: number; product_name: string; remaining: number; qty: number }>
  >([]);
  const [vehicleNo, setVehicleNo] = useState("");
  const [driverName, setDriverName] = useState("");
  const [trackingRef, setTrackingRef] = useState("");
  const [dispatchNotes, setDispatchNotes] = useState("");

  // Customer Payment Modal
  const [payInvoice, setPayInvoice] = useState<Invoice | null>(null);
  const [payAmount, setPayAmount] = useState<number>(0);
  const [payMode, setPayMode] = useState<string>("UPI");
  const [payRef, setPayRef] = useState<string>("");

  // Supplier Payment Modal
  const [payPurchase, setPayPurchase] = useState<Purchase | null>(null);
  const [spayAmount, setSpayAmount] = useState<number>(0);
  const [spayMode, setSpayMode] = useState<string>("NEFT_RTGS");
  const [spayRef, setSpayRef] = useState<string>("");

  // Tax Invoice Print / PDF Preview & e-Invoice / e-Way Bill Modals
  const [previewInv, setPreviewInv] = useState<Invoice | null>(null);
  const [ewayInv, setEwayInv] = useState<Invoice | null>(null);

  // Cancel Credit Note Modal
  const [cancelInv, setCancelInv] = useState<Invoice | null>(null);
  const [cancelReason, setCancelReason] = useState("Customer cancelled order");

  // Customer Modal (Add / Edit)
  const [showCustModal, setShowCustModal] = useState(false);
  const [editingCustId, setEditingCustId] = useState<number | null>(null);
  const [custForm, setCustForm] = useState({
    name: "",
    customer_type: "RETAILER",
    state_name: "Tamil Nadu",
    state_code: "33",
    gstin: "",
    city: "",
    phone: "",
    credit_limit: 100000,
  });

  // Supplier Modal (Add / Edit)
  const [showSupModal, setShowSupModal] = useState(false);
  const [editingSupId, setEditingSupId] = useState<number | null>(null);
  const [supForm, setSupForm] = useState({
    name: "",
    gstin: "",
    state_name: "Tamil Nadu",
    state_code: "33",
    city: "",
    phone: "",
  });

  // Product Modal (Add / Edit)
  const [showProdModal, setShowProdModal] = useState(false);
  const [prodForm, setProdForm] = useState({
    name: "",
    pack_size_label: "200 g",
    pack_weight_grams: 200,
    packets_per_carton: 20,
    selling_price: 50,
    hsn_code: "19059090",
    gst_rate: 5,
    reorder_level: 40,
  });

  // Customer-specific Price Form
  const [cpForm, setCpForm] = useState({ customer_id: 0, product_id: 0, custom_price: 0 });

  // Settings Modal
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [settingsForm, setSettingsForm] = useState<Partial<FactorySettings>>({});

  const loadAll = async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const [oRes, iRes, pRes, purRes, spRes, cRes, sRes, prRes, cpRes, setRes] = await Promise.all([
        apiFetch<{ orders: SalesOrder[] }>("/orders"),
        apiFetch<{ invoices: Invoice[] }>("/invoices"),
        apiFetch<{ payments: Payment[] }>("/payments"),
        apiFetch<{ purchases: Purchase[] }>("/purchases"),
        apiFetch<{ supplier_payments: SupplierPayment[] }>("/supplier-payments"),
        apiFetch<{ customers: Customer[] }>("/customers"),
        apiFetch<{ suppliers: Supplier[] }>("/suppliers"),
        apiFetch<{ products: ProductRow[] }>("/products"),
        apiFetch<{ customer_prices: CustomerPrice[] }>("/customer-prices"),
        apiFetch<{ settings: FactorySettings }>("/settings"),
      ]);
      setOrders(oRes.orders);
      setInvoices(iRes.invoices);
      setPayments(pRes.payments);
      setPurchases(purRes.purchases);
      setSupplierPayments(spRes.supplier_payments);
      setCustomers(cRes.customers);
      setSuppliers(sRes.suppliers);
      setProducts(prRes.products);
      setCustomerPrices(cpRes.customer_prices);
      setSettings(setRes.settings);

      if (cRes.customers.length && !cpForm.customer_id) {
        setCpForm((prev) => ({
          ...prev,
          customer_id: cRes.customers[0].id,
          product_id: prRes.products[0]?.id || 0,
          custom_price: prRes.products[0]?.selling_price || 0,
        }));
      }

      // Fetch live FIFO stock endpoint for every pending order
      const pending = oRes.orders.filter((o) => o.status === "SUBMITTED" || o.status === "APPROVED");
      if (pending.length) {
        const stockEntries = await Promise.all(
          pending.map(async (o) => {
            try {
              const s = await apiFetch<OrderStockApiResponse>(`/orders/${o.id}/stock`);
              return [o.id, s] as const;
            } catch {
              return null;
            }
          })
        );
        const map: Record<number, OrderStockApiResponse> = {};
        for (const entry of stockEntries) {
          if (entry) map[entry[0]] = entry[1];
        }
        setOrderStockMap(map);
      } else {
        setOrderStockMap({});
      }
    } catch (err: any) {
      setMsg({ type: "err", text: err.message || "Failed to load admin workspace data" });
    } finally {
      if (!silent) setLoading(false);
    }
  };

  useEffect(() => {
    loadAll(orders.length > 0);
    if (customers.length && !editingCustId) {
      setCpForm((prev) => ({
        ...prev,
        customer_id: customers[0].id,
        product_id: products[0]?.id || 0,
        custom_price: products[0]?.selling_price || 0,
      }));
    }
  }, [refreshTrigger, customers.length]);

  const openVerifyModal = (o: SalesOrder) => {
    setVerifyingOrder(o);
    setEditNotes(o.notes || "");
    const liveStock = orderStockMap[o.id];
    setEditLines(
      o.items.map((i) => {
        const liveLine = liveStock?.lines.find((l) => l.product_id === i.product_id);
        return {
          id: i.id,
          product_name: i.product_name,
          qty: i.qty,
          unit_price: i.unit_price,
          available_stock: liveLine ? liveLine.available : i.available_stock,
        };
      })
    );
  };

  const handleSaveOrderEdits = async () => {
    if (!verifyingOrder) return;
    setMsg(null);
    try {
      await apiFetch(`/orders/${verifyingOrder.id}`, {
        method: "PUT",
        body: JSON.stringify({
          item_overrides: editLines,
          notes: editNotes,
        }),
      });
      setVerifyingOrder(null);
      setMsg({ type: "ok", text: `Updated ${verifyingOrder.order_number} and recalculated FIFO stock reservations.` });
      await loadAll(true);
    } catch (err: any) {
      setMsg({ type: "err", text: err.message });
    }
  };

  const handleApproveOnly = async (order: SalesOrder) => {
    setMsg(null);
    try {
      await apiFetch(`/orders/${order.id}/approve`, { method: "POST" });
      setMsg({ type: "ok", text: `Order ${order.order_number} approved and stock reserved.` });
      await loadAll(true);
    } catch (err: any) {
      if (err instanceof ApiError && err.status === 409) {
        setShortageAlert({ order, shortages: err.data?.shortages || [] });
      } else {
        setMsg({ type: "err", text: err.message });
      }
    }
  };

  const handleApproveInvoice = async (order: SalesOrder, allowPartial = false, overrides?: any[]) => {
    setMsg(null);
    try {
      const res = await apiFetch<{ invoice: Invoice }>(`/orders/${order.id}/approve-invoice`, {
        method: "POST",
        body: JSON.stringify({
          allow_partial: allowPartial,
          item_overrides: overrides,
        }),
      });
      setVerifyingOrder(null);
      setShortageAlert(null);
      setMsg({
        type: "ok",
        text: `Approved ${order.order_number} and generated GST Invoice ${res.invoice.invoice_number} (${formatINR(res.invoice.total_amount)}).`,
      });
      await loadAll(true);
    } catch (err: any) {
      if (err instanceof ApiError && err.status === 409) {
        setVerifyingOrder(null);
        setShortageAlert({ order, shortages: err.data?.shortages || [] });
      } else {
        setMsg({ type: "err", text: err.message });
      }
    }
  };

  const handleReject = async (o: SalesOrder) => {
    const reason = window.prompt(`Reason for rejecting ${o.order_number}?`, "Stock unavailable / customer requested cancel");
    if (reason === null) return;
    try {
      await apiFetch(`/orders/${o.id}/reject`, {
        method: "POST",
        body: JSON.stringify({ reason }),
      });
      setMsg({ type: "ok", text: `Order ${o.order_number} rejected and FIFO reservations updated.` });
      await loadAll(true);
    } catch (err: any) {
      setMsg({ type: "err", text: err.message });
    }
  };

  const openDispatchModal = (inv: Invoice) => {
    setDispatchInv(inv);
    setDispatchLines(
      inv.items
        .map((i) => {
          const rem = i.remaining_dispatch_qty ?? Math.max(0, i.qty - (i.dispatched_qty || 0));
          return {
            invoice_item_id: i.id,
            product_name: i.product_name,
            remaining: rem,
            qty: rem,
          };
        })
        .filter((l) => l.remaining > 0)
    );
    setVehicleNo(inv.vehicle_no || "");
    setDriverName(inv.driver_name || "");
    setTrackingRef(inv.tracking_ref || "");
    setDispatchNotes("");
  };

  const handleDispatchSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!dispatchInv) return;
    setMsg(null);
    try {
      const itemsToDispatch = dispatchLines
        .filter((l) => l.qty > 0)
        .map((l) => ({ invoice_item_id: l.invoice_item_id, qty: l.qty }));
      const res = await apiFetch<{ invoice: Invoice }>(`/invoices/${dispatchInv.id}/dispatch`, {
        method: "POST",
        body: JSON.stringify({
          items: itemsToDispatch,
          vehicle_no: vehicleNo || undefined,
          driver_name: driverName || undefined,
          tracking_ref: trackingRef || undefined,
          notes: dispatchNotes || undefined,
        }),
      });
      setDispatchInv(null);
      setMsg({
        type: "ok",
        text: `${res.invoice.dispatch_status === "PARTIAL" ? "Partial dispatch" : "Dispatch"} recorded for ${res.invoice.invoice_number}. Finished-goods stock updated.`,
      });
      await loadAll(true);
    } catch (err: any) {
      setMsg({ type: "err", text: err.message });
    }
  };

  const handleMarkDelivered = async (inv: Invoice) => {
    setMsg(null);
    try {
      await apiFetch(`/invoices/${inv.id}/deliver`, { method: "POST", body: JSON.stringify({}) });
      setMsg({ type: "ok", text: `${inv.invoice_number} marked as DELIVERED.` });
      await loadAll(true);
    } catch (err: any) {
      setMsg({ type: "err", text: err.message });
    }
  };

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payInvoice) return;
    setMsg(null);
    try {
      const res = await apiFetch<{ payment: Payment; invoice: Invoice }>("/payments", {
        method: "POST",
        body: JSON.stringify({
          invoice_id: payInvoice.id,
          amount: payAmount,
          mode: payMode,
          reference_no: payRef,
        }),
      });
      setPayInvoice(null);
      setMsg({
        type: "ok",
        text: `Recorded ${formatINR(res.payment.amount)} (${res.payment.payment_number}). New balance due: ${formatINR(res.invoice.balance_due)}.`,
      });
      await loadAll(true);
    } catch (err: any) {
      setMsg({ type: "err", text: err.message });
    }
  };

  const handleRecordSupplierPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payPurchase) return;
    setMsg(null);
    try {
      const res = await apiFetch<{ supplier_payment: SupplierPayment; purchase: Purchase }>("/supplier-payments", {
        method: "POST",
        body: JSON.stringify({
          purchase_id: payPurchase.id,
          amount: spayAmount,
          mode: spayMode,
          reference_no: spayRef,
        }),
      });
      setPayPurchase(null);
      setMsg({
        type: "ok",
        text: `Paid ${formatINR(res.supplier_payment.amount)} (${res.supplier_payment.payment_number}) to ${res.purchase.supplier_name}.`,
      });
      await loadAll(true);
    } catch (err: any) {
      setMsg({ type: "err", text: err.message });
    }
  };

  const handleCancelInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cancelInv) return;
    try {
      const res = await apiFetch<{ credit_note: any }>(`/invoices/${cancelInv.id}/cancel`, {
        method: "POST",
        body: JSON.stringify({ reason: cancelReason, restock_goods: true }),
      });
      setCancelInv(null);
      setMsg({
        type: "ok",
        text: `Invoice ${cancelInv.invoice_number} cancelled via Credit Note ${res.credit_note.credit_note_number}.`,
      });
      await loadAll(true);
    } catch (err: any) {
      setMsg({ type: "err", text: err.message });
    }
  };

  const handleSaveCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (editingCustId) {
        await apiFetch(`/customers/${editingCustId}`, { method: "PUT", body: JSON.stringify(custForm) });
        setMsg({ type: "ok", text: `Updated customer ${custForm.name}.` });
      } else {
        await apiFetch("/customers", { method: "POST", body: JSON.stringify(custForm) });
        setMsg({ type: "ok", text: `Added customer ${custForm.name}.` });
      }
      setShowCustModal(false);
      setEditingCustId(null);
      await loadAll(true);
    } catch (err: any) {
      setMsg({ type: "err", text: err.message });
    }
  };

  const handleSaveSupplier = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (editingSupId) {
        await apiFetch(`/suppliers/${editingSupId}`, { method: "PUT", body: JSON.stringify(supForm) });
        setMsg({ type: "ok", text: `Updated supplier ${supForm.name}.` });
      } else {
        await apiFetch("/suppliers", { method: "POST", body: JSON.stringify(supForm) });
        setMsg({ type: "ok", text: `Added supplier ${supForm.name}.` });
      }
      setShowSupModal(false);
      setEditingSupId(null);
      await loadAll(true);
    } catch (err: any) {
      setMsg({ type: "err", text: err.message });
    }
  };

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (editingProdId) {
        await apiFetch(`/products/${editingProdId}`, { method: "PUT", body: JSON.stringify(prodForm) });
        setMsg({ type: "ok", text: `Updated product ${prodForm.name}.` });
      } else {
        await apiFetch("/products", { method: "POST", body: JSON.stringify(prodForm) });
        setMsg({ type: "ok", text: `Created product ${prodForm.name}.` });
      }
      setShowProdModal(false);
      setEditingProdId(null);
      await loadAll(true);
    } catch (err: any) {
      setMsg({ type: "err", text: err.message });
    }
  };

  const handleAddCustomerPrice = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch("/customer-prices", { method: "POST", body: JSON.stringify(cpForm) });
      setMsg({ type: "ok", text: "Saved customer-specific price override." });
      await loadAll(true);
    } catch (err: any) {
      setMsg({ type: "err", text: err.message });
    }
  };

  const handleDeleteCustomerPrice = async (id: number) => {
    try {
      await apiFetch(`/customer-prices/${id}`, { method: "DELETE" });
      await loadAll(true);
    } catch (err: any) {
      setMsg({ type: "err", text: err.message });
    }
  };

  // Used Records check - verify if record has transaction history before deactivation
  const hasTransactionHistory = async (entityType: "customer" | "supplier" | "product", id: number) => {
    setLoading(true);
    try {
      let hasRefs = false;
      switch (entityType) {
        case "customer": {
          const { orders: latestOrders } = await apiFetch<{ orders: SalesOrder[] }>("/orders");
          if (latestOrders.some((o: any) => o.customer_id === id)) hasRefs = true;
          if (!hasRefs) {
            const { invoices: latestInvoices } = await apiFetch<{ invoices: Invoice[] }>("/invoices");
            if (latestInvoices.some((inv: any) => inv.customer_id === id)) hasRefs = true;
          }
          break;
        }
        case "supplier": {
          const { purchases: latestPurchases } = await apiFetch<{ purchases: Purchase[] }>("/purchases");
          if (latestPurchases.some((p: any) => p.supplier_id === id)) hasRefs = true;
          break;
        }
        case "product": {
          const { production_runs: runs } = await apiFetch<{ production_runs: any[] }>("/production-runs");
          if (runs.some((r: any) => r.product_id === id)) hasRefs = true;
          if (!hasRefs) {
            const { purchase_orders: pos } = await apiFetch<{ purchase_orders: any[] }>("/purchase-orders");
            if (pos.some((po: any) => po.items?.some((item: any) => item.item_id === id))) hasRefs = true;
          }
          if (!hasRefs) {
            const { orders: latestOrders } = await apiFetch<{ orders: SalesOrder[] }>("/orders");
            if (latestOrders.some((s: any) => s.items?.some((item: any) => item.product_id === id))) hasRefs = true;
          }
          break;
        }
      }
      return hasRefs;
    } catch (err: any) {
      setMsg({ type: "err", text: err.message || "Failed to check transaction history" });
      return false;
    } finally {
      setLoading(false);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch("/settings", { method: "PUT", body: JSON.stringify(settingsForm) });
      setShowSettingsModal(false);
      setMsg({ type: "ok", text: "Factory settings updated." });
      await loadAll(true);
    } catch (err: any) {
      setMsg({ type: "err", text: err.message });
    }
  };

  const shareWhatsApp = (inv: Invoice) => {
    const text = `SnackTrack Tax Invoice ${inv.invoice_number}%0ADate: ${inv.invoice_date}%0ACustomer: ${inv.customer_name}%0ATotal: ${formatINR(inv.total_amount)}%0ABalance Due: ${formatINR(inv.balance_due)}`;
    window.open(`https://wa.me/?text=${text}`, "_blank");
  };

  const filteredOrders = orders.filter((o) => {
    if (orderStatusFilter !== "ALL" && o.status !== orderStatusFilter) return false;
    if (!orderSearch) return true;
    const q = orderSearch.toLowerCase();
    return (
      o.order_number.toLowerCase().includes(q) ||
      o.customer_name.toLowerCase().includes(q) ||
      o.salesman_name.toLowerCase().includes(q)
    );
  });

  const filteredInvoices = invoices.filter((inv) => {
    if (!invoiceSearch) return true;
    const q = invoiceSearch.toLowerCase();
    return inv.invoice_number.toLowerCase().includes(q) || inv.customer_name.toLowerCase().includes(q);
  });

  const pendingOrdersCount = orders.filter((o) => o.status === "SUBMITTED" || o.status === "APPROVED").length;
  const unpaidPayablesCount = purchases.filter((p) => (p.balance_due ?? p.total_amount) > 0).length;

  return (
    <div className="space-y-5">
      {/* Navigation Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5 bg-white p-1.5 rounded-xl border border-slate-200">
          {[
            { id: "orders", label: `Order Verification (${pendingOrdersCount} pending)` },
            { id: "invoices", label: `GST Invoices & Dispatch (${invoices.length})` },
            { id: "payments", label: `Collections & Payables (${payments.length} / ${unpaidPayablesCount} due)` },
            { id: "masters", label: "Masters & Settings" },
          ].map((t) => (
            <button
              key={t.id}
              onClick={() => setSubTab(t.id as any)}
              className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors ${
                subTab === t.id ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-slate-100"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {msg && (
        <div
          className={`p-3.5 rounded-xl text-sm font-medium border ${
            msg.type === "ok"
              ? "bg-emerald-50 border-emerald-200 text-emerald-800"
              : "bg-rose-50 border-rose-200 text-rose-800"
          }`}
        >
          {msg.text}
        </div>
      )}

      {/* TAB: ORDERS */}
      {subTab === "orders" && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-end justify-between gap-3 bg-white p-3.5 rounded-xl border border-slate-200">
            <div className="flex-1 min-w-[220px] max-w-sm">
              <label htmlFor="admin-order-search" className="block text-[11px] font-bold text-slate-600 mb-1">
                Search Orders
              </label>
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  id="admin-order-search"
                  type="text"
                  placeholder="Search order #, customer, salesman..."
                  value={orderSearch}
                  onChange={(e) => setOrderSearch(e.target.value)}
                  className="w-full pl-9 pr-3 py-1.5 rounded-lg border border-slate-200 text-xs"
                />
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-bold text-slate-500 mr-1">Status:</span>
              {["ALL", "SUBMITTED", "APPROVED", "INVOICED", "PARTIAL_DISPATCH", "DISPATCHED", "REJECTED"].map((st) => (
                <button
                  key={st}
                  onClick={() => setOrderStatusFilter(st)}
                  className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold ${
                    orderStatusFilter === st ? "bg-orange-600 text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                  }`}
                >
                  {st.replace("_", " ")}
                </button>
              ))}
            </div>
          </div>

          {loading && orders.length === 0 ? (
            <MotionCard className="p-8 text-center text-slate-400">Loading orders...</MotionCard>
          ) : filteredOrders.length === 0 ? (
            <MotionCard className="p-10 text-center text-slate-400">
              No sales orders match the current filter.
            </MotionCard>
          ) : (
            filteredOrders.map((o) => {
              const liveStock = orderStockMap[o.id];
              const isPending = o.status === "SUBMITTED" || o.status === "APPROVED";
              const allCovered = liveStock ? liveStock.all_covered : o.stock_coverage.all_covered;
              const coverageLines = liveStock
                ? liveStock.lines.map((l) => ({
                    product_id: l.product_id,
                    product_name: l.product_name,
                    required_packets: l.required,
                    available_packets: l.available,
                    reserved_packets: l.reserved,
                    shortage_packets: l.shortage,
                    covered: l.covered,
                  }))
                : o.stock_coverage.lines;

              return (
                <MotionCard key={o.id} className="p-5">
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-sm font-bold text-orange-700">{o.order_number}</span>
                        <h3 className="text-base font-bold text-slate-900">{o.customer_name}</h3>
                        <span className="text-xs px-2 py-0.5 rounded bg-slate-100 text-slate-600">
                          {o.customer_state} ({o.customer_state_code === "33" ? "CGST+SGST" : "IGST"})
                        </span>
                        <StatusBadge status={o.status} />
                      </div>
                      <p className="text-xs text-slate-500 mt-1">
                        Salesman: <strong>{o.salesman_name}</strong> | Date: {o.order_date}
                        {o.synced_from_offline && " | Synced from Offline"}
                        {o.invoice_number && ` | Invoice: ${o.invoice_number}`}
                      </p>
                    </div>

                    <div className="text-right">
                      <p className="font-mono text-lg font-extrabold text-slate-900">{formatINR(o.estimated_total)}</p>
                      <p className="text-xs text-slate-500 font-mono">Taxable {formatINR(o.subtotal)}</p>
                    </div>
                  </div>

                  {/* FIFO Aggregate Stock Coverage Check */}
                  <div className="mt-4 p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                    {coverageLines.map((l) => (
                      <div key={l.product_id} className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="font-semibold text-slate-800">
                          {l.product_name}: Requested <strong>{l.required_packets} pkts</strong>
                        </span>
                        {o.status === "DISPATCHED" ? (
                          <span className="inline-flex items-center gap-1 font-mono font-semibold text-slate-600 bg-white px-2.5 py-0.5 rounded-full border border-slate-200">
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" /> Dispatched (stock deducted)
                          </span>
                        ) : o.status === "INVOICED" || o.status === "PARTIAL_DISPATCH" ? (
                          <span className="inline-flex items-center gap-1 font-mono font-semibold text-indigo-700 bg-indigo-50 px-2.5 py-0.5 rounded-full border border-indigo-200">
                            <CheckCircle2 className="w-3.5 h-3.5" /> Allocated to Invoice
                          </span>
                        ) : o.status === "REJECTED" || o.status === "CANCELLED" ? (
                          <span className="inline-flex items-center gap-1 font-mono text-slate-500 bg-white px-2.5 py-0.5 rounded-full border border-slate-200">
                            Not reserved ({l.available_packets} free avail)
                          </span>
                        ) : l.covered ? (
                          <span className="inline-flex items-center gap-1 font-mono font-semibold text-emerald-700 bg-emerald-50 px-2.5 py-0.5 rounded-full border border-emerald-200">
                            <CheckCircle2 className="w-3.5 h-3.5" /> Stock Covered ({l.available_packets} avail
                            {(l.reserved_packets || 0) > 0 ? `, ${l.reserved_packets} reserved ahead` : ""})
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 font-mono font-bold text-rose-700 bg-rose-50 px-2.5 py-0.5 rounded-full border border-rose-200">
                            <AlertTriangle className="w-3.5 h-3.5" /> Insufficient Stock: Avail {l.available_packets} pkts |
                            Reserved {l.reserved_packets ?? 0} | Requested {l.required_packets} | Short {l.shortage_packets} pkts
                          </span>
                        )}
                      </div>
                    ))}
                  </div>

                  {isPending && (
                    <div className="mt-4 flex flex-wrap justify-end gap-2">
                      <button
                        onClick={() => handleReject(o)}
                        className="px-3.5 py-2 rounded-xl border border-rose-200 text-rose-700 hover:bg-rose-50 text-xs font-bold flex items-center gap-1.5"
                      >
                        <XCircle className="w-4 h-4" /> Reject
                      </button>
                      <button
                        onClick={() => openVerifyModal(o)}
                        className="px-3.5 py-2 rounded-xl border border-slate-300 text-slate-700 hover:bg-slate-50 text-xs font-bold flex items-center gap-1.5"
                      >
                        <Edit3 className="w-4 h-4" /> Edit Qty / Price
                      </button>
                      {o.status === "SUBMITTED" && (
                        <button
                          onClick={() => handleApproveOnly(o)}
                          disabled={!allCovered}
                          className={`px-3.5 py-2 rounded-xl border border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100 text-xs font-bold ${
                            !allCovered ? "opacity-50 cursor-not-allowed" : ""
                          }`}
                        >
                          Approve Only
                        </button>
                      )}
                      <button
                        onClick={() => handleApproveInvoice(o, false)}
                        disabled={!allCovered}
                        className={`px-4 py-2 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm ${
                          !allCovered ? "opacity-50 cursor-not-allowed" : ""
                        }`}
                      >
                        <CheckCircle2 className="w-4 h-4" /> Approve &amp; Raise GST Invoice
                      </button>
                    </div>
                  )}
                </MotionCard>
              );
            })
          )}
        </div>
      )}

      {/* TAB: INVOICES & DISPATCH */}
      {subTab === "invoices" && (
        <div className="space-y-4">
          <div className="bg-white p-3.5 rounded-xl border border-slate-200">
            <label htmlFor="admin-invoice-search" className="block text-[11px] font-bold text-slate-600 mb-1">
              Search GST Invoices
            </label>
            <div className="flex items-center gap-2 border border-slate-200 rounded-lg px-3 py-1.5">
              <Search className="w-4 h-4 text-slate-400 shrink-0" />
              <input
                id="admin-invoice-search"
                type="text"
                placeholder="Filter invoices by invoice number or customer..."
                value={invoiceSearch}
                onChange={(e) => setInvoiceSearch(e.target.value)}
                className="flex-1 text-xs focus:outline-none"
              />
            </div>
          </div>

          {filteredInvoices.length === 0 ? (
            <MotionCard className="p-10 text-center text-slate-400">
              No GST invoices found. Approve an incoming order to raise a GST invoice.
            </MotionCard>
          ) : (
            filteredInvoices.map((inv) => (
              <MotionCard key={inv.id} className="p-5">
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-sm font-bold text-orange-700">{inv.invoice_number}</span>
                      <h3 className="text-base font-bold text-slate-900">{inv.customer_name}</h3>
                      <StatusBadge status={inv.dispatch_status} />
                      <StatusBadge status={inv.payment_status} />
                      {inv.delivery_status && inv.delivery_status !== "PENDING" && (
                        <StatusBadge status={inv.delivery_status} />
                      )}
                    </div>
                    <p className="text-xs text-slate-500 mt-1 font-mono">
                      Date: {inv.invoice_date} | Place of Supply: {inv.place_of_supply_state} ({inv.place_of_supply_code}) |{" "}
                      {inv.is_interstate ? "Inter-State IGST" : "Intra-State CGST + SGST"}
                    </p>
                    {inv.vehicle_no && (
                      <p className="text-xs text-slate-600 mt-1 font-mono">
                        Vehicle: {inv.vehicle_no} {inv.driver_name ? `| Driver: ${inv.driver_name}` : ""}{" "}
                        {inv.tracking_ref ? `| LR/Ref: ${inv.tracking_ref}` : ""}
                      </p>
                    )}
                  </div>
                  <div className="text-right font-mono">
                    <p className="text-lg font-extrabold text-slate-900">{formatINR(inv.total_amount)}</p>
                    <p className="text-xs text-rose-600 font-bold">Due: {formatINR(inv.balance_due)}</p>
                  </div>
                </div>

                <div className="mt-3 grid grid-cols-2 sm:grid-cols-5 gap-2 text-xs bg-slate-50 p-3 rounded-xl font-mono">
                  <div>
                    <span className="text-slate-500 block font-sans">Taxable</span>
                    <strong>{formatINR(inv.taxable_value)}</strong>
                  </div>
                  <div>
                    <span className="text-slate-500 block font-sans">CGST</span>
                    <strong>{formatINR(inv.cgst_amount)}</strong>
                  </div>
                  <div>
                    <span className="text-slate-500 block font-sans">SGST</span>
                    <strong>{formatINR(inv.sgst_amount)}</strong>
                  </div>
                  <div>
                    <span className="text-slate-500 block font-sans">IGST</span>
                    <strong>{formatINR(inv.igst_amount)}</strong>
                  </div>
                  <div>
                    <span className="text-slate-500 block font-sans">Paid</span>
                    <strong className="text-emerald-700">{formatINR(inv.paid_amount)}</strong>
                  </div>
                </div>

                {/* Line-level dispatch progress */}
                <div className="mt-2.5 text-xs text-slate-600 space-y-1">
                  {inv.items.map((ii) => (
                    <div key={ii.id} className="flex justify-between font-mono bg-slate-50/60 px-3 py-1 rounded-lg">
                      <span>{ii.product_name} (HSN {ii.hsn_code})</span>
                      <span>
                        Billed: {ii.qty} | Dispatched: {ii.dispatched_qty ?? 0} pkts
                      </span>
                    </div>
                  ))}
                </div>

                <div className="mt-4 flex flex-wrap justify-end gap-2">
                  <button
                    onClick={() => setPreviewInv(inv)}
                    className="px-3 py-2 rounded-xl border border-orange-200 bg-orange-50 hover:bg-orange-100 text-xs font-bold text-orange-800 flex items-center gap-1.5"
                  >
                    <Printer className="w-3.5 h-3.5" /> Tax Invoice / Print PDF
                  </button>
                  <button
                    onClick={() => downloadFile(`/invoices/${inv.id}/pdf`, `Invoice_${inv.invoice_number.replace(/\//g, "_")}.pdf`)}
                    className="px-3 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 flex items-center gap-1.5"
                  >
                    <FileText className="w-3.5 h-3.5 text-orange-600" /> Download PDF
                  </button>
                  <button
                    onClick={() => shareWhatsApp(inv)}
                    className="px-3 py-2 rounded-xl border border-emerald-200 hover:bg-emerald-50 text-xs font-semibold text-emerald-700 flex items-center gap-1.5"
                  >
                    <Share2 className="w-3.5 h-3.5" /> WhatsApp Share
                  </button>
                  <button
                    onClick={() => setEwayInv(inv)}
                    className="px-3 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700"
                  >
                    e-Invoice / e-Way Bill
                  </button>
                  {(inv.dispatch_status === "PENDING" || inv.dispatch_status === "PARTIAL") && inv.payment_status !== "CANCELLED" && (
                    <button
                      onClick={() => openDispatchModal(inv)}
                      className="px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold flex items-center gap-1.5"
                    >
                      <Truck className="w-3.5 h-3.5" /> {inv.dispatch_status === "PARTIAL" ? "Dispatch Remaining" : "Dispatch (Full/Partial)"}
                    </button>
                  )}
                  {inv.dispatch_status !== "PENDING" && inv.delivery_status !== "DELIVERED" && inv.payment_status !== "CANCELLED" && (
                    <button
                      onClick={() => handleMarkDelivered(inv)}
                      className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold flex items-center gap-1.5"
                    >
                      <PackageCheck className="w-3.5 h-3.5" /> Mark Delivered
                    </button>
                  )}
                  {inv.balance_due > 0 && inv.payment_status !== "CANCELLED" && (
                    <button
                      onClick={() => {
                        setPayInvoice(inv);
                        setPayAmount(inv.balance_due);
                        setPayRef("");
                      }}
                      className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5"
                    >
                      <IndianRupee className="w-3.5 h-3.5" /> Record Payment
                    </button>
                  )}
                  {inv.paid_amount === 0 && inv.payment_status !== "CANCELLED" && (
                    <button
                      onClick={() => setCancelInv(inv)}
                      className="px-3 py-2 rounded-xl border border-rose-200 hover:bg-rose-50 text-rose-700 text-xs font-semibold flex items-center gap-1"
                    >
                      <Ban className="w-3.5 h-3.5" /> Credit Note Cancel
                    </button>
                  )}
                </div>
              </MotionCard>
            ))
          )}
        </div>
      )}

      {/* TAB: COLLECTIONS & PAYABLES */}
      {subTab === "payments" && (
        <div className="space-y-5">
          <MotionCard className="p-5">
            <h3 className="text-base font-bold text-slate-900 mb-3">Customer Collections (Receivables)</h3>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-xs uppercase text-slate-500 border-b border-slate-200">
                    <th className="pb-2">Receipt #</th>
                    <th className="pb-2">Date</th>
                    <th className="pb-2">Customer</th>
                    <th className="pb-2">Invoice</th>
                    <th className="pb-2">Mode / Ref</th>
                    <th className="pb-2 text-right">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {payments.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-slate-400">
                        No customer payments recorded yet.
                      </td>
                    </tr>
                  ) : (
                    payments.map((p) => (
                      <tr key={p.id}>
                        <td className="py-2.5 font-mono font-semibold text-emerald-700">{p.payment_number}</td>
                        <td className="py-2.5 text-slate-600">{p.payment_date}</td>
                        <td className="py-2.5 font-medium text-slate-900">{p.customer_name}</td>
                        <td className="py-2.5 font-mono text-orange-700">{p.invoice_number}</td>
                        <td className="py-2.5 text-xs text-slate-600">
                          {p.mode} {p.reference_no ? `(${p.reference_no})` : ""}
                        </td>
                        <td className="py-2.5 text-right font-mono font-bold text-slate-900">{formatINR(p.amount)}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </MotionCard>

          <MotionCard className="p-5">
            <h3 className="text-base font-bold text-slate-900 mb-3">Supplier Payables &amp; Purchase Invoices</h3>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-xs uppercase text-slate-500 border-b border-slate-200">
                    <th className="pb-2">Purchase #</th>
                    <th className="pb-2">Date</th>
                    <th className="pb-2">Supplier</th>
                    <th className="pb-2 text-right">Total</th>
                    <th className="pb-2 text-right">Paid</th>
                    <th className="pb-2 text-right">Balance Due</th>
                    <th className="pb-2 text-center">Status</th>
                    <th className="pb-2 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {purchases.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-6 text-center text-slate-400">
                        No supplier purchase invoices yet.
                      </td>
                    </tr>
                  ) : (
                    purchases.map((p) => (
                      <tr key={p.id}>
                        <td className="py-2.5 font-mono font-semibold text-orange-700">{p.purchase_number}</td>
                        <td className="py-2.5 text-slate-600">{p.purchase_date}</td>
                        <td className="py-2.5 font-medium text-slate-900">{p.supplier_name}</td>
                        <td className="py-2.5 text-right font-mono">{formatINR(p.total_amount)}</td>
                        <td className="py-2.5 text-right font-mono text-emerald-700">{formatINR(p.paid_amount || 0)}</td>
                        <td className="py-2.5 text-right font-mono font-bold text-rose-700">{formatINR(p.balance_due)}</td>
                        <td className="py-2.5 text-center">
                          <StatusBadge status={p.payment_status || "UNPAID"} />
                        </td>
                        <td className="py-2.5 text-right">
                          {p.balance_due > 0 && (
                            <button
                              onClick={() => {
                                setPayPurchase(p);
                                setSpayAmount(p.balance_due);
                                setSpayRef("");
                              }}
                              className="px-3 py-1 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800"
                            >
                              Pay Supplier
                            </button>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {supplierPayments.length > 0 && (
              <div className="mt-5 pt-4 border-t border-slate-200">
                <h4 className="text-xs font-bold uppercase text-slate-500 mb-2">Recent Supplier Outgoing Payments</h4>
                <div className="space-y-1.5 text-xs">
                  {supplierPayments.map((sp) => (
                    <div key={sp.id} className="flex flex-wrap justify-between bg-slate-50 px-3 py-2 rounded-lg font-mono">
                      <span>
                        <strong className="text-orange-700">{sp.payment_number}</strong> • {sp.supplier_name} ({sp.purchase_number}) • {sp.mode}{" "}
                        {sp.reference_no ? `[${sp.reference_no}]` : ""}
                      </span>
                      <strong className="text-slate-900">{formatINR(sp.amount)}</strong>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </MotionCard>
        </div>
      )}

      {/* TAB: MASTERS & SETTINGS */}
      {subTab === "masters" && (
        <div className="space-y-5">
          <div className="flex flex-wrap justify-between items-center bg-white p-4 rounded-2xl border border-slate-200">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                {settings?.company_name} — GSTIN: <span className="font-mono">{settings?.gstin}</span>
              </h3>
              <p className="text-xs text-slate-500">
                FY: {settings?.financial_year} | Tolerance: ±{settings?.variance_tolerance_pct}% | Costing: {settings?.costing_method}
              </p>
            </div>
            <button
              onClick={() => {
                if (settings) setSettingsForm(settings);
                setShowSettingsModal(true);
              }}
              className="px-3.5 py-2 rounded-xl border border-slate-300 text-xs font-bold flex items-center gap-1.5 hover:bg-slate-50"
            >
              <Settings className="w-3.5 h-3.5" /> Edit Factory Settings
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {/* CUSTOMERS CARD */}
            <MotionCard className="p-5">
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                  <Users className="w-4 h-4 text-orange-600" /> Customers
                </h3>
                <button
                  onClick={() => {
                    setEditingCustId(null);
                    setCustForm({
                      name: "",
                      customer_type: "RETAILER",
                      state_name: "Tamil Nadu",
                      state_code: "33",
                      gstin: "",
                      city: "",
                      phone: "",
                      credit_limit: 100000,
                    });
                    setShowCustModal(true);
                  }}
                  className="px-3 py-1.5 rounded-lg bg-orange-600 text-white text-xs font-semibold flex items-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5" /> Add Customer
                </button>
              </div>
              <div className="divide-y divide-slate-100 text-sm">
                {customers.map((c) => (
                  <div key={c.id} className="py-2.5 flex justify-between items-center gap-2">
                    <div>
                      <p className="font-semibold text-slate-900">{c.name}</p>
                      <p className="text-xs text-slate-500 font-mono">
                        {c.customer_type} | {c.state_name} ({c.state_code}) | GSTIN: {c.gstin || "URP"} | {c.is_active ? "Active" : "Inactive"}
                      </p>
                    </div>
                    <div className="flex gap-1">
                      {c.is_active ? (
                        <button
                          onClick={async () => {
                            const history = await hasTransactionHistory("customer", c.id);
                            if (history) {
                              setMsg({
                                type: "err",
                                text: `Cannot deactivate customer "${c.name}" because it has transaction history (sales orders, invoices). Use deactivate only for unused records.`,
                              });
                              return;
                            }
                            if (
                              window.confirm(
                                `Are you sure you want to deactivate customer "${c.name}"? This will prevent the customer from being selected in new orders but preserve the record.`
                              )
                            ) {
                              setMsg(null);
                              apiFetch(`/customers/${c.id}`, { method: "PUT", body: JSON.stringify({ is_active: false }) })
                                .then(() => {
                                  setMsg({ type: "ok", text: `Deactivated customer ${c.name}.` });
                                  loadAll(true);
                                })
                                .catch((err: any) => setMsg({ type: "err", text: err.message }));
                            }
                          }}
                          className="px-2 py-1 rounded-lg bg-rose-50 text-rose-600 text-xs font-medium flex items-center gap-1"
                          title="Deactivate Customer"
                        >
                          <Ban className="w-3 h-3" /> Deactivate
                        </button>
                      ) : (
                        <button
                          onClick={() => {
                            if (window.confirm(`Are you sure you want to activate customer "${c.name}"?`)) {
                              setMsg(null);
                              apiFetch(`/customers/${c.id}`, { method: "PUT", body: JSON.stringify({ is_active: true }) })
                                .then(() => {
                                  setMsg({ type: "ok", text: `Activated customer ${c.name}.` });
                                  loadAll(true);
                                })
                                .catch((err: any) => setMsg({ type: "err", text: err.message }));
                            }
                          }}
                          className="px-2 py-1 rounded-lg bg-emerald-50 text-emerald-600 text-xs font-medium flex items-center gap-1"
                          title="Activate Customer"
                        >
                          <CheckCircle2 className="w-3 h-3" /> Activate
                        </button>
                      )}
                      <button
                        onClick={() => {
                          setEditingCustId(c.id);
                          setCustForm({
                            name: c.name,
                            customer_type: c.customer_type,
                            state_name: c.state_name,
                            state_code: c.state_code,
                            gstin: c.gstin || "",
                            city: c.city || "",
                            phone: c.phone || "",
                            credit_limit: c.credit_limit,
                          });
                          setShowCustModal(true);
                        }}
                        className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100"
                        title="Edit Customer"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </MotionCard>

            {/* SUPPLIERS CARD (SINGLE CLEAN LIST) */}
            <MotionCard className="p-5">
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                  <Truck className="w-4 h-4 text-orange-600" /> Suppliers
                </h3>
                <button
                  onClick={() => {
                    setEditingSupId(null);
                    setSupForm({ name: "", gstin: "", state_name: "Tamil Nadu", state_code: "33", city: "", phone: "" });
                    setShowSupModal(true);
                  }}
                  className="px-3 py-1.5 rounded-lg bg-orange-600 text-white text-xs font-semibold flex items-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5" /> Add Supplier
                </button>
              </div>
              <div className="divide-y divide-slate-100 text-sm">
                {suppliers.length === 0 ? (
                  <p className="py-6 text-center text-xs text-slate-400">No suppliers registered yet.</p>
                ) : (
                  suppliers.map((s) => (
                    <div key={s.id} className="py-2.5 flex justify-between items-center gap-2">
                      <div>
                        <p className="font-semibold text-slate-900">{s.name}</p>
                        <p className="text-xs text-slate-500 font-mono">
                          {s.state_name} ({s.state_code}) | GSTIN: {s.gstin || "URP"}
                          {s.city ? ` | ${s.city}` : ""}
                          {s.phone ? ` | ${s.phone}` : ""} | {s.is_active ? "Active" : "Inactive"}
                        </p>
                      </div>
                      <div className="flex items-center gap-1">
                        {s.is_active ? (
                          <button
                            onClick={async () => {
                              const history = await hasTransactionHistory("supplier", s.id);
                              if (history) {
                                setMsg({
                                  type: "err",
                                  text: `Cannot deactivate supplier "${s.name}" because it has transaction history (purchases). Use deactivate only for unused records.`,
                                });
                                return;
                              }
                              if (
                                window.confirm(
                                  `Are you sure you want to deactivate supplier "${s.name}"? This will prevent the supplier from being selected in new purchases but preserve the record.`
                                )
                              ) {
                                setMsg(null);
                                apiFetch(`/suppliers/${s.id}`, { method: "PUT", body: JSON.stringify({ is_active: false }) })
                                  .then(() => {
                                    setMsg({ type: "ok", text: `Deactivated supplier ${s.name}.` });
                                    loadAll(true);
                                  })
                                  .catch((err: any) => setMsg({ type: "err", text: err.message }));
                              }
                            }}
                            className="px-2 py-1 rounded-lg bg-rose-50 text-rose-600 text-xs font-medium flex items-center gap-1"
                            title="Deactivate Supplier"
                          >
                            <Ban className="w-3 h-3" /> Deactivate
                          </button>
                        ) : (
                          <button
                            onClick={() => {
                              if (window.confirm(`Are you sure you want to activate supplier "${s.name}"?`)) {
                                setMsg(null);
                                apiFetch(`/suppliers/${s.id}`, { method: "PUT", body: JSON.stringify({ is_active: true }) })
                                  .then(() => {
                                    setMsg({ type: "ok", text: `Activated supplier ${s.name}.` });
                                    loadAll(true);
                                  })
                                  .catch((err: any) => setMsg({ type: "err", text: err.message }));
                              }
                            }}
                            className="px-2 py-1 rounded-lg bg-emerald-50 text-emerald-600 text-xs font-medium flex items-center gap-1"
                            title="Activate Supplier"
                          >
                            <CheckCircle2 className="w-3 h-3" /> Activate
                          </button>
                        )}
                        <button
                          onClick={() => {
                            setEditingSupId(s.id);
                            setSupForm({
                              name: s.name,
                              gstin: s.gstin || "",
                              state_name: s.state_name,
                              state_code: s.state_code,
                              city: s.city || "",
                              phone: s.phone || "",
                            });
                            setShowSupModal(true);
                          }}
                          className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100"
                          title="Edit Supplier"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </MotionCard>
          </div>

          {/* FINISHED PRODUCTS (SKUs) CARD */}
          <MotionCard className="p-5">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <div>
                <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                  <Package className="w-4 h-4 text-orange-600" /> Finished Products (SKUs)
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Manage product packaging sizes, carton configuration, HSN codes, GST rates, and standard packet prices.
                </p>
              </div>
              <button
                onClick={() => {
                  setEditingProdId(null);
                  setProdForm({
                    name: "",
                    pack_size_label: "200 g",
                    pack_weight_grams: 200,
                    packets_per_carton: 20,
                    selling_price: 50,
                    hsn_code: "19059090",
                    gst_rate: 5,
                    reorder_level: 40,
                  });
                  setShowProdModal(true);
                }}
                className="px-3 py-1.5 rounded-lg bg-orange-600 text-white text-xs font-semibold flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" /> Add Product SKU
              </button>
            </div>

            {products.length === 0 ? (
              <p className="py-6 text-center text-xs text-slate-400">No finished products registered yet.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-xs uppercase text-slate-500 border-b border-slate-200">
                      <th className="pb-2">Product Name</th>
                      <th className="pb-2">Pack Size / Carton</th>
                      <th className="pb-2">HSN / GST</th>
                      <th className="pb-2 text-right">Selling Price</th>
                      <th className="pb-2 text-right">Reorder Lvl</th>
                      <th className="pb-2 text-center">Status</th>
                      <th className="pb-2 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {products.map((prod) => {
                      const isProductActive = prod.is_active !== false;
                      const reorderLevel = prod.reorder_level ?? 0;

                      return (
                        <tr key={prod.id}>
                          <td className="py-2.5 font-semibold text-slate-900">{prod.name}</td>
                          <td className="py-2.5 text-xs font-mono text-slate-600">
                            {prod.pack_size_label} ({prod.pack_weight_grams}g) • {prod.packets_per_carton} pkts/ctn
                          </td>
                          <td className="py-2.5 text-xs font-mono text-slate-600">
                            {prod.hsn_code} • {prod.gst_rate}% GST
                          </td>
                          <td className="py-2.5 text-right font-mono font-bold text-slate-900">
                            {formatINR(prod.selling_price)}
                          </td>
                          <td className="py-2.5 text-right font-mono text-xs text-slate-600">
                            {reorderLevel} pkts
                          </td>
                          <td className="py-2.5 text-center">
                            <span
                              className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                                isProductActive
                                  ? "bg-emerald-50 text-emerald-700"
                                  : "bg-slate-100 text-slate-500"
                              }`}
                            >
                              {isProductActive ? "Active" : "Inactive"}
                            </span>
                          </td>
                          <td className="py-2.5 text-right">
                            <div className="inline-flex items-center gap-1">
                              {isProductActive ? (
                                <button
                                  onClick={async () => {
                                    const history = await hasTransactionHistory("product", prod.id);
                                    if (history) {
                                      setMsg({
                                        type: "err",
                                        text: `Cannot deactivate product "${prod.name}" because it has transaction history (production runs, BOMs, sales orders). Use deactivate only for unused records.`,
                                      });
                                      return;
                                    }
                                    if (
                                      window.confirm(
                                        `Are you sure you want to deactivate product "${prod.name}"? This will prevent the product from being used in new orders/production but preserve the record.`
                                      )
                                    ) {
                                      setMsg(null);
                                      apiFetch(`/products/${prod.id}`, {
                                        method: "PUT",
                                        body: JSON.stringify({ is_active: false }),
                                      })
                                        .then(() => {
                                          setMsg({ type: "ok", text: `Deactivated product ${prod.name}.` });
                                          loadAll(true);
                                        })
                                        .catch((err: any) => setMsg({ type: "err", text: err.message }));
                                    }
                                  }}
                                  className="px-2 py-1 rounded-lg bg-rose-50 text-rose-600 text-xs font-medium flex items-center gap-1"
                                  title="Deactivate Product"
                                >
                                  <Ban className="w-3 h-3" /> Deactivate
                                </button>
                              ) : (
                                <button
                                  onClick={() => {
                                    if (window.confirm(`Are you sure you want to activate product "${prod.name}"?`)) {
                                      setMsg(null);
                                      apiFetch(`/products/${prod.id}`, {
                                        method: "PUT",
                                        body: JSON.stringify({ is_active: true }),
                                      })
                                        .then(() => {
                                          setMsg({ type: "ok", text: `Activated product ${prod.name}.` });
                                          loadAll(true);
                                        })
                                        .catch((err: any) => setMsg({ type: "err", text: err.message }));
                                    }
                                  }}
                                  className="px-2 py-1 rounded-lg bg-emerald-50 text-emerald-600 text-xs font-medium flex items-center gap-1"
                                  title="Activate Product"
                                >
                                  <CheckCircle2 className="w-3 h-3" /> Activate
                                </button>
                              )}
                              <button
                                onClick={() => {
                                  setEditingProdId(prod.id);
                                  setProdForm({
                                    name: prod.name,
                                    pack_size_label: prod.pack_size_label,
                                    pack_weight_grams: prod.pack_weight_grams,
                                    packets_per_carton: prod.packets_per_carton,
                                    selling_price: prod.selling_price,
                                    hsn_code: prod.hsn_code,
                                    gst_rate: prod.gst_rate,
                                    reorder_level: reorderLevel,
                                  });
                                  setShowProdModal(true);
                                }}
                                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100"
                                title="Edit Product"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </MotionCard>

          {/* CUSTOMER-SPECIFIC PRICING */}
          <MotionCard className="p-5">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
              <div>
                <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                  <Tag className="w-4 h-4 text-orange-600" />
                  Customer-Specific Pricing
                </h3>
                <p className="text-xs text-slate-500 mt-1">
                  Set a negotiated packet price for a particular customer and product.
                </p>
              </div>
              <span className="text-xs font-semibold text-slate-500 bg-slate-100 rounded-full px-3 py-1">
                {customerPrices.length} saved price override(s)
              </span>
            </div>
            <form
              onSubmit={handleAddCustomerPrice}
              className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4"
            >
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">
                  Select Customer *
                </label>
                <select
                  required
                  value={cpForm.customer_id || ""}
                  onChange={(e) =>
                    setCpForm({ ...cpForm, customer_id: Number(e.target.value) })
                  }
                  className="w-full px-3 py-2.5 rounded-xl border text-sm"
                >
                  <option value="" disabled>Select customer</option>
                  {customers.map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">
                  Select Product *
                </label>
                <select
                  required
                  value={cpForm.product_id || ""}
                  onChange={(e) =>
                    setCpForm({ ...cpForm, product_id: Number(e.target.value) })
                  }
                  className="w-full px-3 py-2.5 rounded-xl border text-sm"
                >
                  <option value="" disabled>Select product</option>
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} — Standard {formatINR(p.selling_price)}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">
                  Custom Price per Packet (₹) *
                </label>
                <input
                  required
                  type="number"
                  min="0.01"
                  step="0.01"
                  value={cpForm.custom_price}
                  onChange={(e) =>
                    setCpForm({ ...cpForm, custom_price: Number(e.target.value) })
                  }
                  placeholder="Enter custom price"
                  className="w-full px-3 py-2.5 rounded-xl border text-sm font-mono"
                />
              </div>

              <div className="flex items-end">
                <button
                  type="submit"
                  disabled={!customers.length || !products.length}
                  className="w-full px-4 py-2.5 rounded-xl bg-orange-600 hover:bg-orange-700 disabled:opacity-50 text-white text-sm font-bold"
                >
                  Save Custom Price
                </button>
              </div>
            </form>

            {customerPrices.length > 0 && (
              <div className="mt-4 pt-4 border-t border-slate-100 divide-y divide-slate-100 text-xs">
                {customerPrices.map((cp) => (
                  <div key={cp.id} className="py-2 flex items-center justify-between gap-2">
                    <div>
                      <span className="font-semibold text-slate-800">{cp.customer_name}</span>
                      <span className="text-slate-500"> • {cp.product_name}</span>
                    </div>
                    <div className="flex items-center gap-3 font-mono">
                      <strong className="text-emerald-700">{formatINR(cp.custom_price)}</strong>
                      <button
                        type="button"
                        onClick={() => handleDeleteCustomerPrice(cp.id)}
                        className="text-rose-600 hover:underline font-sans font-semibold"
                      >
                        Remove
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </MotionCard>
        </div>
      )}

      {/* MODAL: VERIFY & EDIT ORDER */}
      <Modal
        open={Boolean(verifyingOrder)}
        onClose={() => setVerifyingOrder(null)}
        title={`Verify & Edit ${verifyingOrder?.order_number || ""}`}
        subtitle={`Customer: ${verifyingOrder?.customer_name} (${verifyingOrder?.customer_state})`}
      >
        {verifyingOrder && (
          <div className="space-y-4">
            {editLines.map((l, idx) => (
              <div key={l.id} className="grid grid-cols-12 gap-2 items-center p-3 rounded-xl bg-slate-50 border">
                <div className="col-span-5">
                  <p className="text-sm font-semibold">{l.product_name}</p>
                  <p className="text-xs text-slate-500 font-mono">FIFO Avail: {l.available_stock} pkts</p>
                </div>
                <div className="col-span-3">
                  <label className="text-[10px] font-bold uppercase text-slate-500">Qty</label>
                  <input
                    type="number"
                    min="1"
                    value={l.qty}
                    onChange={(e) => {
                      const next = [...editLines];
                      next[idx].qty = Number(e.target.value);
                      setEditLines(next);
                    }}
                    className="w-full px-2 py-1.5 rounded-lg border text-sm font-mono bg-white"
                  />
                </div>
                <div className="col-span-4">
                  <label className="text-[10px] font-bold uppercase text-slate-500">Unit Price (₹)</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={l.unit_price}
                    onChange={(e) => {
                      const next = [...editLines];
                      next[idx].unit_price = Number(e.target.value);
                      setEditLines(next);
                    }}
                    className="w-full px-2 py-1.5 rounded-lg border text-sm font-mono bg-white"
                  />
                </div>
              </div>
            ))}
            <div>
              <label htmlFor="verify-order-notes" className="block text-xs font-bold text-slate-600 mb-1">
                Order Notes <span className="text-slate-400 font-normal">(Optional)</span>
              </label>
              <input
                id="verify-order-notes"
                type="text"
                placeholder="Order notes"
                value={editNotes}
                onChange={(e) => setEditNotes(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border text-sm"
              />
            </div>
            <div className="flex flex-wrap justify-end gap-2">
              <button onClick={() => setVerifyingOrder(null)} className="px-4 py-2 rounded-xl border text-sm">
                Cancel
              </button>
              <button
                onClick={handleSaveOrderEdits}
                className="px-4 py-2 rounded-xl bg-slate-900 text-white text-sm font-bold"
              >
                Save Edits Only
              </button>
              <button
                onClick={() => handleApproveInvoice(verifyingOrder, false, editLines)}
                className="px-5 py-2 rounded-xl bg-orange-600 text-white text-sm font-bold"
              >
                Save Edits &amp; Raise GST Invoice
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* MODAL: DISPATCH (FULL OR PARTIAL) */}
      <Modal
        open={Boolean(dispatchInv)}
        onClose={() => setDispatchInv(null)}
        title={`Record Dispatch — ${dispatchInv?.invoice_number || ""}`}
        subtitle={`Customer: ${dispatchInv?.customer_name} | Deducts dispatched qty from finished goods stock`}
      >
        {dispatchInv && (
          <form onSubmit={handleDispatchSubmit} className="space-y-4">
            <div className="space-y-2">
              {dispatchLines.map((dl, idx) => (
                <div key={dl.invoice_item_id} className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-xl bg-slate-50 border">
                  <div>
                    <p className="text-sm font-semibold">{dl.product_name}</p>
                    <p className="text-xs font-mono text-slate-500">Remaining to dispatch: {dl.remaining} pkts</p>
                  </div>
                  <div>
                    <label htmlFor={`dispatch-qty-${dl.invoice_item_id}`} className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                      Dispatch Qty (pkts) *
                    </label>
                    <input
                      id={`dispatch-qty-${dl.invoice_item_id}`}
                      type="number"
                      min="0"
                      max={dl.remaining}
                      step="1"
                      value={dl.qty}
                      onChange={(e) => {
                        const next = [...dispatchLines];
                        next[idx].qty = Number(e.target.value);
                        setDispatchLines(next);
                      }}
                      className="w-28 px-3 py-1.5 rounded-lg border text-sm font-mono bg-white"
                    />
                  </div>
                </div>
              ))}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label htmlFor="dispatch-vehicle-no" className="block text-xs font-bold text-slate-600 mb-1">
                  Vehicle Number <span className="text-slate-400 font-normal">(Optional)</span>
                </label>
                <input
                  id="dispatch-vehicle-no"
                  placeholder="Vehicle No (e.g. TN-45-AB-1234)"
                  value={vehicleNo}
                  onChange={(e) => setVehicleNo(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border text-xs font-mono"
                />
              </div>
              <div>
                <label htmlFor="dispatch-driver-name" className="block text-xs font-bold text-slate-600 mb-1">
                  Driver Name <span className="text-slate-400 font-normal">(Optional)</span>
                </label>
                <input
                  id="dispatch-driver-name"
                  placeholder="Driver Name"
                  value={driverName}
                  onChange={(e) => setDriverName(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border text-xs"
                />
              </div>
              <div>
                <label htmlFor="dispatch-tracking-ref" className="block text-xs font-bold text-slate-600 mb-1">
                  LR / Tracking Ref <span className="text-slate-400 font-normal">(Optional)</span>
                </label>
                <input
                  id="dispatch-tracking-ref"
                  placeholder="LR / Tracking Ref"
                  value={trackingRef}
                  onChange={(e) => setTrackingRef(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border text-xs font-mono"
                />
              </div>
            </div>
            <div>
              <label htmlFor="dispatch-notes-input" className="block text-xs font-bold text-slate-600 mb-1">
                Dispatch Remarks <span className="text-slate-400 font-normal">(Optional)</span>
              </label>
              <input
                id="dispatch-notes-input"
                placeholder="Dispatch remarks (optional)"
                value={dispatchNotes}
                onChange={(e) => setDispatchNotes(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border text-xs"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setDispatchInv(null)} className="px-4 py-2 rounded-xl border text-sm">
                Cancel
              </button>
              <button type="submit" className="px-5 py-2 rounded-xl bg-slate-900 text-white text-sm font-bold">
                Confirm Dispatch &amp; Deduct Stock
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* MODAL: INSUFFICIENT STOCK SHORTAGE */}
      <Modal
        open={Boolean(shortageAlert)}
        onClose={() => setShortageAlert(null)}
        title="Insufficient Finished-Goods Stock"
        subtitle={`Order ${shortageAlert?.order.order_number} for ${shortageAlert?.order.customer_name}`}
      >
        {shortageAlert && (
          <div className="space-y-4">
            <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 space-y-2">
              {shortageAlert.shortages.map((s) => (
                <div key={s.product_id} className="text-sm text-rose-900">
                  <strong>{s.product_name}:</strong> Requested <strong>{s.required}</strong> pkts, Reserved{" "}
                  <strong>{s.reserved ?? 0}</strong>, Available <strong>{s.available}</strong> —{" "}
                  <strong className="underline">Shortage of {s.shortage} packets</strong>.
                </div>
              ))}
              {shortageAlert.order.customer_state_code !== "33" && (
                <p className="text-xs text-rose-800 font-semibold mt-1">
                  Note: {shortageAlert.order.customer_name} is in {shortageAlert.order.customer_state} (Inter-state) — IGST applies when invoiced.
                </p>
              )}
            </div>
            <div className="flex flex-wrap justify-end gap-2">
              <button onClick={() => setShortageAlert(null)} className="px-4 py-2 rounded-xl border text-xs font-semibold">
                Hold Order Until Production
              </button>
              <button
                onClick={() => handleApproveInvoice(shortageAlert.order, true)}
                className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold"
              >
                Partial Invoice Available Stock
              </button>
              {onNavigate && (
                <button
                  onClick={() => {
                    setShortageAlert(null);
                    onNavigate("production");
                  }}
                  className="px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold"
                >
                  Schedule Production Batch →
                </button>
              )}
            </div>
          </div>
        )}
      </Modal>

      {/* MODAL: RECORD CUSTOMER PAYMENT */}
      <Modal
        open={Boolean(payInvoice)}
        onClose={() => setPayInvoice(null)}
        title={`Record Payment — ${payInvoice?.invoice_number || ""}`}
        subtitle={`Customer: ${payInvoice?.customer_name} | Balance Due: ${formatINR(payInvoice?.balance_due)}`}
      >
        <form onSubmit={handleRecordPayment} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">Amount (₹)</label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                max={payInvoice?.balance_due}
                required
                value={payAmount}
                onChange={(e) => setPayAmount(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-xl border text-sm font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">Mode</label>
              <select
                value={payMode}
                onChange={(e) => setPayMode(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border text-sm"
              >
                <option value="UPI">UPI</option>
                <option value="NEFT_RTGS">NEFT / RTGS</option>
                <option value="CASH">Cash</option>
                <option value="CHEQUE">Cheque</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">Reference No</label>
              <input
                type="text"
                placeholder="UTR / UPI Ref"
                value={payRef}
                onChange={(e) => setPayRef(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border text-sm font-mono"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setPayInvoice(null)} className="px-4 py-2 rounded-xl border text-sm">
              Cancel
            </button>
            <button type="submit" className="px-5 py-2 rounded-xl bg-emerald-600 text-white text-sm font-bold">
              Confirm Payment
            </button>
          </div>
        </form>
      </Modal>

      {/* MODAL: RECORD SUPPLIER PAYMENT */}
      <Modal
        open={Boolean(payPurchase)}
        onClose={() => setPayPurchase(null)}
        title={`Pay Supplier — ${payPurchase?.purchase_number || ""}`}
        subtitle={`Supplier: ${payPurchase?.supplier_name} | Balance Due: ${formatINR(payPurchase?.balance_due)}`}
      >
        <form onSubmit={handleRecordSupplierPayment} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">Amount (₹)</label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                max={payPurchase?.balance_due}
                required
                value={spayAmount}
                onChange={(e) => setSpayAmount(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-xl border text-sm font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">Mode</label>
              <select
                value={spayMode}
                onChange={(e) => setSpayMode(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border text-sm"
              >
                <option value="NEFT_RTGS">NEFT / RTGS</option>
                <option value="UPI">UPI</option>
                <option value="CASH">Cash</option>
                <option value="CHEQUE">Cheque</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">Reference No</label>
              <input
                type="text"
                placeholder="Bank / UPI Ref"
                value={spayRef}
                onChange={(e) => setSpayRef(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border text-sm font-mono"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setPayPurchase(null)} className="px-4 py-2 rounded-xl border text-sm">
              Cancel
            </button>
            <button type="submit" className="px-5 py-2 rounded-xl bg-slate-900 text-white text-sm font-bold">
              Confirm Supplier Payment
            </button>
          </div>
        </form>
      </Modal>

      {/* MODAL: TAX INVOICE PRINT / PDF PREVIEW */}
      <TaxInvoiceModal
        invoice={previewInv}
        invoices={invoices}
        settings={settings}
        customers={customers}
        onClose={() => setPreviewInv(null)}
        onSelectInvoice={(inv) => setPreviewInv(inv)}
        onDownloadPdf={(inv) =>
          downloadFile(`/invoices/${inv.id}/pdf`, `Invoice_${inv.invoice_number.replace(/\//g, "_")}.pdf`)
        }
      />

      {/* MODAL: e-Invoice / e-Way Bill JSON */}
      <EInvoiceModal
        invoice={ewayInv}
        invoices={invoices}
        settings={settings}
        customers={customers}
        onClose={() => setEwayInv(null)}
        onSelectInvoice={(inv) => setEwayInv(inv)}
      />

      {/* MODAL: CREDIT NOTE CANCELLATION */}
      <Modal
        open={Boolean(cancelInv)}
        onClose={() => setCancelInv(null)}
        title={`Cancel ${cancelInv?.invoice_number || ""} via Credit Note`}
        subtitle="Audit rule: Posted GST invoices are never deleted; a Credit Note reverses the entry."
      >
        <form onSubmit={handleCancelInvoice} className="space-y-4">
          <div>
            <label htmlFor="credit-note-reason" className="block text-xs font-bold text-slate-600 mb-1">
              Cancellation / Credit Note Reason <span className="text-rose-500">*</span>
            </label>
            <input
              id="credit-note-reason"
              type="text"
              required
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              placeholder="Reason for Credit Note"
              className="w-full px-3 py-2 rounded-xl border text-sm"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setCancelInv(null)} className="px-4 py-2 rounded-xl border text-sm">
              Back
            </button>
            <button type="submit" className="px-4 py-2 rounded-xl bg-rose-600 text-white text-sm font-bold">
              Issue Credit Note &amp; Cancel
            </button>
          </div>
        </form>
      </Modal>

      {/* MODAL: ADD / EDIT CUSTOMER */}
      <Modal open={showCustModal} onClose={() => setShowCustModal(false)} title={editingCustId ? "Edit Customer" : "Add Customer"}>
        <form onSubmit={handleSaveCustomer} className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block text-xs font-bold text-slate-600">
              Customer Name *
              <input
                required
                placeholder="Enter customer name"
                value={custForm.name}
                onChange={(e) => setCustForm({ ...custForm, name: e.target.value })}
                className="mt-1 w-full px-3 py-2 rounded-xl border text-sm font-normal"
              />
            </label>
            <label className="block text-xs font-bold text-slate-600">
              Customer Type
              <select
                value={custForm.customer_type}
                onChange={(e) => setCustForm({ ...custForm, customer_type: e.target.value })}
                className="mt-1 w-full px-3 py-2 rounded-xl border text-sm font-normal"
              >
                <option value="RETAILER">Retailer</option>
                <option value="DISTRIBUTOR">Distributor</option>
              </select>
            </label>
            <label className="block text-xs font-bold text-slate-600">
              State Name
              <input
                placeholder="Example: Tamil Nadu"
                value={custForm.state_name}
                onChange={(e) => setCustForm({ ...custForm, state_name: e.target.value })}
                className="mt-1 w-full px-3 py-2 rounded-xl border text-sm font-normal"
              />
            </label>
            <label className="block text-xs font-bold text-slate-600">
              GST State Code
              <input
                placeholder="Example: 33 (Tamil Nadu)"
                value={custForm.state_code}
                onChange={(e) => setCustForm({ ...custForm, state_code: e.target.value })}
                className="mt-1 w-full px-3 py-2 rounded-xl border text-sm font-mono font-normal"
              />
            </label>
            <label className="block text-xs font-bold text-slate-600">
              GSTIN (optional)
              <input
                placeholder="Enter GSTIN or URP"
                value={custForm.gstin}
                onChange={(e) => setCustForm({ ...custForm, gstin: e.target.value })}
                className="mt-1 w-full px-3 py-2 rounded-xl border text-sm font-mono font-normal"
              />
            </label>
            <label className="block text-xs font-bold text-slate-600">
              City
              <input
                placeholder="Enter city"
                value={custForm.city}
                onChange={(e) => setCustForm({ ...custForm, city: e.target.value })}
                className="mt-1 w-full px-3 py-2 rounded-xl border text-sm font-normal"
              />
            </label>
            <label className="block text-xs font-bold text-slate-600">
              Phone Number
              <input
                placeholder="Enter phone number"
                value={custForm.phone}
                onChange={(e) => setCustForm({ ...custForm, phone: e.target.value })}
                className="mt-1 w-full px-3 py-2 rounded-xl border text-sm font-normal"
              />
            </label>
            <label className="block text-xs font-bold text-slate-600">
              Credit Limit (₹)
              <input
                type="number"
                min="0"
                placeholder="Enter credit limit in rupees"
                value={custForm.credit_limit}
                onChange={(e) => setCustForm({ ...custForm, credit_limit: Number(e.target.value) })}
                className="mt-1 w-full px-3 py-2 rounded-xl border text-sm font-mono font-normal"
              />
            </label>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setShowCustModal(false)} className="px-4 py-2 rounded-xl border text-sm">
              Cancel
            </button>
            <button type="submit" className="px-5 py-2 rounded-xl bg-orange-600 text-white text-sm font-bold">
              Save Customer
            </button>
          </div>
        </form>
      </Modal>

      {/* MODAL: ADD / EDIT SUPPLIER */}
      <Modal
        open={showSupModal}
        onClose={() => setShowSupModal(false)}
        title={editingSupId ? "Edit Supplier Details" : "Register New Supplier"}
        subtitle="Maintain supplier information for raw materials, packaging and purchase records."
      >
        <form onSubmit={handleSaveSupplier} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">Supplier Name *</label>
              <input
                required
                value={supForm.name}
                onChange={(e) => setSupForm({ ...supForm, name: e.target.value })}
                placeholder="Enter supplier name"
                className="w-full px-3 py-2.5 rounded-xl border text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">GSTIN</label>
              <input
                value={supForm.gstin}
                onChange={(e) => setSupForm({ ...supForm, gstin: e.target.value })}
                placeholder="GST registration number or URP"
                className="w-full px-3 py-2.5 rounded-xl border text-sm font-mono"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">State Name</label>
              <input
                value={supForm.state_name}
                onChange={(e) => setSupForm({ ...supForm, state_name: e.target.value })}
                placeholder="Enter state"
                className="w-full px-3 py-2.5 rounded-xl border text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">State Code</label>
              <input
                value={supForm.state_code}
                onChange={(e) => setSupForm({ ...supForm, state_code: e.target.value })}
                placeholder="Example: 33"
                className="w-full px-3 py-2.5 rounded-xl border text-sm font-mono"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">City</label>
              <input
                value={supForm.city}
                onChange={(e) => setSupForm({ ...supForm, city: e.target.value })}
                placeholder="Enter city"
                className="w-full px-3 py-2.5 rounded-xl border text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">Phone Number</label>
              <input
                value={supForm.phone}
                onChange={(e) => setSupForm({ ...supForm, phone: e.target.value })}
                placeholder="Enter phone number"
                className="w-full px-3 py-2.5 rounded-xl border text-sm"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t">
            <button
              type="button"
              onClick={() => setShowSupModal(false)}
              className="px-4 py-2.5 rounded-xl border text-sm font-semibold"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-5 py-2.5 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-sm font-bold"
            >
              {editingSupId ? "Update Supplier" : "Save Supplier"}
            </button>
          </div>
        </form>
      </Modal>

      {/* MODAL: ADD / EDIT PRODUCT SKU */}
      <Modal
        open={showProdModal}
        onClose={() => {
          setShowProdModal(false);
          setEditingProdId(null);
        }}
        title={editingProdId ? "Edit Finished Product SKU" : "Register Finished Product SKU"}
        subtitle="Configure product packaging, selling price, GST and stock reorder details."
      >
        <form onSubmit={handleSaveProduct} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-bold text-slate-600 mb-1">Product Name *</label>
              <input
                required
                value={prodForm.name}
                onChange={(e) => setProdForm({ ...prodForm, name: e.target.value })}
                placeholder="Example: Murukku"
                className="w-full px-3 py-2.5 rounded-xl border text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">Pack Size Label *</label>
              <input
                required
                value={prodForm.pack_size_label}
                onChange={(e) => setProdForm({ ...prodForm, pack_size_label: e.target.value })}
                placeholder="Example: 200 g"
                className="w-full px-3 py-2.5 rounded-xl border text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">Pack Weight (grams) *</label>
              <input
                required
                type="number"
                min="1"
                value={prodForm.pack_weight_grams}
                onChange={(e) => setProdForm({ ...prodForm, pack_weight_grams: Number(e.target.value) })}
                className="w-full px-3 py-2.5 rounded-xl border text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">Packets per Carton *</label>
              <input
                required
                type="number"
                min="1"
                value={prodForm.packets_per_carton}
                onChange={(e) => setProdForm({ ...prodForm, packets_per_carton: Number(e.target.value) })}
                className="w-full px-3 py-2.5 rounded-xl border text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">Selling Price per Packet (₹) *</label>
              <input
                required
                type="number"
                min="0"
                step="0.01"
                value={prodForm.selling_price}
                onChange={(e) => setProdForm({ ...prodForm, selling_price: Number(e.target.value) })}
                className="w-full px-3 py-2.5 rounded-xl border text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">HSN Code *</label>
              <input
                required
                value={prodForm.hsn_code}
                onChange={(e) => setProdForm({ ...prodForm, hsn_code: e.target.value })}
                placeholder="Example: 19059090"
                className="w-full px-3 py-2.5 rounded-xl border text-sm font-mono"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">GST Rate (%) *</label>
              <input
                required
                type="number"
                min="0"
                max="100"
                step="0.01"
                value={prodForm.gst_rate}
                onChange={(e) => setProdForm({ ...prodForm, gst_rate: Number(e.target.value) })}
                className="w-full px-3 py-2.5 rounded-xl border text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">Reorder Level (Packets)</label>
              <input
                type="number"
                min="0"
                value={prodForm.reorder_level}
                onChange={(e) => setProdForm({ ...prodForm, reorder_level: Number(e.target.value) })}
                className="w-full px-3 py-2.5 rounded-xl border text-sm"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t">
            <button
              type="button"
              onClick={() => {
                setShowProdModal(false);
                setEditingProdId(null);
              }}
              className="px-4 py-2.5 rounded-xl border text-sm font-semibold"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-5 py-2.5 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-sm font-bold"
            >
              {editingProdId ? "Update Product" : "Create Product"}
            </button>
          </div>
        </form>
      </Modal>

      {/* MODAL: FACTORY SETTINGS */}
      <Modal
        open={showSettingsModal}
        onClose={() => setShowSettingsModal(false)}
        title="Factory & Compliance Settings"
        subtitle="Manage your factory identity, GST registration and financial configuration."
      >
        <form onSubmit={handleSaveSettings} className="space-y-4">
          <div className="space-y-4">
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">
                Company / Factory Name *
              </label>
              <input
                required
                value={settingsForm.company_name || ""}
                onChange={(e) => setSettingsForm({ ...settingsForm, company_name: e.target.value })}
                placeholder="Enter registered company name"
                className="w-full px-3 py-2.5 rounded-xl border text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">
                GSTIN *
              </label>
              <input
                value={settingsForm.gstin || ""}
                onChange={(e) => setSettingsForm({ ...settingsForm, gstin: e.target.value })}
                placeholder="Enter factory GSTIN"
                className="w-full px-3 py-2.5 rounded-xl border text-sm font-mono"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">
                  State Name
                </label>
                <input
                  value={settingsForm.state_name || ""}
                  onChange={(e) => setSettingsForm({ ...settingsForm, state_name: e.target.value })}
                  placeholder="Example: Tamil Nadu"
                  className="w-full px-3 py-2.5 rounded-xl border text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">
                  State Code
                </label>
                <input
                  value={settingsForm.state_code || ""}
                  onChange={(e) => setSettingsForm({ ...settingsForm, state_code: e.target.value })}
                  placeholder="Example: 33"
                  className="w-full px-3 py-2.5 rounded-xl border text-sm font-mono"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">
                  Financial Year
                </label>
                <input
                  value={settingsForm.financial_year || ""}
                  onChange={(e) => setSettingsForm({ ...settingsForm, financial_year: e.target.value })}
                  placeholder="Example: 2026-27"
                  className="w-full px-3 py-2.5 rounded-xl border text-sm font-mono"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">
                  Variance Tolerance (%)
                </label>
                <input
                  type="number"
                  min="0"
                  step="0.1"
                  value={settingsForm.variance_tolerance_pct ?? 3}
                  onChange={(e) => setSettingsForm({ ...settingsForm, variance_tolerance_pct: Number(e.target.value) })}
                  className="w-full px-3 py-2.5 rounded-xl border text-sm font-mono"
                />
                <p className="text-xs text-slate-500 mt-1">
                  Permitted production variance percentage.
                </p>
              </div>
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t">
            <button
              type="button"
              onClick={() => setShowSettingsModal(false)}
              className="px-4 py-2.5 rounded-xl border text-sm font-semibold"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-5 py-2.5 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-sm font-bold"
            >
              Save Factory Settings
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};