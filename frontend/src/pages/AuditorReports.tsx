import React, { useEffect, useState } from "react";
import { Download, Lock, FileSpreadsheet, FileText, Code2, ShieldAlert, Search } from "lucide-react";
import { apiFetch, downloadFile, formatINR } from "../api/client";
import { MotionCard, StatusBadge } from "../components/UI";

type ReportType = "sales" | "gst" | "purchases" | "stock" | "production" | "receivables" | "financial" | "audit";

const REPORTS: Array<{ id: ReportType; label: string }> = [
  { id: "sales", label: "Sales Register" },
  { id: "gst", label: "GST (GSTR-1 / 3B)" },
  { id: "purchases", label: "Purchase Register" },
  { id: "stock", label: "Stock & Ledger" },
  { id: "production", label: "Production & Costing" },
  { id: "receivables", label: "Receivables Ageing" },
  { id: "financial", label: "Financial & Payables" },
  { id: "audit", label: "Audit Trail" },
];

export const AuditorReports: React.FC<{ isReadOnly?: boolean; refreshTrigger?: number; availableReports?: ReportType[] }> = ({
  isReadOnly = false,
  refreshTrigger,
  availableReports,
}) => {
  const visibleReports = availableReports ? REPORTS.filter((r) => availableReports.includes(r.id)) : REPORTS;
  const [reportTab, setReportTab] = useState<ReportType>(availableReports?.[0] ?? "sales");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [auditSearch, setAuditSearch] = useState("");
  const [auditEntity, setAuditEntity] = useState("");
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadReport = async (silent = false) => {
    if (!silent) setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams();
      if (startDate) qs.set("start", startDate);
      if (endDate) qs.set("end", endDate);
      if (reportTab === "audit") {
        if (auditSearch) qs.set("search", auditSearch);
        if (auditEntity) qs.set("entity_type", auditEntity);
      }
      const qStr = qs.toString() ? `?${qs.toString()}` : "";
      const endpoint = reportTab === "audit" ? `/reports/audit-logs${qStr}` : `/reports/${reportTab}${qStr}`;
      const res = await apiFetch(endpoint);
      setData(res);
    } catch (err: any) {
      setError(err.message || "Failed to load report");
    } finally {
      if (!silent) setLoading(false);
    }
  };

  useEffect(() => {
    loadReport();
  }, [reportTab, refreshTrigger]);

  const exportUrl = (fmt: "csv" | "xlsx" | "pdf") => {
    const qs = new URLSearchParams({ type: reportTab === "audit" ? "sales" : reportTab, format: fmt });
    if (startDate) qs.set("start", startDate);
    if (endDate) qs.set("end", endDate);
    return `/reports/export?${qs.toString()}`;
  };

  const handleDownload = async (path: string, filename: string) => {
    setError(null);
    try {
      await downloadFile(path, filename);
    } catch (err: any) {
      setError(err.message || "Download failed");
    }
  };

  return (
    <div className="space-y-5">
      {isReadOnly && (
        <div className="p-3.5 rounded-2xl bg-slate-900 text-white flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-sm font-semibold">
            <Lock className="w-4 h-4 text-amber-400" />
            <span>Accountant / Auditor Read-Only Workspace — All write operations are disabled &amp; blocked.</span>
          </div>
          <span className="text-xs font-mono text-slate-300">GSTR-1 / GSTR-3B / Ledger / Financial / Audit Trail</span>
        </div>
      )}

      {error && (
        <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-sm font-medium">{error}</div>
      )}

      {/* Controls & Export Toolbar */}
      <MotionCard className="p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          {visibleReports.map((t) => (
            <button
              key={t.id}
              onClick={() => setReportTab(t.id as ReportType)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                reportTab === t.id ? "bg-orange-600 text-white" : "bg-slate-100 text-slate-700 hover:bg-slate-200"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-end gap-2">
          {reportTab === "audit" ? (
            <>
              <div>
                <label htmlFor="audit-search-input" className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                  Search Audit Log
                </label>
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    id="audit-search-input"
                    type="text"
                    placeholder="Search audit log..."
                    value={auditSearch}
                    onChange={(e) => setAuditSearch(e.target.value)}
                    className="pl-8 pr-2.5 py-1.5 rounded-lg border border-slate-200 text-xs"
                  />
                </div>
              </div>
              <div>
                <label htmlFor="audit-entity-select" className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                  Entity Type
                </label>
                <select
                  id="audit-entity-select"
                  value={auditEntity}
                  onChange={(e) => setAuditEntity(e.target.value)}
                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs"
                >
                  <option value="">All Entities</option>
                  <option value="SALES_ORDER">Sales Orders</option>
                  <option value="INVOICE">Invoices</option>
                  <option value="PAYMENT">Customer Payments</option>
                  <option value="PURCHASE">Purchases</option>
                  <option value="PURCHASE_ORDER">Purchase Orders</option>
                  <option value="SUPPLIER_PAYMENT">Supplier Payments</option>
                  <option value="PRODUCTION_RUN">Production Runs</option>
                  <option value="STOCK_ADJUSTMENT">Stock Adjustments</option>
                </select>
              </div>
              <button onClick={() => loadReport()} className="px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-semibold">
                Filter
              </button>
            </>
          ) : (
            <>
              <div>
                <label htmlFor="report-start-date" className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                  From Date
                </label>
                <input
                  id="report-start-date"
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs"
                />
              </div>
              <div>
                <label htmlFor="report-end-date" className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                  To Date
                </label>
                <input
                  id="report-end-date"
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs"
                />
              </div>
              <button onClick={() => loadReport()} className="px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-semibold">
                Apply
              </button>
              <button
                onClick={() => handleDownload(exportUrl("csv"), `snacktrack_${reportTab}.csv`)}
                className="px-2.5 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-semibold flex items-center gap-1"
              >
                <Download className="w-3.5 h-3.5" /> CSV
              </button>
              <button
                onClick={() => handleDownload(exportUrl("xlsx"), `snacktrack_${reportTab}.xlsx`)}
                className="px-2.5 py-1.5 rounded-lg border border-emerald-200 text-emerald-700 hover:bg-emerald-50 text-xs font-semibold flex items-center gap-1"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" /> Excel
              </button>
              <button
                onClick={() => handleDownload(exportUrl("pdf"), `snacktrack_${reportTab}.pdf`)}
                className="px-2.5 py-1.5 rounded-lg border border-rose-200 text-rose-700 hover:bg-rose-50 text-xs font-semibold flex items-center gap-1"
              >
                <FileText className="w-3.5 h-3.5" /> PDF
              </button>
              {!availableReports && (
                <button
                  onClick={() => handleDownload("/reports/tally-xml", "snacktrack_tally_vouchers.xml")}
                  className="px-2.5 py-1.5 rounded-lg border border-indigo-200 text-indigo-700 hover:bg-indigo-50 text-xs font-semibold flex items-center gap-1"
                >
                  <Code2 className="w-3.5 h-3.5" /> Tally XML
                </button>
              )}
            </>
          )}
        </div>
      </MotionCard>

      {loading || !data ? (
        <MotionCard className="p-8 text-center text-slate-400">Loading report...</MotionCard>
      ) : (
        <>
          {/* 1. SALES REGISTER */}
          {reportTab === "sales" && (
            <div className="space-y-4">
              <MotionCard className="p-5 overflow-x-auto">
                <h3 className="text-base font-bold text-slate-900 mb-3">Sales Register</h3>
                <table className="w-full text-xs">
                  <thead>
                    <tr className="text-left uppercase text-slate-500 border-b border-slate-200">
                      <th className="pb-2">Invoice</th>
                      <th className="pb-2">Date</th>
                      <th className="pb-2">Customer</th>
                      <th className="pb-2">Place of Supply</th>
                      <th className="pb-2 text-right">Taxable</th>
                      <th className="pb-2 text-right">CGST</th>
                      <th className="pb-2 text-right">SGST</th>
                      <th className="pb-2 text-right">IGST</th>
                      <th className="pb-2 text-right">Total</th>
                      <th className="pb-2 text-right">Due</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {(data.rows || []).map((r: any) => (
                      <tr key={r.invoice_id}>
                        <td className="py-2 font-mono font-bold text-orange-700">{r.invoice_number}</td>
                        <td className="py-2">{r.invoice_date}</td>
                        <td className="py-2 font-semibold">{r.customer_name}</td>
                        <td className="py-2">{r.place_of_supply}</td>
                        <td className="py-2 text-right font-mono">{formatINR(r.taxable_value)}</td>
                        <td className="py-2 text-right font-mono">{formatINR(r.cgst)}</td>
                        <td className="py-2 text-right font-mono">{formatINR(r.sgst)}</td>
                        <td className="py-2 text-right font-mono">{formatINR(r.igst)}</td>
                        <td className="py-2 text-right font-mono font-bold">{formatINR(r.total_amount)}</td>
                        <td className="py-2 text-right font-mono text-rose-600">{formatINR(r.balance_due)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </MotionCard>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <MotionCard className="p-5">
                  <h4 className="text-sm font-bold text-slate-900 mb-2">Customer-Wise Sales</h4>
                  {(data.by_customer || []).map((c: any) => (
                    <div key={c.customer_name} className="flex justify-between py-2 border-b border-slate-100 text-xs">
                      <span className="font-semibold">{c.customer_name} ({c.invoices} inv)</span>
                      <span className="font-mono font-bold">{formatINR(c.total_amount)}</span>
                    </div>
                  ))}
                </MotionCard>
                <MotionCard className="p-5">
                  <h4 className="text-sm font-bold text-slate-900 mb-2">Product-Wise Sales</h4>
                  {(data.by_product || []).map((p: any) => (
                    <div key={p.product_name} className="flex justify-between py-2 border-b border-slate-100 text-xs">
                      <span className="font-semibold">{p.product_name} ({p.qty_packets} pkts)</span>
                      <span className="font-mono font-bold">{formatINR(p.total_amount)}</span>
                    </div>
                  ))}
                </MotionCard>
              </div>
            </div>
          )}

          {/* 2. GST SUMMARY */}
          {reportTab === "gst" && (
            <div className="space-y-4">
              <MotionCard className="p-5">
                <h3 className="text-base font-bold text-slate-900 mb-3">GSTR-3B Table 3.1(a) — Outward Taxable Supplies</h3>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-sm font-mono bg-orange-50/70 p-4 rounded-xl border border-orange-200">
                  <div>
                    <span className="text-xs font-sans text-slate-500 block">Taxable Value</span>
                    <strong>{formatINR(data.gstr3b_summary?.total_taxable_value)}</strong>
                  </div>
                  <div>
                    <span className="text-xs font-sans text-slate-500 block">Central Tax (CGST)</span>
                    <strong>{formatINR(data.gstr3b_summary?.central_tax)}</strong>
                  </div>
                  <div>
                    <span className="text-xs font-sans text-slate-500 block">State Tax (SGST)</span>
                    <strong>{formatINR(data.gstr3b_summary?.state_ut_tax)}</strong>
                  </div>
                  <div>
                    <span className="text-xs font-sans text-slate-500 block">Integrated Tax (IGST)</span>
                    <strong>{formatINR(data.gstr3b_summary?.integrated_tax)}</strong>
                  </div>
                </div>
              </MotionCard>

              <MotionCard className="p-5 overflow-x-auto">
                <h3 className="text-base font-bold text-slate-900 mb-3">HSN-Wise Outward Summary (GSTR-1)</h3>
                <table className="w-full text-xs">
                  <thead>
                    <tr className="text-left uppercase text-slate-500 border-b border-slate-200">
                      <th className="pb-2">HSN</th>
                      <th className="pb-2 text-right">GST %</th>
                      <th className="pb-2 text-right">Qty (Pkts)</th>
                      <th className="pb-2 text-right">Taxable</th>
                      <th className="pb-2 text-right">CGST</th>
                      <th className="pb-2 text-right">SGST</th>
                      <th className="pb-2 text-right">IGST</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {(data.hsn_summary || []).map((h: any, idx: number) => (
                      <tr key={idx}>
                        <td className="py-2 font-mono font-bold">{h.hsn_code}</td>
                        <td className="py-2 text-right font-mono">{h.gst_rate}%</td>
                        <td className="py-2 text-right font-mono">{h.total_qty}</td>
                        <td className="py-2 text-right font-mono">{formatINR(h.taxable_value)}</td>
                        <td className="py-2 text-right font-mono">{formatINR(h.cgst)}</td>
                        <td className="py-2 text-right font-mono">{formatINR(h.sgst)}</td>
                        <td className="py-2 text-right font-mono">{formatINR(h.igst)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </MotionCard>
            </div>
          )}

          {/* 3. PURCHASE REGISTER */}
          {reportTab === "purchases" && (
            <MotionCard className="p-5 overflow-x-auto">
              <h3 className="text-base font-bold text-slate-900 mb-3">Purchase Register</h3>
              <table className="w-full text-xs">
                <thead>
                  <tr className="text-left uppercase text-slate-500 border-b border-slate-200">
                    <th className="pb-2">Purchase #</th>
                    <th className="pb-2">Date</th>
                    <th className="pb-2">Supplier</th>
                    <th className="pb-2">Item</th>
                    <th className="pb-2 text-right">Qty</th>
                    <th className="pb-2 text-right">Rate</th>
                    <th className="pb-2 text-right">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(data.rows || []).map((r: any, idx: number) => (
                    <tr key={idx}>
                      <td className="py-2 font-mono font-bold text-orange-700">{r.purchase_number}</td>
                      <td className="py-2">{r.purchase_date}</td>
                      <td className="py-2 font-semibold">{r.supplier_name}</td>
                      <td className="py-2">{r.item_name}</td>
                      <td className="py-2 text-right font-mono">{r.qty} {r.unit}</td>
                      <td className="py-2 text-right font-mono">{formatINR(r.rate)}</td>
                      <td className="py-2 text-right font-mono font-bold">{formatINR(r.total_amount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </MotionCard>
          )}

          {/* 4. STOCK SUMMARY & LEDGER */}
          {reportTab === "stock" && (
            <div className="space-y-4">
              <MotionCard className="p-5 overflow-x-auto">
                <h3 className="text-base font-bold text-slate-900 mb-3">
                  Stock Reconciliation (Opening + Receipts − Issues/Sales ± Adj = Closing)
                </h3>
                <table className="w-full text-xs">
                  <thead>
                    <tr className="text-left uppercase text-slate-500 border-b border-slate-200">
                      <th className="pb-2">Item</th>
                      <th className="pb-2">Category</th>
                      <th className="pb-2 text-right">Opening</th>
                      <th className="pb-2 text-right">Receipts</th>
                      <th className="pb-2 text-right">Issues/Sales</th>
                      <th className="pb-2 text-right">Closing</th>
                      <th className="pb-2 text-right">W.Avg Rate</th>
                      <th className="pb-2 text-right">Value</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {(data.summary || []).map((s: any) => (
                      <tr key={s.item_id}>
                        <td className="py-2 font-semibold">{s.name}</td>
                        <td className="py-2 text-slate-500">{s.item_type}</td>
                        <td className="py-2 text-right font-mono">{s.opening_qty} {s.base_unit}</td>
                        <td className="py-2 text-right font-mono text-emerald-700">+{s.receipts_qty}</td>
                        <td className="py-2 text-right font-mono text-rose-600">-{s.issues_sales_qty}</td>
                        <td className="py-2 text-right font-mono font-bold">{s.closing_qty} {s.base_unit}</td>
                        <td className="py-2 text-right font-mono">{formatINR(s.weighted_avg_rate)}</td>
                        <td className="py-2 text-right font-mono font-bold">{formatINR(s.closing_value)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </MotionCard>

              <MotionCard className="p-5 overflow-x-auto">
                <h3 className="text-base font-bold text-slate-900 mb-3">Full Traceable Stock Ledger</h3>
                <table className="w-full text-xs">
                  <thead>
                    <tr className="text-left uppercase text-slate-500 border-b border-slate-200">
                      <th className="pb-2">Item</th>
                      <th className="pb-2">Movement</th>
                      <th className="pb-2 text-right">Delta</th>
                      <th className="pb-2 text-right">Balance</th>
                      <th className="pb-2">Source Ref</th>
                      <th className="pb-2">Notes</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {(data.ledger || []).map((l: any) => (
                      <tr key={l.id}>
                        <td className="py-2 font-semibold">{l.item_name}</td>
                        <td className="py-2 font-mono">{l.movement_type}</td>
                        <td className={`py-2 text-right font-mono font-bold ${l.delta_qty >= 0 ? "text-emerald-700" : "text-rose-600"}`}>
                          {l.delta_qty >= 0 ? `+${l.delta_qty}` : l.delta_qty}
                        </td>
                        <td className="py-2 text-right font-mono">{l.balance_after} {l.base_unit}</td>
                        <td className="py-2 font-mono text-orange-700">{l.source_ref}</td>
                        <td className="py-2 text-slate-500">{l.notes}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </MotionCard>
            </div>
          )}

          {/* 5. PRODUCTION REPORT */}
          {reportTab === "production" && (
            <MotionCard className="p-5 overflow-x-auto">
              <h3 className="text-base font-bold text-slate-900 mb-3">Production Variance &amp; Costing Report</h3>
              <table className="w-full text-xs">
                <thead>
                  <tr className="text-left uppercase text-slate-500 border-b border-slate-200">
                    <th className="pb-2">Run #</th>
                    <th className="pb-2">Product</th>
                    <th className="pb-2 text-right">Planned</th>
                    <th className="pb-2 text-right">Actual</th>
                    <th className="pb-2 text-right">Yield Var %</th>
                    <th className="pb-2 text-right">Damaged Pouches</th>
                    <th className="pb-2 text-right">Total Cost</th>
                    <th className="pb-2 text-right">Cost / Pkt</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(data.runs || []).map((r: any) => (
                    <tr key={r.id}>
                      <td className="py-2 font-mono font-bold text-orange-700">{r.run_number}</td>
                      <td className="py-2 font-semibold">{r.product_name}</td>
                      <td className="py-2 text-right font-mono">{r.planned_output_qty}</td>
                      <td className="py-2 text-right font-mono font-bold">{r.actual_output_qty ?? "-"}</td>
                      <td className={`py-2 text-right font-mono font-bold ${r.yield_flagged ? "text-rose-700" : ""}`}>
                        {r.yield_variance_pct != null ? `${r.yield_variance_pct}%` : "-"}
                      </td>
                      <td className="py-2 text-right font-mono">{r.damaged_pouches_qty}</td>
                      <td className="py-2 text-right font-mono">{formatINR(r.total_run_cost)}</td>
                      <td className="py-2 text-right font-mono font-bold text-emerald-700">{formatINR(r.cost_per_packet)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </MotionCard>
          )}

          {/* 6. RECEIVABLES AGEING */}
          {reportTab === "receivables" && (
            <MotionCard className="p-5 overflow-x-auto">
              <h3 className="text-base font-bold text-slate-900 mb-3">Customer Outstanding &amp; Ageing</h3>
              <table className="w-full text-xs">
                <thead>
                  <tr className="text-left uppercase text-slate-500 border-b border-slate-200">
                    <th className="pb-2">Customer</th>
                    <th className="pb-2 text-right">Invoiced</th>
                    <th className="pb-2 text-right">Paid</th>
                    <th className="pb-2 text-right">Outstanding</th>
                    <th className="pb-2 text-right">0–30 d</th>
                    <th className="pb-2 text-right">31–60 d</th>
                    <th className="pb-2 text-right">61–90 d</th>
                    <th className="pb-2 text-right">90+ d</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(data.ageing || []).map((a: any) => (
                    <tr key={a.customer_id}>
                      <td className="py-2 font-semibold">{a.customer_name}</td>
                      <td className="py-2 text-right font-mono">{formatINR(a.total_invoiced)}</td>
                      <td className="py-2 text-right font-mono text-emerald-700">{formatINR(a.total_paid)}</td>
                      <td className="py-2 text-right font-mono font-bold text-rose-700">{formatINR(a.total_outstanding)}</td>
                      <td className="py-2 text-right font-mono">{formatINR(a.bucket_0_30)}</td>
                      <td className="py-2 text-right font-mono">{formatINR(a.bucket_31_60)}</td>
                      <td className="py-2 text-right font-mono">{formatINR(a.bucket_61_90)}</td>
                      <td className="py-2 text-right font-mono">{formatINR(a.bucket_90_plus)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </MotionCard>
          )}

          {/* 7. FINANCIAL & PAYABLES */}
          {reportTab === "financial" && data.summary && (
            <div className="space-y-4">
              <MotionCard className="p-5">
                <h3 className="text-base font-bold text-slate-900 mb-4">Financial Summary (P&amp;L, GST Net Position &amp; Working Capital)</h3>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs font-mono">
                  <div className="p-3 rounded-xl bg-slate-50 border">
                    <span className="font-sans text-slate-500 block">Sales Revenue (Excl. GST)</span>
                    <strong className="text-sm text-slate-900">{formatINR(data.summary.sales_taxable)}</strong>
                  </div>
                  <div className="p-3 rounded-xl bg-slate-50 border">
                    <span className="font-sans text-slate-500 block">Estimated COGS</span>
                    <strong className="text-sm text-slate-900">{formatINR(data.summary.estimated_cogs)}</strong>
                  </div>
                  <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200">
                    <span className="font-sans text-emerald-700 block">Gross Profit ({data.summary.gross_margin_pct}%)</span>
                    <strong className="text-sm text-emerald-800">{formatINR(data.summary.gross_profit)}</strong>
                  </div>
                  <div className="p-3 rounded-xl bg-orange-50 border border-orange-200">
                    <span className="font-sans text-orange-700 block">Net GST Liability (Out - ITC)</span>
                    <strong className="text-sm text-orange-800">{formatINR(data.summary.net_gst_payable)}</strong>
                  </div>
                  <div className="p-3 rounded-xl bg-slate-50 border">
                    <span className="font-sans text-slate-500 block">Receivables Collected</span>
                    <strong className="text-sm text-emerald-700">{formatINR(data.summary.collections)}</strong>
                  </div>
                  <div className="p-3 rounded-xl bg-slate-50 border">
                    <span className="font-sans text-slate-500 block">Receivables Outstanding</span>
                    <strong className="text-sm text-rose-700">{formatINR(data.summary.receivables_outstanding)}</strong>
                  </div>
                  <div className="p-3 rounded-xl bg-slate-50 border">
                    <span className="font-sans text-slate-500 block">Supplier Paid</span>
                    <strong className="text-sm text-slate-900">{formatINR(data.summary.supplier_paid)}</strong>
                  </div>
                  <div className="p-3 rounded-xl bg-slate-50 border">
                    <span className="font-sans text-slate-500 block">Supplier Payables Due</span>
                    <strong className="text-sm text-rose-700">{formatINR(data.summary.payables_outstanding)}</strong>
                  </div>
                </div>
              </MotionCard>

              <MotionCard className="p-5 overflow-x-auto">
                <h4 className="text-sm font-bold text-slate-900 mb-3">Supplier Payables Ledger</h4>
                <table className="w-full text-xs">
                  <thead>
                    <tr className="text-left uppercase text-slate-500 border-b border-slate-200">
                      <th className="pb-2">Purchase #</th>
                      <th className="pb-2">Date</th>
                      <th className="pb-2">Supplier</th>
                      <th className="pb-2 text-right">Total</th>
                      <th className="pb-2 text-right">Paid</th>
                      <th className="pb-2 text-right">Balance Due</th>
                      <th className="pb-2 text-center">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {(data.payables || []).map((p: any) => (
                      <tr key={p.id}>
                        <td className="py-2 font-mono font-bold text-orange-700">{p.purchase_number}</td>
                        <td className="py-2">{p.purchase_date}</td>
                        <td className="py-2 font-semibold">{p.supplier_name}</td>
                        <td className="py-2 text-right font-mono">{formatINR(p.total_amount)}</td>
                        <td className="py-2 text-right font-mono text-emerald-700">{formatINR(p.paid_amount)}</td>
                        <td className="py-2 text-right font-mono font-bold text-rose-700">{formatINR(p.balance_due)}</td>
                        <td className="py-2 text-center"><StatusBadge status={p.payment_status} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </MotionCard>
            </div>
          )}

          {/* 8. AUDIT LOG */}
          {reportTab === "audit" && (
            <MotionCard className="p-5 overflow-x-auto">
              <h3 className="text-base font-bold text-slate-900 mb-3 flex items-center gap-2">
                <ShieldAlert className="w-4 h-4 text-orange-600" /> Immutable System Audit Trail ({(data.audit_logs || []).length})
              </h3>
              <table className="w-full text-xs">
                <thead>
                  <tr className="text-left uppercase text-slate-500 border-b border-slate-200">
                    <th className="pb-2">Time</th>
                    <th className="pb-2">User / Role</th>
                    <th className="pb-2">Entity</th>
                    <th className="pb-2">Action</th>
                    <th className="pb-2">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(data.audit_logs || []).map((log: any) => (
                    <tr key={log.id}>
                      <td className="py-2 font-mono text-slate-500">{new Date(log.created_at).toLocaleString()}</td>
                      <td className="py-2">
                        <span className="font-semibold">{log.user_email}</span>{" "}
                        <StatusBadge status={log.user_role} />
                      </td>
                      <td className="py-2 font-mono">{log.entity_type} #{log.entity_id}</td>
                      <td className="py-2 font-mono font-bold text-orange-700">{log.action}</td>
                      <td className="py-2 font-mono text-[11px] text-slate-600 max-w-md truncate">
                        {log.reason ? `[${log.reason}] ` : ""}{JSON.stringify(log.after_json)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </MotionCard>
          )}
        </>
      )}
    </div>
  );
};
