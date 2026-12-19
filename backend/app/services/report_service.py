from io import BytesIO, StringIO
import csv
from datetime import date, datetime
from decimal import Decimal
from xml.sax.saxutils import escape
import xml.etree.ElementTree as ET
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.lib.units import mm
from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle
from ..extensions import db
from ..models import (
    Customer,
    FactorySettings,
    InventoryItem,
    Invoice,
    Payment,
    ProductionRun,
    Purchase,
    StockLedger,
    SupplierPayment,
)
from ..utils import D, q_money, amount_to_words_inr
from .inventory_service import get_item_reconciliation


def _parse_dates(start_str: str | None, end_str: str | None):
    start_d = date.fromisoformat(start_str) if start_str else None
    end_d = date.fromisoformat(end_str) if end_str else None
    return start_d, end_d


def build_sales_register(start_str=None, end_str=None) -> dict:
    start_d, end_d = _parse_dates(start_str, end_str)
    q = Invoice.query.filter(Invoice.payment_status != "CANCELLED")
    if start_d:
        q = q.filter(Invoice.invoice_date >= start_d)
    if end_d:
        q = q.filter(Invoice.invoice_date <= end_d)
    invoices = q.order_by(Invoice.invoice_date.desc(), Invoice.id.desc()).all()

    customer_summary = {}
    product_summary = {}
    rows = []

    for inv in invoices:
        rows.append({
            "invoice_id": inv.id,
            "invoice_number": inv.invoice_number,
            "invoice_date": inv.invoice_date.isoformat(),
            "customer_name": inv.billed_customer["name"],
            "customer_gstin": inv.billed_customer["gstin"] or "URP",
            "place_of_supply": f"{inv.place_of_supply_state} ({inv.place_of_supply_code})",
            "taxable_value": float(inv.taxable_value),
            "cgst": float(inv.cgst_amount),
            "sgst": float(inv.sgst_amount),
            "igst": float(inv.igst_amount),
            "total_amount": float(inv.total_amount),
            "paid_amount": float(inv.paid_amount),
            "balance_due": float(inv.balance_due),
            "dispatch_status": inv.dispatch_status,
            "payment_status": inv.payment_status,
        })

        cname = inv.billed_customer["name"]
        cs = customer_summary.setdefault(cname, {"customer_name": cname, "invoices": 0, "taxable_value": 0.0, "total_tax": 0.0, "total_amount": 0.0, "balance_due": 0.0})
        cs["invoices"] += 1
        cs["taxable_value"] = round(cs["taxable_value"] + float(inv.taxable_value), 2)
        cs["total_tax"] = round(cs["total_tax"] + float(inv.cgst_amount) + float(inv.sgst_amount) + float(inv.igst_amount), 2)
        cs["total_amount"] = round(cs["total_amount"] + float(inv.total_amount), 2)
        cs["balance_due"] = round(cs["balance_due"] + float(inv.balance_due), 2)

        for item in inv.items:
            pname = item.billed_product_name
            ps = product_summary.setdefault(pname, {"product_name": pname, "hsn_code": item.hsn_code, "qty_packets": 0.0, "taxable_value": 0.0, "total_amount": 0.0})
            ps["qty_packets"] = round(ps["qty_packets"] + float(item.qty), 2)
            ps["taxable_value"] = round(ps["taxable_value"] + float(item.taxable_value), 2)
            ps["total_amount"] = round(ps["total_amount"] + float(item.total_amount), 2)

    return {
        "rows": rows,
        "by_customer": list(customer_summary.values()),
        "by_product": list(product_summary.values()),
        "totals": {
            "count": len(rows),
            "taxable_value": round(sum(r["taxable_value"] for r in rows), 2),
            "cgst": round(sum(r["cgst"] for r in rows), 2),
            "sgst": round(sum(r["sgst"] for r in rows), 2),
            "igst": round(sum(r["igst"] for r in rows), 2),
            "total_amount": round(sum(r["total_amount"] for r in rows), 2),
        },
    }


def build_gst_summary(start_str=None, end_str=None) -> dict:
    """Outward supplies summary mapped to GSTR-1 (B2B/B2C/HSN) and GSTR-3B Table 3.1."""
    start_d, end_d = _parse_dates(start_str, end_str)
    q = Invoice.query.filter(Invoice.payment_status != "CANCELLED")
    if start_d:
        q = q.filter(Invoice.invoice_date >= start_d)
    if end_d:
        q = q.filter(Invoice.invoice_date <= end_d)
    invoices = q.all()

    b2b = []
    b2c = []
    hsn_map = {}

    for inv in invoices:
        row = {
            "invoice_number": inv.invoice_number,
            "invoice_date": inv.invoice_date.isoformat(),
            "customer_name": inv.billed_customer["name"],
            "gstin": inv.billed_customer["gstin"] or "",
            "place_of_supply": f"{inv.place_of_supply_code}-{inv.place_of_supply_state}",
            "supply_type": "Inter-State (IGST)" if inv.is_interstate else "Intra-State (CGST+SGST)",
            "taxable_value": float(inv.taxable_value),
            "cgst": float(inv.cgst_amount),
            "sgst": float(inv.sgst_amount),
            "igst": float(inv.igst_amount),
            "invoice_value": float(inv.total_amount),
        }
        if inv.billed_customer["gstin"]:
            b2b.append(row)
        else:
            b2c.append(row)

        for item in inv.items:
            key = (item.hsn_code, float(item.gst_rate))
            h = hsn_map.setdefault(key, {
                "hsn_code": item.hsn_code,
                "gst_rate": float(item.gst_rate),
                "total_qty": 0.0,
                "taxable_value": 0.0,
                "cgst": 0.0,
                "sgst": 0.0,
                "igst": 0.0,
                "total_tax": 0.0,
            })
            h["total_qty"] = round(h["total_qty"] + float(item.qty), 2)
            h["taxable_value"] = round(h["taxable_value"] + float(item.taxable_value), 2)
            h["cgst"] = round(h["cgst"] + float(item.cgst_amount), 2)
            h["sgst"] = round(h["sgst"] + float(item.sgst_amount), 2)
            h["igst"] = round(h["igst"] + float(item.igst_amount), 2)
            h["total_tax"] = round(h["cgst"] + h["sgst"] + h["igst"], 2)

    gstr3b_31a = {
        "nature_of_supplies": "3.1(a) Outward taxable supplies (other than zero rated, nil rated and exempted)",
        "total_taxable_value": round(sum(float(i.taxable_value) for i in invoices), 2),
        "integrated_tax": round(sum(float(i.igst_amount) for i in invoices), 2),
        "central_tax": round(sum(float(i.cgst_amount) for i in invoices), 2),
        "state_ut_tax": round(sum(float(i.sgst_amount) for i in invoices), 2),
    }

    return {
        "gstr1_b2b": b2b,
        "gstr1_b2c": b2c,
        "hsn_summary": list(hsn_map.values()),
        "gstr3b_summary": gstr3b_31a,
    }


def build_purchase_register(start_str=None, end_str=None) -> dict:
    start_d, end_d = _parse_dates(start_str, end_str)
    q = Purchase.query
    if start_d:
        q = q.filter(Purchase.purchase_date >= start_d)
    if end_d:
        q = q.filter(Purchase.purchase_date <= end_d)
    purchases = q.order_by(Purchase.purchase_date.desc(), Purchase.id.desc()).all()

    rows = []
    for p in purchases:
        for pi in p.items:
            rows.append({
                "purchase_number": p.purchase_number,
                "purchase_date": p.purchase_date.isoformat(),
                "supplier_name": p.supplier.name if p.supplier else "",
                "supplier_gstin": p.supplier.gstin if p.supplier else "",
                "supplier_invoice_no": p.supplier_invoice_no or "",
                "item_name": pi.item.name if pi.item else "",
                "qty": float(pi.qty),
                "unit": pi.unit,
                "rate": float(pi.rate),
                "taxable_amount": float(pi.taxable_amount),
                "tax_amount": float(pi.tax_amount),
                "total_amount": float(pi.total_amount),
                "batch_number": pi.batch_number or "",
            })

    return {
        "rows": rows,
        "totals": {
            "count": len(purchases),
            "taxable_amount": round(sum(r["taxable_amount"] for r in rows), 2),
            "tax_amount": round(sum(r["tax_amount"] for r in rows), 2),
            "total_amount": round(sum(r["total_amount"] for r in rows), 2),
        },
    }


def build_stock_report(start_str=None, end_str=None) -> dict:
    start_dt = datetime.fromisoformat(start_str) if start_str else None
    end_dt = datetime.fromisoformat(end_str + "T23:59:59") if end_str else None

    items = InventoryItem.query.order_by(InventoryItem.item_type.asc(), InventoryItem.name.asc()).all()
    summary = [get_item_reconciliation(i.id, start_dt, end_dt) for i in items]

    lq = StockLedger.query
    if start_dt:
        lq = lq.filter(StockLedger.created_at >= start_dt)
    if end_dt:
        lq = lq.filter(StockLedger.created_at <= end_dt)
    ledger = [r.to_dict() for r in lq.order_by(StockLedger.id.desc()).limit(500).all()]

    return {
        "summary": summary,
        "ledger": ledger,
        "total_inventory_value": round(sum(s["closing_value"] for s in summary), 2),
    }


def build_production_report(start_str=None, end_str=None) -> dict:
    start_d, end_d = _parse_dates(start_str, end_str)
    q = ProductionRun.query
    if start_d:
        q = q.filter(ProductionRun.started_at >= datetime.combine(start_d, datetime.min.time()))
    if end_d:
        q = q.filter(ProductionRun.started_at <= datetime.combine(end_d, datetime.max.time()))
    runs = q.order_by(ProductionRun.started_at.desc(), ProductionRun.id.desc()).all()

    return {
        "runs": [r.to_dict() for r in runs],
        "totals": {
            "total_runs": len(runs),
            "planned_packets": round(sum(float(r.planned_output_qty) for r in runs), 2),
            "actual_packets": round(sum(float(r.actual_output_qty or 0) for r in runs), 2),
            "damaged_pouches": round(sum(float(r.damaged_pouches_qty or 0) for r in runs), 2),
            "total_cost": round(sum(float(r.total_run_cost) for r in runs), 2),
            "flagged_runs": sum(1 for r in runs if r.yield_flagged or any(c.is_flagged for c in r.consumptions)),
        },
    }


def build_receivables_report(start_str=None, end_str=None) -> dict:
    start_d, end_d = _parse_dates(start_str, end_str)
    pq = Payment.query
    if start_d:
        pq = pq.filter(Payment.payment_date >= start_d)
    if end_d:
        pq = pq.filter(Payment.payment_date <= end_d)
    payments = [p.to_dict() for p in pq.order_by(Payment.payment_date.desc(), Payment.id.desc()).all()]

    today = date.today()
    open_invoices = Invoice.query.filter(
        Invoice.payment_status != "CANCELLED",
        Invoice.balance_due > 0,
    ).all()

    customer_ageing = {}
    for inv in open_invoices:
        cname = inv.billed_customer["name"]
        bucket_entry = customer_ageing.setdefault(cname, {
            "customer_id": inv.customer_id,
            "customer_name": cname,
            "customer_type": inv.customer.customer_type if inv.customer else "",
            "total_invoiced": 0.0,
            "total_paid": 0.0,
            "total_outstanding": 0.0,
            "bucket_0_30": 0.0,
            "bucket_31_60": 0.0,
            "bucket_61_90": 0.0,
            "bucket_90_plus": 0.0,
        })
        age_days = (today - inv.invoice_date).days
        due = float(inv.balance_due)
        bucket_entry["total_invoiced"] = round(bucket_entry["total_invoiced"] + float(inv.total_amount), 2)
        bucket_entry["total_paid"] = round(bucket_entry["total_paid"] + float(inv.paid_amount), 2)
        bucket_entry["total_outstanding"] = round(bucket_entry["total_outstanding"] + due, 2)
        if age_days <= 30:
            bucket_entry["bucket_0_30"] = round(bucket_entry["bucket_0_30"] + due, 2)
        elif age_days <= 60:
            bucket_entry["bucket_31_60"] = round(bucket_entry["bucket_31_60"] + due, 2)
        elif age_days <= 90:
            bucket_entry["bucket_61_90"] = round(bucket_entry["bucket_61_90"] + due, 2)
        else:
            bucket_entry["bucket_90_plus"] = round(bucket_entry["bucket_90_plus"] + due, 2)

    return {
        "payments": payments,
        "total_collected": round(sum(p["amount"] for p in payments), 2),
        "ageing": list(customer_ageing.values()),
        "total_outstanding": round(sum(a["total_outstanding"] for a in customer_ageing.values()), 2),
    }


def build_financial_report(start_str=None, end_str=None) -> dict:
    """Comprehensive P&L, GST Input/Output, Receivables & Payables financial report."""
    start_d, end_d = _parse_dates(start_str, end_str)

    inv_q = Invoice.query.filter(Invoice.payment_status != "CANCELLED")
    pur_q = Purchase.query
    run_q = ProductionRun.query.filter(ProductionRun.status == "COMPLETED")
    pay_q = Payment.query
    spay_q = SupplierPayment.query

    if start_d:
        inv_q = inv_q.filter(Invoice.invoice_date >= start_d)
        pur_q = pur_q.filter(Purchase.purchase_date >= start_d)
        run_q = run_q.filter(ProductionRun.started_at >= datetime.combine(start_d, datetime.min.time()))
        pay_q = pay_q.filter(Payment.payment_date >= start_d)
        spay_q = spay_q.filter(SupplierPayment.payment_date >= start_d)
    if end_d:
        inv_q = inv_q.filter(Invoice.invoice_date <= end_d)
        pur_q = pur_q.filter(Purchase.purchase_date <= end_d)
        run_q = run_q.filter(ProductionRun.started_at <= datetime.combine(end_d, datetime.max.time()))
        pay_q = pay_q.filter(Payment.payment_date <= end_d)
        spay_q = spay_q.filter(SupplierPayment.payment_date <= end_d)

    invoices = inv_q.all()
    purchases = pur_q.all()
    runs = run_q.all()
    payments = pay_q.all()
    spayments = spay_q.all()

    sales_taxable = round(sum(float(i.taxable_value) for i in invoices), 2)
    output_gst = round(sum(float(i.cgst_amount) + float(i.sgst_amount) + float(i.igst_amount) for i in invoices), 2)
    sales_total = round(sum(float(i.total_amount) for i in invoices), 2)

    purchase_taxable = round(sum(float(p.subtotal) for p in purchases), 2)
    input_gst_credit = round(sum(float(p.cgst_amount) + float(p.sgst_amount) + float(p.igst_amount) for p in purchases), 2)
    purchase_total = round(sum(float(p.total_amount) for p in purchases), 2)

    production_cost = round(sum(float(r.total_run_cost) for r in runs), 2)
    raw_cost = round(sum(float(r.raw_material_cost) for r in runs), 2)
    pkg_cost = round(sum(float(r.packaging_cost) for r in runs), 2)
    overhead_cost = round(sum(float(r.overhead_cost) for r in runs), 2)

    # Use the immutable stock movement cost captured at dispatch time, not today's
    # weighted-average cost, which can change after the invoice was fulfilled.
    cogs_q = StockLedger.query.filter(
        StockLedger.movement_type.in_(("SALES_DISPATCH", "SALES_RETURN"))
    )
    if start_d:
        cogs_q = cogs_q.filter(StockLedger.created_at >= datetime.combine(start_d, datetime.min.time()))
    if end_d:
        cogs_q = cogs_q.filter(StockLedger.created_at <= datetime.combine(end_d, datetime.max.time()))
    estimated_cogs = round(sum(
        float(row.total_value) * (1 if row.movement_type == "SALES_DISPATCH" else -1)
        for row in cogs_q.all()
    ), 2)
    gross_profit = round(sales_taxable - estimated_cogs, 2)
    gross_margin_pct = round((gross_profit / sales_taxable) * 100, 2) if sales_taxable > 0 else 0.0

    collections = round(sum(float(p.amount) for p in payments), 2)
    receivables_outstanding = round(sum(float(i.balance_due) for i in Invoice.query.filter(Invoice.payment_status != "CANCELLED").all()), 2)
    supplier_paid = round(sum(float(sp.amount) for sp in spayments), 2)
    payables_outstanding = round(sum(float(p.balance_due if p.balance_due is not None else p.total_amount) for p in Purchase.query.all()), 2)

    inv_items = InventoryItem.query.all()
    inventory_value = round(sum(float(it.current_qty) * float(it.weighted_avg_rate) for it in inv_items), 2)

    return {
        "summary": {
            "sales_taxable": sales_taxable,
            "output_gst": output_gst,
            "sales_total": sales_total,
            "purchase_taxable": purchase_taxable,
            "input_gst_credit": input_gst_credit,
            "purchase_total": purchase_total,
            "net_gst_payable": round(output_gst - input_gst_credit, 2),
            "production_cost": production_cost,
            "raw_material_cost": raw_cost,
            "packaging_cost": pkg_cost,
            "overhead_cost": overhead_cost,
            "estimated_cogs": estimated_cogs,
            "gross_profit": gross_profit,
            "gross_margin_pct": gross_margin_pct,
            "collections": collections,
            "receivables_outstanding": receivables_outstanding,
            "supplier_paid": supplier_paid,
            "payables_outstanding": payables_outstanding,
            "inventory_value": inventory_value,
        },
        "payables": [p.to_dict() for p in Purchase.query.order_by(Purchase.id.desc()).all()],
        "supplier_payments": [sp.to_dict() for sp in spayments],
    }


def generate_invoice_pdf(invoice: Invoice) -> bytes:
    settings = FactorySettings.query.first()
    company = invoice.company_snapshot or {
        "name": settings.company_name if settings else "SnackTrack",
        "gstin": settings.gstin if settings else "",
        "address": settings.address if settings else "",
        "state_name": settings.state_name if settings else "",
        "state_code": settings.state_code if settings else "",
    }
    buf = BytesIO()
    doc = SimpleDocTemplate(buf, pagesize=A4, leftMargin=14 * mm, rightMargin=14 * mm, topMargin=14 * mm, bottomMargin=14 * mm)
    styles = getSampleStyleSheet()
    title_style = ParagraphStyle("InvTitle", parent=styles["Heading1"], fontSize=16, textColor=colors.HexColor("#9A3412"), spaceAfter=4)
    small = ParagraphStyle("Small", parent=styles["Normal"], fontSize=8.5, leading=11)
    bold_small = ParagraphStyle("BoldSmall", parent=styles["Normal"], fontSize=9, leading=12, fontName="Helvetica-Bold")

    elements = []
    elements.append(Paragraph("TAX INVOICE (Original for Recipient)", title_style))
    elements.append(Paragraph(f"<b>{escape(str(company['name']))}</b> | GSTIN: <b>{escape(str(company['gstin']))}</b>", small))
    elements.append(Paragraph(f"{escape(str(company['address']))} | State: {escape(str(company['state_name']))} ({escape(str(company['state_code']))})", small))
    elements.append(Spacer(1, 6))

    meta_data = [
        [
            Paragraph(f"<b>Invoice No:</b> {invoice.invoice_number}<br/><b>Date:</b> {invoice.invoice_date.strftime('%d-%b-%Y')}<br/><b>Order Ref:</b> {invoice.order.order_number if invoice.order else '-'}", small),
            Paragraph(f"<b>Billed To:</b> {escape(str(invoice.billed_customer['name']))}<br/><b>GSTIN:</b> {escape(str(invoice.billed_customer['gstin'] or 'Unregistered'))}<br/><b>Place of Supply:</b> {escape(str(invoice.place_of_supply_state))} ({escape(str(invoice.place_of_supply_code))})", small),
        ]
    ]
    meta_table = Table(meta_data, colWidths=[90 * mm, 92 * mm])
    meta_table.setStyle(TableStyle([
        ("BOX", (0, 0), (-1, -1), 0.7, colors.HexColor("#CBD5E1")),
        ("INNERGRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#E2E8F0")),
        ("BACKGROUND", (0, 0), (-1, -1), colors.HexColor("#FFF7ED")),
        ("PADDING", (0, 0), (-1, -1), 6),
    ]))
    elements.append(meta_table)
    elements.append(Spacer(1, 8))

    headers = ["#", "Product", "HSN", "Qty", "Rate", "Taxable", "CGST", "SGST", "IGST", "Total (INR)"]
    rows = [headers]
    for idx, item in enumerate(invoice.items, start=1):
        rows.append([
            str(idx),
            escape(str(item.billed_product_name)),
            item.hsn_code,
            f"{float(item.qty):g}",
            f"{float(item.unit_price):.2f}",
            f"{float(item.taxable_value):.2f}",
            f"{float(item.cgst_amount):.2f}\n({float(item.cgst_rate)}%)",
            f"{float(item.sgst_amount):.2f}\n({float(item.sgst_rate)}%)",
            f"{float(item.igst_amount):.2f}\n({float(item.igst_rate)}%)",
            f"{float(item.total_amount):.2f}",
        ])

    rows.append([
        "", "TOTAL", "", "", "",
        f"{float(invoice.taxable_value):.2f}",
        f"{float(invoice.cgst_amount):.2f}",
        f"{float(invoice.sgst_amount):.2f}",
        f"{float(invoice.igst_amount):.2f}",
        f"INR {float(invoice.total_amount):.2f}",
    ])

    t = Table(rows, colWidths=[8 * mm, 42 * mm, 18 * mm, 13 * mm, 15 * mm, 21 * mm, 16 * mm, 16 * mm, 15 * mm, 18 * mm])
    t.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#1E293B")),
        ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
        ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
        ("FONTSIZE", (0, 0), (-1, -1), 8),
        ("ALIGN", (3, 1), (-1, -1), "RIGHT"),
        ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#CBD5E1")),
        ("BACKGROUND", (0, -1), (-1, -1), colors.HexColor("#F1F5F9")),
        ("FONTNAME", (0, -1), (-1, -1), "Helvetica-Bold"),
        ("PADDING", (0, 0), (-1, -1), 4),
    ]))
    elements.append(t)
    elements.append(Spacer(1, 8))

    elements.append(Paragraph(f"<b>Amount in Words:</b> {amount_to_words_inr(invoice.total_amount)}", bold_small))
    elements.append(Paragraph(f"<b>Paid:</b> INR {float(invoice.paid_amount):.2f} &nbsp;&nbsp;|&nbsp;&nbsp; <b>Balance Due:</b> INR {float(invoice.balance_due):.2f} &nbsp;&nbsp;|&nbsp;&nbsp; <b>Status:</b> {invoice.payment_status}", small))
    if invoice.irn_mock_hash:
        elements.append(Spacer(1, 4))
        elements.append(Paragraph(f"<b>IRN (e-Invoice Mock Ref):</b> {invoice.irn_mock_hash}", small))
    elements.append(Spacer(1, 14))
    elements.append(Paragraph(f"Authorized Signatory - {escape(str(company['name']))}", small))

    doc.build(elements)
    return buf.getvalue()


def export_report_csv(report_type: str, start_str=None, end_str=None) -> str:
    sio = StringIO()
    writer = csv.writer(sio)

    if report_type == "sales":
        data = build_sales_register(start_str, end_str)
        writer.writerow(["Invoice No", "Date", "Customer", "GSTIN", "Place of Supply", "Taxable (INR)", "CGST", "SGST", "IGST", "Total", "Paid", "Balance Due", "Dispatch", "Payment"])
        for r in data["rows"]:
            writer.writerow([r["invoice_number"], r["invoice_date"], r["customer_name"], r["customer_gstin"], r["place_of_supply"], r["taxable_value"], r["cgst"], r["sgst"], r["igst"], r["total_amount"], r["paid_amount"], r["balance_due"], r["dispatch_status"], r["payment_status"]])
    elif report_type == "gst":
        data = build_gst_summary(start_str, end_str)
        writer.writerow(["Segment", "Invoice No", "Date", "Customer", "GSTIN", "Place of Supply", "Supply Type", "Taxable", "CGST", "SGST", "IGST", "Invoice Value"])
        for r in data["gstr1_b2b"]:
            writer.writerow(["B2B", r["invoice_number"], r["invoice_date"], r["customer_name"], r["gstin"], r["place_of_supply"], r["supply_type"], r["taxable_value"], r["cgst"], r["sgst"], r["igst"], r["invoice_value"]])
        for r in data["gstr1_b2c"]:
            writer.writerow(["B2C", r["invoice_number"], r["invoice_date"], r["customer_name"], "URP", r["place_of_supply"], r["supply_type"], r["taxable_value"], r["cgst"], r["sgst"], r["igst"], r["invoice_value"]])
    elif report_type == "purchases":
        data = build_purchase_register(start_str, end_str)
        writer.writerow(["Purchase No", "Date", "Supplier", "GSTIN", "Supplier Inv", "Item", "Qty", "Unit", "Rate", "Taxable", "Tax", "Total", "Batch"])
        for r in data["rows"]:
            writer.writerow([r["purchase_number"], r["purchase_date"], r["supplier_name"], r["supplier_gstin"], r["supplier_invoice_no"], r["item_name"], r["qty"], r["unit"], r["rate"], r["taxable_amount"], r["tax_amount"], r["total_amount"], r["batch_number"]])
    elif report_type == "stock":
        data = build_stock_report(start_str, end_str)
        writer.writerow(["SKU", "Item", "Type", "Unit", "Opening", "Receipts", "Issues/Sales", "Adjustments", "Closing", "W.Avg Rate", "Closing Value"])
        for r in data["summary"]:
            writer.writerow([r["sku"], r["name"], r["item_type"], r["base_unit"], r["opening_qty"], r["receipts_qty"], r["issues_sales_qty"], r["adjustments_qty"], r["closing_qty"], r["weighted_avg_rate"], r["closing_value"]])
    elif report_type == "production":
        data = build_production_report(start_str, end_str)
        writer.writerow(["Run No", "Product", "Batches", "Planned Pkts", "Actual Pkts", "Yield Var %", "Damaged Pouches", "Cartons", "Raw Cost", "Pkg Cost", "Overhead", "Total Cost", "Cost/Packet", "Status"])
        for r in data["runs"]:
            writer.writerow([r["run_number"], r["product_name"], r["batch_count"], r["planned_output_qty"], r["actual_output_qty"], r["yield_variance_pct"], r["damaged_pouches_qty"], r["cartons_used_qty"], r["raw_material_cost"], r["packaging_cost"], r["overhead_cost"], r["total_run_cost"], r["cost_per_packet"], r["status"]])
    elif report_type == "receivables":
        data = build_receivables_report(start_str, end_str)
        writer.writerow(["Customer", "Type", "Total Invoiced", "Paid", "Outstanding", "0-30 Days", "31-60 Days", "61-90 Days", "90+ Days"])
        for r in data["ageing"]:
            writer.writerow([r["customer_name"], r["customer_type"], r["total_invoiced"], r["total_paid"], r["total_outstanding"], r["bucket_0_30"], r["bucket_31_60"], r["bucket_61_90"], r["bucket_90_plus"]])
    elif report_type == "financial":
        data = build_financial_report(start_str, end_str)
        s = data["summary"]
        writer.writerow(["Financial Metric", "Amount (INR)"])
        for k, v in s.items():
            writer.writerow([k.replace("_", " ").title(), v])
    else:
        raise ValueError(f"Unknown report type: {report_type}")

    return sio.getvalue()


def export_report_xlsx(report_type: str, start_str=None, end_str=None) -> bytes:
    import openpyxl
    from openpyxl.styles import Font, PatternFill

    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = report_type.upper()

    csv_text = export_report_csv(report_type, start_str, end_str)
    reader = csv.reader(StringIO(csv_text))
    for r_idx, row in enumerate(reader, start=1):
        ws.append(row)
        if r_idx == 1:
            for c_idx in range(1, len(row) + 1):
                cell = ws.cell(row=1, column=c_idx)
                cell.font = Font(bold=True, color="FFFFFF")
                cell.fill = PatternFill(start_color="9A3412", end_color="9A3412", fill_type="solid")

    for col in ws.columns:
        max_len = max((len(str(c.value or "")) for c in col), default=10)
        ws.column_dimensions[col[0].column_letter].width = min(max_len + 4, 38)

    buf = BytesIO()
    wb.save(buf)
    return buf.getvalue()


def export_report_pdf(report_type: str, start_str=None, end_str=None) -> bytes:
    buf = BytesIO()
    doc = SimpleDocTemplate(buf, pagesize=A4, leftMargin=10 * mm, rightMargin=10 * mm, topMargin=12 * mm, bottomMargin=12 * mm)
    styles = getSampleStyleSheet()
    elements = [
        Paragraph(f"SnackTrack Monthly Audit Report - {report_type.upper()}", styles["Heading2"]),
        Paragraph(f"Period: {start_str or 'All'} to {end_str or 'Current'} | Generated: {datetime.now().strftime('%d-%b-%Y %H:%M')}", styles["Normal"]),
        Spacer(1, 8),
    ]
    csv_text = export_report_csv(report_type, start_str, end_str)
    rows = list(csv.reader(StringIO(csv_text)))
    if not rows:
        rows = [["No records found"]]
    # Limit column width nicely for A4 portrait
    num_cols = len(rows[0])
    col_w = (190 * mm) / max(1, num_cols)
    t = Table(rows[:60], colWidths=[col_w] * num_cols)
    t.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#1E293B")),
        ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
        ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
        ("FONTSIZE", (0, 0), (-1, -1), 6.5),
        ("GRID", (0, 0), (-1, -1), 0.4, colors.HexColor("#CBD5E1")),
        ("PADDING", (0, 0), (-1, -1), 3),
    ]))
    elements.append(t)
    doc.build(elements)
    return buf.getvalue()


def export_tally_xml(start_str=None, end_str=None) -> str:
    """Stretch goal: Tally-compatible Sales Voucher XML export."""
    sales = build_sales_register(start_str, end_str)
    envelope = ET.Element("ENVELOPE")
    header = ET.SubElement(envelope, "HEADER")
    ET.SubElement(header, "TALLYREQUEST").text = "Import Data"
    body = ET.SubElement(envelope, "BODY")
    import_data = ET.SubElement(body, "IMPORTDATA")
    req_desc = ET.SubElement(import_data, "REQUESTDESC")
    ET.SubElement(req_desc, "REPORTNAME").text = "Vouchers"
    req_data = ET.SubElement(import_data, "REQUESTDATA")

    for r in sales["rows"]:
        msg = ET.SubElement(req_data, "TALLYMESSAGE")
        vch = ET.SubElement(msg, "VOUCHER", {"VCHTYPE": "Sales", "ACTION": "Create"})
        ET.SubElement(vch, "DATE").text = r["invoice_date"].replace("-", "")
        ET.SubElement(vch, "VOUCHERNUMBER").text = r["invoice_number"]
        ET.SubElement(vch, "PARTYLEDGERNAME").text = r["customer_name"]
        ET.SubElement(vch, "PARTYGSTIN").text = r["customer_gstin"]
        ET.SubElement(vch, "VOUCHERTYPENAME").text = "Sales"
        ET.SubElement(vch, "AMOUNT").text = str(r["total_amount"])
        ET.SubElement(vch, "NARRATION").text = f"SnackTrack GST Invoice {r['invoice_number']} ({r['place_of_supply']})"

    return ET.tostring(envelope, encoding="unicode")
