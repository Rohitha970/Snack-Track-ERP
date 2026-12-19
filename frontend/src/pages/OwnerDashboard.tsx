import React, { useEffect, useState } from "react";
import { motion } from "framer-motion";
import {
  ShoppingBag,
  IndianRupee,
  AlertTriangle,
  TrendingUp,
  Package,
  Factory,
  CheckCircle2,
  ArrowUpRight,
  RefreshCw,
} from "lucide-react";
import { apiFetch, formatINR } from "../api/client";
import { MetricCard, MotionCard, StatusBadge, TwoLoopFlowCard } from "../components/UI";
import { InventoryItem, ProductionRun, VarianceAlert } from "../types";

interface OwnerDashboardProps {
  onNavigate: (tab: string) => void;
  refreshTrigger?: number;
}

export const OwnerDashboard: React.FC<OwnerDashboardProps> = ({ onNavigate, refreshTrigger }) => {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = async (silent = false) => {
    if (!silent) setLoading(true);
    setError(null);
    try {
      const res = await apiFetch("/reports/dashboard-summary");
      setData(res);
    } catch (err: any) {
      setError(err.message || "Failed to load dashboard summary");
    } finally {
      if (!silent) setLoading(false);
    }
  };

  useEffect(() => {
    load(Boolean(data));
  }, [refreshTrigger]);

  const handleResolveAlert = async (alertId: number) => {
    try {
      await apiFetch(`/production/alerts/${alertId}/resolve`, { method: "POST" });
      await load(true);
    } catch (err: any) {
      setError(err.message);
    }
  };

  if (loading && !data) {
    return (
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4 animate-pulse">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="h-32 bg-white rounded-2xl border border-slate-200" />
        ))}
      </div>
    );
  }

  if (error && !data) {
    return (
      <MotionCard className="p-6 text-rose-700 bg-rose-50 border-rose-200">
        {error}
      </MotionCard>
    );
  }

  const { kpis, open_alerts, latest_run, product_margins, plan_suggestions, stock_snapshot } = data as {
    kpis: any;
    open_alerts: VarianceAlert[];
    latest_run: ProductionRun | null;
    product_margins: any[];
    plan_suggestions: any[];
    stock_snapshot: InventoryItem[];
  };

  const fgPackets = stock_snapshot
    .filter((i) => i.item_type === "FINISHED_GOOD")
    .reduce((acc, i) => acc + i.current_qty, 0);

  return (
    <div className="space-y-6">
      {error && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-sm">{error}</div>
      )}

      {/* KPI Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-4">
        <MetricCard
          label="Orders (Today / Total)"
          value={`${kpis.todays_orders_count} / ${kpis.total_orders_count ?? kpis.todays_orders_count}`}
          subtext={`${kpis.pending_orders_count} awaiting verification (${formatINR(kpis.todays_orders_value)} today)`}
          icon={<ShoppingBag className="w-5 h-5" />}
          accent="spice"
          delay={0}
        />
        <MetricCard
          label="Inventory Valuation"
          value={formatINR(kpis.total_inventory_value)}
          subtext={`${kpis.low_stock_count} low-stock | ${kpis.open_po_count ?? 0} open PO(s)`}
          icon={<Package className="w-5 h-5" />}
          accent="amber"
          delay={0.05}
        />
        <MetricCard
          label="Variance Alerts"
          value={kpis.open_alerts_count}
          subtext={kpis.open_alerts_count > 0 ? "Exceeds BOM tolerance / Low stock" : "All batches within tolerance"}
          icon={<AlertTriangle className="w-5 h-5" />}
          accent={kpis.open_alerts_count > 0 ? "rose" : "emerald"}
          delay={0.1}
        />
        <MetricCard
          label="Latest Cost / Packet"
          value={kpis.latest_cost_per_packet ? formatINR(kpis.latest_cost_per_packet) : "No runs yet"}
          subtext={
            latest_run
              ? `${latest_run.product_name} | Margin ${formatINR(latest_run.gross_margin_per_packet)}`
              : "Complete a run to compute"
          }
          icon={<Factory className="w-5 h-5" />}
          accent="emerald"
          delay={0.15}
        />
        <MetricCard
          label="Receivables / Payables"
          value={formatINR(kpis.total_outstanding)}
          subtext={`Collected ${formatINR(kpis.total_collected)} | Due Suppliers ${formatINR(kpis.total_payables ?? 0)}`}
          icon={<IndianRupee className="w-5 h-5" />}
          accent={kpis.total_outstanding > 0 ? "amber" : "emerald"}
          delay={0.2}
        />
      </div>

      {/* Linked Dual Loop Card */}
      <TwoLoopFlowCard
        ordersCount={kpis.pending_orders_count}
        runsCount={kpis.total_runs_count}
        finishedQty={fgPackets}
        alertsCount={kpis.open_alerts_count}
        onNavigate={(tab) => onNavigate(tab === "inventory" ? "production" : tab)}
      />

      {/* Production Planning Recommendations */}
      {plan_suggestions.length > 0 && (
        <MotionCard className="p-4 bg-amber-50/90 border-amber-200">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-amber-800">
                Smart Production Plan (From Pending Orders)
              </p>
              <div className="mt-1 space-y-1">
                {plan_suggestions.map((s) => (
                  <p key={s.product_id} className="text-sm font-medium text-amber-950">
                    • {s.message}
                  </p>
                ))}
              </div>
            </div>
            <button
              onClick={() => onNavigate("production")}
              className="px-3.5 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold flex items-center gap-1.5"
            >
              Open Production Floor <ArrowUpRight className="w-4 h-4" />
            </button>
          </div>
        </MotionCard>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Product Unit Economics & Margin */}
        <MotionCard className="p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <TrendingUp className="w-4 h-4 text-orange-600" /> Cost per Packet &amp; Gross Margin
              </h3>
              <p className="text-xs text-slate-500">Weighted Average Material Cost + Direct Run Overheads</p>
            </div>
            <button onClick={() => load(true)} className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100" title="Refresh">
              <RefreshCw className="w-4 h-4" />
            </button>
          </div>
          <div className="space-y-4">
            {product_margins.map((pm) => {
              const costShare = pm.selling_price > 0 ? Math.min(100, (pm.cost_per_packet / pm.selling_price) * 100) : 0;
              return (
                <div key={pm.product_id} className="p-3.5 rounded-xl bg-slate-50 border border-slate-100">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-sm font-semibold text-slate-800">
                    <span>{pm.product_name}</span>
                    <span className="font-mono text-xs text-slate-600">
                      {pm.available_qty} physical / {pm.free_available_qty ?? pm.available_qty} free
                    </span>
                  </div>
                  <div className="mt-2 h-3 rounded-full bg-emerald-100 overflow-hidden flex">
                    <motion.div
                      initial={{ width: 0 }}
                      animate={{ width: `${costShare}%` }}
                      transition={{ duration: 0.6 }}
                      className="bg-orange-600 h-full"
                    />
                  </div>
                  <div className="mt-2 flex flex-wrap items-center justify-between text-xs text-slate-600 font-mono">
                    <span>Cost: {formatINR(pm.cost_per_packet)}</span>
                    <span>Sell: {formatINR(pm.selling_price)}</span>
                    <span className="text-emerald-700 font-bold">
                      Margin: {formatINR(pm.margin_per_packet)} ({pm.margin_pct}%)
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </MotionCard>

        {/* Active Variance & Low Stock Alerts */}
        <MotionCard className="p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-rose-600" /> Active Variance &amp; Stock Alerts
              </h3>
              <p className="text-xs text-slate-500">Flags consumption/yield deviations &amp; reorder alerts</p>
            </div>
          </div>
          {open_alerts.length === 0 ? (
            <div className="py-10 text-center text-slate-400 text-sm flex flex-col items-center gap-2">
              <CheckCircle2 className="w-8 h-8 text-emerald-500" />
              No active variance or reorder alerts right now.
            </div>
          ) : (
            <div className="space-y-2.5 max-h-72 overflow-y-auto pr-1">
              {open_alerts.map((a) => (
                <div
                  key={a.id}
                  className="p-3 rounded-xl border border-rose-200 bg-rose-50/60 flex items-start justify-between gap-3"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <StatusBadge status={a.severity} />
                      <span className="text-xs font-mono text-slate-500">{a.run_number || "INVENTORY"}</span>
                    </div>
                    <p className="text-sm font-semibold text-slate-900 mt-1">{a.metric_label}</p>
                    <p className="text-xs text-slate-600 font-mono mt-0.5">
                      Variance: {a.variance_pct > 0 ? `+${a.variance_pct}%` : `${a.variance_pct}%`} (Tolerance ±{a.tolerance_pct}%)
                    </p>
                  </div>
                  <button
                    onClick={() => handleResolveAlert(a.id)}
                    className="px-2.5 py-1 rounded-lg bg-white border border-rose-200 text-[11px] font-semibold text-rose-700 hover:bg-rose-100 shrink-0"
                  >
                    Acknowledge
                  </button>
                </div>
              ))}
            </div>
          )}
        </MotionCard>
      </div>

      {/* Live Inventory Snapshot */}
      <MotionCard className="p-5">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-base font-bold text-slate-900">Factory Stock Snapshot (Raw, Packaging &amp; Finished)</h3>
          <button
            onClick={() => onNavigate("reports")}
            className="text-xs font-semibold text-orange-600 hover:text-orange-700"
          >
            View Full Stock Ledger →
          </button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs uppercase tracking-wider text-slate-500 border-b border-slate-200">
                <th className="pb-2.5">Item</th>
                <th className="pb-2.5">Category</th>
                <th className="pb-2.5 text-right">On Hand</th>
                <th className="pb-2.5 text-right">Reserved</th>
                <th className="pb-2.5 text-right">W.Avg Rate</th>
                <th className="pb-2.5 text-right">Value</th>
                <th className="pb-2.5 text-center">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {stock_snapshot.map((it) => (
                <tr key={it.id} className="hover:bg-slate-50/70">
                  <td className="py-2.5 font-medium text-slate-900">
                    {it.name} <span className="text-xs font-mono text-slate-400">({it.sku})</span>
                  </td>
                  <td className="py-2.5 text-xs text-slate-500">{it.item_type.replace("_", " ")}</td>
                  <td className="py-2.5 text-right font-mono font-semibold text-slate-900">
                    {it.current_qty} {it.base_unit}
                  </td>
                  <td className="py-2.5 text-right font-mono text-xs text-amber-700">
                    {it.item_type === "FINISHED_GOOD" ? `${it.reserved_qty ?? 0} ${it.base_unit}` : "—"}
                  </td>
                  <td className="py-2.5 text-right font-mono text-slate-600">{formatINR(it.weighted_avg_rate)}</td>
                  <td className="py-2.5 text-right font-mono text-slate-900">{formatINR(it.stock_value)}</td>
                  <td className="py-2.5 text-center">
                    {it.is_low_stock ? (
                      <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-rose-50 text-rose-700 border border-rose-200">
                        Low Stock
                      </span>
                    ) : (
                      <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                        Healthy
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </MotionCard>
    </div>
  );
};
