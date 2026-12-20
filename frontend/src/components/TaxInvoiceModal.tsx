import React from "react";
import { createPortal } from "react-dom";
import { Download, Factory, Printer } from "lucide-react";
import { formatINR } from "../api/client";
import { Customer, FactorySettings, Invoice } from "../types";
import { Modal, StatusBadge } from "./UI";

const ONES = [
  "",
  "One",
  "Two",
  "Three",
  "Four",
  "Five",
  "Six",
  "Seven",
  "Eight",
  "Nine",
  "Ten",
  "Eleven",
  "Twelve",
  "Thirteen",
  "Fourteen",
  "Fifteen",
  "Sixteen",
  "Seventeen",
  "Eighteen",
  "Nineteen",
];
const TENS = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];

function twoDigits(n: number): string {
  if (n < 20) return ONES[n] || "";
  return `${TENS[Math.floor(n / 10)]}${n % 10 ? ` ${ONES[n % 10]}` : ""}`.trim();
}

function indianWords(n: number): string {
  if (n <= 0) return "Zero";
  const parts: string[] = [];
  const crore = Math.floor(n / 10000000);
  let rem = n % 10000000;
  const lakh = Math.floor(rem / 100000);
  rem %= 100000;
  const thousand = Math.floor(rem / 1000);
  rem %= 1000;
  const hundred = Math.floor(rem / 100);
  const rest = rem % 100;

  if (crore) parts.push(`${indianWords(crore)} Crore`);
  if (lakh) parts.push(`${twoDigits(lakh)} Lakh`);
  if (thousand) parts.push(`${twoDigits(thousand)} Thousand`);
  if (hundred) parts.push(`${ONES[hundred]} Hundred`);
  if (rest) parts.push(twoDigits(rest));
  return parts.join(" ").trim();
}

export function amountToWordsINR(amount: number | null | undefined): string {
  const safe = Number.isFinite(Number(amount)) ? Math.max(0, Number(amount)) : 0;
  const totalPaise = Math.round(safe * 100);
  const rupees = Math.floor(totalPaise / 100);
  const paise = totalPaise % 100;
  let words = `INR ${indianWords(rupees)}`;
  if (paise > 0) {
    words += ` and ${twoDigits(paise)} Paise`;
  }
  return `${words} Only`;
}

function formatDateDisplay(iso?: string | null): string {
  if (!iso) return "—";
  const parsed = new Date(`${iso}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return iso;
  return parsed.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
}

interface TaxInvoiceSheetProps {
  invoice: Invoice;
  settings: FactorySettings | null;
  customer?: Customer;
}

const TaxInvoiceSheet: React.FC<TaxInvoiceSheetProps> = ({ invoice, settings, customer }) => {
  const snap = invoice.company_snapshot;
  const companyName = snap?.name || settings?.company_name || "";
  const companyGstin = snap?.gstin || settings?.gstin || "";
  const companyAddress = snap?.address || settings?.address || "";
  const companyState = snap?.state_name || settings?.state_name || "";
  const companyStateCode = snap?.state_code || settings?.state_code || "";
  const companyPhone = settings?.phone || "";
  const companyEmail = settings?.email || "";

  const billingAddressParts = [invoice.customer_address || customer?.address, customer?.city].filter(
    (part, idx, arr) => Boolean(part) && arr.indexOf(part) === idx
  );
  const billingAddress = billingAddressParts.join(", ");
  const customerPhone = invoice.customer_phone || customer?.phone || "";
  const customerEmail = invoice.customer_email || customer?.email || "";

  const totalTax = Number(invoice.cgst_amount || 0) + Number(invoice.sgst_amount || 0) + Number(invoice.igst_amount || 0);

  return (
    <div className="bg-white text-slate-900 border border-slate-300 rounded-xl overflow-hidden shadow-sm print:shadow-none print:rounded-none print:border-slate-400 text-[12px] leading-relaxed">
      {/* Top Header Band */}
      <div className="bg-slate-900 text-white px-6 py-4 flex flex-wrap items-start justify-between gap-4 border-b-4 border-orange-500">
        <div className="flex items-start gap-3">
          <div className="p-2.5 rounded-xl bg-orange-600 text-white shrink-0 mt-0.5">
            <Factory className="w-6 h-6" />
          </div>
          <div>
            {companyName && <h2 className="text-lg font-extrabold tracking-tight text-white">{companyName}</h2>}
            {companyGstin && (
              <p className="text-xs font-mono text-orange-200 mt-0.5">
                GSTIN: <strong className="text-white">{companyGstin}</strong>
                {companyState && ` • ${companyState}${companyStateCode ? ` (${companyStateCode})` : ""}`}
              </p>
            )}
            {companyAddress && <p className="text-[11px] text-slate-300 mt-1 max-w-md">{companyAddress}</p>}
            {(companyPhone || companyEmail) && (
              <p className="text-[11px] text-slate-300 mt-0.5">
                {companyPhone && `Ph: ${companyPhone}`}
                {companyPhone && companyEmail && " • "}
                {companyEmail && `Email: ${companyEmail}`}
              </p>
            )}
          </div>
        </div>

        <div className="text-left sm:text-right">
          <p className="text-xl font-black tracking-wider text-orange-400 uppercase">TAX INVOICE</p>
          <p className="inline-block mt-1 px-2.5 py-0.5 rounded bg-white/10 border border-white/20 text-[10px] font-bold uppercase tracking-wider text-white">
            Original for Recipient
          </p>
          {invoice.payment_status === "CANCELLED" && (
            <p className="mt-1.5 text-[11px] font-bold uppercase text-rose-300">Cancelled via Credit Note</p>
          )}
        </div>
      </div>

      {/* Invoice & Customer Metadata Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 border-b border-slate-300 divide-y md:divide-y-0 md:divide-x divide-slate-300 bg-orange-50/35">
        <div className="p-4 space-y-1.5">
          <p className="text-[10px] font-bold uppercase tracking-wider text-orange-800">Invoice Details</p>
          <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-xs">
            <span className="text-slate-500 font-medium">Invoice Number</span>
            <span className="font-mono font-bold text-slate-900">{invoice.invoice_number}</span>

            <span className="text-slate-500 font-medium">Invoice Date</span>
            <span className="font-mono text-slate-800">{formatDateDisplay(invoice.invoice_date)}</span>

            {invoice.due_date && (
              <>
                <span className="text-slate-500 font-medium">Due Date</span>
                <span className="font-mono text-slate-800">{formatDateDisplay(invoice.due_date)}</span>
              </>
            )}

            <span className="text-slate-500 font-medium">Order Reference</span>
            <span className="font-mono text-slate-800">{invoice.order_number || "Direct Invoice"}</span>

            <span className="text-slate-500 font-medium">Financial Year</span>
            <span className="font-mono text-slate-800">{invoice.financial_year}</span>
          </div>
        </div>

        <div className="p-4 space-y-1.5">
          <p className="text-[10px] font-bold uppercase tracking-wider text-orange-800">Billed To (Recipient)</p>
          <p className="text-sm font-bold text-slate-900">{invoice.customer_name}</p>
          <div className="space-y-0.5 text-xs text-slate-700">
            <p>
              <span className="text-slate-500 font-medium">GSTIN:</span>{" "}
              <span className="font-mono font-semibold">{invoice.customer_gstin || "Unregistered (URP)"}</span>
            </p>
            {billingAddress && (
              <p>
                <span className="text-slate-500 font-medium">Billing Address:</span> {billingAddress}
              </p>
            )}
            {(customerPhone || customerEmail) && (
              <p>
                <span className="text-slate-500 font-medium">Contact:</span>{" "}
                {[customerPhone, customerEmail].filter(Boolean).join(" • ")}
              </p>
            )}
            <p>
              <span className="text-slate-500 font-medium">Place of Supply:</span>{" "}
              <strong>
                {invoice.place_of_supply_state} ({invoice.place_of_supply_code})
              </strong>{" "}
              <span className="text-slate-500">
                • {invoice.is_interstate ? "Inter-State (IGST)" : "Intra-State (CGST + SGST)"}
              </span>
            </p>
          </div>
        </div>
      </div>

      {/* Line Items Table */}
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-[11px]">
          <thead>
            <tr className="bg-slate-100 text-slate-700 border-b border-slate-300 uppercase tracking-wide text-[10px]">
              <th className="py-2.5 px-2.5 text-center border-r border-slate-200 w-9">#</th>
              <th className="py-2.5 px-3 text-left border-r border-slate-200">Product</th>
              <th className="py-2.5 px-2.5 text-left border-r border-slate-200">HSN</th>
              <th className="py-2.5 px-2.5 text-right border-r border-slate-200">Qty</th>
              <th className="py-2.5 px-2.5 text-right border-r border-slate-200">Rate (₹)</th>
              <th className="py-2.5 px-2.5 text-right border-r border-slate-200">Taxable Value</th>
              <th className="py-2.5 px-2.5 text-right border-r border-slate-200">CGST</th>
              <th className="py-2.5 px-2.5 text-right border-r border-slate-200">SGST</th>
              <th className="py-2.5 px-2.5 text-right border-r border-slate-200">IGST</th>
              <th className="py-2.5 px-3 text-right">Total (₹)</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {invoice.items.map((item, idx) => (
              <tr key={item.id} className={idx % 2 === 1 ? "bg-slate-50/50" : "bg-white"}>
                <td className="py-2.5 px-2.5 text-center font-mono text-slate-500 border-r border-slate-200">{idx + 1}</td>
                <td className="py-2.5 px-3 font-semibold text-slate-900 border-r border-slate-200">
                  {item.product_name}
                  <span className="block text-[10px] font-normal text-slate-400">GST @ {item.gst_rate}%</span>
                </td>
                <td className="py-2.5 px-2.5 font-mono text-slate-700 border-r border-slate-200">{item.hsn_code}</td>
                <td className="py-2.5 px-2.5 text-right font-mono tabular-nums border-r border-slate-200">
                  {item.qty} pkts
                </td>
                <td className="py-2.5 px-2.5 text-right font-mono tabular-nums border-r border-slate-200">
                  {formatINR(item.unit_price)}
                </td>
                <td className="py-2.5 px-2.5 text-right font-mono tabular-nums font-semibold border-r border-slate-200">
                  {formatINR(item.taxable_value)}
                </td>
                <td className="py-2.5 px-2.5 text-right font-mono tabular-nums border-r border-slate-200">
                  {formatINR(item.cgst_amount)}
                  <span className="block text-[10px] text-slate-400">({item.cgst_rate}%)</span>
                </td>
                <td className="py-2.5 px-2.5 text-right font-mono tabular-nums border-r border-slate-200">
                  {formatINR(item.sgst_amount)}
                  <span className="block text-[10px] text-slate-400">({item.sgst_rate}%)</span>
                </td>
                <td className="py-2.5 px-2.5 text-right font-mono tabular-nums border-r border-slate-200">
                  {formatINR(item.igst_amount)}
                  <span className="block text-[10px] text-slate-400">({item.igst_rate}%)</span>
                </td>
                <td className="py-2.5 px-3 text-right font-mono tabular-nums font-bold text-slate-900">
                  {formatINR(item.total_amount)}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="bg-slate-100 border-t-2 border-slate-300 font-bold text-slate-900">
              <td colSpan={5} className="py-2.5 px-3 text-right uppercase text-[10px] tracking-wider border-r border-slate-200">
                Totals
              </td>
              <td className="py-2.5 px-2.5 text-right font-mono tabular-nums border-r border-slate-200">
                {formatINR(invoice.taxable_value)}
              </td>
              <td className="py-2.5 px-2.5 text-right font-mono tabular-nums border-r border-slate-200">
                {formatINR(invoice.cgst_amount)}
              </td>
              <td className="py-2.5 px-2.5 text-right font-mono tabular-nums border-r border-slate-200">
                {formatINR(invoice.sgst_amount)}
              </td>
              <td className="py-2.5 px-2.5 text-right font-mono tabular-nums border-r border-slate-200">
                {formatINR(invoice.igst_amount)}
              </td>
              <td className="py-2.5 px-3 text-right font-mono tabular-nums text-sm text-orange-800">
                {formatINR(invoice.total_amount)}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>

      {/* Amount in Words, Tax Summary & Payment Summary */}
      <div className="grid grid-cols-1 md:grid-cols-12 border-t border-slate-300 divide-y md:divide-y-0 md:divide-x divide-slate-300">
        <div className="md:col-span-7 p-4 space-y-3">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Invoice Amount in Words</p>
            <p className="mt-0.5 text-xs font-bold text-slate-900">{amountToWordsINR(invoice.total_amount)}</p>
          </div>

          <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-200 text-xs">
            <div>
              <span className="text-[10px] font-bold uppercase text-slate-500 block">Payment Status</span>
              <div className="mt-1">
                <StatusBadge status={invoice.payment_status} />
              </div>
            </div>
            <div>
              <span className="text-[10px] font-bold uppercase text-slate-500 block">Amount Paid</span>
              <strong className="mt-1 block font-mono text-emerald-700">{formatINR(invoice.paid_amount)}</strong>
            </div>
            <div>
              <span className="text-[10px] font-bold uppercase text-slate-500 block">Balance Due</span>
              <strong className="mt-1 block font-mono text-rose-700">{formatINR(invoice.balance_due)}</strong>
            </div>
          </div>

          {(invoice.irn_mock_hash || invoice.vehicle_no || invoice.tracking_ref || (invoice.credit_notes && invoice.credit_notes.length > 0)) && (
            <div className="pt-2 border-t border-slate-200 space-y-1 text-[11px] text-slate-600">
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">References</p>
              {invoice.irn_mock_hash && (
                <p className="font-mono break-all">
                  <span className="font-sans font-semibold text-slate-700">Mock IRN Ref (Demo Only):</span>{" "}
                  {invoice.irn_mock_hash}
                </p>
              )}
              {(invoice.vehicle_no || invoice.driver_name || invoice.tracking_ref) && (
                <p className="font-mono">
                  <span className="font-sans font-semibold text-slate-700">Dispatch Ref:</span>{" "}
                  {[
                    invoice.vehicle_no && `Vehicle ${invoice.vehicle_no}`,
                    invoice.driver_name && `Driver ${invoice.driver_name}`,
                    invoice.tracking_ref && `LR/Ref ${invoice.tracking_ref}`,
                  ]
                    .filter(Boolean)
                    .join(" | ")}
                </p>
              )}
              {invoice.credit_notes?.map((cn) => (
                <p key={cn.id} className="font-mono text-rose-700">
                  Credit Note {cn.credit_note_number}: {cn.reason} ({formatINR(cn.total_amount)})
                </p>
              ))}
            </div>
          )}
        </div>

        <div className="md:col-span-5 p-4 bg-slate-50/70 flex flex-col justify-between space-y-4">
          <div className="space-y-1.5 text-xs">
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-2">Tax Summary</p>
            <div className="flex justify-between">
              <span className="text-slate-600">Taxable Value</span>
              <span className="font-mono font-semibold tabular-nums">{formatINR(invoice.taxable_value)}</span>
            </div>
            {invoice.cgst_amount > 0 && (
              <div className="flex justify-between">
                <span className="text-slate-600">CGST</span>
                <span className="font-mono tabular-nums">{formatINR(invoice.cgst_amount)}</span>
              </div>
            )}
            {invoice.sgst_amount > 0 && (
              <div className="flex justify-between">
                <span className="text-slate-600">SGST</span>
                <span className="font-mono tabular-nums">{formatINR(invoice.sgst_amount)}</span>
              </div>
            )}
            {invoice.igst_amount > 0 && (
              <div className="flex justify-between">
                <span className="text-slate-600">IGST</span>
                <span className="font-mono tabular-nums">{formatINR(invoice.igst_amount)}</span>
              </div>
            )}
            <div className="flex justify-between pt-1 border-t border-slate-200">
              <span className="text-slate-600">Total GST</span>
              <span className="font-mono font-semibold tabular-nums">{formatINR(totalTax)}</span>
            </div>
            <div className="flex justify-between pt-2 border-t-2 border-slate-300 text-sm font-extrabold text-slate-900">
              <span>Grand Total</span>
              <span className="font-mono tabular-nums text-orange-800">{formatINR(invoice.total_amount)}</span>
            </div>
          </div>

          <div className="pt-4 border-t border-slate-200 text-right">
            {companyName && <p className="text-xs font-bold text-slate-800">For {companyName}</p>}
            <div className="h-8" />
            <p className="text-[11px] font-semibold text-slate-600 border-t border-slate-300 inline-block pt-1 px-2">
              Authorized Signatory
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};

interface TaxInvoiceModalProps {
  invoice: Invoice | null;
  invoices: Invoice[];
  settings: FactorySettings | null;
  customers: Customer[];
  onClose: () => void;
  onSelectInvoice: (inv: Invoice) => void;
  onDownloadPdf: (inv: Invoice) => void;
}

export const TaxInvoiceModal: React.FC<TaxInvoiceModalProps> = ({
  invoice,
  invoices,
  settings,
  customers,
  onClose,
  onSelectInvoice,
  onDownloadPdf,
}) => {
  const customer = invoice ? customers.find((c) => c.id === invoice.customer_id) : undefined;

  return (
    <>
      <Modal
        open={Boolean(invoice)}
        onClose={onClose}
        title={`GST Tax Invoice — ${invoice?.invoice_number || ""}`}
        subtitle="Customer-ready Tax Invoice preview (Original for Recipient). Print or save as PDF using actual transaction data."
        maxWidth="max-w-5xl"
      >
        {invoice && (
          <div className="space-y-4">
            {/* Toolbar */}
            <div className="flex flex-wrap items-end justify-between gap-3 p-3.5 rounded-xl bg-slate-50 border border-slate-200">
              <div className="min-w-[220px] flex-1 max-w-sm">
                <label htmlFor="tax-invoice-selector" className="block text-xs font-bold text-slate-700 mb-1">
                  Selected Tax Invoice
                </label>
                <select
                  id="tax-invoice-selector"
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

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => onDownloadPdf(invoice)}
                  className="px-3.5 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-xs font-bold text-slate-700 inline-flex items-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5 text-orange-600" /> Download Server PDF
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-sm"
                >
                  <Printer className="w-3.5 h-3.5" /> Print / Save as PDF
                </button>
              </div>
            </div>

            <TaxInvoiceSheet invoice={invoice} settings={settings} customer={customer} />
          </div>
        )}
      </Modal>

      {invoice &&
        createPortal(
          <div id="snacktrack-invoice-print-sheet" className="hidden print:block p-2 bg-white">
            <TaxInvoiceSheet invoice={invoice} settings={settings} customer={customer} />
          </div>,
          document.body
        )}
    </>
  );
};
