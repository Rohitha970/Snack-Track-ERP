import React, { useMemo, useState } from "react";
import { AlertTriangle, Check, CheckCircle2, Copy, Download, FileCode2, Info, Search } from "lucide-react";
import { formatINR } from "../api/client";
import { Customer, FactorySettings, Invoice } from "../types";
import { Modal, StatusBadge } from "./UI";

interface EInvoiceModalProps {
  invoice: Invoice | null;
  invoices: Invoice[];
  settings: FactorySettings | null;
  customers: Customer[];
  onClose: () => void;
  onSelectInvoice: (inv: Invoice) => void;
}

const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/i;

function highlightJsonLine(line: string, query: string): React.ReactNode {
  const tokenRegex = /("(\\u[a-zA-Z0-9]{4}|\\[^u]|[^\\"])*"(\s*:)?|\b(true|false|null)\b|-?\d+(?:\.\d*)?(?:[eE][+-]?\d+)?)/g;
  const parts: React.ReactNode[] = [];
  let lastIdx = 0;
  let match: RegExpExecArray | null;
  const highlightQuery = query.trim().toLowerCase();
  const lineMatches = highlightQuery ? line.toLowerCase().includes(highlightQuery) : false;

  while ((match = tokenRegex.exec(line)) !== null) {
    if (match.index > lastIdx) {
      parts.push(line.slice(lastIdx, match.index));
    }
    const token = match[0];
    let cls = "text-amber-300";
    if (token.startsWith('"')) {
      cls = token.endsWith(":") ? "text-sky-300 font-semibold" : "text-emerald-300";
    } else if (/^(true|false)$/.test(token)) {
      cls = "text-purple-300";
    } else if (token === "null") {
      cls = "text-slate-400";
    }
    parts.push(
      <span key={`${match.index}-${token}`} className={cls}>
        {token}
      </span>
    );
    lastIdx = tokenRegex.lastIndex;
  }
  if (lastIdx < line.length) {
    parts.push(line.slice(lastIdx));
  }

  return (
    <span className={lineMatches ? "bg-amber-500/20 block -mx-2 px-2 rounded" : "block"}>
      {parts.length ? parts : line}
    </span>
  );
}

export const EInvoiceModal: React.FC<EInvoiceModalProps> = ({
  invoice,
  invoices,
  settings,
  customers,
  onClose,
  onSelectInvoice,
}) => {
  const [copied, setCopied] = useState(false);
  const [irnCopied, setIrnCopied] = useState(false);
  const [jsonSearch, setJsonSearch] = useState("");
  const [jsonViewFilter, setJsonViewFilter] = useState<"ALL" | "MATCHING">("ALL");

  const payload = (invoice?.eway_bill_json || {}) as Record<string, unknown>;
  const formattedJson = useMemo(() => JSON.stringify(payload, null, 2), [payload]);
  const jsonLines = useMemo(() => formattedJson.split("\n"), [formattedJson]);

  const customer = invoice ? customers.find((c) => c.id === invoice.customer_id) : undefined;
  const companySnap = invoice?.company_snapshot;

  const fromGstin = String(payload.fromGstin ?? companySnap?.gstin ?? settings?.gstin ?? "");
  const toGstin = String(payload.toGstin ?? invoice?.customer_gstin ?? "URP");
  const fromStateCode = payload.fromStateCode ?? companySnap?.state_code ?? settings?.state_code ?? "";
  const toStateCode = payload.toStateCode ?? invoice?.place_of_supply_code ?? "";
  const docType = String(payload.docType ?? "INV");
  const docNo = String(payload.docNo ?? invoice?.invoice_number ?? "");
  const docDate = String(payload.docDate ?? invoice?.invoice_date ?? "");
  const supplyType = String(payload.supplyType ?? "O");
  const subSupplyType = String(payload.subSupplyType ?? "1");

  const taxableValue = Number(payload.totalValue ?? invoice?.taxable_value ?? 0);
  const cgstValue = Number(payload.cgstValue ?? invoice?.cgst_amount ?? 0);
  const sgstValue = Number(payload.sgstValue ?? invoice?.sgst_amount ?? 0);
  const igstValue = Number(payload.igstValue ?? invoice?.igst_amount ?? 0);
  const totalTax = cgstValue + sgstValue + igstValue;
  const totalInvoiceValue = Number(payload.totInvValue ?? invoice?.total_amount ?? 0);

  const validationMessages = useMemo(() => {
    if (!invoice) return [];
    const items: Array<{ level: "ok" | "warn" | "err"; text: string }> = [];
    const hasPayload = Object.keys(payload).length > 0;
    if (!hasPayload) {
      items.push({ level: "err", text: "e-Way Bill JSON payload is missing on this invoice record." });
    }
    if (!fromGstin || !GSTIN_REGEX.test(fromGstin)) {
      items.push({
        level: "err",
        text: `Supplier GSTIN (${fromGstin || "missing"}) does not match the 15-character GSTIN format.`,
      });
    }
    if (toGstin === "URP" || !toGstin) {
      items.push({
        level: "warn",
        text: "Recipient GSTIN is URP (Unregistered Person / B2C supply). Statutory B2B e-Invoice IRN generation applies only to registered GSTIN recipients.",
      });
    } else if (!GSTIN_REGEX.test(toGstin)) {
      items.push({
        level: "err",
        text: `Recipient GSTIN (${toGstin}) does not match the 15-character GSTIN format.`,
      });
    }
    if (!String(fromStateCode).trim() || !String(toStateCode).trim()) {
      items.push({ level: "err", text: "Supplier or Recipient GST state code is missing." });
    }
    const taxSumDiff = Math.abs(taxableValue + totalTax - totalInvoiceValue);
    if (taxSumDiff > 0.02) {
      items.push({
        level: "err",
        text: `Payload total mismatch: Taxable (${formatINR(taxableValue)}) + GST (${formatINR(totalTax)}) differs from Invoice Total (${formatINR(totalInvoiceValue)}).`,
      });
    }
    if (invoice.is_interstate && (cgstValue > 0 || sgstValue > 0)) {
      items.push({ level: "err", text: "Inter-state supply should carry IGST only (CGST and SGST must be 0)." });
    } else if (!invoice.is_interstate && igstValue > 0) {
      items.push({ level: "err", text: "Intra-state supply should carry CGST + SGST only (IGST must be 0)." });
    }
    if (totalInvoiceValue >= 50000) {
      items.push({
        level: "warn",
        text: `Invoice total (${formatINR(totalInvoiceValue)}) is ₹50,000 or above — statutory E-Way Bill Part-A & Part-B transport details are required for movement.`,
      });
    } else {
      items.push({
        level: "ok",
        text: `Invoice total (${formatINR(totalInvoiceValue)}) is below the ₹50,000 standard E-Way Bill threshold; payload values and GST split reconcile cleanly.`,
      });
    }
    if (!invoice.vehicle_no) {
      items.push({
        level: "warn",
        text: "Transport vehicle number has not been recorded yet (Part-B transport details can be added at dispatch).",
      });
    }
    return items;
  }, [invoice, payload, fromGstin, toGstin, fromStateCode, toStateCode, taxableValue, totalTax, totalInvoiceValue, cgstValue, sgstValue, igstValue]);

  const displayedJsonLines = useMemo(() => {
    if (jsonViewFilter === "MATCHING" && jsonSearch.trim()) {
      const q = jsonSearch.trim().toLowerCase();
      return jsonLines.filter((line) => line.toLowerCase().includes(q));
    }
    return jsonLines;
  }, [jsonLines, jsonSearch, jsonViewFilter]);

  const handleCopyJson = async () => {
    try {
      await navigator.clipboard.writeText(formattedJson);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      const area = document.createElement("textarea");
      area.value = formattedJson;
      document.body.appendChild(area);
      area.select();
      document.execCommand("copy");
      area.remove();
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    }
  };

  const handleCopyIrn = async () => {
    if (!invoice?.irn_mock_hash) return;
    try {
      await navigator.clipboard.writeText(invoice.irn_mock_hash);
      setIrnCopied(true);
      window.setTimeout(() => setIrnCopied(false), 2000);
    } catch {
      // ignore clipboard restrictions
    }
  };

  const handleDownloadJson = () => {
    if (!invoice) return;
    const blob = new Blob([formattedJson], { type: "application/json;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `eInvoice_eWayBill_${invoice.invoice_number.replace(/\//g, "_")}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const padStateCode = (code: unknown) => {
    const raw = String(code ?? "").trim();
    return raw ? raw.padStart(2, "0") : "—";
  };

  return (
    <Modal
      open={Boolean(invoice)}
      onClose={onClose}
      title={`e-Invoice & e-Way Bill Payload — ${invoice?.invoice_number || ""}`}
      subtitle="Structured GST compliance breakdown alongside the raw backend e-Way Bill JSON payload."
      maxWidth="max-w-5xl"
    >
      {invoice && (
        <div className="space-y-5">
          {/* Mock IRN Banner */}
          <div className="rounded-xl border border-amber-300 bg-amber-50/90 p-3.5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <Info className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
              <div className="text-xs text-amber-950">
                <p className="font-bold flex flex-wrap items-center gap-2">
                  <span>Mock IRN Reference (Simulation / Non-Statutory)</span>
                  <span className="px-2 py-0.5 rounded-full bg-amber-200/80 text-amber-900 text-[10px] font-extrabold uppercase tracking-wider">
                    Mock Data
                  </span>
                </p>
                <p className="mt-1 font-mono text-[11px] break-all text-amber-900">
                  {invoice.irn_mock_hash || "Not generated"}
                </p>
              </div>
            </div>
            {invoice.irn_mock_hash && (
              <button
                type="button"
                onClick={handleCopyIrn}
                className="px-3 py-1.5 rounded-lg bg-white border border-amber-300 text-xs font-semibold text-amber-900 hover:bg-amber-100 inline-flex items-center gap-1.5"
              >
                {irnCopied ? <Check className="w-3.5 h-3.5 text-emerald-700" /> : <Copy className="w-3.5 h-3.5" />}
                {irnCopied ? "IRN Copied" : "Copy Mock IRN"}
              </button>
            )}
          </div>

          {/* Controls: Invoice Selector & Payload Search */}
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 p-3.5 rounded-xl bg-slate-50 border border-slate-200">
            <div className="sm:col-span-5">
              <label htmlFor="einvoice-select-invoice" className="block text-xs font-bold text-slate-700 mb-1">
                Selected GST Invoice
              </label>
              <select
                id="einvoice-select-invoice"
                value={invoice.id}
                onChange={(e) => {
                  const next = invoices.find((x) => x.id === Number(e.target.value));
                  if (next) onSelectInvoice(next);
                }}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs font-medium focus:border-orange-500 outline-none"
              >
                {invoices.map((inv) => (
                  <option key={inv.id} value={inv.id}>
                    {inv.invoice_number} — {inv.customer_name} ({formatINR(inv.total_amount)})
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-4">
              <label htmlFor="einvoice-json-search" className="block text-xs font-bold text-slate-700 mb-1">
                Search / Highlight Raw JSON Fields
              </label>
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  id="einvoice-json-search"
                  type="text"
                  placeholder="Filter key or value (e.g. Gstin, cgst)..."
                  value={jsonSearch}
                  onChange={(e) => setJsonSearch(e.target.value)}
                  className="w-full pl-8 pr-3 py-2 rounded-lg border border-slate-300 bg-white text-xs focus:border-orange-500 outline-none"
                />
              </div>
            </div>

            <div className="sm:col-span-3">
              <label htmlFor="einvoice-json-view" className="block text-xs font-bold text-slate-700 mb-1">
                JSON Display Mode
              </label>
              <select
                id="einvoice-json-view"
                value={jsonViewFilter}
                onChange={(e) => setJsonViewFilter(e.target.value as "ALL" | "MATCHING")}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs font-medium focus:border-orange-500 outline-none"
              >
                <option value="ALL">Show Full JSON Payload</option>
                <option value="MATCHING">Show Matching Lines Only</option>
              </select>
            </div>
          </div>

          {/* Validation Messages */}
          {validationMessages.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-bold uppercase tracking-wider text-slate-500">Payload Validation Checks</p>
              <div className="space-y-1.5">
                {validationMessages.map((vm, idx) => (
                  <div
                    key={idx}
                    className={`flex items-start gap-2 px-3 py-2 rounded-xl border text-xs font-medium ${
                      vm.level === "err"
                        ? "bg-rose-50 border-rose-200 text-rose-800"
                        : vm.level === "warn"
                        ? "bg-amber-50 border-amber-200 text-amber-900"
                        : "bg-emerald-50 border-emerald-200 text-emerald-800"
                    }`}
                  >
                    {vm.level === "ok" ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                    ) : (
                      <AlertTriangle
                        className={`w-4 h-4 shrink-0 mt-0.5 ${vm.level === "err" ? "text-rose-600" : "text-amber-600"}`}
                      />
                    )}
                    <span>{vm.text}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Sections 1-3: Document, Supplier, Recipient Details */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {/* 1. Document Details */}
            <section className="rounded-xl border border-slate-200 bg-white p-4 space-y-2.5">
              <h4 className="text-xs font-extrabold uppercase tracking-wider text-orange-700 border-b border-slate-100 pb-2">
                1. Document Details
              </h4>
              <dl className="space-y-1.5 text-xs">
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-500">Document Type</dt>
                  <dd className="font-mono font-semibold text-slate-900">{docType} (Tax Invoice)</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-500">Document Number</dt>
                  <dd className="font-mono font-bold text-slate-900">{docNo}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-500">Document Date</dt>
                  <dd className="font-mono text-slate-800">{docDate}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-500">Supply Type</dt>
                  <dd className="font-mono text-slate-800">{supplyType === "O" ? "O (Outward)" : supplyType}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-500">Sub-Supply Type</dt>
                  <dd className="font-mono text-slate-800">{subSupplyType === "1" ? "1 (Supply)" : subSupplyType}</dd>
                </div>
                {invoice.order_number && (
                  <div className="flex justify-between gap-2">
                    <dt className="text-slate-500">Order Reference</dt>
                    <dd className="font-mono text-slate-800">{invoice.order_number}</dd>
                  </div>
                )}
              </dl>
            </section>

            {/* 2. Supplier Details */}
            <section className="rounded-xl border border-slate-200 bg-white p-4 space-y-2.5">
              <h4 className="text-xs font-extrabold uppercase tracking-wider text-orange-700 border-b border-slate-100 pb-2">
                2. Supplier Details
              </h4>
              <dl className="space-y-1.5 text-xs">
                <div>
                  <dt className="text-slate-500">Supplier Name</dt>
                  <dd className="font-semibold text-slate-900">{companySnap?.name || settings?.company_name || "—"}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-500">Supplier GSTIN</dt>
                  <dd className="font-mono font-semibold text-slate-900">{fromGstin || "—"}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-500">Supplier State</dt>
                  <dd className="text-slate-800">{companySnap?.state_name || settings?.state_name || "—"}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-500">From State Code</dt>
                  <dd className="font-mono font-bold text-slate-900">{padStateCode(fromStateCode)}</dd>
                </div>
                {(companySnap?.address || settings?.address) && (
                  <div>
                    <dt className="text-slate-500">Address</dt>
                    <dd className="text-[11px] text-slate-700">{companySnap?.address || settings?.address}</dd>
                  </div>
                )}
              </dl>
            </section>

            {/* 3. Recipient Details */}
            <section className="rounded-xl border border-slate-200 bg-white p-4 space-y-2.5">
              <h4 className="text-xs font-extrabold uppercase tracking-wider text-orange-700 border-b border-slate-100 pb-2">
                3. Recipient Details
              </h4>
              <dl className="space-y-1.5 text-xs">
                <div>
                  <dt className="text-slate-500">Recipient Name</dt>
                  <dd className="font-semibold text-slate-900">{invoice.customer_name}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-500">Recipient GSTIN</dt>
                  <dd className="font-mono font-semibold text-slate-900">
                    {toGstin === "URP" ? "URP (Unregistered)" : toGstin}
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-500">Place of Supply</dt>
                  <dd className="text-slate-800">{invoice.place_of_supply_state}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-500">To State Code</dt>
                  <dd className="font-mono font-bold text-slate-900">{padStateCode(toStateCode)}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-500">Tax Regime</dt>
                  <dd className="font-semibold text-slate-800">
                    {invoice.is_interstate ? "Inter-State (IGST)" : "Intra-State (CGST + SGST)"}
                  </dd>
                </div>
                {(invoice.customer_address || customer?.address) && (
                  <div>
                    <dt className="text-slate-500">Billing Address</dt>
                    <dd className="text-[11px] text-slate-700">
                      {[invoice.customer_address || customer?.address, customer?.city]
                        .filter((v, i, a) => Boolean(v) && a.indexOf(v) === i)
                        .join(", ")}
                    </dd>
                  </div>
                )}
              </dl>
            </section>
          </div>

          {/* Sections 4-6: Taxable Value, GST Breakdown, Invoice Total */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            {/* 4. Taxable Value */}
            <section className="lg:col-span-5 rounded-xl border border-slate-200 bg-white p-4 space-y-3">
              <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                <h4 className="text-xs font-extrabold uppercase tracking-wider text-orange-700">4. Taxable Value</h4>
                <span className="font-mono text-sm font-extrabold text-slate-900">{formatINR(taxableValue)}</span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-[11px]">
                  <thead>
                    <tr className="text-left text-slate-500 uppercase border-b border-slate-100">
                      <th className="pb-1.5">Product (HSN)</th>
                      <th className="pb-1.5 text-right">Qty</th>
                      <th className="pb-1.5 text-right">GST %</th>
                      <th className="pb-1.5 text-right">Taxable (₹)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {invoice.items.map((item) => (
                      <tr key={item.id}>
                        <td className="py-1.5 font-medium text-slate-800">
                          {item.product_name}{" "}
                          <span className="font-mono text-[10px] text-slate-400">({item.hsn_code})</span>
                        </td>
                        <td className="py-1.5 text-right font-mono">{item.qty} pkts</td>
                        <td className="py-1.5 text-right font-mono">{item.gst_rate}%</td>
                        <td className="py-1.5 text-right font-mono font-semibold">{formatINR(item.taxable_value)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            {/* 5. GST Breakdown */}
            <section className="lg:col-span-4 rounded-xl border border-slate-200 bg-white p-4 space-y-2.5">
              <h4 className="text-xs font-extrabold uppercase tracking-wider text-orange-700 border-b border-slate-100 pb-2">
                5. GST Breakdown
              </h4>
              <dl className="space-y-2 text-xs">
                <div className="flex justify-between items-center">
                  <dt className="text-slate-600">
                    CGST Amount{" "}
                    <span className="text-[10px] font-mono text-slate-400">
                      ({Array.from(new Set(invoice.items.map((i) => `${i.cgst_rate}%`))).join(", ") || "0%"})
                    </span>
                  </dt>
                  <dd className="font-mono font-semibold text-slate-900">{formatINR(cgstValue)}</dd>
                </div>
                <div className="flex justify-between items-center">
                  <dt className="text-slate-600">
                    SGST Amount{" "}
                    <span className="text-[10px] font-mono text-slate-400">
                      ({Array.from(new Set(invoice.items.map((i) => `${i.sgst_rate}%`))).join(", ") || "0%"})
                    </span>
                  </dt>
                  <dd className="font-mono font-semibold text-slate-900">{formatINR(sgstValue)}</dd>
                </div>
                <div className="flex justify-between items-center">
                  <dt className="text-slate-600">
                    IGST Amount{" "}
                    <span className="text-[10px] font-mono text-slate-400">
                      ({Array.from(new Set(invoice.items.map((i) => `${i.igst_rate}%`))).join(", ") || "0%"})
                    </span>
                  </dt>
                  <dd className="font-mono font-semibold text-slate-900">{formatINR(igstValue)}</dd>
                </div>
                <div className="flex justify-between items-center pt-2 border-t border-slate-200 font-bold">
                  <dt className="text-slate-800">Total GST Tax</dt>
                  <dd className="font-mono text-slate-900">{formatINR(totalTax)}</dd>
                </div>
              </dl>
            </section>

            {/* 6. Invoice Total */}
            <section className="lg:col-span-3 rounded-xl border border-orange-200 bg-orange-50/60 p-4 flex flex-col justify-between space-y-3">
              <div>
                <h4 className="text-xs font-extrabold uppercase tracking-wider text-orange-800 border-b border-orange-200 pb-2">
                  6. Invoice Total
                </h4>
                <p className="mt-3 text-[11px] text-orange-800 font-medium">Grand Total (Taxable + GST)</p>
                <p className="text-2xl font-black font-mono text-slate-900 tabular-nums">{formatINR(totalInvoiceValue)}</p>
              </div>
              <div className="space-y-1 text-xs border-t border-orange-200 pt-2.5">
                <div className="flex justify-between items-center">
                  <span className="text-slate-600">Payment Status</span>
                  <StatusBadge status={invoice.payment_status} />
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">Paid</span>
                  <span className="font-mono font-semibold text-emerald-700">{formatINR(invoice.paid_amount)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">Balance Due</span>
                  <span className="font-mono font-bold text-rose-700">{formatINR(invoice.balance_due)}</span>
                </div>
              </div>
            </section>
          </div>

          {/* Section 7: Raw JSON Payload */}
          <section className="rounded-xl border border-slate-800 bg-slate-950 overflow-hidden">
            <div className="px-4 py-3 bg-slate-900 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-bold text-slate-200">
                <FileCode2 className="w-4 h-4 text-emerald-400" />
                <span>7. Raw JSON Payload</span>
                <span className="text-[11px] font-mono font-normal text-slate-400">
                  ({displayedJsonLines.length} lines)
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleCopyJson}
                  className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-slate-100 inline-flex items-center gap-1.5 transition-colors"
                >
                  {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  {copied ? "Copied JSON" : "Copy JSON"}
                </button>
                <button
                  type="button"
                  onClick={handleDownloadJson}
                  className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-bold text-white inline-flex items-center gap-1.5 transition-colors"
                >
                  <Download className="w-3.5 h-3.5" /> Download JSON
                </button>
              </div>
            </div>
            <pre className="p-4 text-xs font-mono text-slate-200 overflow-x-auto max-h-72 leading-relaxed">
              {displayedJsonLines.length === 0 ? (
                <span className="text-slate-400">No JSON lines match &ldquo;{jsonSearch}&rdquo;.</span>
              ) : (
                displayedJsonLines.map((line, i) => <React.Fragment key={i}>{highlightJsonLine(line, jsonSearch)}</React.Fragment>)
              )}
            </pre>
          </section>
        </div>
      )}
    </Modal>
  );
};
