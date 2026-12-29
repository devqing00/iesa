"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowLeft, Download, Search } from "lucide-react";
import { toast } from "sonner";
import Pagination from "@/components/ui/Pagination";
import { GearSpinner } from "@/components/ui/GearSpinner";
import { useAuth } from "@/context/AuthContext";
import { getApiUrl } from "@/lib/api";
import { getErrorMessage } from "@/lib/adminApiError";
import { withAuth } from "@/lib/withAuth";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { ADMIN_INPUT, ADMIN_PANEL, ADMIN_SELECT } from "@/components/admin/AdminModal";
import { TACTILE_GHOST } from "@/components/student/StudentPrimitives";

interface BirthdayUser {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  gender?: "male" | "female";
  matricNumber?: string;
  currentLevel?: string;
  department?: string;
  activeRoles?: string[];
  daysUntil: number;
  birthdayMonth: number;
  birthdayDay: number;
  nextBirthday: string;
}

function formatBirthdayDate(month: number, day: number): string {
  return new Date(2024, month - 1, day).toLocaleDateString("en-NG", {
    month: "short",
    day: "numeric",
  });
}

function AdminUsersBirthdaysPage() {
  const { getAccessToken } = useAuth();
  const [searchQuery, setSearchQuery] = useState("");
  const [deptFilter, setDeptFilter] = useState("all");
  const [levelFilter, setLevelFilter] = useState("all");
  const [daysAhead, setDaysAhead] = useState(90);
  const [items, setItems] = useState<BirthdayUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const ITEMS_PER_PAGE = 20;

  const fetchBirthdays = useCallback(async () => {
    setLoading(true);
    try {
      const token = await getAccessToken();
      const params = new URLSearchParams();
      params.set("limit", String(ITEMS_PER_PAGE));
      params.set("skip", String((page - 1) * ITEMS_PER_PAGE));
      params.set("days_ahead", String(daysAhead));
      if (deptFilter !== "all") params.set("department", deptFilter);
      if (searchQuery.trim()) params.set("search", searchQuery.trim());

      const res = await fetch(getApiUrl(`/api/v1/users/birthdays?${params}`), {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) throw new Error("Failed to load birthdays");
      const data = await res.json();
      setItems(data.items ?? []);
      setTotal(data.total ?? 0);
    } catch (err) {
      toast.error(getErrorMessage(err, "Failed to load birthdays"));
    } finally {
      setLoading(false);
    }
  }, [daysAhead, deptFilter, getAccessToken, page, searchQuery]);

  useEffect(() => {
    const t = setTimeout(() => fetchBirthdays(), searchQuery ? 300 : 0);
    return () => clearTimeout(t);
  }, [fetchBirthdays, searchQuery]);

  const visibleItems = useMemo(() => {
    if (levelFilter === "all") return items;
    return items.filter((i) => {
      const s = String(i.currentLevel || "").trim().toUpperCase();
      const norm = ["100", "200", "300", "400", "500"].includes(s) ? `${s}L` : s;
      return norm === levelFilter;
    });
  }, [items, levelFilter]);

  const exportBirthdaysCSV = () => {
    if (visibleItems.length === 0) {
      toast.info("No birthdays to export for current filter");
      return;
    }
    const header = ["Full Name", "Matric Number", "Level", "Email", "Birthday", "Days Until"];
    const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const csv = [
      header.map(esc).join(","),
      ...visibleItems.map((u) =>
        [
          `${u.firstName} ${u.lastName}`,
          u.matricNumber || "",
          u.currentLevel || "",
          u.email,
          formatBirthdayDate(u.birthdayMonth, u.birthdayDay),
          u.daysUntil,
        ].map(esc).join(","),
      ),
    ].join("\n");
    const blob = new Blob(["\ufeff" + csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `Birthdays_${daysAhead}d${levelFilter !== "all" ? `_${levelFilter}` : ""}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success(`Exported ${visibleItems.length} birthdays`);
  };

  const totalPages = Math.ceil(total / ITEMS_PER_PAGE);
  const todayCount = useMemo(() => visibleItems.filter((i) => i.daysUntil === 0).length, [visibleItems]);

  return (
    <div className="flex flex-col gap-4 lg:gap-5">
      <AdminPageHeader
        kicker="PEOPLE & GOVERNANCE · BIRTHDAYS"
        title="Birthdays Calendar."
        subtitle="Track upcoming student celebrations across levels and departments."
        action={
          <Link
            href="/admin/users"
            className={`${TACTILE_GHOST} inline-flex items-center gap-2 px-4 py-2.5 font-mono text-[10.5px] font-bold uppercase tracking-[0.12em]`}
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Back to Users</span>
          </Link>
        }
        metrics={[
          {
            label: "MATCHING BIRTHDAYS",
            value: total.toLocaleString("en-US"),
            sublabel: `Within next ${daysAhead} days`,
            accentColor: "#E0B434",
          },
          {
            label: "CELEBRATING TODAY",
            value: String(todayCount),
            deltaAccent: todayCount > 0,
            sublabel: "On current page",
            accentColor: "#F02B42",
          },
          {
            label: "SELECTED WINDOW",
            value: `${daysAhead}D`,
            sublabel: "Lookahead horizon",
            accentColor: "#3EA898",
          },
          {
            label: "SCOPE",
            value: deptFilter === "all" ? "ALL" : deptFilter.toUpperCase(),
            sublabel: "Department filter",
            accentColor: "#8E74D1",
          },
        ]}
      />

      <section className={`${ADMIN_PANEL} space-y-5`}>
        <div className="grid grid-cols-1 md:grid-cols-[1fr_150px_140px_150px_auto] gap-3 border-b border-dashed border-white/15 pb-4">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-white/35" />
            <input
              type="text"
              placeholder="Search name, email, or matric..."
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setPage(1);
              }}
              className={`${ADMIN_INPUT} pl-9`}
            />
          </div>

          <select
            value={deptFilter}
            onChange={(e) => {
              setDeptFilter(e.target.value);
              setPage(1);
            }}
            aria-label="Filter by department"
            className={ADMIN_SELECT}
          >
            <option value="all">All Departments</option>
            <option value="ipe">IPE Students</option>
            <option value="external">External Students</option>
          </select>

          <select
            value={levelFilter}
            onChange={(e) => setLevelFilter(e.target.value)}
            aria-label="Filter by level"
            className={ADMIN_SELECT}
          >
            <option value="all">All Levels</option>
            {["100L", "200L", "300L", "400L", "500L"].map((lvl) => (
              <option key={lvl} value={lvl}>{lvl}</option>
            ))}
          </select>

          <select
            value={String(daysAhead)}
            onChange={(e) => {
              setDaysAhead(Number(e.target.value));
              setPage(1);
            }}
            aria-label="Days ahead"
            className={ADMIN_SELECT}
          >
            {[30, 60, 90, 180, 365].map((d) => (
              <option key={d} value={d}>Next {d} days</option>
            ))}
          </select>

          <button
            type="button"
            onClick={exportBirthdaysCSV}
            className="inline-flex items-center justify-center gap-1.5 border border-white/15 bg-white/[0.04] hover:border-white px-3.5 py-2 font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-white/80 hover:text-white cursor-pointer whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" />
            <span>CSV</span>
          </button>
        </div>

        <div className="relative min-h-[260px]">
          {loading && (
            <div className="absolute inset-0 z-20 bg-[#121215]/80 backdrop-blur-[1px] flex items-center justify-center">
              <GearSpinner size={36} tone="light" accentColor="#E0B434" label="Loading birthdays" />
            </div>
          )}

          <div className="border border-white/[0.1] divide-y divide-white/[0.07]">
            {!loading && visibleItems.length === 0 ? (
              <div className="py-16 text-center font-mono text-xs uppercase tracking-[0.14em] text-white/40">
                No birthdays found for this filter
              </div>
            ) : (
              visibleItems.map((item) => {
                const isToday = item.daysUntil === 0;
                const isTomorrow = item.daysUntil === 1;
                const label = isToday ? "TODAY" : isTomorrow ? "TOMORROW" : `IN ${item.daysUntil}D`;
                const badgeClass = isToday
                  ? "bg-[#F02B42] text-white"
                  : isTomorrow
                    ? "bg-[#E0B434] text-[#070707]"
                    : "border border-white/15 text-white/65";

                return (
                  <div
                    key={item.id}
                    className="px-4 sm:px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-white/[0.03] transition-colors"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="h-9 w-9 shrink-0 bg-[#E0B434]/15 border border-[#E0B434]/40 flex items-center justify-center font-mono text-xs font-bold text-[#F6D570]">
                        {(item.firstName?.[0] || "?")}{(item.lastName?.[0] || "")}
                      </span>
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-white truncate">
                          {item.firstName} {item.lastName}
                        </p>
                        <p className="font-mono text-[10.5px] text-white/45 truncate">
                          {item.currentLevel || "Student"} · {item.department || "IPE"}
                          {item.matricNumber ? ` · ${item.matricNumber}` : ""}
                        </p>
                        {item.activeRoles && item.activeRoles.length > 0 && (
                          <div className="flex flex-wrap gap-1 mt-1">
                            {item.activeRoles.slice(0, 3).map((r) => (
                              <span
                                key={r}
                                className="px-1.5 py-0.5 border border-white/12 bg-white/[0.04] font-mono text-[9px] text-white/65"
                              >
                                {r}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center justify-between sm:justify-end gap-4 shrink-0">
                      <span className="font-mono text-xs text-white/75">
                        {formatBirthdayDate(item.birthdayMonth, item.birthdayDay)}
                      </span>
                      <span className={`px-2 py-0.5 font-mono text-[9.5px] font-bold uppercase tracking-[0.1em] ${badgeClass}`}>
                        {label}
                      </span>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          <Pagination variant="dark" page={page} totalPages={totalPages} onPage={setPage} className="mt-5" />
        </div>
      </section>
    </div>
  );
}

export default withAuth(AdminUsersBirthdaysPage, {
  requiredPermission: "user:view_all",
});
