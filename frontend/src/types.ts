export type UserRole = "owner" | "admin" | "salesman" | "production_supervisor" | "auditor";
export type ApprovalStatus = "pending" | "approved" | "rejected";

export interface User {
  id: number;
  name: string;
  email: string;
  role: UserRole;
  phone?: string;
  territory?: string;
  is_active: boolean;
  approval_status: ApprovalStatus;
}

export interface FactorySettings {
  id: number;
  company_name: string;
  gstin: string;
  state_name: string;
  state_code: string;
  address: string;
  phone: string;
  email: string;
  financial_year: string;
  variance_tolerance_pct: number;
  costing_method: string;
  overhead_rule: string;
  invoice_prefix: string;
  next_invoice_seq: number;
}

export interface Customer {
  id: number;
  name: string;
  customer_type: "RETAILER" | "DISTRIBUTOR";
  gstin?: string;
  state_name: string;
  state_code: string;
  city?: string;
  address?: string;
  phone?: string;
  email?: string;
  credit_limit: number;
  assigned_salesman_id?: number;
  assigned_salesman_name?: string;
  is_active: boolean;
}

export interface Supplier {
  id: number;
  name: string;
  gstin?: string;
  state_name: string;
  state_code: string;
  city?: string;
  address?: string;
  phone?: string;
  email?: string;
  is_active?: boolean;
}

export interface CustomerPrice {
  id: number;
  customer_id: number;
  customer_name: string;
  product_id: number;
  product_name: string;
  default_price: number;
  custom_price: number;
}

export interface InventoryItem {
  id: number;
  sku: string;
  name: string;
  item_type: "RAW_MATERIAL" | "PACKAGING" | "FINISHED_GOOD";
  base_unit: string;
  conversion_json: Record<string, number>;
  current_qty: number;
  reserved_qty?: number;
  free_available_qty?: number;
  weighted_avg_rate: number;
  last_purchase_rate: number;
  stock_value: number;
  reorder_level: number;
  is_low_stock: boolean;
  hsn_code?: string;
  gst_rate: number;
}

export interface ItemBatch {
  id: number;
  item_id: number;
  item_name: string;
  item_sku: string;
  item_type: string;
  base_unit: string;
  batch_number: string;
  mfg_date?: string;
  expiry_date?: string;
  days_to_expiry?: number | null;
  is_expired?: boolean;
  is_expiring_soon?: boolean;
  initial_qty: number;
  remaining_qty: number;
  unit_cost: number;
  source_type: string;
  source_id?: number;
}

export interface StockLedgerEntry {
  id: number;
  item_id: number;
  item_name: string;
  item_sku: string;
  item_type: string;
  base_unit: string;
  batch_number?: string;
  movement_type: string;
  delta_qty: number;
  balance_after: number;
  unit_cost: number;
  total_value: number;
  source_type: string;
  source_id?: number;
  source_ref: string;
  notes?: string;
  created_by_name: string;
  created_at: string;
}

export interface Product {
  id: number;
  item_id: number;
  sku: string;
  name: string;
  pack_size_label: string;
  pack_weight_grams: number;
  packets_per_carton: number;
  selling_price: number;
  effective_price?: number;
  hsn_code: string;
  gst_rate: number;
  available_qty: number;
  reserved_qty?: number;
  free_available_qty?: number;
  weighted_avg_cost: number;
}

export interface BOMItem {
  id: number;
  item_id: number;
  item_name: string;
  item_sku: string;
  qty_per_batch: number;
  unit: string;
  base_unit: string;
  role: "RAW_MATERIAL" | "PACKAGING";
  current_stock: number;
  current_rate: number;
  line_standard_cost?: number;
}

export interface BOM {
  id: number;
  product_id: number;
  product_name: string;
  version: string;
  batch_name: string;
  expected_output_qty: number;
  expected_unit: string;
  is_active: boolean;
  notes?: string;
  standard_batch_cost?: number;
  standard_cost_per_packet?: number;
  items: BOMItem[];
}

export interface ProductionConsumption {
  id: number;
  item_id: number;
  item_name: string;
  role: "RAW_MATERIAL" | "PACKAGING";
  planned_qty: number;
  actual_qty: number;
  wastage_qty: number;
  unit: string;
  variance_qty: number;
  variance_pct: number;
  is_flagged: boolean;
  unit_cost: number;
  total_cost: number;
}

export interface ProductionOverhead {
  id: number;
  category: string;
  description: string;
  amount: number;
  allocation_rule: string;
}

export interface VarianceAlert {
  id: number;
  run_id?: number;
  run_number?: string;
  alert_type: string;
  item_id?: number;
  item_name?: string;
  metric_label: string;
  expected_val: number;
  actual_val: number;
  variance_pct: number;
  tolerance_pct: number;
  severity: "WARNING" | "CRITICAL";
  is_resolved: boolean;
  created_at: string;
}

export interface ProductionRun {
  id: number;
  run_number: string;
  product_id: number;
  product_name: string;
  packets_per_carton?: number;
  bom_id: number;
  batch_count: number;
  planned_output_qty: number;
  actual_output_qty: number | null;
  damaged_pouches_qty: number;
  cartons_used_qty: number;
  scrap_weight_kg: number;
  yield_variance_pct: number | null;
  yield_flagged: boolean;
  raw_material_cost: number;
  packaging_cost: number;
  overhead_cost: number;
  total_run_cost: number;
  cost_per_packet: number;
  cost_per_packet_exact: number;
  selling_price: number;
  gross_margin_per_packet: number;
  gross_margin_pct: number;
  status: "IN_PROGRESS" | "COMPLETED" | "CANCELLED";
  batch_code?: string;
  expiry_date?: string;
  started_at: string;
  completed_at?: string;
  notes?: string;
  created_by_name?: string;
  consumptions: ProductionConsumption[];
  overheads: ProductionOverhead[];
  alerts: VarianceAlert[];
}

export interface SalesOrderItem {
  id: number;
  product_id: number;
  product_name: string;
  hsn_code: string;
  gst_rate: number;
  qty: number;
  unit: "packet" | "carton";
  base_packets_qty: number;
  unit_price: number;
  line_total: number;
  dispatched_qty?: number;
  available_stock: number;
  reserved_stock?: number;
  shortage_qty: number;
}

export interface OrderStockLine {
  product_id: number;
  product_name: string;
  physical_stock?: number;
  required_packets: number;
  reserved_packets?: number;
  available_packets: number;
  shortage_packets: number;
  covered: boolean;
}

export interface SalesOrder {
  id: number;
  order_number: string;
  customer_id: number;
  customer_name: string;
  customer_type: string;
  customer_state: string;
  customer_state_code: string;
  salesman_id: number;
  salesman_name: string;
  order_date: string;
  status: string;
  subtotal: number;
  estimated_tax: number;
  estimated_total: number;
  synced_from_offline: boolean;
  notes?: string;
  rejection_reason?: string;
  created_at: string;
  items: SalesOrderItem[];
  stock_coverage: {
    all_covered: boolean;
    total_shortage_packets: number;
    lines: OrderStockLine[];
  };
  invoice_id?: number;
  invoice_number?: string;
}

export interface DispatchRecord {
  id: number;
  dispatch_number: string;
  invoice_id: number;
  dispatch_date: string;
  vehicle_no?: string;
  driver_name?: string;
  tracking_ref?: string;
  notes?: string;
  items: Array<{ invoice_item_id: number; product_id: number; product_name: string; qty: number }>;
  delivery_status: "IN_TRANSIT" | "DELIVERED";
  delivered_at?: string;
  dispatched_by_name?: string;
  created_at: string;
}

export interface Invoice {
  id: number;
  invoice_number: string;
  financial_year: string;
  order_id?: number;
  order_number?: string;
  customer_id: number;
  customer_name: string;
  customer_gstin?: string;
  customer_phone?: string;
  customer_email?: string;
  customer_address?: string;
  company_snapshot?: {
    name?: string;
    gstin?: string;
    address?: string;
    state_name?: string;
    state_code?: string;
  };
  invoice_date: string;
  due_date?: string;
  place_of_supply_state: string;
  place_of_supply_code: string;
  is_interstate: boolean;
  taxable_value: number;
  cgst_amount: number;
  sgst_amount: number;
  igst_amount: number;
  total_amount: number;
  paid_amount: number;
  balance_due: number;
  payment_status: "UNPAID" | "PARTIAL" | "PAID" | "CANCELLED";
  dispatch_status: "PENDING" | "DISPATCHED" | "PARTIAL";
  dispatched_at?: string;
  vehicle_no?: string;
  driver_name?: string;
  tracking_ref?: string;
  delivery_status?: "PENDING" | "IN_TRANSIT" | "DELIVERED";
  delivered_at?: string;
  dispatch_notes?: string;
  irn_mock_hash?: string;
  eway_bill_json?: Record<string, unknown>;
  items: Array<{
    id: number;
    product_id: number;
    product_name: string;
    hsn_code: string;
    qty: number;
    dispatched_qty?: number;
    remaining_dispatch_qty?: number;
    unit_price: number;
    taxable_value: number;
    gst_rate: number;
    cgst_rate: number;
    cgst_amount: number;
    sgst_rate: number;
    sgst_amount: number;
    igst_rate: number;
    igst_amount: number;
    total_amount: number;
  }>;
  credit_notes?: Array<{
    id: number;
    credit_note_number: string;
    reason: string;
    total_amount: number;
    created_at: string;
  }>;
  dispatches?: DispatchRecord[];
}

export interface Payment {
  id: number;
  payment_number: string;
  customer_id: number;
  customer_name: string;
  invoice_id: number;
  invoice_number: string;
  payment_date: string;
  amount: number;
  mode: string;
  reference_no?: string;
  notes?: string;
  recorded_by_name?: string;
}

export interface PurchaseOrderItem {
  id: number;
  item_id: number;
  item_name: string;
  item_sku: string;
  ordered_qty: number;
  received_qty: number;
  pending_qty: number;
  unit: string;
  base_qty: number;
  rate: number;
  gst_rate: number;
  taxable_amount: number;
  tax_amount: number;
  total_amount: number;
}

export interface PurchaseOrder {
  id: number;
  po_number: string;
  supplier_id: number;
  supplier_name: string;
  po_date: string;
  expected_date?: string;
  status: "DRAFT" | "ORDERED" | "PARTIAL" | "RECEIVED" | "CANCELLED";
  subtotal: number;
  tax_amount: number;
  total_amount: number;
  notes?: string;
  created_by_name?: string;
  items: PurchaseOrderItem[];
}

export interface Purchase {
  id: number;
  purchase_number: string;
  purchase_order_id?: number;
  po_number?: string;
  supplier_id: number;
  supplier_name: string;
  supplier_invoice_no?: string;
  purchase_date: string;
  subtotal: number;
  cgst_amount: number;
  sgst_amount: number;
  igst_amount: number;
  total_amount: number;
  paid_amount: number;
  balance_due: number;
  payment_status: "UNPAID" | "PARTIAL" | "PAID";
  items: Array<{
    id: number;
    item_id: number;
    item_name: string;
    qty: number;
    unit: string;
    rate: number;
    taxable_amount: number;
    total_amount: number;
    batch_number?: string;
    expiry_date?: string;
  }>;
}

export interface SupplierPayment {
  id: number;
  payment_number: string;
  supplier_id: number;
  supplier_name: string;
  purchase_id: number;
  purchase_number: string;
  payment_date: string;
  amount: number;
  mode: string;
  reference_no?: string;
  notes?: string;
  recorded_by_name?: string;
}

export interface OfflineQueuedOrder {
  client_offline_id: string;
  customer_id: number;
  customer_name: string;
  items: Array<{ product_id: number; product_name: string; qty: number; unit: "packet" | "carton"; unit_price: number }>;
  notes?: string;
  created_at: string;
}
