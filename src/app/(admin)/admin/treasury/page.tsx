"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  CreditCard,
  Download,
  Pencil,
  Plus,
  Search,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/context/AuthContext";
import { withAuth, PermissionGate } from "@/lib/withAuth";
import { getApiUrl } from "@/lib/api";
import { GearSpinner } from "@/components/ui/GearSpinner";
import { ToolHelpModal, useToolHelp } from "@/components/ui/ToolHelpModal";
import { getErrorMessage, throwApiError } from "@/lib/adminApiError";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import {
  ADMIN_INPUT,
  ADMIN_LABEL,
  ADMIN_PANEL,
  ADMIN_SELECT,
  AdminConfirmModal,
  AdminModal,
} from "@/components/admin/AdminModal";
import {
  TACTILE_CRIMSON,
  TACTILE_GHOST,
  TACTILE_SNOW,
} from "@/components/student/StudentPrimitives";

interface Expense {
  id: string;
  title: string;
  amount: number;
  category: string;
  date: string;
  createdAt: string;
  createdBy: string;
}

interface Forecast {
  expectedRevenue: number;
  collectedRevenue: number;
  totalExpenses: number;
  netBalance: number;
}

const EXPENSE_CATEGORIES = ["Events", "Maintenance", "Marketing", "Prizes", "General"];

const EXPENSE_WRITE_PERMS = ["payment:create", "payment:edit", "payment:approve"];

function formatNGN(amount: number): string {
  return new Intl.NumberFormat("en-NG", {
    style: "currency",
    currency: "NGN",
    maximumFractionDigits: 0,
  }).format(amount);
}

function getCategoryStyle(category: string): string {
  switch (category) {
    case "Events":
      return "border-[#8E74D1]/50 bg-[#8E74D1]/15 text-[#C4B5FD]";
    case "Maintenance":
      return "border-[#E0B434]/50 bg-[#E0B434]/15 text-[#F6D570]";
    case "Marketing":
      return "border-[#3EA898]/50 bg-[#3EA898]/15 text-[#7DE2D1]";
    case "Prizes":
      return "border-[#84CC3D]/50 bg-[#84CC3D]/15 text-[#B4EC77]";
    default:
      return "border-white/15 bg-white/[0.06] text-white/75";
  }
}

function TreasuryPage() {
  const { user, userProfile, loading: authLoading, getAccessToken } = useAuth();
  const { showHelp, openHelp, closeHelp } = useToolHelp("admin-treasury");

  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [forecast, setForecast] = useState<Forecast | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("all");

  const [showModal, setShowModal] = useState(false);
  const [editingExpense, setEditingExpense] = useState<Expense | null>(null);
  const [saving, setSaving] = useState(false);
  const [formData, setFormData] = useState({
    title: "",
    amount: "",
    category: "General",
    date: new Date().toISOString().split("T")[0],
  });

  const [deleteTarget, setDeleteTarget] = useState<Expense | null>(null);
  const [deleting, setDeleting] = useState(false);

  const fetchTreasuryData = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const token = await getAccessToken();
      if (!token) return;

      const [expRes, forRes] = await Promise.all([
        fetch(getApiUrl("/api/v1/treasury/expenses"), {
          headers: { Authorization: `Bearer ${token}` },
        }),
        fetch(getApiUrl("/api/v1/treasury/forecast"), {
          headers: { Authorization: `Bearer ${token}` },
        }),
      ]);

      if (!expRes.ok) await throwApiError(expRes, "load expenses");
      if (!forRes.ok) await throwApiError(forRes, "load forecast");

      const expData = await expRes.json();
      const forData = await forRes.json();
      if (forData.error) throw new Error(forData.error);

      setExpenses(Array.isArray(expData) ? expData : []);
      setForecast(forData);
    } catch (err) {
      setError(getErrorMessage(err, "Failed to load treasury data"));
    } finally {
      setLoading(false);
    }
  }, [getAccessToken]);

  useEffect(() => {
    if (user && userProfile) {
      void fetchTreasuryData();
    }
  }, [user, userProfile, fetchTreasuryData]);

  const openCreateModal = () => {
    setEditingExpense(null);
    setFormData({
      title: "",
      amount: "",
      category: "General",
      date: new Date().toISOString().split("T")[0],
    });
    setShowModal(true);
  };

  const openEditModal = (exp: Expense) => {
    setEditingExpense(exp);
    setFormData({
      title: exp.title,
      amount: String(exp.amount),
      category: exp.category,
      date: exp.date ? exp.date.split("T")[0] : new Date().toISOString().split("T")[0],
    });
    setShowModal(true);
  };

  const handleSaveExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    const amountNum = parseFloat(formData.amount);
    if (Number.isNaN(amountNum) || amountNum <= 0) {
      toast.error("Enter a valid positive amount");
      return;
    }

    setSaving(true);
    try {
      const token = await getAccessToken();
      if (!token) return;
      const isEdit = Boolean(editingExpense);
      const url = isEdit
        ? getApiUrl(`/api/v1/treasury/expenses/${editingExpense!.id}`)
        : getApiUrl("/api/v1/treasury/expenses");

      const res = await fetch(url, {
        method: isEdit ? "PUT" : "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          title: formData.title.trim(),
          amount: amountNum,
          category: formData.category,
          date: new Date(formData.date).toISOString(),
        }),
      });
      if (!res.ok) await throwApiError(res, isEdit ? "update expense" : "log expense");

      toast.success(isEdit ? "Expense updated" : "Expense logged");
      setShowModal(false);
      setEditingExpense(null);
      await fetchTreasuryData();
    } catch (err) {
      toast.error(getErrorMessage(err, "Failed to save expense"));
    } finally {
      setSaving(false);
    }
  };

  const confirmDeleteExpense = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const token = await getAccessToken();
      if (!token) return;
      const res = await fetch(getApiUrl(`/api/v1/treasury/expenses/${deleteTarget.id}`), {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) await throwApiError(res, "delete expense");
      toast.success("Expense deleted");
      setDeleteTarget(null);
      await fetchTreasuryData();
    } catch (err) {
      toast.error(getErrorMessage(err, "Failed to delete expense"));
    } finally {
      setDeleting(false);
    }
  };

  const filteredExpenses = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return expenses.filter((exp) => {
      if (categoryFilter !== "all" && exp.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        exp.title.toLowerCase().includes(q) ||
        exp.category.toLowerCase().includes(q)
      );
    });
  }, [expenses, searchQuery, categoryFilter]);

  const filteredTotal = useMemo(
    () => filteredExpenses.reduce((sum, e) => sum + e.amount, 0),
    [filteredExpenses],
  );

  const collectionPct = forecast
    ? Math.min(100, Math.round((forecast.collectedRevenue / Math.max(1, forecast.expectedRevenue)) * 100))
    : 0;

  if (authLoading || (loading && !forecast)) {
    return (
      <div className="min-h-[420px] bg-[#121215] border border-white/[0.1] flex flex-col items-center justify-center gap-4">
        <GearSpinner size={48} tone="light" accentColor="#84CC3D" label="Loading treasury" />
        <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-white/45">
          Loading treasury ledger
        </span>
      </div>
    );
  }

  const exportExpensesCsv = () => {
    if (expenses.length === 0) {
      toast.error("No expenses to export");
      return;
    }
    const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const headers = ["Title", "Category", "Amount (NGN)", "Date", "Created At"];
    const rows = expenses.map((e) =>
      [e.title, e.category, e.amount, e.date ? e.date.split("T")[0] : "", e.createdAt || ""]
        .map(esc)
        .join(","),
    );
    const csv = [headers.map(esc).join(","), ...rows].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `iesa-treasury-expenses-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success(`Exported ${expenses.length} expense row(s)`);
  };

  return (
    <div className="flex flex-col gap-4 lg:gap-5">
      <ToolHelpModal toolId="admin-treasury" isOpen={showHelp} onClose={closeHelp} />

      <AdminPageHeader
        kicker="FINANCE & TREASURY · LEDGER"
        title="Treasury & Expenses."
        subtitle="Track expected inflows, collected revenue, outgoing expenses, and net balance in real time."
        action={
          <div className="flex flex-wrap items-center gap-[6px]">
            <PermissionGate anyPermission={EXPENSE_WRITE_PERMS}>
              <button
                type="button"
                onClick={openCreateModal}
                className={`${TACTILE_CRIMSON} nd-tactile-join-left px-4 py-2.5 font-mono text-[10.5px] font-bold uppercase tracking-[0.12em] inline-flex items-center gap-1.5 cursor-pointer`}
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Log Expense</span>
              </button>
            </PermissionGate>
            <button
              type="button"
              onClick={exportExpensesCsv}
              disabled={expenses.length === 0}
              className={`${TACTILE_GHOST} nd-tactile-join-mid px-4 py-2.5 font-mono text-[10.5px] font-bold uppercase tracking-[0.12em] inline-flex items-center gap-1.5 disabled:opacity-45 cursor-pointer`}
            >
              <Download className="h-3.5 w-3.5" />
              <span>Export CSV</span>
            </button>
            <Link
              href="/admin/payments"
              className={`${TACTILE_SNOW} nd-tactile-join-mid px-4 py-2.5 font-mono text-[10.5px] font-bold uppercase tracking-[0.12em] inline-flex items-center gap-1.5`}
            >
              <CreditCard className="h-3.5 w-3.5" />
              <span>Payments</span>
            </Link>
            <button
              type="button"
              onClick={openHelp}
              className={`${TACTILE_GHOST} nd-tactile-join-right px-4 py-2.5 font-mono text-[10.5px] font-bold uppercase tracking-[0.12em] cursor-pointer`}
            >
              Guide
            </button>
          </div>
        }
        metrics={[
          {
            label: "EXPECTED REVENUE",
            value: forecast ? formatNGN(forecast.expectedRevenue) : "₦0",
            sublabel: "Total session dues target",
            accentColor: "#8E74D1",
          },
          {
            label: "COLLECTED REVENUE",
            value: forecast ? formatNGN(forecast.collectedRevenue) : "₦0",
            delta: `${collectionPct}%`,
            sublabel: "Online + approved transfers",
            accentColor: "#3EA898",
            visual: (
              <div className="w-[68px] h-1.5 bg-white/15 overflow-hidden" aria-hidden="true">
                <div className="h-full bg-[#3EA898]" style={{ width: `${collectionPct}%` }} />
              </div>
            ),
          },
          {
            label: "TOTAL EXPENSES",
            value: forecast ? formatNGN(forecast.totalExpenses) : "₦0",
            delta: `${expenses.length} LOGGED`,
            deltaAccent: (forecast?.totalExpenses ?? 0) > 0,
            sublabel: "Session outflows",
            accentColor: "#F02B42",
          },
          {
            label: "NET BALANCE",
            value: forecast ? formatNGN(forecast.netBalance) : "₦0",
            sublabel: (forecast?.netBalance ?? 0) >= 0 ? "Cash available" : "Deficit balance",
            accentColor: (forecast?.netBalance ?? 0) >= 0 ? "#84CC3D" : "#F02B42",
          },
        ]}
      />

      {error && (
        <div role="alert" className="bg-[#F02B42]/12 border border-[#F02B42]/50 px-4 py-3 text-sm text-[#FF99A6]">
          {error}
        </div>
      )}

      {/* ── Expense Ledger Sheet ── */}
      <section className={`${ADMIN_PANEL} space-y-5`}>
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-dashed border-white/15 pb-4">
          <div className="flex items-center gap-3">
            <h2 className="font-display !font-medium text-lg text-white">Expense Ledger</h2>
            <span className="px-2 py-0.5 border border-white/15 bg-white/[0.04] font-mono text-[10px] font-bold text-white/70 tabular-nums">
              {filteredExpenses.length} · -{formatNGN(filteredTotal)}
            </span>
          </div>

          <div className="flex flex-col sm:flex-row gap-2.5">
            <div className="relative sm:w-64">
              <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-white/35" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search expenses..."
                className={`${ADMIN_INPUT} pl-9`}
              />
            </div>

            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              aria-label="Filter by category"
              className={`${ADMIN_SELECT} sm:w-44`}
            >
              <option value="all">All Categories</option>
              {EXPENSE_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>{cat}</option>
              ))}
            </select>
          </div>
        </div>

        <div className="relative min-h-[220px]">
          {loading && (
            <div className="absolute inset-0 z-20 bg-[#121215]/80 backdrop-blur-[1px] flex items-center justify-center">
              <GearSpinner size={36} tone="light" accentColor="#84CC3D" label="Refreshing expenses" />
            </div>
          )}

          {/* Desktop Table */}
          <div className="hidden md:block overflow-x-auto border border-white/[0.1]">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-[#0B0B0E] border-b border-white/15">
                  <th className="px-4 py-3 font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-white/50">Title</th>
                  <th className="px-4 py-3 font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-white/50">Category</th>
                  <th className="px-4 py-3 font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-white/50 text-right">Amount</th>
                  <th className="px-4 py-3 font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-white/50 text-right">Date</th>
                  <PermissionGate anyPermission={EXPENSE_WRITE_PERMS}>
                    <th className="px-4 py-3 font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-white/50 text-right">Actions</th>
                  </PermissionGate>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.07]">
                {filteredExpenses.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-16 text-center font-mono text-xs uppercase tracking-[0.14em] text-white/40">
                      No expenses recorded
                    </td>
                  </tr>
                ) : (
                  filteredExpenses.map((exp) => (
                    <tr key={exp.id} className="hover:bg-white/[0.03] transition-colors">
                      <td className="px-4 py-3.5 text-sm font-medium text-white">{exp.title}</td>
                      <td className="px-4 py-3.5">
                        <span className={`px-2 py-0.5 border font-mono text-[9.5px] font-bold uppercase tracking-[0.08em] ${getCategoryStyle(exp.category)}`}>
                          {exp.category}
                        </span>
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono text-sm font-bold text-[#FF8594] tabular-nums">
                        -{formatNGN(exp.amount)}
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono text-[11px] text-white/55 tabular-nums">
                        {new Date(exp.date).toLocaleDateString("en-NG", {
                          month: "short",
                          day: "numeric",
                          year: "numeric",
                        })}
                      </td>
                      <PermissionGate anyPermission={EXPENSE_WRITE_PERMS}>
                        <td className="px-4 py-3.5">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => openEditModal(exp)}
                              aria-label={`Edit ${exp.title}`}
                              className="h-8 w-8 inline-flex items-center justify-center border border-white/15 text-white/65 hover:border-[#3EA898] hover:text-[#3EA898] transition-colors cursor-pointer"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(exp)}
                              aria-label={`Delete ${exp.title}`}
                              className="h-8 w-8 inline-flex items-center justify-center border border-white/15 text-white/55 hover:border-[#F02B42] hover:text-[#F02B42] transition-colors cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </td>
                      </PermissionGate>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {/* Mobile Cards */}
          <div className="md:hidden space-y-3">
            {filteredExpenses.length === 0 ? (
              <div className="border border-dashed border-white/15 py-12 text-center font-mono text-xs uppercase tracking-[0.14em] text-white/40">
                No expenses recorded
              </div>
            ) : (
              filteredExpenses.map((exp) => (
                <div key={exp.id} className="bg-[#16161B] border border-white/[0.1] p-4 space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-white truncate">{exp.title}</p>
                      <span className={`inline-block mt-1 px-2 py-0.5 border font-mono text-[9px] font-bold uppercase ${getCategoryStyle(exp.category)}`}>
                        {exp.category}
                      </span>
                    </div>
                    <p className="font-mono text-sm font-bold text-[#FF8594] tabular-nums shrink-0">
                      -{formatNGN(exp.amount)}
                    </p>
                  </div>
                  <div className="flex items-center justify-between pt-2 border-t border-dashed border-white/10">
                    <span className="font-mono text-[10px] text-white/45">
                      {new Date(exp.date).toLocaleDateString("en-NG")}
                    </span>
                    <PermissionGate anyPermission={EXPENSE_WRITE_PERMS}>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openEditModal(exp)}
                          className="px-2.5 py-1 border border-white/15 font-mono text-[9.5px] uppercase text-white/75 cursor-pointer"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(exp)}
                          className="px-2.5 py-1 border border-[#F02B42]/40 font-mono text-[9.5px] uppercase text-[#FF8594] cursor-pointer"
                        >
                          Del
                        </button>
                      </div>
                    </PermissionGate>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </section>

      {/* Log / Edit Expense Modal */}
      <AdminModal
        isOpen={showModal}
        onClose={() => !saving && setShowModal(false)}
        kicker={editingExpense ? "UPDATE OUTFLOW" : "NEW OUTFLOW"}
        title={editingExpense ? "Edit Expense" : "Log Expense"}
        accentColor={editingExpense ? "#3EA898" : "#F02B42"}
        size="md"
        footer={
          <>
            <button
              type="button"
              onClick={() => setShowModal(false)}
              className={`${TACTILE_GHOST} nd-tactile-join-left px-4 py-2 font-mono text-[10.5px] font-bold uppercase tracking-[0.12em] cursor-pointer`}
            >
              Cancel
            </button>
            <button
              type="submit"
              form="expense-form"
              disabled={saving}
              className={`${TACTILE_SNOW} nd-tactile-join-right px-5 py-2 font-mono text-[10.5px] font-bold uppercase tracking-[0.12em] inline-flex items-center gap-2 disabled:opacity-50 cursor-pointer`}
            >
              {saving && <GearSpinner size={14} tone="dark" label="Saving" />}
              <span>{saving ? "Saving..." : editingExpense ? "Update Expense" : "Log Expense"}</span>
            </button>
          </>
        }
      >
        <form id="expense-form" onSubmit={handleSaveExpense} className="space-y-4">
          <div>
            <label className={ADMIN_LABEL}>Title</label>
            <input
              type="text"
              required
              maxLength={100}
              value={formData.title}
              onChange={(e) => setFormData({ ...formData, title: e.target.value })}
              placeholder="e.g. Conference Venue Rental"
              className={ADMIN_INPUT}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className={ADMIN_LABEL}>Amount (NGN)</label>
              <input
                type="number"
                required
                min="0.01"
                step="0.01"
                value={formData.amount}
                onChange={(e) => setFormData({ ...formData, amount: e.target.value })}
                placeholder="0.00"
                className={ADMIN_INPUT}
              />
            </div>
            <div>
              <label className={ADMIN_LABEL}>Category</label>
              <select
                value={formData.category}
                onChange={(e) => setFormData({ ...formData, category: e.target.value })}
                className={ADMIN_SELECT}
              >
                {EXPENSE_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>{cat}</option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className={ADMIN_LABEL}>Date</label>
            <input
              type="date"
              required
              value={formData.date}
              onChange={(e) => setFormData({ ...formData, date: e.target.value })}
              className={ADMIN_INPUT}
            />
          </div>
        </form>
      </AdminModal>

      <AdminConfirmModal
        isOpen={!!deleteTarget}
        onClose={() => !deleting && setDeleteTarget(null)}
        onConfirm={confirmDeleteExpense}
        title="Delete Expense"
        message={`Delete "${deleteTarget?.title || ""}" (${deleteTarget ? formatNGN(deleteTarget.amount) : ""})? The net balance forecast will recalculate immediately.`}
        confirmLabel="Delete"
        variant="danger"
        isLoading={deleting}
      />
    </div>
  );
}

export default withAuth(TreasuryPage, {
  requiredPermission: "payment:view_all",
});
