import React, { useEffect, useState } from "react";
import { CheckCircle2, Circle, RefreshCw, FlaskConical } from "lucide-react";
import { apiFetch, formatINR } from "../api/client";
import { Modal } from "./UI";
import { InventoryItem, Invoice, ProductionRun, SalesOrder } from "../types";

interface BenchmarkTrackerProps {
  open: boolean;
  onClose: () => void;
  canReset: boolean;
  onDataChanged?: () => void;
}

export const BenchmarkTracker: React.FC<BenchmarkTrackerProps> = ({
  open,
  onClose,
  canReset,
  onDataChanged,
}) => {
  const [loading, setLoading] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [items, setItems] = useState<InventoryItem[]>([]);
  const [runs, setRuns] = useState<ProductionRun[]>([]);
  const [orders, setOrders] = useState<SalesOrder[]>([]);
  const [invoices, setInvoices] = useState<Invoice[]>([]);

  const loadSnapshot = async () => {
    setLoading(true);
    try {
      const [itRes, runRes, ordRes, invRes] = await Promise.all([
        apiFetch<{ items: InventoryItem[] }>("/inventory/items"),
        apiFetch<{ runs: ProductionRun[] }>("/production/runs"),
        apiFetch<{ orders: SalesOrder[] }>("/orders"),
        apiFetch<{ invoices: Invoice[] }>("/invoices"),
      ]);
      setItems(itRes.items);
      setRuns(runRes.runs);
      setOrders(ordRes.orders);
      setInvoices(invRes.invoices);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (open) loadSnapshot();
  }, [open]);

  const handleReset = async () => {
    if (!window.confirm("This will reset all transactional data back to Section 5 opening balances. Continue?")) {
      return;
    }
    setResetting(true);
    try {
      await apiFetch("/benchmark/reset", { method: "POST" });
      await loadSnapshot();
      onDataChanged?.();
    } finally {
      setResetting(false);
    }
  };

  const bySku = Object.fromEntries(items.map((i) => [i.sku, i]));
  const flour = bySku["RM-FLR-001"];
  const oil = bySku["RM-OIL-001"];
  const pouch = bySku["PKG-PCH-200"];
  const murukku = bySku["FG-MRK-200"];
  const latestRun = runs[0];
  const retAInv = invoices.find((i) => i.customer_name === "Retailer A");
  const distBOrd = orders.find((o) => o.customer_name === "Distributor B");

  const checks = [
    {
      label: "Flour closing balance = 120 kg (100 + 60 − 40)",
      actual: flour ? `${flour.current_qty} kg` : "—",
      pass: flour?.current_qty === 120,
    },
    {
      label: "Oil closing balance = 19.5 L (30 − 10.5)",
      actual: oil ? `${oil.current_qty} L` : "—",
      pass: oil?.current_qty === 19.5,
    },
    {
      label: "Pouches closing balance = 306 (500 − 188 − 6)",
      actual: pouch ? `${pouch.current_qty} pcs` : "—",
      pass: pouch?.current_qty === 306,
    },
    {
      label: "Finished goods after run (238) & after Retailer A dispatch (88)",
      actual: murukku ? `${murukku.current_qty} packets` : "—",
      pass: murukku?.current_qty === 88 || murukku?.current_qty === 238,
    },
    {
      label: "Yield variance = −6% (188 vs 200), Flagged",
      actual: latestRun?.yield_variance_pct != null ? `${latestRun.yield_variance_pct}%` : "—",
      pass: latestRun?.yield_variance_pct === -6 && latestRun?.yield_flagged,
    },
    {
      label: "Oil variance = +5%, Flagged",
      actual: latestRun?.consumptions?.find((c) => c.item_name === "Cooking oil")
        ? `${latestRun.consumptions.find((c) => c.item_name === "Cooking oil")!.variance_pct}%`
        : "—",
      pass:
        latestRun?.consumptions?.find((c) => c.item_name === "Cooking oil")?.variance_pct === 5 &&
        Boolean(latestRun?.consumptions?.find((c) => c.item_name === "Cooking oil")?.is_flagged),
    },
    {
      label: "Retailer A GST Invoice = ₹7,500 + ₹187.50 CGST + ₹187.50 SGST = ₹7,875",
      actual: retAInv ? `${formatINR(retAInv.total_amount)} (CGST ${formatINR(retAInv.cgst_amount)})` : "—",
      pass: retAInv?.total_amount === 7875 && retAInv?.cgst_amount === 187.5 && retAInv?.sgst_amount === 187.5,
    },
    {
      label: "Retailer A Outstanding after ₹4,000 payment = ₹3,875",
      actual: retAInv ? formatINR(retAInv.balance_due) : "—",
      pass: retAInv?.balance_due === 3875,
    },
    {
      label: "Distributor B Order flags shortage of 32 packets (IGST applies)",
      actual: distBOrd ? `${distBOrd.stock_coverage.total_shortage_packets} short` : "—",
      pass: distBOrd?.stock_coverage.total_shortage_packets === 32,
    },
    {
      label: "Cost per packet with ₹1,800 overheads = ₹31.14",
      actual: latestRun?.cost_per_packet ? formatINR(latestRun.cost_per_packet) : "—",
      pass: latestRun?.cost_per_packet === 31.14,
    },
  ];

  const passCount = checks.filter((c) => c.pass).length;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="NIT Trichy Section 5 Benchmark Verifier"
      subtitle="Live verification against your database state (Steps 1–9)"
      maxWidth="max-w-3xl"
    >
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-xl bg-orange-50 border border-orange-200">
          <div className="flex items-center gap-3">
            <FlaskConical className="w-5 h-5 text-orange-700" />
            <div>
              <p className="text-sm font-bold text-orange-950">
                Benchmark Score: {passCount} / {checks.length} Checks Satisfied
              </p>
              <p className="text-xs text-orange-800">
                Weighted Average Costing (WAC) + 100% Direct Run Overhead Allocation
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={loadSnapshot}
              disabled={loading}
              className="px-3 py-1.5 rounded-lg bg-white border border-orange-200 text-xs font-semibold text-orange-800 hover:bg-orange-100 flex items-center gap-1.5"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} /> Refresh
            </button>
            {canReset && (
              <button
                type="button"
                onClick={handleReset}
                disabled={resetting}
                className="px-3 py-1.5 rounded-lg bg-orange-600 hover:bg-orange-700 text-white text-xs font-semibold"
              >
                {resetting ? "Resetting..." : "Reset Opening Data"}
              </button>
            )}
          </div>
        </div>

        <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
          {checks.map((c) => (
            <div key={c.label} className="flex items-center justify-between gap-4 px-4 py-3 bg-white">
              <div className="flex items-center gap-3">
                {c.pass ? (
                  <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
                ) : (
                  <Circle className="w-5 h-5 text-slate-300 shrink-0" />
                )}
                <span className={`text-sm ${c.pass ? "font-semibold text-slate-900" : "text-slate-600"}`}>
                  {c.label}
                </span>
              </div>
              <span
                className={`font-mono text-xs px-2.5 py-1 rounded-lg shrink-0 ${
                  c.pass ? "bg-emerald-50 text-emerald-700 font-semibold" : "bg-slate-100 text-slate-600"
                }`}
              >
                {c.actual}
              </span>
            </div>
          ))}
        </div>
      </div>
    </Modal>
  );
};
