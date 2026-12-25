"use client";

import { useCallback, useEffect, useState } from "react";
import { HelpCircle, Plus, Sparkles, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/context/AuthContext";
import { withAuth, PermissionGate } from "@/lib/withAuth";
import { getApiUrl } from "@/lib/api";
import { GearSpinner } from "@/components/ui/GearSpinner";
import { ToolHelpModal, useToolHelp } from "@/components/ui/ToolHelpModal";
import { getErrorMessage } from "@/lib/adminApiError";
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

/* ── Types ──────────────────────────────── */

type TriggerType = "unpaid_due" | "inactive_student";
type ActionType = "email" | "in_app";

interface Campaign {
  id: string;
  name: string;
  triggerType: TriggerType;
  conditionValue: string;
  actionType: ActionType;
  messageTemplate: string;
  intervalDays: number;
  isActive: boolean;
  createdAt: string;
  lastRunAt?: string;
}

interface Payment {
  id: string;
  title: string;
}

interface CampaignFormState {
  name: string;
  triggerType: TriggerType;
  conditionValue: string;
  actionType: ActionType;
  messageTemplate: string;
  intervalDays: number;
  isActive: boolean;
}

const EMPTY_FORM: CampaignFormState = {
  name: "",
  triggerType: "unpaid_due",
  conditionValue: "",
  actionType: "in_app",
  messageTemplate: "Hi {{name}}, this is a friendly reminder to complete your pending task.",
  intervalDays: 3,
  isActive: true,
};

/* ── Component ──────────────────────────── */

function CampaignsPage() {
  const { user, userProfile, loading: authLoading, getAccessToken } = useAuth();
  const { showHelp, openHelp, closeHelp } = useToolHelp("admin-campaigns");
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [showModal, setShowModal] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formData, setFormData] = useState<CampaignFormState>(EMPTY_FORM);

  const [deleteTarget, setDeleteTarget] = useState<Campaign | null>(null);
  const [deleting, setDeleting] = useState(false);

  const fetchCampaigns = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const token = await getAccessToken();
      if (!token) return;

      const [campRes, payRes] = await Promise.all([
        fetch(getApiUrl("/api/v1/campaigns/"), {
          headers: { Authorization: `Bearer ${token}` },
        }),
        fetch(getApiUrl("/api/v1/payments/"), {
          headers: { Authorization: `Bearer ${token}` },
        }),
      ]);

      if (!campRes.ok) throw new Error("Failed to load campaigns");
      const campData = (await campRes.json()) as Campaign[];
      setCampaigns(Array.isArray(campData) ? campData : []);

      if (payRes.ok) {
        const payData = await payRes.json();
        setPayments((payData.items || payData || []) as Payment[]);
      }
    } catch (err) {
      setError(getErrorMessage(err, "Failed to fetch campaigns"));
    } finally {
      setLoading(false);
    }
  }, [getAccessToken]);

  useEffect(() => {
    if (user && userProfile) {
      void fetchCampaigns();
    }
  }, [user, userProfile, fetchCampaigns]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const token = await getAccessToken();
      if (!token) return;

      const res = await fetch(getApiUrl("/api/v1/campaigns/"), {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(formData),
      });
      if (!res.ok) throw new Error(await res.text());

      toast.success("Campaign rule created");
      setShowModal(false);
      setFormData(EMPTY_FORM);
      await fetchCampaigns();
    } catch (err) {
      toast.error(getErrorMessage(err, "Failed to create campaign"));
    } finally {
      setSaving(false);
    }
  };

  const handleToggle = async (id: string) => {
    try {
      const token = await getAccessToken();
      if (!token) return;

      const res = await fetch(getApiUrl(`/api/v1/campaigns/${id}/toggle`), {
        method: "PUT",
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error("Failed to toggle campaign");

      await fetchCampaigns();
      toast.success("Campaign status updated");
    } catch (err) {
      toast.error(getErrorMessage(err, "Failed to update campaign"));
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const token = await getAccessToken();
      if (!token) return;

      const res = await fetch(getApiUrl(`/api/v1/campaigns/${deleteTarget.id}`), {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error("Failed to delete campaign");

      setDeleteTarget(null);
      await fetchCampaigns();
      toast.success("Campaign deleted");
    } catch (err) {
      toast.error(getErrorMessage(err, "Failed to delete campaign"));
    } finally {
      setDeleting(false);
    }
  };

  const activeCount = campaigns.filter((c) => c.isActive).length;
  const pausedCount = campaigns.length - activeCount;

  return (
    <div className="space-y-6">
      <ToolHelpModal toolId="admin-campaigns" isOpen={showHelp} onClose={closeHelp} />

      <AdminPageHeader
        kicker="IESAUI® · AUTOMATION"
        title="Automated Campaigns."
        subtitle="Configure automated rules to nudge students about unpaid dues or inactivity."
        action={
          <div className="flex items-center gap-[6px]">
            <PermissionGate permission="campaign:manage">
              <button
                type="button"
                onClick={() => {
                  setFormData(EMPTY_FORM);
                  setShowModal(true);
                }}
                className={`${TACTILE_CRIMSON} nd-tactile-join-left inline-flex items-center gap-2 px-5 py-2.5 font-mono text-[10.5px] font-bold uppercase tracking-[0.12em] cursor-pointer`}
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Create Campaign</span>
              </button>
            </PermissionGate>
            <button
              type="button"
              onClick={openHelp}
              className={`${TACTILE_GHOST} nd-tactile-join-right inline-flex items-center gap-1.5 px-4 py-2.5 font-mono text-[10.5px] font-bold uppercase tracking-[0.12em] cursor-pointer`}
            >
              <HelpCircle className="h-3.5 w-3.5" />
              <span>Guide</span>
            </button>
          </div>
        }
        metrics={[
          {
            label: "Total Rules",
            value: String(campaigns.length),
            sublabel: "Configured automations",
            accentColor: "#8E74D1",
          },
          {
            label: "Active",
            value: String(activeCount),
            sublabel: "Running daily",
            accentColor: "#84CC3D",
          },
          {
            label: "Paused",
            value: String(pausedCount),
            sublabel: "Currently inactive",
            accentColor: "#E0B434",
          },
          {
            label: "Linked Dues",
            value: String(payments.length),
            sublabel: "Available fee targets",
            accentColor: "#3EA898",
          },
        ]}
      />

      {error && (
        <div
          role="alert"
          className="border border-[#F02B42]/50 bg-[#F02B42]/10 px-4 py-3 text-sm text-[#FF8A96]"
        >
          {error}
        </div>
      )}

      {authLoading || (loading && campaigns.length === 0) ? (
        <div className={`${ADMIN_PANEL} py-20 flex flex-col items-center justify-center gap-3`}>
          <GearSpinner size={32} tone="light" label="Loading campaigns" />
          <p className="font-mono text-[10.5px] uppercase tracking-[0.14em] text-white/50">
            Loading campaigns...
          </p>
        </div>
      ) : campaigns.length === 0 ? (
        <div className={`${ADMIN_PANEL} py-20 text-center space-y-4`}>
          <Sparkles className="h-9 w-9 text-[#8E74D1] mx-auto" />
          <div className="space-y-1">
            <h3 className="font-display font-medium text-xl text-white">No Campaigns Yet</h3>
            <p className="text-sm text-white/50 max-w-md mx-auto">
              Create your first rule to automatically follow up on unpaid dues or inactive students.
            </p>
          </div>
          <PermissionGate permission="campaign:manage">
            <button
              type="button"
              onClick={() => {
                setFormData(EMPTY_FORM);
                setShowModal(true);
              }}
              className={`${TACTILE_CRIMSON} inline-flex items-center gap-2 px-5 py-2.5 font-mono text-[10.5px] font-bold uppercase tracking-[0.12em] cursor-pointer`}
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Create First Campaign</span>
            </button>
          </PermissionGate>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {campaigns.map((camp) => (
            <article
              key={camp.id}
              className="bg-[#121215] border border-white/[0.1] hover:border-white/25 transition-colors p-5 flex flex-col gap-4"
              style={{
                borderTopWidth: 2,
                borderTopColor: camp.isActive ? "#84CC3D" : "rgba(255,255,255,0.18)",
              }}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h3 className="font-display font-medium text-lg text-white truncate">
                    {camp.name}
                  </h3>
                  <span
                    className={`inline-block mt-1 px-2 py-0.5 border font-mono text-[9.5px] font-bold uppercase tracking-[0.1em] ${
                      camp.isActive
                        ? "border-[#84CC3D]/45 bg-[#84CC3D]/12 text-[#84CC3D]"
                        : "border-white/15 bg-white/[0.05] text-white/50"
                    }`}
                  >
                    {camp.isActive ? "Active" : "Paused"}
                  </span>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => void handleToggle(camp.id)}
                    aria-label={camp.isActive ? "Pause campaign" : "Activate campaign"}
                    className={`relative h-5 w-10 border transition-colors cursor-pointer ${
                      camp.isActive
                        ? "bg-[#84CC3D] border-[#84CC3D]"
                        : "bg-[#0B0B0E] border-white/25"
                    }`}
                  >
                    <span
                      className={`absolute top-0.5 h-3.5 w-3.5 transition-all ${
                        camp.isActive
                          ? "right-0.5 bg-[#070707]"
                          : "left-0.5 bg-white/55"
                      }`}
                    />
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(camp)}
                    aria-label={`Delete ${camp.name}`}
                    className="h-7 w-7 border border-white/15 bg-[#0B0B0E] inline-flex items-center justify-center text-[#F02B42]/80 hover:border-[#F02B42] hover:bg-[#F02B42]/15 hover:text-[#F02B42] transition-colors cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              <div className="space-y-2.5 p-3.5 bg-[#0B0B0E] border border-white/10 text-xs text-white/75">
                <div>
                  <span className="font-mono text-[9.5px] font-bold uppercase tracking-[0.12em] text-white/40 mr-2">
                    IF
                  </span>
                  {camp.triggerType === "unpaid_due" ? "Unpaid Due" : "Inactive Student"} ={" "}
                  <span className="text-white font-medium">
                    {camp.triggerType === "unpaid_due"
                      ? payments.find((p) => p.id === camp.conditionValue)?.title ||
                        camp.conditionValue
                      : `${camp.conditionValue} days`}
                  </span>
                </div>
                <div>
                  <span className="font-mono text-[9.5px] font-bold uppercase tracking-[0.12em] text-white/40 mr-2">
                    THEN
                  </span>
                  <span className="px-2 py-0.5 border border-[#8E74D1]/45 bg-[#8E74D1]/15 font-mono text-[9.5px] uppercase text-[#C4B5FD]">
                    {camp.actionType === "in_app" ? "In-App" : "Email"}
                  </span>
                </div>
                <div>
                  <span className="font-mono text-[9.5px] font-bold uppercase tracking-[0.12em] text-white/40 mr-2">
                    EVERY
                  </span>
                  <span className="font-mono text-white tabular-nums">
                    {camp.intervalDays} day{camp.intervalDays === 1 ? "" : "s"}
                  </span>
                </div>
              </div>

              <div className="mt-auto pt-3 border-t border-dashed border-white/12 flex items-center justify-between font-mono text-[10px] text-white/45">
                <span>Runs Daily</span>
                <span>
                  Last: {camp.lastRunAt ? new Date(camp.lastRunAt).toLocaleDateString("en-NG") : "Never"}
                </span>
              </div>
            </article>
          ))}
        </div>
      )}

      {/* Create Campaign Modal */}
      <AdminModal
        isOpen={showModal}
        onClose={() => !saving && setShowModal(false)}
        title="Create Campaign Rule"
        kicker="NEW AUTOMATION"
        accentColor="#8E74D1"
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
              form="campaign-form"
              disabled={saving}
              className={`${TACTILE_SNOW} nd-tactile-join-right inline-flex items-center gap-2 px-5 py-2 font-mono text-[10.5px] font-bold uppercase tracking-[0.12em] disabled:opacity-45 cursor-pointer`}
            >
              {saving && <GearSpinner size={13} tone="dark" label="Saving" />}
              <span>{saving ? "Saving..." : "Save Rule"}</span>
            </button>
          </>
        }
      >
        <form id="campaign-form" onSubmit={handleCreate} className="space-y-4">
          <div>
            <label className={ADMIN_LABEL}>Campaign Name</label>
            <input
              type="text"
              required
              value={formData.name}
              onChange={(e) => setFormData({ ...formData, name: e.target.value })}
              className={ADMIN_INPUT}
              placeholder="e.g. Freshers Dues Reminder"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className={ADMIN_LABEL}>IF (Trigger)</label>
              <select
                value={formData.triggerType}
                onChange={(e) =>
                  setFormData({
                    ...formData,
                    triggerType: e.target.value as TriggerType,
                    conditionValue: "",
                  })
                }
                className={ADMIN_SELECT}
              >
                <option value="unpaid_due">Unpaid Due</option>
                <option value="inactive_student">Inactive Student</option>
              </select>
            </div>
            <div>
              <label className={ADMIN_LABEL}>IS (Condition)</label>
              {formData.triggerType === "unpaid_due" ? (
                <select
                  required
                  value={formData.conditionValue}
                  onChange={(e) =>
                    setFormData({ ...formData, conditionValue: e.target.value })
                  }
                  className={ADMIN_SELECT}
                >
                  <option value="">Select Payment...</option>
                  {payments.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.title}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  type="number"
                  required
                  min={1}
                  placeholder="Days inactive..."
                  value={formData.conditionValue}
                  onChange={(e) =>
                    setFormData({ ...formData, conditionValue: e.target.value })
                  }
                  className={ADMIN_INPUT}
                />
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className={ADMIN_LABEL}>THEN SEND (Channel)</label>
              <select
                value={formData.actionType}
                onChange={(e) =>
                  setFormData({ ...formData, actionType: e.target.value as ActionType })
                }
                className={ADMIN_SELECT}
              >
                <option value="in_app">In-App Notification</option>
                <option value="email">Email</option>
              </select>
            </div>
            <div>
              <label className={ADMIN_LABEL}>EVERY (Days)</label>
              <input
                type="number"
                required
                min={1}
                value={formData.intervalDays}
                onChange={(e) =>
                  setFormData({
                    ...formData,
                    intervalDays: Math.max(1, parseInt(e.target.value, 10) || 1),
                  })
                }
                className={ADMIN_INPUT}
              />
            </div>
          </div>

          <div>
            <label className={ADMIN_LABEL}>Message Template</label>
            <textarea
              required
              rows={3}
              value={formData.messageTemplate}
              onChange={(e) =>
                setFormData({ ...formData, messageTemplate: e.target.value })
              }
              className={`${ADMIN_INPUT} resize-none`}
              placeholder="Use {{name}} for the student's name."
            />
          </div>
        </form>
      </AdminModal>

      <AdminConfirmModal
        isOpen={Boolean(deleteTarget)}
        onClose={() => !deleting && setDeleteTarget(null)}
        onConfirm={handleDelete}
        title="Delete Campaign"
        message={`Permanently delete "${deleteTarget?.name || ""}"? Automated reminders will stop.`}
        confirmLabel="Delete"
        variant="danger"
        isLoading={deleting}
      />
    </div>
  );
}

export default withAuth(CampaignsPage, {
  requiredPermission: "campaign:manage",
});
