"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";

/* ─── Shared Helpers ─────────────────────────────────────────── */

function useInViewOnce(ref: React.RefObject<HTMLElement | null>): boolean {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { threshold: 0.15 },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [ref]);

  return visible;
}

function formatCompact(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, "")}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1).replace(/\.0$/, "")}K`;
  return n.toLocaleString("en-US");
}

function formatNairaShort(amount: number): string {
  if (amount >= 1_000_000) return `₦${(amount / 1_000_000).toFixed(2).replace(/\.00$/, "")}M`;
  if (amount >= 1_000) return `₦${(amount / 1_000).toFixed(1).replace(/\.0$/, "")}K`;
  return `₦${Math.round(amount).toLocaleString("en-NG")}`;
}

function formatShortDate(raw: string): string {
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return raw;
  return d.toLocaleDateString("en-NG", { month: "short", day: "numeric" });
}

function formatShortMonth(raw: string): string {
  const normalized = raw.length === 7 ? `${raw}-01` : raw;
  const d = new Date(normalized);
  if (Number.isNaN(d.getTime())) return raw;
  return d.toLocaleDateString("en-NG", { month: "short", year: "2-digit" });
}

interface Point {
  x: number;
  y: number;
}

function buildSmoothSpline(points: Point[]): string {
  if (points.length === 0) return "";
  if (points.length === 1) return `M ${points[0].x} ${points[0].y}`;
  let d = `M ${points[0].x.toFixed(2)} ${points[0].y.toFixed(2)}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[Math.max(0, i - 1)];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[Math.min(points.length - 1, i + 2)];
    const cp1x = p1.x + (p2.x - p0.x) / 6;
    const cp1y = p1.y + (p2.y - p0.y) / 6;
    const cp2x = p2.x - (p3.x - p1.x) / 6;
    const cp2y = p2.y - (p3.y - p1.y) / 6;
    d += ` C ${cp1x.toFixed(2)} ${cp1y.toFixed(2)}, ${cp2x.toFixed(2)} ${cp2y.toFixed(2)}, ${p2.x.toFixed(2)} ${p2.y.toFixed(2)}`;
  }
  return d;
}

/* ─── 1. Telemetry Spline Chart ──────────────────────────────── */

export interface AdminTelemetrySplineProps {
  registrations7d: { date: string; count: number }[];
  monthlyTrend?: { month: string; amount: number; count: number }[];
}

interface SplineDatum {
  key: string;
  label: string;
  fullLabel: string;
  value: number;
  secondary?: number;
}

export function AdminTelemetrySpline({
  registrations7d,
  monthlyTrend = [],
}: AdminTelemetrySplineProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const inView = useInViewOnce(containerRef);
  const hasRevenue = monthlyTrend.length > 0;
  const [mode, setMode] = useState<"signups" | "revenue">("signups");
  const activeMode = mode === "revenue" && !hasRevenue ? "signups" : mode;
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const series: SplineDatum[] = useMemo(() => {
    if (activeMode === "revenue") {
      return monthlyTrend.map((m) => ({
        key: m.month,
        label: formatShortMonth(m.month).toUpperCase(),
        fullLabel: formatShortMonth(m.month),
        value: m.amount,
        secondary: m.count,
      }));
    }
    return registrations7d.map((r) => ({
      key: r.date,
      label: formatShortDate(r.date).toUpperCase(),
      fullLabel: formatShortDate(r.date),
      value: r.count,
    }));
  }, [activeMode, monthlyTrend, registrations7d]);

  const W = 860;
  const H = 260;
  const PAD_L = 40;
  const PAD_R = 24;
  const PAD_T = 26;
  const PAD_B = 34;
  const BASE_Y = H - PAD_B;
  const PLOT_W = W - PAD_L - PAD_R;
  const PLOT_H = BASE_Y - PAD_T;

  const { coords, maxVal, linePath, areaPath, total, peak } = useMemo(() => {
    const vals = series.map((s) => s.value);
    const max = Math.max(1, ...vals);
    const sum = vals.reduce((a, b) => a + b, 0);
    const peakItem =
      series.length > 0
        ? series.reduce((best, cur) => (cur.value > best.value ? cur : best), series[0])
        : null;

    const pts = series.map((item, i) => {
      const ratioX = series.length === 1 ? 0.5 : i / (series.length - 1);
      const x = PAD_L + ratioX * PLOT_W;
      const y = BASE_Y - (item.value / max) * PLOT_H;
      return { x, y, datum: item };
    });

    const line = buildSmoothSpline(pts);
    let area = "";
    if (pts.length === 1) {
      area = `M ${PAD_L} ${BASE_Y} L ${PAD_L} ${pts[0].y} L ${W - PAD_R} ${pts[0].y} L ${W - PAD_R} ${BASE_Y} Z`;
    } else if (pts.length > 1) {
      area = `${line} L ${pts[pts.length - 1].x.toFixed(2)} ${BASE_Y} L ${pts[0].x.toFixed(2)} ${BASE_Y} Z`;
    }

    return { coords: pts, maxVal: max, linePath: line, areaPath: area, total: sum, peak: peakItem };
  }, [series, PLOT_W, PLOT_H, BASE_Y]);

  const activeIdx =
    hoverIdx !== null && hoverIdx < coords.length
      ? hoverIdx
      : Math.max(0, coords.length - 1);
  const activeCoord = coords[activeIdx];

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (coords.length === 0) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = ((e.clientX - rect.left) / Math.max(1, rect.width)) * W;
    let best = 0;
    let bestDist = Infinity;
    for (let i = 0; i < coords.length; i++) {
      const d = Math.abs(coords[i].x - relX);
      if (d < bestDist) {
        bestDist = d;
        best = i;
      }
    }
    setHoverIdx(best);
  };

  const accentStroke = activeMode === "revenue" ? "#84CC3D" : "#F5F5F5";
  const accentGrad = activeMode === "revenue" ? "#84CC3D" : "#F02B42";
  const formatVal = (v: number) =>
    activeMode === "revenue" ? formatNairaShort(v) : v.toLocaleString("en-US");

  const yTicks = [
    { val: maxVal, y: PAD_T },
    { val: Math.round(maxVal / 2), y: PAD_T + PLOT_H / 2 },
    { val: 0, y: BASE_Y },
  ];

  return (
    <div
      ref={containerRef}
      className="bg-[#141418] border border-white/[0.1] p-5 sm:p-6 flex flex-col gap-5 text-white"
    >
      {/* Header Row */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-dashed border-white/15 pb-5">
        <div className="flex flex-col gap-1.5">
          <div className="flex flex-wrap items-center gap-2 font-mono text-[10px] uppercase tracking-[0.16em] text-white/50">
            <span>01 · {activeMode === "revenue" ? "REVENUE" : "SIGNUP"} TRAJECTORY</span>
            {peak && (
              <>
                <span>·</span>
                <span className="text-white/75">PEAK {peak.label}</span>
              </>
            )}
          </div>
          <h2 className="font-display !font-medium text-xl sm:text-2xl tracking-[-0.03em] text-white">
            {activeMode === "revenue"
              ? "Monthly Dues Collected"
              : "7-Day Signups"}
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-5">
          <div className="flex items-center gap-4">
            <div>
              <div className="font-mono text-[9.5px] uppercase tracking-[0.14em] text-white/45">
                {activeMode === "revenue" ? "6M COLLECTED" : "7D SIGNUPS"}
              </div>
              <div className="font-display !font-medium text-2xl leading-tight text-white tabular-nums">
                {formatVal(total)}
              </div>
            </div>
            <div className="h-7 w-px border-r border-dashed border-white/15" />
            <div>
              <div className="font-mono text-[9.5px] uppercase tracking-[0.14em] text-white/45">
                PEAK
              </div>
              <div
                className="font-display !font-medium text-2xl leading-tight tabular-nums"
                style={{ color: activeMode === "revenue" ? "#84CC3D" : "#F02B42" }}
              >
                {peak ? formatVal(peak.value) : "0"}
              </div>
            </div>
          </div>

          {hasRevenue && (
            <div
              role="tablist"
              aria-label="Chart mode"
              className="inline-flex items-center border border-white/15 bg-white/[0.04] p-0.5"
            >
              {(
                [
                  { id: "signups", label: "7D Signups" },
                  { id: "revenue", label: "6M Revenue" },
                ] as const
              ).map((tab) => {
                const active = activeMode === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => {
                      setMode(tab.id);
                      setHoverIdx(null);
                    }}
                    className={`px-3 py-1 font-mono text-[10px] font-bold uppercase tracking-[0.1em] transition-colors cursor-pointer ${
                      active
                        ? "bg-white text-[#070707]"
                        : "text-white/60 hover:text-white"
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Interactive SVG Stage */}
      {series.length === 0 ? (
        <div className="h-[230px] flex items-center justify-center border border-dashed border-white/12 font-mono text-xs uppercase tracking-[0.14em] text-white/40">
          No {activeMode === "revenue" ? "revenue" : "registration"} data recorded yet
        </div>
      ) : (
        <div className="relative w-full">
          <svg
            viewBox={`0 0 ${W} ${H}`}
            className="w-full h-auto overflow-visible touch-pan-y select-none"
            role="img"
            aria-label={
              activeMode === "revenue"
                ? "Monthly dues collection chart"
                : "7-day signups chart"
            }
            onPointerMove={handlePointerMove}
            onPointerLeave={() => setHoverIdx(null)}
          >
            <defs>
              <linearGradient id={`iesaSplineGrad-${activeMode}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={accentGrad} stopOpacity="0.26" />
                <stop offset="70%" stopColor={accentGrad} stopOpacity="0.04" />
                <stop offset="100%" stopColor={accentGrad} stopOpacity="0" />
              </linearGradient>
            </defs>

            {/* Horizontal dashed blueprint lines */}
            {yTicks.map((t, i) => (
              <g key={`${t.y}-${i}`}>
                <line
                  x1={PAD_L}
                  x2={W - PAD_R}
                  y1={t.y}
                  y2={t.y}
                  stroke="rgba(255,255,255,0.09)"
                  strokeDasharray="4 4"
                  strokeWidth={1}
                />
                <text
                  x={PAD_L - 8}
                  y={t.y + 3}
                  textAnchor="end"
                  fill="rgba(255,255,255,0.42)"
                  fontSize="9.5"
                  fontFamily="monospace"
                >
                  {activeMode === "revenue" ? formatCompact(t.val) : t.val}
                </text>
              </g>
            ))}

            {/* Area Fill */}
            <path
              d={areaPath}
              fill={`url(#iesaSplineGrad-${activeMode})`}
              className="transition-opacity duration-700"
              style={{ opacity: inView ? 1 : 0 }}
            />

            {/* Primary Spline Curve */}
            <path
              d={linePath}
              fill="none"
              stroke={accentStroke}
              strokeWidth={2.5}
              strokeLinecap="round"
              className="transition-opacity duration-700"
              style={{ opacity: inView ? 1 : 0.25 }}
            />

            {/* Crosshair & Active Node */}
            {activeCoord && (
              <g pointerEvents="none">
                <line
                  x1={activeCoord.x}
                  x2={activeCoord.x}
                  y1={PAD_T - 6}
                  y2={BASE_Y}
                  stroke="rgba(240,43,66,0.55)"
                  strokeDasharray="3 3"
                  strokeWidth={1.2}
                />
                <circle
                  cx={activeCoord.x}
                  cy={activeCoord.y}
                  r={10}
                  fill={activeMode === "revenue" ? "rgba(132,204,61,0.22)" : "rgba(240,43,66,0.25)"}
                />
                <circle
                  cx={activeCoord.x}
                  cy={activeCoord.y}
                  r={4.5}
                  fill="#FFFFFF"
                  stroke="#141418"
                  strokeWidth={2}
                />
              </g>
            )}

            {/* X-axis ticks */}
            {coords.map((c, idx) => (
              <text
                key={`${c.datum.key}-${idx}`}
                x={c.x}
                y={H - 10}
                textAnchor={
                  coords.length === 1
                    ? "middle"
                    : idx === 0
                      ? "start"
                      : idx === coords.length - 1
                        ? "end"
                        : "middle"
                }
                fill={idx === activeIdx ? "rgba(255,255,255,0.9)" : "rgba(255,255,255,0.45)"}
                fontSize="9.5"
                fontFamily="monospace"
              >
                {c.datum.label}
              </text>
            ))}
          </svg>

          {/* Floating Tooltip on active hover */}
          {hoverIdx !== null && activeCoord && (
            <div
              className="pointer-events-none absolute top-1 z-20 -translate-x-1/2 bg-[#09090B] border border-white/20 px-3 py-2 text-white shadow-[0_12px_30px_rgba(0,0,0,0.6)]"
              style={{
                left: `${Math.min(86, Math.max(14, (activeCoord.x / W) * 100))}%`,
              }}
            >
              <div className="font-mono text-[9.5px] uppercase tracking-[0.12em] text-white/50">
                {activeCoord.datum.fullLabel}
              </div>
              <div className="font-display !font-medium text-sm text-white tabular-nums mt-0.5">
                {formatVal(activeCoord.datum.value)}
                {activeMode === "signups" ? " signups" : ""}
              </div>
              {activeMode === "revenue" && activeCoord.datum.secondary != null && (
                <div className="font-mono text-[9.5px] text-[#84CC3D] tabular-nums">
                  {activeCoord.datum.secondary} txns
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/* ─── 2. Cohort & Ecosystem Equalizer Bars ───────────────────── */

export interface AdminCohortBarsProps {
  enrollmentsByLevel: { level: string; count: number }[];
  engagement?: {
    studyGroups: number;
    resources: number;
    pressArticles: number;
    aiChats: number;
    growthEntries: number;
    events: number;
  };
}

interface BarDatum {
  key: string;
  label: string;
  axisLabel: string;
  value: number;
  note: string;
  href: string;
  color: string;
}

export function AdminCohortBars({
  enrollmentsByLevel,
  engagement,
}: AdminCohortBarsProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const inView = useInViewOnce(containerRef);
  const [mode, setMode] = useState<"levels" | "ecosystem">("levels");
  const [selectedKey, setSelectedKey] = useState<string | null>(null);

  const bars: BarDatum[] = useMemo(() => {
    if (mode === "ecosystem" && engagement) {
      return [
        {
          key: "groups",
          label: "Study Groups",
          axisLabel: "Groups",
          value: engagement.studyGroups,
          note: "Active student study circles",
          href: "/admin/teams",
          color: "#3EA898",
        },
        {
          key: "resources",
          label: "Vault Resources",
          axisLabel: "Vault",
          value: engagement.resources,
          note: "Slides, past questions & guides",
          href: "/admin/resources",
          color: "#8E74D1",
        },
        {
          key: "press",
          label: "Press Articles",
          axisLabel: "Press",
          value: engagement.pressArticles,
          note: "Published & drafted newsroom stories",
          href: "/dashboard/press",
          color: "#F02B42",
        },
        {
          key: "ai",
          label: "AI Sessions",
          axisLabel: "AI",
          value: engagement.aiChats,
          note: "IESA AI student usage records",
          href: "/admin/analytics",
          color: "#E0B434",
        },
        {
          key: "growth",
          label: "Growth Entries",
          axisLabel: "Growth",
          value: engagement.growthEntries,
          note: "Student planner & study tracker logs",
          href: "/admin/analytics",
          color: "#84CC3D",
        },
        {
          key: "events",
          label: "Events",
          axisLabel: "Events",
          value: engagement.events,
          note: "Scheduled department & alumni events",
          href: "/admin/events",
          color: "#3EA898",
        },
      ];
    }

    const palette = ["#3EA898", "#8E74D1", "#F02B42", "#84CC3D", "#E0B434"];
    return enrollmentsByLevel.map((row, idx) => ({
      key: row.level,
      label: `${row.level} Cohort`,
      axisLabel: row.level,
      value: row.count,
      note: "Active enrolled students in this level",
      href: "/admin/enrollments",
      color: palette[idx % palette.length],
    }));
  }, [mode, enrollmentsByLevel, engagement]);

  const total = useMemo(() => bars.reduce((s, b) => s + b.value, 0), [bars]);
  const maxVal = useMemo(() => Math.max(1, ...bars.map((b) => b.value)), [bars]);
  const activeBar = bars.find((b) => b.key === selectedKey) ?? bars[0] ?? null;
  const activeShare = activeBar && total > 0 ? Math.round((activeBar.value / total) * 100) : 0;

  return (
    <div
      ref={containerRef}
      className="h-full bg-[#141418] border border-white/[0.1] p-5 sm:p-6 flex flex-col justify-between gap-5 text-white"
    >
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-dashed border-white/15 pb-5">
        <div className="flex flex-col gap-1.5">
          <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-white/50">
            02 · {mode === "levels" ? "LEVEL BREAKDOWN" : "PORTAL ACTIVITY"}
          </span>
          <h3 className="font-display !font-medium text-lg sm:text-xl tracking-[-0.03em] text-white">
            Student &amp; Activity Breakdown
          </h3>
        </div>

        {engagement && (
          <div
            role="tablist"
            aria-label="Distribution matrix view"
            className="inline-flex w-fit items-center border border-white/15 bg-white/[0.04] p-0.5"
          >
            {(
              [
                { id: "levels", label: "Cohort Levels" },
                { id: "ecosystem", label: "Activity Mix" },
              ] as const
            ).map((t) => {
              const active = mode === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => {
                    setMode(t.id);
                    setSelectedKey(null);
                  }}
                  className={`px-3 py-1 font-mono text-[10px] font-bold uppercase tracking-[0.1em] transition-colors cursor-pointer ${
                    active
                      ? "bg-white text-[#070707]"
                      : "text-white/60 hover:text-white"
                  }`}
                >
                  {t.label}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Equalizer Columns */}
      {bars.length === 0 ? (
        <div className="h-[190px] flex items-center justify-center border border-dashed border-white/12 font-mono text-xs uppercase tracking-[0.14em] text-white/40">
          No records available
        </div>
      ) : (
        <div
          className="grid gap-2.5 sm:gap-3.5 items-end pt-2"
          style={{
            gridTemplateColumns: `repeat(${Math.max(1, bars.length)}, minmax(0, 1fr))`,
          }}
        >
          {bars.map((bar) => {
            const pct = bar.value > 0 ? Math.max(10, Math.round((bar.value / maxVal) * 100)) : 3;
            const isSelected = activeBar?.key === bar.key;
            return (
              <button
                key={`${mode}-${bar.key}`}
                type="button"
                onClick={() => setSelectedKey(bar.key)}
                onMouseEnter={() => setSelectedKey(bar.key)}
                className="group flex flex-col items-center gap-2 focus-visible:outline-none cursor-pointer min-w-0"
              >
                <span
                  className={`font-mono text-[11px] tabular-nums transition-colors ${
                    isSelected ? "text-[#F02B42] font-bold" : "text-white/55"
                  }`}
                >
                  {formatCompact(bar.value)}
                </span>

                <div className="relative w-full h-[168px] border border-dashed border-white/15 bg-white/[0.02] p-1 flex items-end overflow-hidden">
                  <div
                    className="w-full transition-[height,background-color] duration-500 ease-out"
                    style={{
                      height: inView ? `${pct}%` : "0%",
                      background: isSelected
                        ? `linear-gradient(to top, ${bar.color}, ${bar.color}dd)`
                        : "linear-gradient(to top, rgba(255,255,255,0.22), rgba(255,255,255,0.72))",
                    }}
                  />
                </div>

                <span
                  className={`font-mono text-[9.5px] sm:text-[10px] uppercase tracking-[0.06em] truncate max-w-full transition-colors ${
                    isSelected ? "text-white font-bold" : "text-white/50"
                  }`}
                >
                  {bar.axisLabel}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {/* Single-Elevation Inspection Footer */}
      {activeBar && (
        <div className="bg-white/[0.04] border border-white/[0.1] px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="font-mono text-[9.5px] uppercase tracking-[0.14em] text-white/50">
              {activeBar.label} · {activeShare}% Share
            </div>
            <div className="text-xs sm:text-sm font-medium text-white truncate mt-0.5">
              {activeBar.note}
            </div>
          </div>

          <Link
            href={activeBar.href}
            className="inline-flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-[#F02B42] hover:text-white transition-colors shrink-0"
          >
            <span>{activeBar.value.toLocaleString("en-US")} · Open</span>
            <ArrowRight className="h-3 w-3" />
          </Link>
        </div>
      )}
    </div>
  );
}

/* ─── 3. Treasury & Payment Allocation Ring ──────────────────── */

export interface AdminPaymentRingProps {
  paymentsByStatus: { name: string; value: number }[];
  paymentAnalytics?: {
    totalCollected: number;
    totalCollectedOnline: number;
    totalCollectedTransfer: number;
    totalExpected: number;
    collectionRate: number;
  } | null;
}

const STATUS_COLORS: Record<string, string> = {
  successful: "#3EA898",
  approved: "#84CC3D",
  completed: "#3EA898",
  active: "#3EA898",
  paid: "#84CC3D",
  pending: "#E0B434",
  open: "#E0B434",
  failed: "#F02B42",
  rejected: "#F02B42",
  closed: "#71717A",
};

const FALLBACK_RING_COLORS = ["#F02B42", "#3EA898", "#8E74D1", "#84CC3D", "#E0B434"];

export function AdminPaymentRing({
  paymentsByStatus,
  paymentAnalytics,
}: AdminPaymentRingProps) {
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInViewOnce(ref);
  const hasChannels = Boolean(paymentAnalytics && paymentAnalytics.totalCollected > 0);
  const [mode, setMode] = useState<"status" | "channels">("status");
  const activeMode = mode === "channels" && !hasChannels ? "status" : mode;
  const [hoveredId, setHoveredId] = useState<string | null>(null);

  const rawItems = useMemo(() => {
    if (activeMode === "channels" && paymentAnalytics) {
      return [
        {
          id: "online",
          label: "Online Payments",
          value: paymentAnalytics.totalCollectedOnline,
          color: "#3EA898",
          displayValue: formatNairaShort(paymentAnalytics.totalCollectedOnline),
        },
        {
          id: "transfers",
          label: "Bank Transfers",
          value: paymentAnalytics.totalCollectedTransfer,
          color: "#84CC3D",
          displayValue: formatNairaShort(paymentAnalytics.totalCollectedTransfer),
        },
      ].filter((item) => item.value > 0);
    }

    return paymentsByStatus.map((p, idx) => {
      const normalized = p.name.toLowerCase();
      return {
        id: p.name,
        label: p.name.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()),
        value: p.value,
        color: STATUS_COLORS[normalized] ?? FALLBACK_RING_COLORS[idx % FALLBACK_RING_COLORS.length],
        displayValue: p.value.toLocaleString("en-US"),
      };
    });
  }, [activeMode, paymentAnalytics, paymentsByStatus]);

  const radius = 74;
  const circumference = 2 * Math.PI * radius;

  const { total, segments } = useMemo(() => {
    const sum = rawItems.reduce((acc, item) => acc + item.value, 0);
    const result = rawItems.reduce<{
      offset: number;
      items: Array<
        (typeof rawItems)[number] & {
          percent: number;
          dashLength: number;
          dashGap: number;
          dashOffset: number;
        }
      >;
    }>(
      (acc, item) => {
        const fraction = sum > 0 ? item.value / sum : 0;
        const rawLen = fraction * circumference;
        const gapPad = rawItems.length > 1 ? 3 : 0;
        const dashLength = Math.max(0, rawLen - gapPad);
        const dashOffset = -acc.offset;
        return {
          offset: acc.offset + rawLen,
          items: [
            ...acc.items,
            {
              ...item,
              percent: Math.round(fraction * 100),
              dashLength,
              dashGap: Math.max(0, circumference - dashLength),
              dashOffset,
            },
          ],
        };
      },
      { offset: 0, items: [] },
    );
    return { total: sum, segments: result.items };
  }, [rawItems, circumference]);

  const focused = segments.find((s) => s.id === hoveredId) ?? null;

  return (
    <div
      ref={ref}
      className="h-full bg-[#141418] border border-white/[0.1] p-5 sm:p-6 flex flex-col justify-between gap-5 text-white"
    >
      <div className="border-b border-dashed border-white/15 pb-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-col gap-1.5">
          <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-white/50">
            03 · TREASURY ALLOCATION
          </span>
          <h3 className="font-display !font-medium text-lg sm:text-xl tracking-[-0.03em] text-white">
            Payment Mix
          </h3>
        </div>

        {hasChannels && (
          <div className="inline-flex border border-white/15 bg-white/[0.04] p-0.5">
            {(
              [
                { id: "status", label: "Status" },
                { id: "channels", label: "Channels" },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  setMode(t.id);
                  setHoveredId(null);
                }}
                className={`px-2.5 py-1 font-mono text-[10px] font-bold uppercase tracking-[0.1em] transition-colors cursor-pointer ${
                  activeMode === t.id
                    ? "bg-white text-[#070707]"
                    : "text-white/60 hover:text-white"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Radial Donut Stage */}
      {segments.length === 0 ? (
        <div className="h-[196px] flex items-center justify-center border border-dashed border-white/12 font-mono text-xs uppercase tracking-[0.14em] text-white/40">
          No payment data yet
        </div>
      ) : (
        <div className="relative mx-auto flex items-center justify-center w-[196px] h-[196px]">
          <svg
            viewBox="0 0 200 200"
            className="h-full w-full -rotate-90"
            role="img"
            aria-label="Payment allocation donut chart"
          >
            <circle
              cx="100"
              cy="100"
              r={radius}
              fill="none"
              stroke="rgba(255,255,255,0.08)"
              strokeWidth={18}
            />
            {segments.map((seg) => {
              const isDimmed = hoveredId !== null && hoveredId !== seg.id;
              const isHighlighted = hoveredId === seg.id;
              return (
                <circle
                  key={`${activeMode}-${seg.id}`}
                  cx="100"
                  cy="100"
                  r={radius}
                  fill="none"
                  stroke={seg.color}
                  strokeWidth={isHighlighted ? 21 : 17}
                  strokeDasharray={`${seg.dashLength} ${seg.dashGap}`}
                  strokeDashoffset={inView ? seg.dashOffset : circumference + seg.dashOffset}
                  style={{
                    opacity: inView ? (isDimmed ? 0.35 : 1) : 0.2,
                    transition: "stroke-dashoffset 900ms cubic-bezier(0.22,1,0.36,1), opacity 220ms ease, stroke-width 180ms ease",
                  }}
                  onMouseEnter={() => setHoveredId(seg.id)}
                  onMouseLeave={() => setHoveredId(null)}
                  className="cursor-pointer"
                />
              );
            })}
          </svg>

          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center px-6">
            <span className="font-mono text-[9px] uppercase tracking-[0.16em] text-white/50 truncate max-w-full">
              {focused ? focused.label : activeMode === "channels" ? "COLLECTED" : "DUES TOTAL"}
            </span>
            <span className="mt-1 font-display !font-medium text-2xl sm:text-3xl leading-none text-white tabular-nums">
              {focused
                ? `${focused.percent}%`
                : activeMode === "channels"
                  ? formatNairaShort(total)
                  : total.toLocaleString("en-US")}
            </span>
            <span className="mt-1 font-mono text-[10px] text-white/50 tabular-nums">
              {focused
                ? focused.displayValue
                : activeMode === "channels"
                  ? `${paymentAnalytics?.collectionRate ?? 0}% of target`
                  : `${segments.length} states`}
            </span>
          </div>
        </div>
      )}

      {/* Dashed-Divider Legend */}
      <div className="flex flex-col divide-y divide-dashed divide-white/10">
        {segments.map((seg) => {
          const active = hoveredId === seg.id;
          return (
            <button
              key={`${activeMode}-${seg.id}`}
              type="button"
              onMouseEnter={() => setHoveredId(seg.id)}
              onMouseLeave={() => setHoveredId(null)}
              onClick={() => setHoveredId((cur) => (cur === seg.id ? null : seg.id))}
              className={`flex items-center justify-between gap-3 py-2.5 px-2 text-left transition-colors cursor-pointer ${
                active ? "bg-white/[0.08]" : "hover:bg-white/[0.04]"
              }`}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <span
                  className="h-2.5 w-2.5 shrink-0"
                  style={{ backgroundColor: seg.color }}
                />
                <span className="truncate text-xs sm:text-[13px] font-medium text-white">
                  {seg.label}
                </span>
              </span>
              <span className="font-mono text-[11px] text-white/55 tabular-nums shrink-0">
                {seg.displayValue} · {seg.percent}%
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
