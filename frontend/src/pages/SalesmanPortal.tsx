import React, { useEffect, useState } from "react";
import { motion } from "framer-motion";
import {
  Wifi,
  WifiOff,
  Plus,
  Trash2,
  Send,
  RefreshCw,
  ShoppingCart,
  UserCheck,
  CheckCircle2,
  Clock,
  Search,
} from "lucide-react";
import {
  apiFetch,
  clearOfflineOrders,
  formatINR,
  getOfflineOrders,
  saveOfflineOrder,
} from "../api/client";
import { MotionCard, StatusBadge } from "../components/UI";
import { Customer, OfflineQueuedOrder, Product, SalesOrder } from "../types";

export const SalesmanPortal: React.FC<{ refreshTrigger?: number }> = ({ refreshTrigger }) => {
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [orders, setOrders] = useState<SalesOrder[]>([]);
  const [offlineQueue, setOfflineQueue] = useState<OfflineQueuedOrder[]>(getOfflineOrders());
  const [isOffline, setIsOffline] = useState(!navigator.onLine);
  const [selectedCustomerId, setSelectedCustomerId] = useState<number | "">("");
  const [lines, setLines] = useState<Array<{ product_id: number; qty: number; unit: "packet" | "carton" }>>([
    { product_id: 0, qty: 20, unit: "packet" },
  ]);
  const [notes, setNotes] = useState("");
  const [orderSearch, setOrderSearch] = useState("");
  const [msg, setMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const loadData = async (custIdOverride?: number | "") => {
    try {
      const cid = custIdOverride !== undefined ? custIdOverride : selectedCustomerId;
      const prodUrl = cid ? `/products?customer_id=${cid}` : "/products";
      const [cRes, pRes, oRes] = await Promise.all([
        apiFetch<{ customers: Customer[] }>("/customers"),
        apiFetch<{ products: Product[] }>(prodUrl),
        apiFetch<{ orders: SalesOrder[] }>("/orders"),
      ]);
      setCustomers(cRes.customers);
      setProducts(pRes.products);
      setOrders(oRes.orders);
      if (cRes.customers.length && !cid) {
        const firstCid = cRes.customers[0].id;
        setSelectedCustomerId(firstCid);
      }
      if (pRes.products.length && lines[0]?.product_id === 0) {
        setLines([{ product_id: pRes.products[0].id, qty: 20, unit: "packet" }]);
      }
    } catch {
      // Allow working with cached UI when simulated offline
    }
  };

  useEffect(() => {
    loadData();
  }, [refreshTrigger]);

  // Reload customer-specific prices whenever selectedCustomerId changes
  useEffect(() => {
    if (selectedCustomerId && !isOffline) {
      apiFetch<{ products: Product[] }>(`/products?customer_id=${selectedCustomerId}`)
        .then((res) => setProducts(res.products))
        .catch(() => {});
    }
  }, [selectedCustomerId, isOffline]);

  useEffect(() => {
    const onOnline = () => setIsOffline(false);
    const onOffline = () => setIsOffline(true);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, []);

  const selectedCustomer = customers.find((c) => c.id === Number(selectedCustomerId));

  const getPrice = (p?: Product) => (p ? (p.effective_price ?? p.selling_price) : 0);

  const calcEstimate = () => {
    let subtotal = 0;
    let tax = 0;
    for (const l of lines) {
      const p = products.find((x) => x.id === Number(l.product_id));
      if (!p) continue;
      const pkts = l.unit === "carton" ? l.qty * p.packets_per_carton : l.qty;
      const lineSub = pkts * getPrice(p);
      subtotal += lineSub;
      tax += lineSub * (p.gst_rate / 100);
    }
    return { subtotal, tax, total: subtotal + tax };
  };

  const handleSubmitOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    if (!selectedCustomerId) return;
    const validLines = lines.filter((l) => l.product_id && l.qty > 0);
    if (!validLines.length) {
      setMsg({ type: "err", text: "Add at least one product with quantity > 0" });
      return;
    }

    if (isOffline) {
      const queued: OfflineQueuedOrder = {
        client_offline_id: `OFF-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        customer_id: Number(selectedCustomerId),
        customer_name: selectedCustomer?.name || "Customer",
        items: validLines.map((l) => {
          const p = products.find((x) => x.id === Number(l.product_id))!;
          return {
            product_id: p.id,
            product_name: p.name,
            qty: Number(l.qty),
            unit: l.unit,
            unit_price: getPrice(p),
          };
        }),
        notes,
        created_at: new Date().toISOString(),
      };
      saveOfflineOrder(queued);
      setOfflineQueue(getOfflineOrders());
      setMsg({ type: "ok", text: `Saved offline (${queued.client_offline_id}). Tap Sync when network returns.` });
      setNotes("");
      return;
    }

    setSubmitting(true);
    try {
      const res = await apiFetch<{ order: SalesOrder }>("/orders", {
        method: "POST",
        body: JSON.stringify({
          customer_id: Number(selectedCustomerId),
          items: validLines,
          notes,
        }),
      });
      const short = res.order.stock_coverage?.total_shortage_packets || 0;
      setMsg({
        type: "ok",
        text:
          short > 0
            ? `Order ${res.order.order_number} submitted! Note: ${short} pkt(s) exceed current free stock and will alert Admin/Production.`
            : `Order ${res.order.order_number} submitted straight to factory desk!`,
      });
      setNotes("");
      await loadData();
    } catch (err: any) {
      setMsg({ type: "err", text: err.message });
    } finally {
      setSubmitting(false);
    }
  };

  const handleSyncOffline = async () => {
    if (!offlineQueue.length || isOffline) return;
    setSubmitting(true);
    setMsg(null);
    try {
      const res = await apiFetch<{ synced: Array<SalesOrder & { client_offline_id?: string }>; errors: any[] }>("/orders/sync-offline", {
        method: "POST",
        body: JSON.stringify({ orders: offlineQueue }),
      });
      const syncedIds = res.synced
        .map((s) => s.client_offline_id)
        .filter((id): id is string => Boolean(id));
      clearOfflineOrders(syncedIds);
      setOfflineQueue(getOfflineOrders());
      setMsg({
        type: res.errors.length ? "err" : "ok",
        text: `Synced ${res.synced.length} offline order(s)${res.errors.length ? `; ${res.errors.length} failed.` : " to factory!"}`,
      });
      await loadData();
    } catch (err: any) {
      setMsg({ type: "err", text: err.message });
    } finally {
      setSubmitting(false);
    }
  };

  const customerSales = orders.reduce<Record<string, { name: string; count: number; total: number }>>((acc, o) => {
    const key = o.customer_name;
    if (!acc[key]) acc[key] = { name: key, count: 0, total: 0 };
    acc[key].count += 1;
    acc[key].total += o.estimated_total;
    return acc;
  }, {});

  const filteredOrders = orders.filter(
    (o) =>
      !orderSearch ||
      o.order_number.toLowerCase().includes(orderSearch.toLowerCase()) ||
      o.customer_name.toLowerCase().includes(orderSearch.toLowerCase())
  );

  const est = calcEstimate();

  return (
    <div className="max-w-4xl mx-auto space-y-5">
      {/* Network & Offline Queue Status Bar */}
      <div
        className={`p-3.5 rounded-2xl border flex flex-wrap items-center justify-between gap-3 ${
          isOffline ? "bg-amber-50 border-amber-300 text-amber-900" : "bg-emerald-50 border-emerald-200 text-emerald-900"
        }`}
      >
        <div className="flex items-center gap-2.5 text-sm font-semibold">
          {isOffline ? <WifiOff className="w-4 h-4 text-amber-700" /> : <Wifi className="w-4 h-4 text-emerald-700" />}
          <span>{isOffline ? "Offline Field Mode (Orders saved locally)" : "Online — Connected to Factory Server"}</span>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setIsOffline((v) => !v)}
            className="px-3 py-1.5 rounded-xl bg-white border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            Simulate {isOffline ? "Online" : "Weak/Offline"}
          </button>
          {offlineQueue.length > 0 && (
            <button
              type="button"
              onClick={handleSyncOffline}
              disabled={isOffline || submitting}
              className="px-3 py-1.5 rounded-xl bg-orange-600 hover:bg-orange-700 disabled:opacity-50 text-white text-xs font-semibold flex items-center gap-1.5"
            >
              <RefreshCw className="w-3.5 h-3.5" /> Sync ({offlineQueue.length})
            </button>
          )}
        </div>
      </div>

      {/* Quick Mobile Order Entry */}
      <MotionCard className="p-5">
        <div className="flex items-center gap-2 mb-4">
          <div className="p-2 rounded-xl bg-orange-100 text-orange-700">
            <ShoppingCart className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-900">Take Field Order</h2>
            <p className="text-xs text-slate-500">Pick customer, add SKUs (customer-specific pricing auto-applied), submit straight to billing desk</p>
          </div>
        </div>

        {msg && (
          <div
            className={`mb-4 p-3 rounded-xl text-sm font-medium border ${
              msg.type === "ok"
                ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                : "bg-rose-50 border-rose-200 text-rose-800"
            }`}
          >
            {msg.text}
          </div>
        )}

        <form onSubmit={handleSubmitOrder} className="space-y-4">
          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 mb-1.5">
              Customer (Retailer / Distributor)
            </label>
            <select
              value={selectedCustomerId}
              onChange={(e) => setSelectedCustomerId(Number(e.target.value))}
              className="w-full px-3.5 py-3 rounded-xl border border-slate-200 bg-white text-sm font-medium focus:ring-2 focus:ring-orange-500/30 focus:border-orange-500"
            >
              {customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} — {c.customer_type} ({c.state_name})
                </option>
              ))}
            </select>
            {selectedCustomer && (
              <p className="mt-1 text-[11px] text-slate-500 font-mono">
                GST Mode: {selectedCustomer.state_code === "33" ? "Intra-State CGST+SGST" : "Inter-State IGST"} | Credit Limit:{" "}
                {formatINR(selectedCustomer.credit_limit)}
              </p>
            )}
          </div>

          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <label className="text-xs font-bold uppercase tracking-wider text-slate-500">Order Items</label>
              <button
                type="button"
                onClick={() =>
                  setLines([...lines, { product_id: products[0]?.id || 0, qty: 20, unit: "packet" }])
                }
                className="text-xs font-semibold text-orange-600 hover:text-orange-700 flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" /> Add Product
              </button>
            </div>

            {lines.map((line, idx) => {
              const prod = products.find((p) => p.id === Number(line.product_id));
              const unitPrice = getPrice(prod);
              return (
                <div key={idx} className="grid grid-cols-12 gap-2.5 items-start p-3 rounded-xl bg-slate-50 border border-slate-200">
                  <div className="col-span-12 sm:col-span-5">
                    <label htmlFor={`sales-prod-${idx}`} className="block text-[11px] font-bold text-slate-700 mb-1">
                      Product <span className="text-rose-500">*</span>
                    </label>
                    <select
                      id={`sales-prod-${idx}`}
                      value={line.product_id}
                      onChange={(e) => {
                        const copy = [...lines];
                        copy[idx].product_id = Number(e.target.value);
                        setLines(copy);
                      }}
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-sm"
                    >
                      {products.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} ({formatINR(getPrice(p))}/pkt • {p.free_available_qty ?? p.available_qty} free)
                        </option>
                      ))}
                    </select>
                    {prod && prod.effective_price !== undefined && prod.effective_price !== prod.selling_price && (
                      <span className="text-[10px] font-semibold text-indigo-700 ml-1">
                        Custom customer rate (std {formatINR(prod.selling_price)})
                      </span>
                    )}
                    {prod && (
                      <span className="block text-[10px] font-mono text-slate-500 ml-1 mt-0.5">
                        Rate: {formatINR(unitPrice)} | Physical: {prod.available_qty} | Free unreserved: {prod.free_available_qty ?? prod.available_qty}
                      </span>
                    )}
                  </div>
                  <div className="col-span-5 sm:col-span-3">
                    <label htmlFor={`sales-qty-${idx}`} className="block text-[11px] font-bold text-slate-700 mb-1">
                      Order Quantity <span className="text-rose-500">*</span>
                    </label>
                    <input
                      id={`sales-qty-${idx}`}
                      type="number"
                      min="1"
                      step="1"
                      value={line.qty}
                      onChange={(e) => {
                        const copy = [...lines];
                        copy[idx].qty = Number(e.target.value);
                        setLines(copy);
                      }}
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-sm font-mono"
                    />
                  </div>
                  <div className="col-span-5 sm:col-span-3">
                    <label htmlFor={`sales-unit-${idx}`} className="block text-[11px] font-bold text-slate-700 mb-1">
                      Unit <span className="text-rose-500">*</span>
                    </label>
                    <select
                      id={`sales-unit-${idx}`}
                      value={line.unit}
                      onChange={(e) => {
                        const copy = [...lines];
                        copy[idx].unit = e.target.value as "packet" | "carton";
                        setLines(copy);
                      }}
                      className="w-full px-2.5 py-2 rounded-lg border border-slate-200 bg-white text-sm"
                    >
                      <option value="packet">Packets</option>
                      <option value="carton">Cartons ({prod?.packets_per_carton || 20} pkts)</option>
                    </select>
                  </div>
                  <div className="col-span-2 sm:col-span-1 flex justify-end pt-5">
                    {lines.length > 1 && (
                      <button
                        type="button"
                        aria-label={`Remove product row ${idx + 1}`}
                        onClick={() => setLines(lines.filter((_, i) => i !== idx))}
                        className="p-2 text-rose-500 hover:bg-rose-50 rounded-lg"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          <div>
            <label htmlFor="sales-order-notes" className="block text-xs font-bold uppercase tracking-wider text-slate-500 mb-1.5">
              Delivery Notes / Visit Remarks <span className="lowercase font-normal text-slate-400">(optional)</span>
            </label>
            <input
              id="sales-order-notes"
              type="text"
              placeholder="Delivery notes / visit remarks (optional)"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm"
            />
          </div>

          <div className="p-4 rounded-xl bg-slate-900 text-white flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-xs text-slate-400">
                Taxable: {formatINR(est.subtotal)} + Est. GST: {formatINR(est.tax)}
              </p>
              <p className="text-lg font-extrabold font-mono">{formatINR(est.total)}</p>
            </div>
            <motion.button
              whileTap={{ scale: 0.97 }}
              type="submit"
              disabled={submitting}
              className="px-5 py-3 rounded-xl bg-orange-600 hover:bg-orange-500 font-bold text-sm flex items-center gap-2"
            >
              <Send className="w-4 h-4" />
              {isOffline ? "Save Offline" : submitting ? "Submitting..." : "Submit Order"}
            </motion.button>
          </div>
        </form>
      </MotionCard>

      {/* Queued Offline Orders */}
      {offlineQueue.length > 0 && (
        <MotionCard className="p-4 border-amber-300 bg-amber-50/70">
          <h3 className="text-sm font-bold text-amber-900 flex items-center gap-2 mb-2">
            <Clock className="w-4 h-4" /> Pending Offline Queue ({offlineQueue.length})
          </h3>
          <div className="space-y-2">
            {offlineQueue.map((q) => (
              <div key={q.client_offline_id} className="p-2.5 rounded-xl bg-white border border-amber-200 text-xs flex justify-between">
                <span className="font-semibold text-slate-800">
                  {q.customer_name} ({q.items.map((i) => `${i.qty} ${i.unit} ${i.product_name}`).join(", ")})
                </span>
                <span className="font-mono text-amber-700">{q.client_offline_id}</span>
              </div>
            ))}
          </div>
        </MotionCard>
      )}

      {/* My Orders & Customer-wise Sales */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <MotionCard className="md:col-span-2 p-5">
          <div className="flex flex-wrap items-end justify-between gap-2 mb-3">
            <h3 className="text-base font-bold text-slate-900">My Orders &amp; Status</h3>
            <div>
              <label htmlFor="salesman-order-search" className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                Search Orders
              </label>
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  id="salesman-order-search"
                  type="text"
                  placeholder="Search order or customer..."
                  value={orderSearch}
                  onChange={(e) => setOrderSearch(e.target.value)}
                  className="pl-8 pr-3 py-1.5 rounded-lg border border-slate-200 text-xs"
                />
              </div>
            </div>
          </div>
          <div className="space-y-3">
            {filteredOrders.length === 0 ? (
              <p className="text-sm text-slate-400 py-6 text-center">No matching orders found.</p>
            ) : (
              filteredOrders.map((o) => (
                <div key={o.id} className="p-3.5 rounded-xl border border-slate-200 hover:border-orange-200 transition-colors">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="font-mono text-xs font-bold text-orange-700">{o.order_number}</span>
                      <span className="mx-2 text-slate-300">•</span>
                      <span className="font-semibold text-sm text-slate-900">{o.customer_name}</span>
                    </div>
                    <StatusBadge status={o.status} />
                  </div>
                  <div className="mt-2 text-xs text-slate-600 flex flex-wrap justify-between gap-2">
                    <span>
                      {o.items.map((i) => `${i.qty} ${i.unit} ${i.product_name}`).join(", ")}
                    </span>
                    <span className="font-mono font-bold text-slate-900">{formatINR(o.estimated_total)}</span>
                  </div>
                  {o.rejection_reason && (
                    <p className="mt-1.5 text-[11px] text-rose-700 font-medium">
                      Rejected: {o.rejection_reason}
                    </p>
                  )}
                  {o.invoice_number && (
                    <p className="mt-1.5 text-[11px] font-mono text-emerald-700 flex items-center gap-1">
                      <CheckCircle2 className="w-3.5 h-3.5" /> Invoice: {o.invoice_number}
                    </p>
                  )}
                </div>
              ))
            )}
          </div>
        </MotionCard>

        <MotionCard className="p-5">
          <h3 className="text-base font-bold text-slate-900 mb-3 flex items-center gap-2">
            <UserCheck className="w-4 h-4 text-orange-600" /> Customer-Wise Sales
          </h3>
          <div className="space-y-2.5">
            {Object.values(customerSales).length === 0 ? (
              <p className="text-xs text-slate-400 py-4">Submit orders to see customer totals.</p>
            ) : (
              Object.values(customerSales).map((cs) => (
                <div key={cs.name} className="p-3 rounded-xl bg-slate-50 border border-slate-100">
                  <p className="text-sm font-semibold text-slate-900">{cs.name}</p>
                  <div className="flex justify-between text-xs text-slate-500 mt-1 font-mono">
                    <span>{cs.count} order(s)</span>
                    <span className="font-bold text-slate-800">{formatINR(cs.total)}</span>
                  </div>
                </div>
              ))
            )}
          </div>
        </MotionCard>
      </div>
    </div>
  );
};
