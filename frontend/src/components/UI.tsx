import React, { useState, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { X, ArrowRight, CheckCircle2, AlertTriangle, Factory, ShoppingBag, Package, Clock, RefreshCw } from "lucide-react";
import {
  DEMO_EXPIRED_EVENT,
  formatDemoHoursMinutes,
  getDemoRemainingSeconds,
  isDemoSession,
} from "../api/client";

export const MotionCard: React.FC<{
  children: React.ReactNode;
  className?: string;
  delay?: number;
}> = ({ children, className = "", delay = 0 }) => (
  <motion.div
    initial={{ opacity: 0, y: 12 }}
    animate={{ opacity: 1, y: 0 }}
    transition={{ duration: 0.28, delay, ease: [0.22, 1, 0.36, 1] }}
    className={`bg-white rounded-2xl border border-slate-200/80 shadow-sm ${className}`}
  >
    {children}
  </motion.div>
);

export const MetricCard: React.FC<{
  label: string;
  value: string | number;
  subtext?: string;
  icon: React.ReactNode;
  accent?: "spice" | "emerald" | "amber" | "rose" | "slate";
  delay?: number;
}> = ({ label, value, subtext, icon, accent = "spice", delay = 0 }) => {
  const accentMap = {
    spice: "bg-orange-50 text-orange-700 border-orange-200",
    emerald: "bg-emerald-50 text-emerald-700 border-emerald-200",
    amber: "bg-amber-50 text-amber-700 border-amber-200",
    rose: "bg-rose-50 text-rose-700 border-rose-200",
    slate: "bg-slate-100 text-slate-700 border-slate-200",
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3, delay, ease: [0.22, 1, 0.36, 1] }}
      whileHover={{ y: -2, transition: { duration: 0.15 } }}
      className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm hover:shadow-md transition-shadow"
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">{label}</p>
          <p className="mt-2 text-2xl font-bold text-slate-900 tabular-nums tracking-tight">{value}</p>
          {subtext && <p className="mt-1 text-xs text-slate-500">{subtext}</p>}
        </div>
        <div className={`p-2.5 rounded-xl border ${accentMap[accent]}`}>{icon}</div>
      </div>
    </motion.div>
  );
};

export const StatusBadge: React.FC<{ status: string }> = ({ status }) => {
  const s = (status || "").toUpperCase();
  const styles: Record<string, string> = {
    SUBMITTED: "bg-sky-50 text-sky-700 border-sky-200",
    APPROVED: "bg-indigo-50 text-indigo-700 border-indigo-200",
    INVOICED: "bg-amber-50 text-amber-700 border-amber-200",
    DISPATCHED: "bg-emerald-50 text-emerald-700 border-emerald-200",
    COMPLETED: "bg-emerald-50 text-emerald-700 border-emerald-200",
    IN_PROGRESS: "bg-amber-50 text-amber-700 border-amber-200",
    PAID: "bg-emerald-50 text-emerald-700 border-emerald-200",
    PARTIAL: "bg-amber-50 text-amber-700 border-amber-200",
    UNPAID: "bg-rose-50 text-rose-700 border-rose-200",
    REJECTED: "bg-rose-50 text-rose-700 border-rose-200",
    CANCELLED: "bg-slate-100 text-slate-600 border-slate-300",
    WARNING: "bg-amber-50 text-amber-700 border-amber-200",
    CRITICAL: "bg-rose-50 text-rose-700 border-rose-200",
  };
  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border ${
        styles[s] || "bg-slate-100 text-slate-700 border-slate-200"
      }`}
    >
      {status.replace(/_/g, " ")}
    </span>
  );
};

export const Modal: React.FC<{
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  maxWidth?: string;
  children: React.ReactNode;
}> = ({ open, onClose, title, subtitle, maxWidth = "max-w-2xl", children }) => (
  <AnimatePresence>
    {open && (
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm"
        />
        <motion.div
          initial={{ opacity: 0, scale: 0.96, y: 12 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.96, y: 12 }}
          transition={{ duration: 0.2 }}
          className={`relative w-full ${maxWidth} bg-white rounded-2xl shadow-2xl border border-slate-200 max-h-[90vh] flex flex-col overflow-hidden`}
        >
          <div className="flex items-start justify-between px-6 py-4 border-b border-slate-100 bg-slate-50/70">
            <div>
              <h3 className="text-lg font-bold text-slate-900">{title}</h3>
              {subtitle && <p className="text-xs text-slate-500 mt-0.5">{subtitle}</p>}
            </div>
            <button
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
          <div className="p-6 overflow-y-auto">{children}</div>
        </motion.div>
      </div>
    )}
  </AnimatePresence>
);

export const TwoLoopFlowCard: React.FC<{
  ordersCount: number;
  runsCount: number;
  finishedQty: number;
  alertsCount: number;
  onNavigate?: (tab: string) => void;
}> = ({ ordersCount, runsCount, finishedQty, alertsCount, onNavigate }) => (
  <MotionCard className="p-5 bg-gradient-to-br from-slate-900 via-slate-900 to-orange-950 text-white border-slate-800">
    <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
      <div>
        <span className="text-[11px] font-semibold uppercase tracking-widest text-orange-300">
          Linked Business Architecture
        </span>
        <h3 className="text-base font-bold text-white">
          Single-Entry Dual Loop: Production &amp; Sales Meet at Finished Goods
        </h3>
      </div>
      {alertsCount > 0 ? (
        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-rose-500/20 text-rose-200 border border-rose-400/30">
          <AlertTriangle className="w-3.5 h-3.5" /> {alertsCount} Active Variance / Stock Alert(s)
        </span>
      ) : (
        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-emerald-500/20 text-emerald-200 border border-emerald-400/30">
          <CheckCircle2 className="w-3.5 h-3.5" /> All Loops Balanced
        </span>
      )}
    </div>

    <div className="grid grid-cols-1 lg:grid-cols-3 gap-3 items-center">
      {/* Production Loop */}
      <button
        type="button"
        onClick={() => onNavigate?.("production")}
        className="text-left p-3.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 transition-colors"
      >
        <div className="flex items-center justify-between">
          <span className="flex items-center gap-2 text-xs font-semibold text-amber-300 uppercase">
            <Factory className="w-4 h-4" /> Production Loop
          </span>
          <span className="font-mono text-xs bg-white/10 px-2 py-0.5 rounded">{runsCount} runs</span>
        </div>
        <p className="mt-2 text-xs text-slate-300 flex items-center flex-wrap gap-1">
          Purchase <ArrowRight className="w-3 h-3 text-amber-400" /> Raw Stock{" "}
          <ArrowRight className="w-3 h-3 text-amber-400" /> BOM Issue{" "}
          <ArrowRight className="w-3 h-3 text-amber-400" /> Output &amp; Costing
        </p>
      </button>

      {/* Center Meeting Point */}
      <button
        type="button"
        onClick={() => onNavigate?.("inventory")}
        className="text-center p-3.5 rounded-xl bg-orange-600/25 hover:bg-orange-600/35 border border-orange-400/40 transition-colors"
      >
        <div className="flex items-center justify-center gap-2 text-xs font-semibold text-orange-200 uppercase">
          <Package className="w-4 h-4" /> Finished Goods Hub
        </div>
        <p className="mt-1 text-xl font-extrabold text-white tabular-nums">{finishedQty} Packets</p>
        <p className="text-[11px] text-orange-200">Ledger-backed real-time balance</p>
      </button>

      {/* Sales Loop */}
      <button
        type="button"
        onClick={() => onNavigate?.("orders")}
        className="text-left p-3.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 transition-colors"
      >
        <div className="flex items-center justify-between">
          <span className="flex items-center gap-2 text-xs font-semibold text-sky-300 uppercase">
            <ShoppingBag className="w-4 h-4" /> Sales &amp; GST Loop
          </span>
          <span className="font-mono text-xs bg-white/10 px-2 py-0.5 rounded">{ordersCount} today</span>
        </div>
        <p className="mt-2 text-xs text-slate-300 flex items-center flex-wrap gap-1">
          Order <ArrowRight className="w-3 h-3 text-sky-400" /> Verify{" "}
          <ArrowRight className="w-3 h-3 text-sky-400" /> GST Invoice{" "}
          <ArrowRight className="w-3 h-3 text-sky-400" /> Dispatch &amp; Pay
        </p>
      </button>
    </div>
  </MotionCard>
);

export const DemoExpiryBanner: React.FC<{
  onRestartDemo?: () => void;
  onExitDemo?: () => void;
  restarting?: boolean;
  restartError?: string | null;
}> = ({ onRestartDemo, onExitDemo, restarting = false, restartError = null }) => {
  const demoSession = isDemoSession();
  const [remaining, setRemaining] = useState(() => (demoSession ? getDemoRemainingSeconds() : 0));

  useEffect(() => {
    if (!demoSession) {
      setRemaining(0);
      return;
    }
    const syncRemaining = () => setRemaining(getDemoRemainingSeconds());
    syncRemaining();
    const id = window.setInterval(syncRemaining, 1000);
    window.addEventListener(DEMO_EXPIRED_EVENT, syncRemaining);
    return () => {
      window.clearInterval(id);
      window.removeEventListener(DEMO_EXPIRED_EVENT, syncRemaining);
    };
  }, [demoSession]);

  if (!demoSession) return null;

  const { hours: h, minutes: m } = formatDemoHoursMinutes(remaining);
  const expired = remaining <= 0;
  const warning = !expired && remaining <= 15 * 60;

  return (
    <div
      role="status"
      aria-live="polite"
      className={`rounded-xl border px-4 py-3 text-xs sm:text-sm font-medium flex flex-wrap items-center justify-between gap-3 ${
        expired
          ? "bg-rose-50 border-rose-300 text-rose-900"
          : warning
          ? "bg-amber-100 border-amber-300 text-amber-950"
          : "bg-amber-50 border-amber-200 text-amber-900"
      }`}
    >
      <div className="flex items-start sm:items-center gap-2.5">
        {expired || warning ? (
          <AlertTriangle className={`w-4 h-4 shrink-0 mt-0.5 sm:mt-0 ${expired ? "text-rose-600" : "text-amber-700"}`} />
        ) : (
          <Clock className="w-4 h-4 shrink-0 mt-0.5 sm:mt-0 text-amber-700" />
        )}
        <div>
          {expired ? (
            <>
              <p className="font-bold text-rose-900">Demo workspace expired</p>
              <p className="text-[11px] mt-0.5 text-rose-800">
                Your 2-hour demo workspace has expired and been automatically removed. Restart the demo to start a fresh temporary workspace.
              </p>
            </>
          ) : warning ? (
            <>
              <p className="font-bold text-amber-950">Demo expiry warning — less than 15 minutes remaining</p>
              <p className="text-[11px] mt-0.5 text-amber-900">
                Time remaining: <span className="font-mono font-bold">{h}h {m}m</span>. After expiry, this workspace is automatically removed.
              </p>
            </>
          ) : (
            <>
              <p className="font-bold text-amber-950">
                Interactive Demo Active — Remaining: <span className="font-mono">{h}h {m}m</span>
              </p>
              <p className="text-[11px] mt-0.5 text-amber-800">
                Your demo workspace remains active for 2 hours from start and is automatically removed after expiry.
              </p>
            </>
          )}
          {restartError && <p className="text-[11px] mt-1 font-semibold text-rose-700">{restartError}</p>}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 ml-auto">
        {expired && onRestartDemo && (
          <button
            type="button"
            onClick={onRestartDemo}
            disabled={restarting}
            className="px-3.5 py-2 rounded-lg text-xs font-bold bg-rose-600 text-white hover:bg-rose-700 disabled:opacity-60 inline-flex items-center gap-1.5 transition-colors"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${restarting ? "animate-spin" : ""}`} />
            {restarting ? "Restarting Demo…" : "Restart Demo"}
          </button>
        )}
        {onExitDemo && (
          <button
            type="button"
            onClick={onExitDemo}
            className={`px-3 py-2 rounded-lg text-xs font-bold transition-colors ${
              expired
                ? "border border-rose-300 bg-white text-rose-800 hover:bg-rose-100"
                : "bg-rose-600 text-white hover:bg-rose-700"
            }`}
          >
            {expired ? "Back to Sign In" : "End Demo"}
          </button>
        )}
      </div>
    </div>
  );
};
