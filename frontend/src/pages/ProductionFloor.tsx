import React, { useEffect, useState } from "react";
import {
  Factory,
  ShoppingBasket,
  AlertTriangle,
  CheckCircle2,
  Plus,
  Layers,
  IndianRupee,
  Boxes,
  ClipboardList,
  PackagePlus,
  SlidersHorizontal,
  Trash2,
  XCircle,
  Search,
  Clock,
  Pencil,
} from "lucide-react";
import { apiFetch, formatINR } from "../api/client";
import { Modal, MotionCard, StatusBadge } from "../components/UI";
import {
  BOM,
  InventoryItem,
  ItemBatch,
  Product,
  ProductionRun,
  Purchase,
  PurchaseOrder,
  StockLedgerEntry,
  Supplier,
  VarianceAlert,
} from "../types";

export const ProductionFloor: React.FC<{ refreshTrigger?: number }> = ({ refreshTrigger }) => {
  const [subTab, setSubTab] = useState<"runs" | "purchases" | "inventory" | "boms">("runs");
  const [products, setProducts] = useState<Product[]>([]);
  const [boms, setBoms] = useState<BOM[]>([]);
  const [items, setItems] = useState<InventoryItem[]>([]);
  const [batches, setBatches] = useState<ItemBatch[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [runs, setRuns] = useState<ProductionRun[]>([]);
  const [purchaseOrders, setPurchaseOrders] = useState<PurchaseOrder[]>([]);
  const [purchases, setPurchases] = useState<Purchase[]>([]);
  const [ledger, setLedger] = useState<StockLedgerEntry[]>([]);
  const [openAlerts, setOpenAlerts] = useState<VarianceAlert[]>([]);
  const [suggestions, setSuggestions] = useState<any[]>([]);
  const [msg, setMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  // Filters
  const [invSearch, setInvSearch] = useState("");
  const [invTypeFilter, setInvTypeFilter] = useState("ALL");

  // Start Run Modal
  const [showStartModal, setShowStartModal] = useState(false);
  const [runProductId, setRunProductId] = useState<number>(0);
  const [batchCount, setBatchCount] = useState<number>(1);
  const [rawIssues, setRawIssues] = useState<
    Array<{ item_id: number; name: string; planned: number; actual_qty: number; wastage_qty: number; unit: string; stock_avail: number }>
  >([]);
  const [runExpiryDate, setRunExpiryDate] = useState("");
  const [runNotes, setRunNotes] = useState("");

  // Complete Run Modal
  const [completingRun, setCompletingRun] = useState<ProductionRun | null>(null);
  const [actualOutput, setActualOutput] = useState<number>(0);
  const [damagedPouches, setDamagedPouches] = useState<number>(0);
  const [cartonsUsed, setCartonsUsed] = useState<number>(0);
  const [scrapWeightKg, setScrapWeightKg] = useState<number>(0);

  // Overheads Modal
  const [overheadRun, setOverheadRun] = useState<ProductionRun | null>(null);
  const [labourAmt, setLabourAmt] = useState<number>(0);
  const [gasPowerAmt, setGasPowerAmt] = useState<number>(0);

  // Direct Purchase Modal
  const [showPurchaseModal, setShowPurchaseModal] = useState(false);
  const [purSupplierId, setPurSupplierId] = useState<number>(0);
  const [purItemId, setPurItemId] = useState<number>(0);
  const [purQty, setPurQty] = useState<number>(0);
  const [purUnit, setPurUnit] = useState<string>("kg");
  const [purRate, setPurRate] = useState<number>(0);
  const [purGstRate, setPurGstRate] = useState<number>(0);
  const [purInvNo, setPurInvNo] = useState<string>("");
  const [purBatchNo, setPurBatchNo] = useState<string>("");
  const [purExpiry, setPurExpiry] = useState<string>("");

  // Purchase Order Modal
  const [showPoModal, setShowPoModal] = useState(false);
  const [poSupplierId, setPoSupplierId] = useState<number>(0);
  const [poExpectedDate, setPoExpectedDate] = useState<string>("");
  const [poNotes, setPoNotes] = useState<string>("");
  const [poLines, setPoLines] = useState<Array<{ item_id: number; qty: number; unit: string; rate: number; gst_rate: number }>>([]);
  const [poErrors, setPoErrors] = useState<{
    supplier?: string;
    expectedDate?: string;
    lines?: Array<{ item?: string; qty?: string; rate?: string }>;
  }>({});

  // Receive GRN Modal
  const [receivingPo, setReceivingPo] = useState<PurchaseOrder | null>(null);
  const [grnSupInvNo, setGrnSupInvNo] = useState("");
  const [grnLines, setGrnLines] = useState<
    Array<{
      po_item_id: number;
      item_name: string;
      pending_qty: number;
      qty: number;
      unit: string;
      rate: number;
      gst_rate: number;
      batch_number: string;
      expiry_date: string;
    }>
  >([]);
  const [grnErrors, setGrnErrors] = useState<{
    general?: string;
    lines?: Array<{ qty?: string; rate?: string }>;
  }>({});

  // New Material & Stock Adjustment Modals
  const [showNewItemModal, setShowNewItemModal] = useState(false);
  const [newItemForm, setNewItemForm] = useState({
    name: "",
    item_type: "RAW_MATERIAL",
    base_unit: "kg",
    opening_qty: 0,
    opening_rate: 0,
    reorder_level: 10,
    hsn_code: "",
    gst_rate: 5,
  });
  const [editingItem, setEditingItem] = useState<InventoryItem | null>(null);

const [editItemForm, setEditItemForm] = useState({
  name: "",
  reorder_level: 0,
  hsn_code: "",
  gst_rate: 0,
});

  const [adjustItem, setAdjustItem] = useState<InventoryItem | null>(null);
  const [adjDelta, setAdjDelta] = useState<number>(0);
  const [adjType, setAdjType] = useState<string>("ADJUSTMENT");
  const [adjReason, setAdjReason] = useState<string>("");

  // BOM Editor Modal
  const [showBomModal, setShowBomModal] = useState(false);
  const [bomProductId, setBomProductId] = useState<number>(0);
  const [bomBatchName, setBomBatchName] = useState("Standard Production Batch");
  const [bomExpectedQty, setBomExpectedQty] = useState<number>(200);
  const [bomItems, setBomItems] = useState<Array<{ item_id: number; qty_per_batch: number; unit: string; role: "RAW_MATERIAL" | "PACKAGING" }>>([]);
  const [bomErrors, setBomErrors] = useState<{ product?: string; batch?: string; yield?: string; lines?: Array<{ item?: string; qty?: string }> }>({});

  const loadAll = async () => {
    try {
      const [pRes, bRes, iRes, batRes, sRes, rRes, poRes, purRes, lRes, alRes, sugRes] = await Promise.all([
        apiFetch<{ products: Product[] }>("/products"),
        apiFetch<{ boms: BOM[] }>("/boms"),
        apiFetch<{ items: InventoryItem[] }>("/inventory/items"),
        apiFetch<{ batches: ItemBatch[] }>("/inventory/batches"),
        apiFetch<{ suppliers: Supplier[] }>("/suppliers"),
        apiFetch<{ runs: ProductionRun[] }>("/production/runs"),
        apiFetch<{ purchase_orders: PurchaseOrder[] }>("/purchase-orders"),
        apiFetch<{ purchases: Purchase[] }>("/purchases"),
        apiFetch<{ ledger: StockLedgerEntry[] }>("/inventory/ledger"),
        apiFetch<{ alerts: VarianceAlert[] }>("/production/alerts?open=true"),
        apiFetch<{ suggestions: any[] }>("/production/plan-suggestions"),
      ]);
      setProducts(pRes.products);
      setBoms(bRes.boms);
      setItems(iRes.items);
      setBatches(batRes.batches);
      setSuppliers(sRes.suppliers);
      setRuns(rRes.runs);
      setPurchaseOrders(poRes.purchase_orders);
      setPurchases(purRes.purchases);
      setLedger(lRes.ledger);
      setOpenAlerts(alRes.alerts);
      setSuggestions(sugRes.suggestions);

      if (pRes.products.length && !runProductId) {
        setRunProductId(pRes.products[0].id);
        setBomProductId(pRes.products[0].id);
      }
      if (sRes.suppliers.length && !purSupplierId) {
        setPurSupplierId(sRes.suppliers[0].id);
        setPoSupplierId(sRes.suppliers[0].id);
      }
      if (iRes.items.length && !purItemId) {
        const rm = iRes.items.find((x) => x.item_type === "RAW_MATERIAL");
        if (rm) {
          setPurItemId(rm.id);
          setPurUnit(rm.base_unit);
          setPurGstRate(rm.gst_rate);
        }
      }
    } catch (err: any) {
      setMsg({ type: "err", text: err.message || "Failed to load production floor data" });
    }
  };

  useEffect(() => {
    loadAll();
  }, [refreshTrigger]);

  // Recompute BOM raw material prefill when product or batchCount changes
  useEffect(() => {
    const activeBom = boms.find((b) => b.product_id === runProductId && b.is_active);
    if (!activeBom) {
      setRawIssues([]);
      return;
    }
    setRawIssues(
      activeBom.items
        .filter((bi) => bi.role === "RAW_MATERIAL")
        .map((bi) => {
          const inv = items.find((i) => i.id === bi.item_id);
          return {
            item_id: bi.item_id,
            name: bi.item_name,
            planned: Number((bi.qty_per_batch * batchCount).toFixed(4)),
            actual_qty: Number((bi.qty_per_batch * batchCount).toFixed(4)),
            wastage_qty: 0,
            unit: bi.unit,
            stock_avail: inv ? inv.current_qty : bi.current_stock,
          };
        })
    );
  }, [runProductId, batchCount, boms, items]);

  const handleStartRun = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    try {
      const res = await apiFetch<{ run: ProductionRun }>("/production/runs", {
        method: "POST",
        body: JSON.stringify({
          product_id: runProductId,
          batch_count: batchCount,
          raw_issues: rawIssues.map((r) => ({
            item_id: r.item_id,
            actual_qty: r.actual_qty,
            wastage_qty: r.wastage_qty,
            unit: r.unit,
          })),
          expiry_date: runExpiryDate || undefined,
          notes: runNotes || undefined,
        }),
      });
      setShowStartModal(false);
      setRunNotes("");
      setRunExpiryDate("");
      setMsg({ type: "ok", text: `Started ${res.run.run_number} and deducted raw materials from stock.` });
      await loadAll();
    } catch (err: any) {
      setMsg({ type: "err", text: err.message });
    }
  };

  const handleCompleteRun = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!completingRun) return;
    setMsg(null);
    try {
      const res = await apiFetch<{ run: ProductionRun }>(`/production/runs/${completingRun.id}/complete`, {
        method: "POST",
        body: JSON.stringify({
          actual_output_qty: actualOutput,
          damaged_pouches_qty: damagedPouches,
          cartons_used_qty: cartonsUsed,
          scrap_weight_kg: scrapWeightKg,
        }),
      });
      setCompletingRun(null);
      setMsg({
        type: "ok",
        text: `Completed ${res.run.run_number}: ${res.run.actual_output_qty} packets added to finished goods (Yield var: ${res.run.yield_variance_pct}%).`,
      });
      await loadAll();
    } catch (err: any) {
      setMsg({ type: "err", text: err.message });
    }
  };

  const handleCancelRun = async (run: ProductionRun) => {
    const reason = window.prompt(`Reason for cancelling ${run.run_number}? Issued raw materials will be returned to stock.`, "Batch aborted");
    if (reason === null) return;
    setMsg(null);
    try {
      await apiFetch(`/production/runs/${run.id}/cancel`, { method: "POST", body: JSON.stringify({ reason }) });
      setMsg({ type: "ok", text: `Cancelled ${run.run_number} and returned raw materials to stock.` });
      await loadAll();
    } catch (err: any) {
      setMsg({ type: "err", text: err.message });
    }
  };

  const handleAddOverheads = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!overheadRun) return;
    setMsg(null);
    try {
      const res = await apiFetch<{ run: ProductionRun }>(`/production/runs/${overheadRun.id}/overheads`, {
        method: "POST",
        body: JSON.stringify({
          overheads: [
            { category: "LABOUR", description: "Production floor labour", amount: labourAmt },
            { category: "GAS_POWER", description: "Fryer LPG & electricity", amount: gasPowerAmt },
          ],
        }),
      });
      setOverheadRun(null);
      setMsg({
        type: "ok",
        text: `Overheads added to ${res.run.run_number}. Updated Cost/Packet: ${formatINR(res.run.cost_per_packet)}.`,
      });
      await loadAll();
    } catch (err: any) {
      setMsg({ type: "err", text: err.message });
    }
  };

  const handleRecordPurchase = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    try {
      const res = await apiFetch<{ purchase: Purchase }>("/purchases", {
        method: "POST",
        body: JSON.stringify({
          supplier_id: purSupplierId,
          supplier_invoice_no: purInvNo || undefined,
          items: [
            {
              item_id: purItemId,
              qty: purQty,
              unit: purUnit,
              rate: purRate,
              gst_rate: purGstRate,
              batch_number: purBatchNo || undefined,
              expiry_date: purExpiry || undefined,
            },
          ],
        }),
      });
      setShowPurchaseModal(false);
      setPurBatchNo("");
      setPurExpiry("");
      setPurInvNo("");
      setMsg({
        type: "ok",
        text: `Purchase ${res.purchase.purchase_number} recorded. Raw stock & weighted average cost updated.`,
      });
      await loadAll();
    } catch (err: any) {
      setMsg({ type: "err", text: err.message });
    }
  };

  const openNewPoModal = () => {
    const rm = items.find((i) => i.item_type === "RAW_MATERIAL") || items.find((i) => i.item_type !== "FINISHED_GOOD");
    setPoLines(
      rm
        ? [{ item_id: rm.id, qty: 20, unit: rm.base_unit, rate: rm.last_purchase_rate || rm.weighted_avg_rate || 0, gst_rate: rm.gst_rate }]
        : []
    );
    setPoExpectedDate("");
    setPoNotes("");
    setPoErrors({});
    setShowPoModal(true);
  };

  const handleCreatePo = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);

    // Validation
    const lineErrors = poLines.map((pl) => {
      const errs: { item?: string; qty?: string; rate?: string } = {};
      if (!pl.item_id || pl.item_id <= 0) errs.item = "Please select a material or item.";
      if (!Number.isFinite(pl.qty) || pl.qty <= 0) errs.qty = "Order Quantity must be greater than 0.";
      if (!Number.isFinite(pl.rate) || pl.rate < 0) errs.rate = "Purchase Price per Unit must be 0 or greater.";
      return errs;
    });
    const hasLineError = lineErrors.some((err) => Object.keys(err).length > 0);
    const newErrors: { supplier?: string; expectedDate?: string; lines?: Array<{ item?: string; qty?: string; rate?: string }> } = {};
    if (!poSupplierId || poSupplierId <= 0) newErrors.supplier = "Please select a supplier.";
    if (poLines.length === 0) {
      newErrors.supplier = newErrors.supplier
        ? `${newErrors.supplier} Add at least one purchase order item.`
        : "Add at least one purchase order item.";
    }
    if (hasLineError) newErrors.lines = lineErrors;
    setPoErrors(newErrors);
    if (newErrors.supplier || newErrors.expectedDate || hasLineError) return;

    try {
      const res = await apiFetch<{ purchase_order: PurchaseOrder }>("/purchase-orders", {
        method: "POST",
        body: JSON.stringify({
          supplier_id: poSupplierId,
          expected_date: poExpectedDate || undefined,
          notes: poNotes || undefined,
          items: poLines,
        }),
      });
      setShowPoModal(false);
      setMsg({ type: "ok", text: `Created Purchase Order ${res.purchase_order.po_number}.` });
      await loadAll();
    } catch (err: any) {
      setMsg({ type: "err", text: err.message });
    }
  };

  const openReceiveModal = (po: PurchaseOrder) => {
    setReceivingPo(po);
    setGrnSupInvNo("");
    setGrnErrors({});
    setGrnLines(
      po.items
        .filter((i) => i.pending_qty > 0)
        .map((i) => ({
          po_item_id: i.id,
          item_name: i.item_name,
          pending_qty: i.pending_qty,
          qty: i.pending_qty,
          unit: i.unit,
          rate: i.rate,
          gst_rate: i.gst_rate ?? 0,
          batch_number: "",
          expiry_date: "",
        }))
    );
  };

  const handleReceiveGrn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!receivingPo) return;
    setMsg(null);

    const lineErrors = grnLines.map((gl) => {
      const errs: { qty?: string; rate?: string } = {};
      if (!Number.isFinite(gl.qty) || gl.qty < 0) {
        errs.qty = "Received Quantity cannot be negative.";
      } else if (gl.qty > gl.pending_qty) {
        errs.qty = `Cannot exceed Pending Quantity (${gl.pending_qty} ${gl.unit}).`;
      }
      if (!Number.isFinite(gl.rate) || gl.rate < 0) {
        errs.rate = "Purchase Rate cannot be negative.";
      }
      return errs;
    });
    const hasLineError = lineErrors.some((err) => Object.keys(err).length > 0);
    const hasPositiveQty = grnLines.some((gl) => gl.qty > 0);
    const nextErrors: { general?: string; lines?: Array<{ qty?: string; rate?: string }> } = {};
    if (!hasPositiveQty) {
      nextErrors.general = "Enter a Received Quantity greater than 0 for at least one material before posting GRN.";
    }
    if (hasLineError) nextErrors.lines = lineErrors;
    setGrnErrors(nextErrors);
    if (nextErrors.general || hasLineError) return;

    try {
      const res = await apiFetch<{ purchase: Purchase; purchase_order: PurchaseOrder }>(
        `/purchase-orders/${receivingPo.id}/receive`,
        {
          method: "POST",
          body: JSON.stringify({
            supplier_invoice_no: grnSupInvNo || undefined,
            items: grnLines
              .filter((l) => l.qty > 0)
              .map((l) => ({
                po_item_id: l.po_item_id,
                qty: l.qty,
                rate: l.rate,
                batch_number: l.batch_number || undefined,
                expiry_date: l.expiry_date || undefined,
              })),
          }),
        }
      );
      setReceivingPo(null);
      setGrnErrors({});
      setMsg({
        type: "ok",
        text: `GRN received (${res.purchase.purchase_number}) for ${res.purchase_order.po_number}. Stock & batches updated.`,
      });
      await loadAll();
    } catch (err: any) {
      setMsg({ type: "err", text: err.message });
    }
  };

  const handleCancelPo = async (po: PurchaseOrder) => {
    try {
      await apiFetch(`/purchase-orders/${po.id}/cancel`, { method: "POST" });
      setMsg({ type: "ok", text: `Purchase Order ${po.po_number} cancelled.` });
      await loadAll();
    } catch (err: any) {
      setMsg({ type: "err", text: err.message });
    }
  };

  const handleCreateInventoryItem = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    try {
      const res = await apiFetch<{ item: InventoryItem }>("/inventory/items", {
        method: "POST",
        body: JSON.stringify(newItemForm),
      });
      setShowNewItemModal(false);
      setNewItemForm({ name: "", item_type: "RAW_MATERIAL", base_unit: "kg", opening_qty: 0, opening_rate: 0, reorder_level: 10, hsn_code: "", gst_rate: 5 });
      setMsg({ type: "ok", text: `Added inventory item ${res.item.name} (${res.item.sku}).` });
      await loadAll();
    } catch (err: any) {
      setMsg({ type: "err", text: err.message });
    }
  };
  const openEditItem = (item: InventoryItem) => {
  setEditingItem(item);
  setEditItemForm({
    name: item.name,
    reorder_level: item.reorder_level,
    hsn_code: item.hsn_code || "",
    gst_rate: item.gst_rate,
  });
};

const handleUpdateInventoryItem = async (e: React.FormEvent) => {
  e.preventDefault();

  if (
  !editingItem ||
  !editItemForm.name.trim() ||
  editItemForm.reorder_level < 0 ||
  editItemForm.gst_rate < 0 ||
  editItemForm.gst_rate > 100
) {
  setMsg({
    type: "err",
    text: "Enter a valid item name, reorder level and GST rate.",
  });
  return;
}

  setMsg(null);

  try {
    await apiFetch(`/inventory/items/${editingItem.id}`, {
      method: "PUT",
      body: JSON.stringify({
        name: editItemForm.name.trim(),
        reorder_level: editItemForm.reorder_level,
        hsn_code: editItemForm.hsn_code,
        gst_rate: editItemForm.gst_rate,
      }),
    });

    setEditingItem(null);
    setMsg({
      type: "ok",
      text: `Updated ${editItemForm.name} successfully.`,
    });

    await loadAll();
  } catch (err: any) {
    setMsg({ type: "err", text: err.message });
  }
};

const handleDeactivateInventoryItem = async (item: InventoryItem) => {
  const confirmed = window.confirm(
    `Deactivate "${item.name}"? Its existing stock and transaction history must be preserved.`
  );

  if (!confirmed) return;

  setMsg(null);

  try {
    await apiFetch(`/inventory/items/${item.id}`, {
      method: "PUT",
      body: JSON.stringify({ is_active: false }),
    });

    setMsg({
      type: "ok",
      text: `${item.name} has been deactivated.`,
    });

    await loadAll();
  } catch (err: any) {
    setMsg({ type: "err", text: err.message });
  }
};

  const handleAdjustStock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjustItem) return;
    setMsg(null);
    try {
      await apiFetch("/inventory/adjust", {
        method: "POST",
        body: JSON.stringify({
          item_id: adjustItem.id,
          delta_qty: adjDelta,
          movement_type: adjType,
          reason: adjReason || "Floor stock adjustment",
        }),
      });
      setAdjustItem(null);
      setAdjDelta(0);
      setAdjReason("");
      setMsg({ type: "ok", text: `Stock adjustment recorded for ${adjustItem.name}.` });
      await loadAll();
    } catch (err: any) {
      setMsg({ type: "err", text: err.message });
    }
  };

  const getBomUnitOptions = (baseUnit?: string) => {
    const unit = (baseUnit || "").toLowerCase();
    if (unit === "kg") return ["kg", "g"];
    if (unit === "litre") return ["litre", "ml"];
    if (unit === "piece") return ["piece"];
    return unit ? [unit] : ["kg", "litre", "piece"];
  };

  const loadBomForProduct = (pid: number) => {
    setBomProductId(pid);
    setBomErrors({});
    const existing = boms.find((b) => b.product_id === pid && b.is_active);
    if (existing) {
      setBomBatchName(existing.batch_name);
      setBomExpectedQty(existing.expected_output_qty);
      setBomItems(
        existing.items.map((bi) => ({
          item_id: bi.item_id,
          qty_per_batch: bi.qty_per_batch,
          unit: bi.unit,
          role: bi.role,
        }))
      );
    } else {
      const rm = items.find((i) => i.item_type === "RAW_MATERIAL");
      setBomBatchName("Standard Production Batch");
      setBomExpectedQty(200);
      setBomItems(rm ? [{ item_id: rm.id, qty_per_batch: 10, unit: rm.base_unit, role: "RAW_MATERIAL" }] : []);
    }
  };

  const openBomEditor = (productId?: number) => {
    const pid = productId || products[0]?.id || 0;
    loadBomForProduct(pid);
    setShowBomModal(true);
  };

  const addBomMaterialRow = (preferredRole?: "RAW_MATERIAL" | "PACKAGING") => {
    const usedIds = new Set(bomItems.map((bi) => bi.item_id));
    const candidates = items.filter((i) => i.item_type !== "FINISHED_GOOD");
    const roleMatches = preferredRole ? candidates.filter((i) => i.item_type === preferredRole) : candidates;
    const chosen =
      roleMatches.find((i) => !usedIds.has(i.id)) ||
      candidates.find((i) => !usedIds.has(i.id)) ||
      roleMatches[0] ||
      candidates[0];
    if (!chosen) return;
    setBomItems([
      ...bomItems,
      {
        item_id: chosen.id,
        qty_per_batch: 1,
        unit: chosen.base_unit,
        role: chosen.item_type === "PACKAGING" ? "PACKAGING" : "RAW_MATERIAL",
      },
    ]);
  };

  const handleSaveBom = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);

    // Validation (including duplicate check matching backend rules)
    const idCounts = new Map<number, number>();
    bomItems.forEach((bi) => {
      if (bi.item_id > 0) idCounts.set(bi.item_id, (idCounts.get(bi.item_id) || 0) + 1);
    });
    const lineErrors = bomItems.map((bi) => {
      const errs: { item?: string; qty?: string } = {};
      if (!bi.item_id || bi.item_id <= 0) errs.item = "Please select an ingredient or packaging material.";
      else if ((idCounts.get(bi.item_id) || 0) > 1) errs.item = "This material appears more than once in the recipe.";
      if (!Number.isFinite(bi.qty_per_batch) || bi.qty_per_batch <= 0) errs.qty = "Required Quantity must be greater than 0.";
      return errs;
    });
    const hasLineError = lineErrors.some((err) => Object.keys(err).length > 0);
    const newErrors: { product?: string; batch?: string; yield?: string; lines?: Array<{ item?: string; qty?: string }> } = {};
    if (!bomProductId || bomProductId <= 0) newErrors.product = "Please select a Product Name.";
    if (!bomBatchName.trim()) newErrors.batch = "Please enter a Recipe / Batch Name.";
    if (!Number.isFinite(bomExpectedQty) || bomExpectedQty < 1) newErrors.yield = "Expected Finished Packets must be at least 1.";
    if (bomItems.length === 0) {
      newErrors.product = newErrors.product
        ? `${newErrors.product} Add at least one ingredient or packaging material.`
        : "Add at least one ingredient or packaging material.";
    }
    if (hasLineError) newErrors.lines = lineErrors;
    setBomErrors(newErrors);
    if (newErrors.product || newErrors.batch || newErrors.yield || hasLineError) return;

    try {
      const res = await apiFetch<{ bom: BOM }>("/boms", {
        method: "POST",
        body: JSON.stringify({
          product_id: bomProductId,
          batch_name: bomBatchName,
          expected_output_qty: bomExpectedQty,
          items: bomItems,
        }),
      });
      setShowBomModal(false);
      setMsg({ type: "ok", text: `Saved BOM ${res.bom.version} for ${res.bom.product_name}.` });
      await loadAll();
    } catch (err: any) {
      setMsg({ type: "err", text: err.message });
    }
  };

  const handleResolveAlert = async (alertId: number) => {
    try {
      await apiFetch(`/production/alerts/${alertId}/resolve`, { method: "POST" });
      await loadAll();
    } catch (err: any) {
      setMsg({ type: "err", text: err.message });
    }
  };

  const filteredItems = items.filter((i) => {
    
    if (invTypeFilter !== "ALL" && i.item_type !== invTypeFilter) return false;
    if (!invSearch) return true;
    const q = invSearch.toLowerCase();
    return i.name.toLowerCase().includes(q) || i.sku.toLowerCase().includes(q);
  });

  return (
    <div className="space-y-5">
      {/* Action Header & Sub-tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5 bg-white p-1.5 rounded-xl border border-slate-200">
          {[
            { id: "runs", label: `Production Runs (${runs.length})`, icon: Factory },
            { id: "purchases", label: `Procurement & POs (${purchaseOrders.length} / ${purchases.length})`, icon: ShoppingBasket },
            { id: "inventory", label: `Stock, Batches & Ledger`, icon: Boxes },
            { id: "boms", label: `BOM Recipes (${boms.filter((b) => b.is_active).length})`, icon: Layers },
          ].map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                onClick={() => setSubTab(t.id as any)}
                className={`px-3.5 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors ${
                  subTab === t.id ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-slate-100"
                }`}
              >
                <Icon className="w-3.5 h-3.5" /> {t.label}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={openNewPoModal}
            className="px-3.5 py-2.5 rounded-xl bg-white border border-slate-300 hover:bg-slate-50 text-slate-800 text-xs font-bold flex items-center gap-1.5"
          >
            <ClipboardList className="w-4 h-4 text-indigo-600" /> New Purchase Order
          </button>
          <button
            onClick={() => setShowPurchaseModal(true)}
            className="px-3.5 py-2.5 rounded-xl bg-white border border-slate-300 hover:bg-slate-50 text-slate-800 text-xs font-bold flex items-center gap-1.5"
          >
            <Plus className="w-4 h-4 text-orange-600" /> Direct Purchase
          </button>
          <button
            onClick={() => setShowStartModal(true)}
            className="px-4 py-2.5 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm"
          >
            <Factory className="w-4 h-4" /> Start Production Run
          </button>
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

      {/* Production Planning Alert from Pending Orders */}
      {suggestions.length > 0 && (
        <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 space-y-2">
          <div className="flex items-center gap-2 text-sm font-bold text-amber-950">
            <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0" />
            <span>Demand-Driven Production Plan Suggestions</span>
          </div>
          {suggestions.map((s) => (
            <div key={s.product_id} className="flex flex-wrap items-center justify-between gap-2 text-xs text-amber-950 pl-7">
              <span>• {s.message}</span>
              <button
                onClick={() => {
                  setRunProductId(s.product_id);
                  setBatchCount(s.recommended_batches || 1);
                  setShowStartModal(true);
                }}
                className="px-3 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-bold"
              >
                Schedule {s.recommended_batches} Batch(es)
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Open Floor Variance & Low Stock Alerts */}
      {openAlerts.length > 0 && subTab === "runs" && (
        <MotionCard className="p-4 border-rose-200 bg-rose-50/50">
          <p className="text-xs font-bold uppercase tracking-wider text-rose-800 mb-2">
            Open Variance &amp; Reorder Alerts ({openAlerts.length})
          </p>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
            {openAlerts.slice(0, 6).map((a) => (
              <div key={a.id} className="p-2.5 rounded-xl bg-white border border-rose-200 flex items-center justify-between gap-2 text-xs">
                <div>
                  <StatusBadge status={a.severity} />{" "}
                  <span className="font-semibold text-slate-900 ml-1">{a.metric_label}</span>
                </div>
                <button
                  onClick={() => handleResolveAlert(a.id)}
                  className="px-2 py-1 rounded-lg border border-rose-200 text-rose-700 hover:bg-rose-50 font-semibold shrink-0"
                >
                  Resolve
                </button>
              </div>
            ))}
          </div>
        </MotionCard>
      )}

      {/* SUBTAB: PRODUCTION RUNS */}
      {subTab === "runs" && (
        <div className="space-y-4">
          {runs.length === 0 ? (
            <MotionCard className="p-10 text-center text-slate-500">
              No production runs logged yet. Click <strong>Start Production Run</strong> to issue raw materials against a BOM.
            </MotionCard>
          ) : (
            runs.map((run) => (
              <MotionCard key={run.id} className="p-5">
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
                  <div>
                    <div className="flex flex-wrap items-center gap-2.5">
                      <span className="font-mono text-sm font-bold text-orange-700">{run.run_number}</span>
                      <h3 className="text-base font-bold text-slate-900">{run.product_name}</h3>
                      <StatusBadge status={run.status} />
                      {run.yield_flagged && (
                        <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-rose-50 text-rose-700 border border-rose-200">
                          Yield Variance {run.yield_variance_pct}% Flagged
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-500 mt-1 font-mono">
                      Batch Code: {run.batch_code} | Exp: {run.expiry_date || "—"} | Batches: {run.batch_count} | Expected:{" "}
                      {run.planned_output_qty} pkts | Actual: {run.actual_output_qty ?? "Pending"} pkts | Damaged Pouches:{" "}
                      {run.damaged_pouches_qty} | Cartons: {run.cartons_used_qty}
                    </p>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {run.status === "IN_PROGRESS" && (
                      <>
                        <button
                          onClick={() => handleCancelRun(run)}
                          className="px-3 py-2 rounded-xl border border-rose-200 text-rose-700 hover:bg-rose-50 text-xs font-bold flex items-center gap-1"
                        >
                          <XCircle className="w-3.5 h-3.5" /> Cancel Run
                        </button>
                        <button
                          onClick={() => {
                            setCompletingRun(run);
                            const ppc = run.packets_per_carton || 20;
                            setActualOutput(run.planned_output_qty);
                            setDamagedPouches(0);
                            setCartonsUsed(Math.floor(run.planned_output_qty / ppc));
                            setScrapWeightKg(0);
                          }}
                          className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5"
                        >
                          <CheckCircle2 className="w-4 h-4" /> Record Output &amp; Wastage
                        </button>
                      </>
                    )}
                    {run.status !== "CANCELLED" && (
                      <button
                        onClick={() => {
                          setOverheadRun(run);
                          setLabourAmt(0);
                          setGasPowerAmt(0);
                        }}
                        className="px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold flex items-center gap-1.5"
                      >
                        <IndianRupee className="w-3.5 h-3.5" /> Add Overheads
                      </button>
                    )}
                  </div>
                </div>

                {/* Consumption Variance Table */}
                <div className="mt-4 overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="text-left text-slate-500 uppercase border-b border-slate-100">
                        <th className="pb-2">Material / Pack</th>
                        <th className="pb-2">Role</th>
                        <th className="pb-2 text-right">Planned</th>
                        <th className="pb-2 text-right">Actual</th>
                        <th className="pb-2 text-right">Wastage</th>
                        <th className="pb-2 text-right">Variance %</th>
                        <th className="pb-2 text-right">Cost</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-50">
                      {run.consumptions.map((c) => (
                        <tr key={c.id} className={c.is_flagged ? "bg-rose-50/60" : ""}>
                          <td className="py-2 font-semibold text-slate-800">{c.item_name}</td>
                          <td className="py-2 text-slate-500">{c.role}</td>
                          <td className="py-2 text-right font-mono">{c.planned_qty} {c.unit}</td>
                          <td className="py-2 text-right font-mono font-semibold">{c.actual_qty} {c.unit}</td>
                          <td className="py-2 text-right font-mono text-rose-600">{c.wastage_qty}</td>
                          <td className="py-2 text-right font-mono">
                            <span className={c.is_flagged ? "text-rose-700 font-bold" : "text-slate-600"}>
                              {c.variance_pct > 0 ? `+${c.variance_pct}%` : `${c.variance_pct}%`}
                              {c.is_flagged ? " ⚠" : ""}
                            </span>
                          </td>
                          <td className="py-2 text-right font-mono">{formatINR(c.total_cost)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Costing Summary Footer */}
                <div className="mt-4 pt-3 border-t border-slate-100 grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs bg-slate-50 p-3 rounded-xl">
                  <div>
                    <span className="text-slate-500 block">Raw Materials</span>
                    <strong className="font-mono text-slate-900">{formatINR(run.raw_material_cost)}</strong>
                  </div>
                  <div>
                    <span className="text-slate-500 block">Packaging (+Scrap)</span>
                    <strong className="font-mono text-slate-900">{formatINR(run.packaging_cost)}</strong>
                  </div>
                  <div>
                    <span className="text-slate-500 block">Labour + Gas/Power</span>
                    <strong className="font-mono text-slate-900">{formatINR(run.overhead_cost)}</strong>
                  </div>
                  <div>
                    <span className="text-slate-500 block">Total Run Cost</span>
                    <strong className="font-mono text-slate-900">{formatINR(run.total_run_cost)}</strong>
                  </div>
                  <div>
                    <span className="text-slate-500 block">Cost / Packet (Margin)</span>
                    <strong className="font-mono text-orange-700 text-sm">
                      {run.cost_per_packet > 0 ? `${formatINR(run.cost_per_packet)} (${run.gross_margin_pct}%)` : "Pending output"}
                    </strong>
                  </div>
                </div>
              </MotionCard>
            ))
          )}
        </div>
      )}

      {/* SUBTAB: PROCUREMENT (POs, GRN & PURCHASES) */}
      {subTab === "purchases" && (
        <div className="space-y-5">
          <MotionCard className="p-5">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-base font-bold text-slate-900">Purchase Orders (PO) &amp; Goods Receipt (GRN)</h3>
              <button
                onClick={openNewPoModal}
                className="px-3 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-semibold flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" /> Create PO
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="text-left uppercase text-slate-500 border-b border-slate-200">
                    <th className="pb-2">PO #</th>
                    <th className="pb-2">Date</th>
                    <th className="pb-2">Supplier</th>
                    <th className="pb-2">Items (Ordered / Received)</th>
                    <th className="pb-2 text-right">Total</th>
                    <th className="pb-2 text-center">Status</th>
                    <th className="pb-2 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {purchaseOrders.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-6 text-center text-slate-400">
                        No Purchase Orders created yet. Click "Create PO" to order raw materials from suppliers.
                      </td>
                    </tr>
                  ) : (
                    purchaseOrders.map((po) => (
                      <tr key={po.id}>
                        <td className="py-2.5 font-mono font-bold text-indigo-700">{po.po_number}</td>
                        <td className="py-2.5">{po.po_date}</td>
                        <td className="py-2.5 font-semibold">{po.supplier_name}</td>
                        <td className="py-2.5">
                          {po.items.map((i) => `${i.item_name}: ${i.received_qty}/${i.ordered_qty} ${i.unit}`).join(", ")}
                        </td>
                        <td className="py-2.5 text-right font-mono font-bold">{formatINR(po.total_amount)}</td>
                        <td className="py-2.5 text-center"><StatusBadge status={po.status} /></td>
                        <td className="py-2.5 text-right space-x-1">
                          {(po.status === "ORDERED" || po.status === "PARTIAL") && (
                            <button
                              onClick={() => openReceiveModal(po)}
                              className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white font-semibold hover:bg-emerald-700"
                            >
                              Receive GRN
                            </button>
                          )}
                          {po.status === "ORDERED" && (
                            <button
                              onClick={() => handleCancelPo(po)}
                              className="px-2 py-1 rounded-lg border border-rose-200 text-rose-700 hover:bg-rose-50 font-semibold"
                            >
                              Cancel
                            </button>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </MotionCard>

          <MotionCard className="p-5">
            <h3 className="text-base font-bold text-slate-900 mb-3">Purchase Invoices &amp; Goods Receipts</h3>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-xs uppercase text-slate-500 border-b border-slate-200">
                    <th className="pb-2">Purchase #</th>
                    <th className="pb-2">Date</th>
                    <th className="pb-2">Supplier</th>
                    <th className="pb-2">Items</th>
                    <th className="pb-2 text-right">Total</th>
                    <th className="pb-2 text-center">Payment</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {purchases.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-slate-400">
                        No purchases recorded yet.
                      </td>
                    </tr>
                  ) : (
                    purchases.map((p) => (
                      <tr key={p.id}>
                        <td className="py-2.5 font-mono font-semibold text-orange-700">
                          {p.purchase_number}
                          {p.po_number && <span className="block text-[10px] text-indigo-600">PO: {p.po_number}</span>}
                        </td>
                        <td className="py-2.5 text-slate-600">{p.purchase_date}</td>
                        <td className="py-2.5 font-medium text-slate-900">{p.supplier_name}</td>
                        <td className="py-2.5 text-xs text-slate-600">
                          {p.items.map((i) => `${i.qty} ${i.unit} ${i.item_name} @ ${formatINR(i.rate)}`).join(", ")}
                        </td>
                        <td className="py-2.5 text-right font-mono font-bold">{formatINR(p.total_amount)}</td>
                        <td className="py-2.5 text-center"><StatusBadge status={p.payment_status || "UNPAID"} /></td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </MotionCard>
        </div>
      )}

      {/* SUBTAB: INVENTORY, BATCHES & LEDGER */}
      {subTab === "inventory" && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-end justify-between gap-3 bg-white p-3.5 rounded-xl border border-slate-200">
            <div className="flex flex-wrap items-end gap-2.5">
              <div>
                <label htmlFor="inv-search-input" className="block text-[11px] font-bold text-slate-600 mb-1">
                  Search SKU or Item Name
                </label>
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    id="inv-search-input"
                    placeholder="Search SKU or item..."
                    value={invSearch}
                    onChange={(e) => setInvSearch(e.target.value)}
                    className="pl-8 pr-3 py-1.5 rounded-lg border border-slate-200 text-xs"
                  />
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-1.5 pb-0.5">
                <span className="text-[11px] font-bold text-slate-500 mr-1">Category:</span>
                {["ALL", "RAW_MATERIAL", "PACKAGING", "FINISHED_GOOD"].map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setInvTypeFilter(cat)}
                    className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold ${
                      invTypeFilter === cat ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                    }`}
                  >
                    {cat.replace("_", " ")}
                  </button>
                ))}
              </div>
            </div>
            <button
              onClick={() => setShowNewItemModal(true)}
              className="px-3 py-2 rounded-lg bg-orange-600 hover:bg-orange-700 text-white text-xs font-semibold flex items-center gap-1"
            >
              <PackagePlus className="w-3.5 h-3.5" /> Add Raw / Packaging Item
            </button>
          </div>

          <MotionCard className="p-5">
            <h3 className="text-base font-bold text-slate-900 mb-3">Current Inventory &amp; FIFO Reservations</h3>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-xs uppercase text-slate-500 border-b border-slate-200">
                    <th className="pb-2">SKU</th>
                    <th className="pb-2">Item</th>
                    <th className="pb-2">Category</th>
                    <th className="pb-2 text-right">Physical</th>
                    <th className="pb-2 text-right">Reserved / Free</th>
                    <th className="pb-2 text-right">W.Avg Rate</th>
                    <th className="pb-2 text-right">Value</th>
                    <th className="pb-2 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredItems.map((i) => (
                    <tr key={i.id} className={i.is_low_stock ? "bg-rose-50/40" : ""}>
                      <td className="py-2 font-mono text-xs text-slate-500">{i.sku}</td>
                      <td className="py-2 font-semibold text-slate-900">
                        {i.name}
                        {i.is_low_stock && (
                          <span className="ml-2 text-[10px] px-1.5 py-0.5 rounded bg-rose-100 text-rose-700 font-bold">
                            Low ≤ {i.reorder_level}
                          </span>
                        )}
                      </td>
                      <td className="py-2 text-xs text-slate-500">{i.item_type}</td>
                      <td className="py-2 text-right font-mono font-bold">
                        {i.current_qty} {i.base_unit}
                      </td>
                      <td className="py-2 text-right font-mono text-xs">
                        {i.item_type === "FINISHED_GOOD" ? (
                          <span>
                            <span className="text-amber-700">{i.reserved_qty ?? 0} res</span> /{" "}
                            <span className="text-emerald-700 font-bold">{i.free_available_qty ?? i.current_qty} free</span>
                          </span>
                        ) : (
                          <span className="text-slate-400">Reorder: {i.reorder_level}</span>
                        )}
                      </td>
                      <td className="py-2 text-right font-mono">{formatINR(i.weighted_avg_rate)}</td>
                      <td className="py-2 text-right font-mono">{formatINR(i.stock_value)}</td>
                      <td className="py-2 text-right">
  <div className="flex justify-end gap-1">
    <button
      onClick={() => {
        setAdjustItem(i);
        setAdjDelta(0);
        setAdjType("ADJUSTMENT");
        setAdjReason("");
      }}
      className="px-2.5 py-1 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1"
    >
      <SlidersHorizontal className="w-3 h-3" /> Adjust
    </button>

    {(i.item_type === "RAW_MATERIAL" || i.item_type === "PACKAGING") && (
      <>
        <button
          onClick={() => openEditItem(i)}
          className="px-2.5 py-1 rounded-lg border border-blue-200 text-blue-700 hover:bg-blue-50 text-xs font-semibold inline-flex items-center gap-1"
        >
          <Pencil className="w-3 h-3" /> Edit
        </button>

        <button
          onClick={() => handleDeactivateInventoryItem(i)}
          className="px-2.5 py-1 rounded-lg border border-rose-200 text-rose-700 hover:bg-rose-50 text-xs font-semibold inline-flex items-center gap-1"
        >
          <Trash2 className="w-3 h-3" /> Delete
        </button>
      </>
    )}
  </div>
</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </MotionCard>

          {/* Batch & Expiry Tracking */}
          <MotionCard className="p-5">
            <h3 className="text-base font-bold text-slate-900 mb-3 flex items-center gap-2">
              <Clock className="w-4 h-4 text-orange-600" /> Active Batches &amp; Expiry Tracking (FEFO Order)
            </h3>
            <div className="overflow-x-auto max-h-72">
              <table className="w-full text-xs">
                <thead>
                  <tr className="text-left uppercase text-slate-500 border-b border-slate-200">
                    <th className="pb-2">Batch #</th>
                    <th className="pb-2">Item</th>
                    <th className="pb-2 text-right">Remaining</th>
                    <th className="pb-2">Mfg Date</th>
                    <th className="pb-2">Expiry Date</th>
                    <th className="pb-2 text-center">Shelf Life</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {batches.map((b) => (
                    <tr key={b.id} className={b.is_expired ? "bg-rose-50" : b.is_expiring_soon ? "bg-amber-50/70" : ""}>
                      <td className="py-2 font-mono font-semibold text-slate-900">{b.batch_number}</td>
                      <td className="py-2 font-medium">{b.item_name}</td>
                      <td className="py-2 text-right font-mono font-bold">
                        {b.remaining_qty} / {b.initial_qty} {b.base_unit}
                      </td>
                      <td className="py-2 font-mono text-slate-500">{b.mfg_date || "—"}</td>
                      <td className="py-2 font-mono">{b.expiry_date || "No Expiry"}</td>
                      <td className="py-2 text-center">
                        {b.is_expired ? (
                          <span className="px-2 py-0.5 rounded-full bg-rose-100 text-rose-700 font-bold">EXPIRED</span>
                        ) : b.is_expiring_soon ? (
                          <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 font-bold">{b.days_to_expiry}d left</span>
                        ) : b.days_to_expiry != null ? (
                          <span className="text-emerald-700 font-mono">{b.days_to_expiry}d</span>
                        ) : (
                          <span className="text-slate-400">N/A</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </MotionCard>

          <MotionCard className="p-5">
            <h3 className="text-base font-bold text-slate-900 mb-3">Recent Stock Ledger Movements (Audit-Traceable)</h3>
            <div className="overflow-x-auto max-h-96">
              <table className="w-full text-xs">
                <thead>
                  <tr className="text-left uppercase text-slate-500 border-b border-slate-200">
                    <th className="pb-2">Item</th>
                    <th className="pb-2">Movement</th>
                    <th className="pb-2 text-right">Delta</th>
                    <th className="pb-2 text-right">Balance After</th>
                    <th className="pb-2">Source Ref</th>
                    <th className="pb-2">Notes</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {ledger.map((l) => (
                    <tr key={l.id}>
                      <td className="py-2 font-semibold text-slate-800">{l.item_name}</td>
                      <td className="py-2 font-mono text-slate-600">{l.movement_type}</td>
                      <td
                        className={`py-2 text-right font-mono font-bold ${
                          l.delta_qty >= 0 ? "text-emerald-700" : "text-rose-600"
                        }`}
                      >
                        {l.delta_qty >= 0 ? `+${l.delta_qty}` : l.delta_qty} {l.base_unit}
                      </td>
                      <td className="py-2 text-right font-mono">
                        {l.balance_after} {l.base_unit}
                      </td>
                      <td className="py-2 font-mono text-orange-700">{l.source_ref}</td>
                      <td className="py-2 text-slate-500">{l.notes}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </MotionCard>
        </div>
      )}

      {/* SUBTAB: BOMS */}
      {subTab === "boms" && (
        <div className="space-y-4">
          <div className="flex justify-end">
            <button
              onClick={() => openBomEditor()}
              className="px-4 py-2 rounded-xl bg-orange-600 text-white text-xs font-bold flex items-center gap-1.5"
            >
              <Plus className="w-4 h-4" /> Create / Update BOM Recipe
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {boms.filter((b) => b.is_active).map((b) => {
              const versionCount = boms.filter((x) => x.product_id === b.product_id).length;
              const ingredients = b.items.filter((bi) => bi.role !== "PACKAGING");
              const packaging = b.items.filter((bi) => bi.role === "PACKAGING");
              return (
                <MotionCard key={b.id} className="p-5">
                  <div className="flex items-start justify-between gap-2 mb-2">
                    <div>
                      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Product Name</span>
                      <h3 className="font-bold text-slate-900 text-base">{b.product_name}</h3>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="text-xs font-mono px-2.5 py-1 rounded-lg bg-orange-50 text-orange-700 border border-orange-200 font-semibold">
                        1 Batch = {b.expected_output_qty} {b.expected_unit}s
                      </span>
                      <button
                        onClick={() => openBomEditor(b.product_id)}
                        className="px-2.5 py-1 rounded-lg border border-indigo-200 bg-indigo-50 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
                      >
                        Edit / New Version
                      </button>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600 mb-3 pb-3 border-b border-slate-100">
                    <span>
                      Recipe / Batch: <strong className="text-slate-800">{b.batch_name}</strong>
                    </span>
                    <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 font-mono text-[11px] font-semibold">
                      {b.version} ({versionCount} {versionCount === 1 ? "version" : "versions"})
                    </span>
                    <span className="ml-auto font-mono">
                      Std Cost: <strong className="text-slate-900">{formatINR(b.standard_batch_cost)}</strong>{" "}
                      <span className="text-orange-700 font-bold">({formatINR(b.standard_cost_per_packet)}/pkt)</span>
                    </span>
                  </div>

                  <div className="space-y-3 text-xs">
                    {ingredients.length > 0 && (
                      <div className="rounded-xl border border-emerald-200/80 bg-emerald-50/30 p-3">
                        <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-800 mb-1.5">
                          Ingredients (Raw Materials)
                        </p>
                        <div className="divide-y divide-emerald-100">
                          {ingredients.map((bi) => (
                            <div key={bi.id} className="py-1.5 flex items-center justify-between gap-2">
                              <span className="font-medium text-slate-800 flex items-center gap-1.5">
                                <span className="inline-block w-1.5 h-1.5 rounded-full bg-emerald-500" />
                                {bi.item_name}
                              </span>
                              <span className="font-mono font-semibold text-slate-900">
                                {bi.qty_per_batch} {bi.unit} <span className="text-slate-500">({formatINR(bi.line_standard_cost)})</span>
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {packaging.length > 0 && (
                      <div className="rounded-xl border border-indigo-200/80 bg-indigo-50/30 p-3">
                        <p className="text-[11px] font-bold uppercase tracking-wider text-indigo-800 mb-1.5">
                          Packaging Materials
                        </p>
                        <div className="divide-y divide-indigo-100">
                          {packaging.map((bi) => (
                            <div key={bi.id} className="py-1.5 flex items-center justify-between gap-2">
                              <span className="font-medium text-slate-800 flex items-center gap-1.5">
                                <span className="inline-block w-1.5 h-1.5 rounded-full bg-indigo-500" />
                                {bi.item_name}
                              </span>
                              <span className="font-mono font-semibold text-slate-900">
                                {bi.qty_per_batch} {bi.unit} <span className="text-slate-500">({formatINR(bi.line_standard_cost)})</span>
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                </MotionCard>
              );
            })}
          </div>
        </div>
      )}

      {/* MODAL: START PRODUCTION RUN */}
      <Modal
        open={showStartModal}
        onClose={() => setShowStartModal(false)}
        title="Start Production Run (Issue Raw Materials)"
        subtitle="Quantities pre-filled from active BOM. Variances > tolerance are automatically flagged."
      >
        <form onSubmit={handleStartRun} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-bold text-slate-600 mb-1">Finished Product</label>
              <select
                value={runProductId}
                onChange={(e) => setRunProductId(Number(e.target.value))}
                className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm"
              >
                {products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">Batch Count</label>
              <input
                type="number"
                step="0.5"
                min="0.5"
                value={batchCount}
                onChange={(e) => setBatchCount(Number(e.target.value))}
                className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm font-mono"
              />
            </div>
          </div>

          <div className="space-y-2">
            <p className="text-xs font-bold uppercase text-slate-500">Raw Materials Issued</p>
            {rawIssues.length === 0 ? (
              <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-800">
                No active BOM found for this product. Please create a BOM in the BOM Recipes tab first.
              </div>
            ) : (
              rawIssues.map((r, idx) => {
                const varPct = r.planned > 0 ? ((r.actual_qty - r.planned) / r.planned) * 100 : 0;
                const flagged = Math.abs(varPct) > 3;
                const insufficient = r.actual_qty > r.stock_avail;
                return (
                  <div
                    key={r.item_id}
                    className={`grid grid-cols-12 gap-2 items-center p-2.5 rounded-xl border ${
                      insufficient
                        ? "bg-rose-100 border-rose-300"
                        : flagged
                        ? "bg-rose-50 border-rose-200"
                        : "bg-slate-50 border-slate-200"
                    }`}
                  >
                    <div className="col-span-12 md:col-span-4">
                      <p className="text-sm font-semibold text-slate-900">{r.name}</p>
                      <p className="text-[11px] font-mono text-slate-500">
                        BOM: {r.planned} {r.unit} | In Stock: {r.stock_avail}
                      </p>
                    </div>
                    <div className="col-span-6 md:col-span-3">
                      <label className="block text-[10px] font-semibold text-slate-500 mb-1">Total consumed ({r.unit})</label>
                      <input
                        type="number"
                        step="0.01"
                        min="0.01"
                        value={r.actual_qty}
                        onChange={(e) => {
                          const next = [...rawIssues];
                          next[idx].actual_qty = Number(e.target.value);
                          setRawIssues(next);
                        }}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-sm font-mono"
                      />
                    </div>
                    <div className="col-span-6 md:col-span-3">
                      <label className="block text-[10px] font-semibold text-slate-500 mb-1">Wasted ({r.unit})</label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        max={r.actual_qty}
                        value={r.wastage_qty}
                        onChange={(e) => {
                          const next = [...rawIssues];
                          next[idx].wastage_qty = Number(e.target.value);
                          setRawIssues(next);
                        }}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-sm font-mono"
                      />
                    </div>
                    <div className="col-span-12 md:col-span-2 md:text-right font-mono text-xs">
                      <span className={flagged ? "text-rose-700 font-bold" : "text-slate-600"}>
                        {varPct >= 0 ? `+${varPct.toFixed(1)}%` : `${varPct.toFixed(1)}%`}
                      </span>
                      {insufficient && <span className="block text-[10px] text-rose-700 font-bold">Low Stock!</span>}
                    </div>
                  </div>
                );
              })
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">Batch Expiry Date (optional)</label>
              <input
                type="date"
                value={runExpiryDate}
                onChange={(e) => setRunExpiryDate(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">Shift / Operator Notes</label>
              <input
                type="text"
                placeholder="Shift notes (optional)"
                value={runNotes}
                onChange={(e) => setRunNotes(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setShowStartModal(false)}
              className="px-4 py-2 rounded-xl border border-slate-200 text-sm font-semibold text-slate-600"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={rawIssues.length === 0}
              className="px-5 py-2 rounded-xl bg-orange-600 hover:bg-orange-700 disabled:opacity-50 text-white text-sm font-bold"
            >
              Issue Raw Stock &amp; Start Run
            </button>
          </div>
        </form>
      </Modal>

      {/* MODAL: COMPLETE RUN */}
      <Modal
        open={Boolean(completingRun)}
        onClose={() => setCompletingRun(null)}
        title={`Complete ${completingRun?.run_number || ""}`}
        subtitle={`Expected output: ${completingRun?.planned_output_qty || 0} packets`}
      >
        <form onSubmit={handleCompleteRun} className="space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">Actual Good Pkts</label>
              <input
                type="number"
                required
                min="1"
                value={actualOutput}
                onChange={(e) => setActualOutput(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">Damaged Pouches</label>
              <input
                type="number"
                min="0"
                value={damagedPouches}
                onChange={(e) => setDamagedPouches(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">Cartons Used</label>
              <input
                type="number"
                min="0"
                value={cartonsUsed}
                onChange={(e) => setCartonsUsed(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">Scrap (kg)</label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={scrapWeightKg}
                onChange={(e) => setScrapWeightKg(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm font-mono"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setCompletingRun(null)} className="px-4 py-2 rounded-xl border text-sm">
              Cancel
            </button>
            <button type="submit" className="px-5 py-2 rounded-xl bg-emerald-600 text-white text-sm font-bold">
              Complete &amp; Update Finished Goods
            </button>
          </div>
        </form>
      </Modal>

      {/* MODAL: ADD OVERHEADS */}
      <Modal
        open={Boolean(overheadRun)}
        onClose={() => setOverheadRun(null)}
        title={`Add Overheads — ${overheadRun?.run_number || ""}`}
        subtitle="100% of entered labour & gas/power overheads are allocated to this production run."
      >
        <form onSubmit={handleAddOverheads} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">Labour Cost (₹)</label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={labourAmt}
                onChange={(e) => setLabourAmt(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">Gas &amp; Power Cost (₹)</label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={gasPowerAmt}
                onChange={(e) => setGasPowerAmt(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm font-mono"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setOverheadRun(null)} className="px-4 py-2 rounded-xl border text-sm">
              Cancel
            </button>
            <button type="submit" className="px-5 py-2 rounded-xl bg-slate-900 text-white text-sm font-bold">
              Save Overheads &amp; Recalculate Cost/Packet
            </button>
          </div>
        </form>
      </Modal>

      {/* MODAL: RECORD DIRECT PURCHASE */}
      <Modal
        open={showPurchaseModal}
        onClose={() => setShowPurchaseModal(false)}
        title="Record Direct Purchase"
        subtitle="Updates stock ledger, batch expiry tracking, weighted average cost, and supplier payables."
      >
        <form onSubmit={handleRecordPurchase} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">Supplier</label>
              <select
                value={purSupplierId}
                onChange={(e) => setPurSupplierId(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
              >
                {suppliers.map((s) => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">Supplier Invoice No</label>
              <input
                type="text"
                placeholder="Supplier Inv #"
                value={purInvNo}
                onChange={(e) => setPurInvNo(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm font-mono"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-xs font-bold text-slate-600 mb-1">Material / Item</label>
              <select
                value={purItemId}
                onChange={(e) => {
                  const id = Number(e.target.value);
                  setPurItemId(id);
                  const it = items.find((x) => x.id === id);
                  if (it) {
                    setPurUnit(it.base_unit);
                    setPurGstRate(it.gst_rate);
                  }
                }}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
              >
                {items
                  .filter((i) => i.item_type !== "FINISHED_GOOD")
                  .map((i) => (
                    <option key={i.id} value={i.id}>
                      {i.name} ({i.base_unit})
                    </option>
                  ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">Qty ({purUnit})</label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                required
                value={purQty}
                onChange={(e) => setPurQty(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">Rate (₹/{purUnit})</label>
              <input
                type="number"
                step="0.01"
                min="0"
                required
                value={purRate}
                onChange={(e) => setPurRate(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm font-mono"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">GST Rate (%)</label>
              <input
                type="number"
                step="0.5"
                min="0"
                value={purGstRate}
                onChange={(e) => setPurGstRate(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">Batch Number (optional)</label>
              <input
                type="text"
                placeholder="Auto if empty"
                value={purBatchNo}
                onChange={(e) => setPurBatchNo(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">Expiry Date (optional)</label>
              <input
                type="date"
                value={purExpiry}
                onChange={(e) => setPurExpiry(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setShowPurchaseModal(false)} className="px-4 py-2 rounded-xl border text-sm">
              Cancel
            </button>
            <button type="submit" className="px-5 py-2 rounded-xl bg-orange-600 text-white text-sm font-bold">
              Save Purchase ({formatINR(purQty * purRate * (1 + purGstRate / 100))})
            </button>
          </div>
        </form>
      </Modal>

      {/* MODAL: CREATE PURCHASE ORDER */}
      <Modal
        open={showPoModal}
        onClose={() => setShowPoModal(false)}
        title="Create Purchase Order (PO)"
        subtitle="Select supplier, expected delivery date, and materials to issue a purchase order."
        maxWidth="max-w-5xl"
      >
        {(() => {
          const activeSuppliers = suppliers.filter((s) => s.is_active !== false);
          const selectedSupplier = suppliers.find((s) => s.id === poSupplierId);
          const rawMaterials = items.filter((i) => i.item_type === "RAW_MATERIAL");
          const packagingMaterials = items.filter((i) => i.item_type === "PACKAGING");
          const poTaxableSubtotal = poLines.reduce((acc, pl) => acc + (Number(pl.qty) || 0) * (Number(pl.rate) || 0), 0);
          const poEstimatedGst = poLines.reduce(
            (acc, pl) => acc + (Number(pl.qty) || 0) * (Number(pl.rate) || 0) * ((Number(pl.gst_rate) || 0) / 100),
            0
          );
          const poGrandTotal = poTaxableSubtotal + poEstimatedGst;

          return (
            <form onSubmit={handleCreatePo} className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 bg-slate-50 px-3.5 py-2 rounded-xl border border-slate-200">
                <span>
                  Fields marked with <span className="text-rose-600 font-bold">*</span> are required.
                </span>
                <span>All line amounts recalculate automatically in INR (₹).</span>
              </div>

              {/* Supplier & Expected Delivery Date */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="po-supplier-select" className="block text-xs font-bold text-slate-700 mb-1.5">
                    Supplier <span className="text-rose-600">* Required</span>
                  </label>
                  <select
                    id="po-supplier-select"
                    value={poSupplierId || ""}
                    onChange={(e) => {
                      setPoSupplierId(Number(e.target.value));
                      if (poErrors.supplier) setPoErrors((prev) => ({ ...prev, supplier: undefined }));
                    }}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm bg-white focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 outline-none"
                  >
                    <option value="" disabled>
                      — Select a supplier —
                    </option>
                    {activeSuppliers.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                        {s.city ? ` — ${s.city}` : ""} ({s.state_name})
                      </option>
                    ))}
                  </select>
                  {selectedSupplier && (
                    <p className="mt-1.5 text-[11px] text-slate-500 font-mono">
                      State: {selectedSupplier.state_name} ({selectedSupplier.state_code}) | GSTIN:{" "}
                      {selectedSupplier.gstin || "Unregistered"}
                    </p>
                  )}
                  {poErrors.supplier && <p className="mt-1 text-xs font-medium text-rose-600">{poErrors.supplier}</p>}
                </div>

                <div>
                  <label htmlFor="po-expected-date" className="block text-xs font-bold text-slate-700 mb-1.5">
                    Expected Delivery Date <span className="text-slate-400 font-normal">(Optional)</span>
                  </label>
                  <input
                    id="po-expected-date"
                    type="date"
                    value={poExpectedDate}
                    onChange={(e) => {
                      setPoExpectedDate(e.target.value);
                      if (poErrors.expectedDate) setPoErrors((prev) => ({ ...prev, expectedDate: undefined }));
                    }}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm bg-white focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 outline-none"
                  />
                  <p className="mt-1.5 text-[11px] text-slate-400">Target date for supplier delivery at factory gate.</p>
                  {poErrors.expectedDate && <p className="mt-1 text-xs font-medium text-rose-600">{poErrors.expectedDate}</p>}
                </div>
              </div>

              {/* Order Lines */}
              <div className="space-y-3">
                <div className="flex flex-wrap justify-between items-center gap-2">
                  <div>
                    <span className="text-xs font-bold uppercase tracking-wider text-slate-600">Purchase Order Items</span>
                    <span className="ml-2 text-xs text-slate-400">({poLines.length} item{poLines.length === 1 ? "" : "s"})</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const usedIds = new Set(poLines.map((l) => l.item_id));
                      const pool = items.filter((i) => i.item_type !== "FINISHED_GOOD");
                      const rm = pool.find((i) => !usedIds.has(i.id)) || pool[0];
                      if (rm) {
                        setPoLines([
                          ...poLines,
                          {
                            item_id: rm.id,
                            qty: 10,
                            unit: rm.base_unit,
                            rate: rm.last_purchase_rate || rm.weighted_avg_rate || 0,
                            gst_rate: rm.gst_rate,
                          },
                        ]);
                      }
                    }}
                    disabled={items.every((i) => i.item_type === "FINISHED_GOOD")}
                    className="px-3 py-1.5 rounded-lg bg-indigo-50 border border-indigo-200 text-xs font-bold text-indigo-700 inline-flex items-center gap-1.5 hover:bg-indigo-100 disabled:opacity-50 transition-colors"
                  >
                    <Plus className="w-3.5 h-3.5" /> Add Item
                  </button>
                </div>

                {poLines.length === 0 && (
                  <div className="px-4 py-5 rounded-xl bg-slate-50 border border-dashed border-slate-300 text-center">
                    <p className="text-xs text-slate-500">No items added yet. Click &ldquo;Add Item&rdquo; to add purchase order lines.</p>
                  </div>
                )}

                {poLines.map((pl, idx) => {
                  const it = items.find((x) => x.id === pl.item_id);
                  const unitLabel = pl.unit || it?.base_unit || "unit";
                  const lineTotal = (Number(pl.qty) || 0) * (Number(pl.rate) || 0);
                  const lineErr = poErrors.lines?.[idx] || {};

                  return (
                    <div
                      key={idx}
                      className="grid grid-cols-1 md:grid-cols-12 gap-3 items-start p-3.5 rounded-xl bg-slate-50/70 border border-slate-200"
                    >
                      <div className="md:col-span-4">
                        <label htmlFor={`po-item-${idx}`} className="block text-xs font-bold text-slate-700 mb-1.5">
                          Material / Item <span className="text-rose-600">*</span>
                        </label>
                        <select
                          id={`po-item-${idx}`}
                          value={String(pl.item_id || "")}
                          onChange={(e) => {
                            const id = Number(e.target.value);
                            const copy = [...poLines];
                            copy[idx].item_id = id;
                            const found = items.find((x) => x.id === id);
                            if (found) {
                              copy[idx].unit = found.base_unit;
                              copy[idx].rate = found.last_purchase_rate || found.weighted_avg_rate || 0;
                              copy[idx].gst_rate = found.gst_rate;
                            }
                            setPoLines(copy);
                            if (poErrors.lines?.[idx]?.item) {
                              setPoErrors((prev) => ({
                                ...prev,
                                lines: prev.lines?.map((le, i) => (i === idx ? { ...le, item: undefined } : le)),
                              }));
                            }
                          }}
                          className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs bg-white focus:border-indigo-500 outline-none"
                        >
                          <option value="" disabled>
                            — Select material / item —
                          </option>
                          {rawMaterials.length > 0 && (
                            <optgroup label="Raw Materials">
                              {rawMaterials.map((i) => (
                                <option key={i.id} value={i.id}>
                                  {i.name} ({i.base_unit})
                                </option>
                              ))}
                            </optgroup>
                          )}
                          {packagingMaterials.length > 0 && (
                            <optgroup label="Packaging Materials">
                              {packagingMaterials.map((i) => (
                                <option key={i.id} value={i.id}>
                                  {i.name} ({i.base_unit})
                                </option>
                              ))}
                            </optgroup>
                          )}
                        </select>
                        {it && (
                          <p className="mt-1.5 text-[11px] text-slate-500">
                            Unit: <strong className="text-slate-700">{it.base_unit}</strong> • Stock:{" "}
                            <span className="font-mono">
                              {it.current_qty} {it.base_unit}
                            </span>{" "}
                            • GST: {it.gst_rate}%
                          </p>
                        )}
                        {lineErr.item && <p className="mt-1 text-xs font-medium text-rose-600">{lineErr.item}</p>}
                      </div>

                      <div className="md:col-span-3">
                        <label htmlFor={`po-qty-${idx}`} className="block text-xs font-bold text-slate-700 mb-1.5">
                          Order Quantity ({unitLabel}) <span className="text-rose-600">*</span>
                        </label>
                        <div className="flex items-stretch">
                          <input
                            id={`po-qty-${idx}`}
                            type="number"
                            min="0.01"
                            step="0.01"
                            value={pl.qty}
                            onChange={(e) => {
                              const copy = [...poLines];
                              copy[idx].qty = Number(e.target.value);
                              setPoLines(copy);
                              if (poErrors.lines?.[idx]?.qty) {
                                setPoErrors((prev) => ({
                                  ...prev,
                                  lines: prev.lines?.map((le, i) => (i === idx ? { ...le, qty: undefined } : le)),
                                }));
                              }
                            }}
                            className="w-full px-3 py-2 rounded-l-lg border border-r-0 border-slate-300 text-xs font-mono bg-white focus:border-indigo-500 outline-none"
                          />
                          <span className="inline-flex items-center px-2.5 rounded-r-lg border border-slate-300 bg-slate-100 text-[11px] font-mono font-semibold text-slate-700">
                            {unitLabel}
                          </span>
                        </div>
                        {lineErr.qty && <p className="mt-1 text-xs font-medium text-rose-600">{lineErr.qty}</p>}
                      </div>

                      <div className="md:col-span-2">
                        <label htmlFor={`po-rate-${idx}`} className="block text-xs font-bold text-slate-700 mb-1.5">
                          Purchase Price per Unit (₹) <span className="text-rose-600">*</span>
                        </label>
                        <input
                          id={`po-rate-${idx}`}
                          type="number"
                          min="0"
                          step="0.01"
                          value={pl.rate}
                          onChange={(e) => {
                            const copy = [...poLines];
                            copy[idx].rate = Number(e.target.value);
                            setPoLines(copy);
                            if (poErrors.lines?.[idx]?.rate) {
                              setPoErrors((prev) => ({
                                ...prev,
                                lines: prev.lines?.map((le, i) => (i === idx ? { ...le, rate: undefined } : le)),
                              }));
                            }
                          }}
                          className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs font-mono bg-white focus:border-indigo-500 outline-none"
                        />
                        <p className="mt-1 text-[10px] text-slate-400">per {unitLabel}</p>
                        {lineErr.rate && <p className="mt-1 text-xs font-medium text-rose-600">{lineErr.rate}</p>}
                      </div>

                      <div className="md:col-span-2">
                        <span className="block text-xs font-bold text-slate-700 mb-1.5">Total Purchase Amount (₹)</span>
                        <div className="px-3 py-2 rounded-lg bg-white border border-slate-200 text-right font-mono text-xs font-bold text-slate-900">
                          {formatINR(lineTotal)}
                        </div>
                        <p className="mt-1 text-[10px] text-slate-400 text-right">Excl. {pl.gst_rate}% GST</p>
                      </div>

                      <div className="md:col-span-1 flex md:flex-col items-center md:items-end justify-between md:justify-start">
                        <span className="text-xs font-bold text-slate-500 mb-1.5 md:block hidden">Action</span>
                        <button
                          type="button"
                          onClick={() => setPoLines(poLines.filter((_, i) => i !== idx))}
                          aria-label={`Remove item ${idx + 1}`}
                          title="Remove item"
                          className="px-2.5 py-2 rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50 text-xs font-semibold inline-flex items-center gap-1 transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span className="md:hidden">Remove</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* PO Summary */}
              {poLines.length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3.5 rounded-xl bg-indigo-50/60 border border-indigo-200 text-xs">
                  <div>
                    <span className="text-slate-500 block">Taxable Subtotal</span>
                    <strong className="font-mono text-sm text-slate-900">{formatINR(poTaxableSubtotal)}</strong>
                  </div>
                  <div>
                    <span className="text-slate-500 block">Estimated GST</span>
                    <strong className="font-mono text-sm text-slate-900">{formatINR(poEstimatedGst)}</strong>
                  </div>
                  <div className="sm:text-right">
                    <span className="text-indigo-700 font-semibold block">Total Purchase Amount (₹) (Incl. GST)</span>
                    <strong className="font-mono text-base font-extrabold text-indigo-950">{formatINR(poGrandTotal)}</strong>
                  </div>
                </div>
              )}

              {/* PO Notes */}
              <div>
                <label htmlFor="po-notes-input" className="block text-xs font-bold text-slate-700 mb-1.5">
                  PO Notes <span className="text-slate-400 font-normal">(Optional)</span>
                </label>
                <input
                  id="po-notes-input"
                  placeholder="Add delivery instructions or remarks for this purchase order"
                  value={poNotes}
                  onChange={(e) => setPoNotes(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-xs bg-white focus:border-indigo-500 outline-none"
                />
              </div>

              {/* Actions */}
              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowPoModal(false)}
                  className="px-4 py-2.5 rounded-xl border border-slate-300 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2.5 rounded-xl bg-indigo-600 text-white text-sm font-bold hover:bg-indigo-700 transition-colors shadow-sm"
                >
                  Issue Purchase Order
                </button>
              </div>
            </form>
          );
        })()}
      </Modal>

      {/* MODAL: RECEIVE PO / GRN */}
      <Modal
        open={Boolean(receivingPo)}
        onClose={() => setReceivingPo(null)}
        title={`Goods Receipt Note (GRN) — ${receivingPo?.po_number || ""}`}
        subtitle={`Supplier: ${receivingPo?.supplier_name || ""} | Updates stock ledger, batch tracking & purchase payables`}
        maxWidth="max-w-4xl"
      >
        {receivingPo && (() => {
          const todayIso = new Date().toISOString().slice(0, 10);
          const receivingLineCount = grnLines.filter((l) => (Number(l.qty) || 0) > 0).length;
          const grnTaxable = grnLines.reduce((acc, l) => acc + (Number(l.qty) || 0) * (Number(l.rate) || 0), 0);
          const grnEstimatedTax = grnLines.reduce(
            (acc, l) => acc + (Number(l.qty) || 0) * (Number(l.rate) || 0) * ((Number(l.gst_rate) || 0) / 100),
            0
          );
          const grnTotalPayable = grnTaxable + grnEstimatedTax;
          const hasPastExpiry = grnLines.some((l) => l.qty > 0 && l.expiry_date && l.expiry_date < todayIso);
          const isPartialReceipt = grnLines.some((l) => l.qty > 0 && l.qty < l.pending_qty);

          return (
            <form onSubmit={handleReceiveGrn} className="space-y-4">
              {/* Field Legend & PO Context */}
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs bg-slate-50 px-3.5 py-2.5 rounded-xl border border-slate-200">
                <div className="flex flex-wrap items-center gap-3 text-slate-600">
                  <span>
                    PO Date: <strong className="font-mono text-slate-800">{receivingPo.po_date}</strong>
                  </span>
                  {receivingPo.expected_date && (
                    <span>
                      Expected: <strong className="font-mono text-slate-800">{receivingPo.expected_date}</strong>
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2 text-[11px]">
                  <span className="px-2 py-0.5 rounded bg-rose-50 text-rose-700 font-semibold border border-rose-200">* Required</span>
                  <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-600 font-semibold border border-slate-200">Optional</span>
                  <span className="px-2 py-0.5 rounded bg-sky-50 text-sky-700 font-semibold border border-sky-200">Editable</span>
                  <span className="px-2 py-0.5 rounded bg-slate-200/70 text-slate-700 font-semibold">Read-only</span>
                </div>
              </div>

              {grnErrors.general && (
                <div role="alert" className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-700">
                  {grnErrors.general}
                </div>
              )}

              <div>
                <label htmlFor="grn-supplier-invoice" className="block text-xs font-bold text-slate-700 mb-1.5">
                  Supplier Invoice / Challan Number{" "}
                  <span className="text-slate-400 font-normal">(Optional • Editable)</span>
                </label>
                <input
                  id="grn-supplier-invoice"
                  placeholder="Supplier Invoice / Challan No"
                  value={grnSupInvNo}
                  onChange={(e) => setGrnSupInvNo(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm font-mono bg-white focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 outline-none"
                />
                <p className="mt-1 text-[11px] text-slate-400">
                  Reference number from the supplier&apos;s delivery challan or tax invoice (prevents duplicate invoice entry).
                </p>
              </div>

              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-600">Pending Materials to Receive</span>
                  <span className="text-xs text-slate-500">{grnLines.length} pending line(s)</span>
                </div>

                {grnLines.map((gl, idx) => {
                  const lineErr = grnErrors.lines?.[idx] || {};
                  const lineTaxable = (Number(gl.qty) || 0) * (Number(gl.rate) || 0);
                  return (
                    <div key={gl.po_item_id} className="p-3.5 rounded-xl bg-slate-50/70 border border-slate-200 space-y-3">
                      {/* Read-only Material & Pending Quantity Row */}
                      <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 pb-2.5 border-b border-slate-200">
                        <div className="sm:col-span-6">
                          <span className="block text-[11px] font-bold uppercase tracking-wide text-slate-500">
                            Material Name <span className="ml-1 font-normal lowercase text-slate-400">(read-only)</span>
                          </span>
                          <p className="mt-0.5 text-sm font-bold text-slate-900">
                            {gl.item_name}{" "}
                            <span className="text-xs font-mono font-semibold px-1.5 py-0.5 rounded bg-slate-200/70 text-slate-700">
                              {gl.unit}
                            </span>
                          </p>
                        </div>
                        <div className="sm:col-span-3">
                          <span className="block text-[11px] font-bold uppercase tracking-wide text-slate-500">
                            Pending Quantity <span className="ml-1 font-normal lowercase text-slate-400">(read-only)</span>
                          </span>
                          <p className="mt-0.5 text-sm font-mono font-bold text-slate-800">
                            {gl.pending_qty} {gl.unit}
                          </p>
                        </div>
                        <div className="sm:col-span-3 sm:text-right">
                          <span className="block text-[11px] font-bold uppercase tracking-wide text-slate-500">
                            Line Amount (Excl. GST)
                          </span>
                          <p className="mt-0.5 text-sm font-mono font-bold text-emerald-700">
                            {formatINR(lineTaxable)}
                          </p>
                        </div>
                      </div>

                      {/* Editable Receipt Inputs */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                        <div>
                          <label htmlFor={`grn-qty-${idx}`} className="block text-xs font-bold text-slate-700 mb-1">
                            Received Quantity ({gl.unit}) <span className="text-rose-600">*</span>{" "}
                            <span className="text-[10px] font-normal text-sky-700">(Editable)</span>
                          </label>
                          <div className="flex items-stretch">
                            <input
                              id={`grn-qty-${idx}`}
                              type="number"
                              step="0.01"
                              min="0"
                              max={gl.pending_qty}
                              value={gl.qty}
                              onChange={(e) => {
                                const copy = [...grnLines];
                                copy[idx].qty = Number(e.target.value);
                                setGrnLines(copy);
                                setGrnErrors((prev) => ({
                                  ...prev,
                                  general: undefined,
                                  lines: prev.lines?.map((le, i) => (i === idx ? { ...le, qty: undefined } : le)),
                                }));
                              }}
                              placeholder="Recv Qty"
                              className="w-full px-2.5 py-2 rounded-l-lg border border-r-0 border-slate-300 text-xs font-mono bg-white focus:border-emerald-500 outline-none"
                            />
                            <span className="inline-flex items-center px-2 rounded-r-lg border border-slate-300 bg-slate-100 text-[11px] font-mono font-semibold text-slate-700">
                              {gl.unit}
                            </span>
                          </div>
                          {lineErr.qty && <p className="mt-1 text-xs font-medium text-rose-600">{lineErr.qty}</p>}
                        </div>

                        <div>
                          <label htmlFor={`grn-rate-${idx}`} className="block text-xs font-bold text-slate-700 mb-1">
                            Purchase Rate (₹ / {gl.unit}) <span className="text-rose-600">*</span>{" "}
                            <span className="text-[10px] font-normal text-sky-700">(Editable)</span>
                          </label>
                          <input
                            id={`grn-rate-${idx}`}
                            type="number"
                            step="0.01"
                            min="0"
                            value={gl.rate}
                            onChange={(e) => {
                              const copy = [...grnLines];
                              copy[idx].rate = Number(e.target.value);
                              setGrnLines(copy);
                              setGrnErrors((prev) => ({
                                ...prev,
                                lines: prev.lines?.map((le, i) => (i === idx ? { ...le, rate: undefined } : le)),
                              }));
                            }}
                            placeholder="Rate"
                            className="w-full px-2.5 py-2 rounded-lg border border-slate-300 text-xs font-mono bg-white focus:border-emerald-500 outline-none"
                          />
                          {lineErr.rate && <p className="mt-1 text-xs font-medium text-rose-600">{lineErr.rate}</p>}
                        </div>

                        <div>
                          <label htmlFor={`grn-batch-${idx}`} className="block text-xs font-bold text-slate-700 mb-1">
                            Batch Number <span className="text-[10px] font-normal text-slate-400">(Optional • Editable)</span>
                          </label>
                          <input
                            id={`grn-batch-${idx}`}
                            placeholder="Batch #"
                            value={gl.batch_number}
                            onChange={(e) => {
                              const copy = [...grnLines];
                              copy[idx].batch_number = e.target.value;
                              setGrnLines(copy);
                            }}
                            className="w-full px-2.5 py-2 rounded-lg border border-slate-300 text-xs font-mono bg-white focus:border-emerald-500 outline-none"
                          />
                          <p className="mt-1 text-[10px] text-slate-400">Auto-generated if left blank</p>
                        </div>

                        <div>
                          <label htmlFor={`grn-expiry-${idx}`} className="block text-xs font-bold text-slate-700 mb-1">
                            Expiry Date <span className="text-[10px] font-normal text-slate-400">(Optional • Editable)</span>
                          </label>
                          <input
                            id={`grn-expiry-${idx}`}
                            type="date"
                            value={gl.expiry_date}
                            onChange={(e) => {
                              const copy = [...grnLines];
                              copy[idx].expiry_date = e.target.value;
                              setGrnLines(copy);
                            }}
                            className="w-full px-2.5 py-2 rounded-lg border border-slate-300 text-xs bg-white focus:border-emerald-500 outline-none"
                          />
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {(hasPastExpiry || isPartialReceipt) && (
                <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 space-y-1">
                  {isPartialReceipt && (
                    <p>
                      <strong>Partial Receipt Notice:</strong> Received quantity is less than Pending Quantity for one or more lines. The PO status will remain <strong>PARTIAL</strong> until the balance is received.
                    </p>
                  )}
                  {hasPastExpiry && (
                    <p>
                      <strong>Shelf-Life Warning:</strong> One or more entered expiry dates are earlier than today ({todayIso}). Verify before posting.
                    </p>
                  )}
                </div>
              )}

              {/* GRN Confirmation & Payable Summary */}
              <div className="p-3.5 rounded-xl bg-emerald-50/70 border border-emerald-200 text-xs space-y-2">
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                  <div>
                    <span className="text-slate-500 block">Receiving Lines</span>
                    <strong className="font-mono text-sm text-slate-900">{receivingLineCount} of {grnLines.length}</strong>
                  </div>
                  <div>
                    <span className="text-slate-500 block">Taxable Value</span>
                    <strong className="font-mono text-sm text-slate-900">{formatINR(grnTaxable)}</strong>
                  </div>
                  <div>
                    <span className="text-slate-500 block">Estimated GST</span>
                    <strong className="font-mono text-sm text-slate-900">{formatINR(grnEstimatedTax)}</strong>
                  </div>
                  <div className="sm:text-right">
                    <span className="text-emerald-800 font-semibold block">Estimated Purchase Payable</span>
                    <strong className="font-mono text-base font-extrabold text-emerald-950">{formatINR(grnTotalPayable)}</strong>
                  </div>
                </div>
                <p className="text-[11px] text-emerald-800 border-t border-emerald-200/80 pt-2">
                  Confirming this GRN immediately credits stock balances, creates FEFO batch records, updates weighted average cost, and posts a supplier payable.
                </p>
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setReceivingPo(null)}
                  className="px-4 py-2.5 rounded-xl border border-slate-300 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold transition-colors shadow-sm"
                >
                  Post GRN &amp; Credit Stock
                </button>
              </div>
            </form>
          );
        })()}
      </Modal>

      {/* MODAL: NEW INVENTORY ITEM */}
      <Modal open={showNewItemModal} onClose={() => setShowNewItemModal(false)} title="Add Raw Material / Packaging SKU">
        <form onSubmit={handleCreateInventoryItem} className="space-y-3">


          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block text-xs font-bold text-slate-600">Item Name *
              <input required placeholder="Enter material / packaging name" value={newItemForm.name} onChange={(e) => setNewItemForm({ ...newItemForm, name: e.target.value })} className="mt-1 w-full px-3 py-2 rounded-xl border text-sm font-normal" />
            </label>
            <label className="block text-xs font-bold text-slate-600">Item Category
              <select value={newItemForm.item_type} onChange={(e) => setNewItemForm({ ...newItemForm, item_type: e.target.value })} className="mt-1 w-full px-3 py-2 rounded-xl border text-sm font-normal">
                <option value="RAW_MATERIAL">Raw Material</option>
                <option value="PACKAGING">Packaging Material</option>
              </select>
            </label>
            <label className="block text-xs font-bold text-slate-600">Base Unit
              <select value={newItemForm.base_unit} onChange={(e) => setNewItemForm({ ...newItemForm, base_unit: e.target.value })} className="mt-1 w-full px-3 py-2 rounded-xl border text-sm font-normal">
                <option value="kg">kg</option>
                <option value="litre">litre</option>
                <option value="piece">piece</option>
              </select>
            </label>
            <label className="block text-xs font-bold text-slate-600">Opening Quantity (base unit)
              <input type="number" step="0.01" placeholder="Enter opening quantity" value={newItemForm.opening_qty} onChange={(e) => setNewItemForm({ ...newItemForm, opening_qty: Number(e.target.value) })} className="mt-1 w-full px-3 py-2 rounded-xl border text-sm font-mono font-normal" />
            </label>
            <label className="block text-xs font-bold text-slate-600">Opening Rate (₹ per base unit)
              <input type="number" step="0.01" placeholder="Enter rate in rupees" value={newItemForm.opening_rate} onChange={(e) => setNewItemForm({ ...newItemForm, opening_rate: Number(e.target.value) })} className="mt-1 w-full px-3 py-2 rounded-xl border text-sm font-mono font-normal" />
            </label>
            <label className="block text-xs font-bold text-slate-600">Reorder Level (base unit)
              <input type="number" step="0.01" placeholder="Enter minimum stock level" value={newItemForm.reorder_level} onChange={(e) => setNewItemForm({ ...newItemForm, reorder_level: Number(e.target.value) })} className="mt-1 w-full px-3 py-2 rounded-xl border text-sm font-mono font-normal" />
            </label>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setShowNewItemModal(false)} className="px-4 py-2 rounded-xl border text-sm">Cancel</button>
            <button type="submit" className="px-5 py-2 rounded-xl bg-orange-600 text-white text-sm font-bold">Add Material</button>
          </div>
        </form>
      </Modal>
      {/* MODAL: EDIT RAW MATERIAL / PACKAGING */}
<Modal
  open={Boolean(editingItem)}
  onClose={() => setEditingItem(null)}
  title={`Edit ${editingItem?.item_type === "PACKAGING" ? "Packaging Material" : "Raw Material"}`}
  subtitle={`SKU: ${editingItem?.sku || ""} | Stock: ${editingItem?.current_qty ?? 0} ${editingItem?.base_unit || ""}`}
>
  <form onSubmit={handleUpdateInventoryItem} className="space-y-4">

    <div>
      <label className="block text-xs font-bold text-slate-600 mb-1">
        Item Name *
      </label>
      <input
        required
        value={editItemForm.name}
        onChange={(e) =>
          setEditItemForm({ ...editItemForm, name: e.target.value })
        }
        className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm"
      />
    </div>

    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">

      <div>
        <label className="block text-xs font-bold text-slate-600 mb-1">
          Reorder Level ({editingItem?.base_unit})
        </label>
        <input
          type="number"
          min="0"
          step="0.01"
          value={editItemForm.reorder_level}
          onChange={(e) =>
            setEditItemForm({
              ...editItemForm,
              reorder_level: Number(e.target.value),
            })
          }
          className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm"
        />
      </div>

      <div>
        <label className="block text-xs font-bold text-slate-600 mb-1">
          GST Rate (%)
        </label>
        <input
          type="number"
          min="0"
          max="100"
          step="0.5"
          value={editItemForm.gst_rate}
          onChange={(e) =>
            setEditItemForm({
              ...editItemForm,
              gst_rate: Number(e.target.value),
            })
          }
          className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm"
        />
      </div>

    </div>

    <div>
      <label className="block text-xs font-bold text-slate-600 mb-1">
        HSN Code
      </label>
      <input
        value={editItemForm.hsn_code}
        onChange={(e) =>
          setEditItemForm({ ...editItemForm, hsn_code: e.target.value })
        }
        className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm"
      />
    </div>

    <div className="flex justify-end gap-2 pt-2">
      <button
        type="button"
        onClick={() => setEditingItem(null)}
        className="px-4 py-2 rounded-xl border border-slate-200 text-sm font-semibold"
      >
        Cancel
      </button>

      <button
        type="submit"
        className="px-5 py-2 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-sm font-bold"
      >
        Save Changes
      </button>
    </div>

  </form>
</Modal>

      {/* MODAL: STOCK ADJUSTMENT */}
      <Modal
        open={Boolean(adjustItem)}
        onClose={() => setAdjustItem(null)}
        title={`Stock Adjustment — ${adjustItem?.name || ""}`}
        subtitle={`Current stock: ${adjustItem?.current_qty} ${adjustItem?.base_unit}`}
      >
        <form onSubmit={handleAdjustStock} className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">Adjustment Type</label>
              <select value={adjType} onChange={(e) => setAdjType(e.target.value)} className="w-full px-3 py-2 rounded-xl border text-sm">
                <option value="ADJUSTMENT">Stock Audit Adjustment (+/-)</option>
                <option value="WASTAGE">Spoilage / Wastage (-)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">Delta Qty ({adjustItem?.base_unit})</label>
              <input
                type="number"
                step="0.01"
                required
                value={adjDelta}
                onChange={(e) => setAdjDelta(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-xl border text-sm font-mono"
              />
            </div>
          </div>
          <div>
            <label htmlFor="adj-reason-input" className="block text-xs font-bold text-slate-600 mb-1">
              Reason for Adjustment <span className="text-rose-500">*</span>
            </label>
            <input
              id="adj-reason-input"
              required
              placeholder="Reason for adjustment (audit trail)"
              value={adjReason}
              onChange={(e) => setAdjReason(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border text-sm"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setAdjustItem(null)} className="px-4 py-2 rounded-xl border text-sm">Cancel</button>
            <button type="submit" className="px-5 py-2 rounded-xl bg-slate-900 text-white text-sm font-bold">Post Adjustment</button>
          </div>
        </form>
      </Modal>

      {/* MODAL: BOM EDITOR */}
      <Modal
        open={showBomModal}
        onClose={() => setShowBomModal(false)}
        title="Create / Update Bill of Materials (BOM)"
        subtitle="Define ingredients, packaging materials, expected yield, and standard recipe costing."
        maxWidth="max-w-5xl"
      >
        {(() => {
          const activeBomForProduct = boms.find((b) => b.product_id === bomProductId && b.is_active);
          const productBomCount = boms.filter((b) => b.product_id === bomProductId).length;
          const nextVersion = `v${productBomCount + 1}.0`;
          const rawMaterials = items.filter((i) => i.item_type === "RAW_MATERIAL");
          const packagingMaterials = items.filter((i) => i.item_type === "PACKAGING");

          const unitFactorToBase = (fromUnit: string, baseUnit: string) => {
            const src = (fromUnit || "").toLowerCase();
            const dst = (baseUnit || "").toLowerCase();
            if (src === dst) return 1;
            if (src === "g" && dst === "kg") return 0.001;
            if (src === "ml" && dst === "litre") return 0.001;
            if (src === "kg" && dst === "g") return 1000;
            if (src === "litre" && dst === "ml") return 1000;
            return 1;
          };

          const bomLineCost = (bi: { item_id: number; qty_per_batch: number; unit: string }) => {
            const it = items.find((x) => x.id === bi.item_id);
            if (!it) return 0;
            const qtyInBase = (Number(bi.qty_per_batch) || 0) * unitFactorToBase(bi.unit, it.base_unit);
            return qtyInBase * (it.weighted_avg_rate || 0);
          };

          const rawCostTotal = bomItems.filter((bi) => bi.role !== "PACKAGING").reduce((sum, bi) => sum + bomLineCost(bi), 0);
          const pkgCostTotal = bomItems.filter((bi) => bi.role === "PACKAGING").reduce((sum, bi) => sum + bomLineCost(bi), 0);
          const totalBatchCost = rawCostTotal + pkgCostTotal;
          const costPerPacketEst = bomExpectedQty > 0 ? totalBatchCost / bomExpectedQty : 0;

          return (
            <form onSubmit={handleSaveBom} className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs bg-slate-50 px-3.5 py-2.5 rounded-xl border border-slate-200">
                <span className="text-slate-600">
                  Fields marked with <span className="text-rose-600 font-bold">*</span> are required.
                </span>
                <span className="font-mono font-semibold text-orange-800 bg-orange-50 px-2.5 py-0.5 rounded-full border border-orange-200">
                  {activeBomForProduct
                    ? `Active: ${activeBomForProduct.version} -> Saving creates ${nextVersion}`
                    : `New Recipe -> ${nextVersion}`}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label htmlFor="bom-product-select" className="block text-xs font-bold text-slate-700 mb-1.5">
                    Product Name <span className="text-rose-600">* Required</span>
                  </label>
                  <select
                    id="bom-product-select"
                    value={String(bomProductId || "")}
                    onChange={(e) => loadBomForProduct(Number(e.target.value))}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm bg-white focus:border-orange-500 outline-none"
                  >
                    <option value="" disabled>
                      — Select a product —
                    </option>
                    {products.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} ({p.pack_size_label})
                      </option>
                    ))}
                  </select>
                  {bomErrors.product && <p className="mt-1 text-xs font-medium text-rose-600">{bomErrors.product}</p>}
                </div>

                <div>
                  <label htmlFor="bom-batch-name" className="block text-xs font-bold text-slate-700 mb-1.5">
                    Recipe / Batch Name <span className="text-rose-600">* Required</span>
                  </label>
                  <input
                    id="bom-batch-name"
                    value={bomBatchName}
                    onChange={(e) => {
                      setBomBatchName(e.target.value);
                      if (bomErrors.batch) setBomErrors((prev) => ({ ...prev, batch: undefined }));
                    }}
                    placeholder="e.g. Standard Production Batch"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm bg-white focus:border-orange-500 outline-none"
                  />
                  {bomErrors.batch && <p className="mt-1 text-xs font-medium text-rose-600">{bomErrors.batch}</p>}
                </div>

                <div>
                  <label htmlFor="bom-expected-qty" className="block text-xs font-bold text-slate-700 mb-1.5">
                    Expected Finished Packets <span className="text-rose-600">* Required</span>
                  </label>
                  <div className="flex items-stretch">
                    <input
                      id="bom-expected-qty"
                      type="number"
                      min="1"
                      value={bomExpectedQty}
                      onChange={(e) => {
                        setBomExpectedQty(Number(e.target.value));
                        if (bomErrors.yield) setBomErrors((prev) => ({ ...prev, yield: undefined }));
                      }}
                      className="w-full px-3.5 py-2.5 rounded-l-xl border border-r-0 border-slate-300 text-sm font-mono bg-white focus:border-orange-500 outline-none"
                    />
                    <span className="inline-flex items-center px-3 rounded-r-xl border border-slate-300 bg-slate-100 text-xs font-mono font-semibold text-slate-700">
                      packets
                    </span>
                  </div>
                  {bomErrors.yield && <p className="mt-1 text-xs font-medium text-rose-600">{bomErrors.yield}</p>}
                </div>
              </div>

              <div className="space-y-3">
                <div className="flex flex-wrap justify-between items-center gap-2">
                  <div>
                    <span className="text-xs font-bold uppercase tracking-wider text-slate-600">
                      Ingredients and Packaging Materials
                    </span>
                    <span className="ml-2 text-xs text-slate-400">
                      ({bomItems.filter((i) => i.role !== "PACKAGING").length} ingredient(s),{" "}
                      {bomItems.filter((i) => i.role === "PACKAGING").length} packaging)
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => addBomMaterialRow("RAW_MATERIAL")}
                      disabled={items.every((i) => i.item_type === "FINISHED_GOOD")}
                      className="px-3 py-1.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs font-bold text-emerald-700 inline-flex items-center gap-1.5 hover:bg-emerald-100 disabled:opacity-50 transition-colors"
                    >
                      <Plus className="w-3.5 h-3.5" /> Add Ingredient
                    </button>
                    <button
                      type="button"
                      onClick={() => addBomMaterialRow("PACKAGING")}
                      disabled={packagingMaterials.length === 0}
                      className="px-3 py-1.5 rounded-lg bg-indigo-50 border border-indigo-200 text-xs font-bold text-indigo-700 inline-flex items-center gap-1.5 hover:bg-indigo-100 disabled:opacity-50 transition-colors"
                    >
                      <Plus className="w-3.5 h-3.5" /> Add Packaging Material
                    </button>
                  </div>
                </div>

                {bomItems.length === 0 && (
                  <div className="px-4 py-5 rounded-xl bg-slate-50 border border-dashed border-slate-300 text-center">
                    <p className="text-xs text-slate-500">
                      No ingredients or packaging materials added yet. Click &ldquo;Add Ingredient&rdquo; or &ldquo;Add Packaging Material&rdquo;.
                    </p>
                  </div>
                )}

                {bomItems.map((bi, idx) => {
                  const it = items.find((x) => x.id === bi.item_id);
                  const lineErr = bomErrors.lines?.[idx] || {};
                  const isPackaging = bi.role === "PACKAGING";
                  const roleLabel = isPackaging ? "Packaging Material" : "Ingredient";
                  const badgeStyle = isPackaging
                    ? "bg-indigo-100 text-indigo-800 border-indigo-200"
                    : "bg-emerald-100 text-emerald-800 border-emerald-200";
                  const rowStyle = isPackaging
                    ? "bg-indigo-50/35 border-indigo-200"
                    : "bg-emerald-50/35 border-emerald-200";
                  const unitOptions = Array.from(new Set([...getBomUnitOptions(it?.base_unit), bi.unit].filter(Boolean)));
                  const estCost = bomLineCost(bi);

                  return (
                    <div
                      key={idx}
                      className={`grid grid-cols-1 md:grid-cols-12 gap-3 items-start p-3.5 rounded-xl border ${rowStyle}`}
                    >
                      <div className="md:col-span-5">
                        <label htmlFor={`bom-item-${idx}`} className="flex items-center gap-1.5 text-xs font-bold text-slate-700 mb-1.5">
                          <span>{roleLabel}</span>
                          <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold border ${badgeStyle}`}>
                            {isPackaging ? "Packaging" : "Raw Material"}
                          </span>
                          <span className="text-rose-600">*</span>
                        </label>
                        <select
                          id={`bom-item-${idx}`}
                          value={String(bi.item_id || "")}
                          onChange={(e) => {
                            const id = Number(e.target.value);
                            const copy = [...bomItems];
                            copy[idx].item_id = id;
                            const found = items.find((x) => x.id === id);
                            if (found) {
                              copy[idx].unit = found.base_unit;
                              copy[idx].role = found.item_type === "PACKAGING" ? "PACKAGING" : "RAW_MATERIAL";
                            }
                            setBomItems(copy);
                            if (bomErrors.lines?.[idx]?.item) {
                              setBomErrors((prev) => ({
                                ...prev,
                                lines: prev.lines?.map((le, i) => (i === idx ? { ...le, item: undefined } : le)),
                              }));
                            }
                          }}
                          className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs bg-white focus:border-orange-500 outline-none"
                        >
                          <option value="" disabled>
                            — Select ingredient or packaging —
                          </option>
                          {rawMaterials.length > 0 && (
                            <optgroup label="Ingredients (Raw Materials)">
                              {rawMaterials.map((i) => (
                                <option key={i.id} value={i.id}>
                                  {i.name} ({i.base_unit})
                                </option>
                              ))}
                            </optgroup>
                          )}
                          {packagingMaterials.length > 0 && (
                            <optgroup label="Packaging Materials">
                              {packagingMaterials.map((i) => (
                                <option key={i.id} value={i.id}>
                                  {i.name} ({i.base_unit})
                                </option>
                              ))}
                            </optgroup>
                          )}
                        </select>
                        {it && (
                          <p className="mt-1.5 text-[11px] text-slate-500">
                            Base Unit: <strong className="text-slate-700">{it.base_unit}</strong> • W.Avg:{" "}
                            <span className="font-mono">{formatINR(it.weighted_avg_rate)}/{it.base_unit}</span> • Est. Cost:{" "}
                            <strong className="font-mono text-slate-800">{formatINR(estCost)}</strong>
                          </p>
                        )}
                        {lineErr.item && <p className="mt-1 text-xs font-medium text-rose-600">{lineErr.item}</p>}
                      </div>

                      <div className="md:col-span-3">
                        <label htmlFor={`bom-qty-${idx}`} className="block text-xs font-bold text-slate-700 mb-1.5">
                          Required Quantity ({bi.unit || it?.base_unit || "unit"}) <span className="text-rose-600">*</span>
                        </label>
                        <div className="flex items-stretch">
                          <input
                            id={`bom-qty-${idx}`}
                            type="number"
                            step="0.01"
                            min="0.01"
                            value={bi.qty_per_batch}
                            onChange={(e) => {
                              const copy = [...bomItems];
                              copy[idx].qty_per_batch = Number(e.target.value);
                              setBomItems(copy);
                              if (bomErrors.lines?.[idx]?.qty) {
                                setBomErrors((prev) => ({
                                  ...prev,
                                  lines: prev.lines?.map((le, i) => (i === idx ? { ...le, qty: undefined } : le)),
                                }));
                              }
                            }}
                            className="w-full px-3 py-2 rounded-l-lg border border-r-0 border-slate-300 text-xs font-mono bg-white focus:border-orange-500 outline-none"
                          />
                          <span className="inline-flex items-center px-2.5 rounded-r-lg border border-slate-300 bg-slate-100 text-[11px] font-mono font-semibold text-slate-700">
                            {bi.unit || it?.base_unit || ""}
                          </span>
                        </div>
                        {lineErr.qty && <p className="mt-1 text-xs font-medium text-rose-600">{lineErr.qty}</p>}
                      </div>

                      <div className="md:col-span-3">
                        <label htmlFor={`bom-unit-${idx}`} className="block text-xs font-bold text-slate-700 mb-1.5">
                          Unit of Measure <span className="text-rose-600">*</span>
                        </label>
                        <select
                          id={`bom-unit-${idx}`}
                          value={bi.unit}
                          onChange={(e) => {
                            const copy = [...bomItems];
                            copy[idx].unit = e.target.value;
                            setBomItems(copy);
                          }}
                          className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs font-mono bg-white focus:border-orange-500 outline-none"
                        >
                          {unitOptions.map((u) => (
                            <option key={u} value={u}>
                              {u}
                            </option>
                          ))}
                        </select>
                        <p className="mt-1 text-[10px] text-slate-500">kg, litre, or piece</p>
                      </div>

                      <div className="md:col-span-1 flex md:flex-col items-center md:items-end justify-between md:justify-start">
                        <span className="text-xs font-bold text-slate-500 mb-1.5 md:block hidden">Action</span>
                        <button
                          type="button"
                          onClick={() => setBomItems(bomItems.filter((_, i) => i !== idx))}
                          aria-label={`Remove material ${idx + 1}`}
                          title="Remove item"
                          className="px-2.5 py-2 rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50 text-xs font-semibold inline-flex items-center gap-1 transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span className="md:hidden">Remove</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Live Standard Costing & Yield Summary */}
              {bomItems.length > 0 && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-3.5 rounded-xl bg-orange-50/70 border border-orange-200 text-xs">
                  <div>
                    <span className="text-emerald-800 block">Ingredients Cost</span>
                    <strong className="font-mono text-sm text-slate-900">{formatINR(rawCostTotal)}</strong>
                  </div>
                  <div>
                    <span className="text-indigo-800 block">Packaging Cost</span>
                    <strong className="font-mono text-sm text-slate-900">{formatINR(pkgCostTotal)}</strong>
                  </div>
                  <div>
                    <span className="text-slate-600 block">Total Std Batch Cost</span>
                    <strong className="font-mono text-sm text-slate-900">{formatINR(totalBatchCost)}</strong>
                  </div>
                  <div className="sm:text-right">
                    <span className="text-orange-800 font-semibold block">Std Material Cost / Packet</span>
                    <strong className="font-mono text-base font-extrabold text-orange-950">
                      {formatINR(costPerPacketEst)}
                    </strong>
                  </div>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowBomModal(false)}
                  className="px-4 py-2.5 rounded-xl border border-slate-300 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2.5 rounded-xl bg-orange-600 text-white text-sm font-bold hover:bg-orange-700 transition-colors shadow-sm"
                >
                  Save New BOM Version
                </button>
              </div>
            </form>
          );
        })()}
      </Modal>
    </div>
  );
};
