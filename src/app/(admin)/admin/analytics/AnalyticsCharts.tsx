"use client";

import React, { useMemo, useState } from "react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  Pie,
  PieChart,
  PolarAngleAxis,
  RadialBar,
  RadialBarChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

/* ── Palette & Shared Helpers ───────────────────────────────── */

export const SIGNAL = {
  crimson: "#F02B42",
  lime: "#84CC3D",
  teal: "#3EA898",
  gold: "#E0B434",
  violet: "#8E74D1",
  slate: "#52525B",
  paper: "#F2F2F2",
  obsidian: "#070707",
  surface: "#0B0B0E",
} as const;

const COHORT_COLORS: Record<string, string> = {
  "100L": SIGNAL.teal,
  "200L": SIGNAL.lime,
  "300L": SIGNAL.gold,
  "400L": SIGNAL.crimson,
  "500L": SIGNAL.violet,
  Alumni: "#D4D4D8",
};

function fmtNaira(amount: number): string {
  if (Math.abs(amount) >= 1_000_000) return `₦${(amount / 1_000_000).toFixed(2).replace(/\.00$/, "")}M`;
  if (Math.abs(amount) >= 1_000) return `₦${(amount / 1_000).toFixed(1).replace(/\.0$/, "")}K`;
  return `₦${Math.round(amount).toLocaleString("en-NG")}`;
}

function fmtMonthLabel(ym: string): string {
  const [y, m] = ym.split("-");
  if (!y || !m) return ym;
  return new Date(Number(y), Number(m) - 1, 1).toLocaleDateString("en-GB", { month: "short" });
}

interface TooltipPayloadEntry {
  name?: string;
  value?: number | string;
  color?: string;
  payload?: Record<string, unknown>;
}

function BrutalistTooltip({
  active,
  payload,
  label,
  valueFormatter,
}: {
  active?: boolean;
  payload?: TooltipPayloadEntry[];
  label?: string;
  valueFormatter?: (value: number, name: string, item?: Record<string, unknown>) => string;
}) {
  if (!active || !payload || payload.length === 0) return null;
  return (
    <div className="bg-[#070707] border border-white/25 border-t-2 border-t-[#F02B42] px-3.5 py-2.5 shadow-[0_14px_36px_rgba(0,0,0,0.85)] min-w-[140px]">
      {label && (
        <p className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-white/55 mb-1.5 border-b border-dashed border-white/15 pb-1">
          {label}
        </p>
      )}
      <div className="space-y-1">
        {payload.map((entry, idx) => {
          const val = Number(entry.value ?? 0);
          const name = String(entry.name || "");
          const formatted = valueFormatter
            ? valueFormatter(val, name, entry.payload)
            : val.toLocaleString("en-NG");
          return (
            <div key={`${name}-${idx}`} className="flex items-center justify-between gap-4 text-xs">
              <span className="inline-flex items-center gap-1.5 text-white/75">
                <span
                  className="h-2 w-2 shrink-0"
                  style={{ backgroundColor: entry.color || SIGNAL.teal }}
                />
                <span>{name}</span>
              </span>
              <span className="font-mono font-bold text-white tabular-nums">{formatted}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* ── 1. Growth Signups Area Chart (Daily vs Cumulative) ─────── */

export function SignupsAreaChart({ data }: { data: { date: string; count: number }[] }) {
  const [mode, setMode] = useState<"daily" | "cumulative">("daily");

  const series = useMemo(() => {
    return data.reduce<
      { date: string; label: string; daily: number; cumulative: number }[]
    >((acc, d) => {
      const prev = acc.length > 0 ? acc[acc.length - 1].cumulative : 0;
      acc.push({
        date: d.date,
        label: d.date.slice(5),
        daily: d.count,
        cumulative: prev + d.count,
      });
      return acc;
    }, []);
  }, [data]);

  const peak = useMemo(
    () => series.reduce((best, cur) => (cur.daily > best.daily ? cur : best), { label: "—", daily: 0 }),
    [series],
  );
  const stroke = mode === "daily" ? SIGNAL.teal : SIGNAL.lime;
  const gradId = mode === "daily" ? "gradDailySignups" : "gradCumSignups";

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-4 font-mono text-[10px] uppercase tracking-[0.12em] text-white/55">
          <span>
            Peak day: <strong className="text-white">{peak.daily}</strong> ({peak.label})
          </span>
          <span>
            Total: <strong className="text-[#84CC3D]">{series.length ? series[series.length - 1].cumulative : 0}</strong>
          </span>
        </div>

        <div className="inline-flex border border-white/15 bg-[#0B0B0E]">
          {(["daily", "cumulative"] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setMode(m)}
              className={`px-3 py-1.5 font-mono text-[9.5px] font-bold uppercase tracking-[0.12em] cursor-pointer transition-colors ${
                mode === m ? "bg-white text-[#070707]" : "text-white/55 hover:text-white"
              }`}
            >
              {m}
            </button>
          ))}
        </div>
      </div>

      <div className="h-[250px] w-full">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={series} margin={{ top: 10, right: 12, left: -16, bottom: 0 }}>
            <defs>
              <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={stroke} stopOpacity={0.38} />
                <stop offset="100%" stopColor={stroke} stopOpacity={0.02} />
              </linearGradient>
            </defs>
            <CartesianGrid stroke="rgba(255,255,255,0.07)" strokeDasharray="3 4" vertical={false} />
            <XAxis
              dataKey="label"
              tick={{ fill: "rgba(255,255,255,0.45)", fontSize: 10, fontFamily: "monospace" }}
              axisLine={{ stroke: "rgba(255,255,255,0.14)" }}
              tickLine={false}
              minTickGap={22}
            />
            <YAxis
              allowDecimals={false}
              tick={{ fill: "rgba(255,255,255,0.45)", fontSize: 10, fontFamily: "monospace" }}
              axisLine={false}
              tickLine={false}
            />
            <Tooltip
              cursor={{ stroke: "rgba(255,255,255,0.28)", strokeDasharray: "3 3" }}
              content={
                <BrutalistTooltip
                  valueFormatter={(v) => `${v} account${v === 1 ? "" : "s"}`}
                />
              }
            />
            <Area
              type="monotone"
              dataKey={mode}
              name={mode === "daily" ? "New Signups" : "Cumulative"}
              stroke={stroke}
              strokeWidth={2.4}
              fill={`url(#${gradId})`}
              activeDot={{ r: 5, fill: SIGNAL.crimson, stroke: "#FFFFFF", strokeWidth: 1.5 }}
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

/* ── 2. Cohort Distribution Interactive BarChart ────────────── */

export function CohortBarChart({ data }: { data: { level: string; count: number }[] }) {
  const total = useMemo(() => Math.max(1, data.reduce((s, d) => s + d.count, 0)), [data]);
  const enriched = useMemo(
    () =>
      data.map((d) => ({
        ...d,
        share: ((d.count / total) * 100).toFixed(1),
        color: COHORT_COLORS[d.level] || SIGNAL.teal,
      })),
    [data, total],
  );

  return (
    <div className="h-[260px] w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={enriched} margin={{ top: 12, right: 8, left: -16, bottom: 0 }}>
          <CartesianGrid stroke="rgba(255,255,255,0.07)" strokeDasharray="3 4" vertical={false} />
          <XAxis
            dataKey="level"
            tick={{ fill: "rgba(255,255,255,0.7)", fontSize: 10.5, fontFamily: "monospace" }}
            axisLine={{ stroke: "rgba(255,255,255,0.14)" }}
            tickLine={false}
          />
          <YAxis
            allowDecimals={false}
            tick={{ fill: "rgba(255,255,255,0.45)", fontSize: 10, fontFamily: "monospace" }}
            axisLine={false}
            tickLine={false}
          />
          <Tooltip
            cursor={{ fill: "rgba(255,255,255,0.04)" }}
            content={
              <BrutalistTooltip
                valueFormatter={(v, _n, item) => `${v.toLocaleString()} (${item?.share ?? 0}%)`}
              />
            }
          />
          <Bar dataKey="count" name="Accounts" maxBarSize={54}>
            {enriched.map((entry) => (
              <Cell key={entry.level} fill={entry.color} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

/* ── 3. Funnel Concentric Radial Gauge ──────────────────────── */

export function FunnelRadialChart({
  items,
}: {
  items: { name: string; value: number; detail: string; fill: string }[];
}) {
  const [active, setActive] = useState<number | null>(null);
  const focused = active !== null ? items[active] : items[0];

  return (
    <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-center">
      <div className="sm:col-span-6 relative h-[220px]">
        <ResponsiveContainer width="100%" height="100%">
          <RadialBarChart
            cx="50%"
            cy="50%"
            innerRadius="36%"
            outerRadius="96%"
            barSize={13}
            data={[...items].reverse()}
            startAngle={90}
            endAngle={-270}
          >
            <PolarAngleAxis type="number" domain={[0, 100]} angleAxisId={0} tick={false} />
            <RadialBar
              background={{ fill: "rgba(255,255,255,0.07)" }}
              dataKey="value"
            />
            <Tooltip
              content={
                <BrutalistTooltip valueFormatter={(v, _n, p) => `${v}% · ${p?.detail ?? ""}`} />
              }
            />
          </RadialBarChart>
        </ResponsiveContainer>
        {focused && (
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
            <span className="font-display font-medium text-2xl text-white tabular-nums">
              {focused.value}%
            </span>
            <span className="font-mono text-[8.5px] uppercase tracking-[0.12em] text-white/50 max-w-[82px] leading-tight">
              {focused.name}
            </span>
          </div>
        )}
      </div>

      <div className="sm:col-span-6 space-y-2.5">
        {items.map((item, idx) => (
          <button
            key={item.name}
            type="button"
            onMouseEnter={() => setActive(idx)}
            onFocus={() => setActive(idx)}
            onMouseLeave={() => setActive(null)}
            className={`w-full text-left border px-3 py-2.5 transition-colors cursor-pointer ${
              active === idx
                ? "bg-[#191920] border-white/40"
                : "bg-[#0B0B0E] border-white/10 hover:border-white/25"
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-2 text-xs text-white/85">
                <span className="h-2.5 w-2.5 shrink-0" style={{ backgroundColor: item.fill }} />
                <span>{item.name}</span>
              </span>
              <span className="font-mono text-xs font-bold text-white tabular-nums">
                {item.value}%
              </span>
            </div>
            <p className="font-mono text-[9.5px] text-white/45 mt-0.5 pl-4.5">{item.detail}</p>
          </button>
        ))}
      </div>
    </div>
  );
}

/* ── 4. Reusable Interactive Donut Chart ────────────────────── */

export function InteractiveDonut({
  data,
  centerLabel,
  centerValue,
  valueFormatter,
  onSliceClick,
  height = 220,
}: {
  data: { name: string; value: number; color: string; key?: string }[];
  centerLabel: string;
  centerValue: string;
  valueFormatter?: (v: number) => string;
  onSliceClick?: (item: { name: string; value: number; color: string; key?: string }) => void;
  height?: number;
}) {
  const [hovered, setHovered] = useState<number | null>(null);
  const total = useMemo(() => data.reduce((s, d) => s + d.value, 0), [data]);
  const nonZero = useMemo(() => data.filter((d) => d.value > 0), [data]);
  const activeItem = hovered !== null && nonZero[hovered] ? nonZero[hovered] : null;

  return (
    <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-center">
      <div className="sm:col-span-6 relative" style={{ height }}>
        {nonZero.length === 0 ? (
          <div className="h-full flex items-center justify-center font-mono text-[10px] uppercase tracking-[0.14em] text-white/35 border border-dashed border-white/10">
            No data yet
          </div>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie
                data={nonZero}
                dataKey="value"
                nameKey="name"
                cx="50%"
                cy="50%"
                innerRadius="62%"
                outerRadius="88%"
                paddingAngle={2}
                stroke="#0B0B0E"
                strokeWidth={2}
                onMouseEnter={(_, idx) => setHovered(idx)}
                onMouseLeave={() => setHovered(null)}
                onClick={(_, idx) => {
                  const item = nonZero[idx];
                  if (item && onSliceClick) onSliceClick(item);
                }}
                style={{ cursor: onSliceClick ? "pointer" : "default" }}
              >
                {nonZero.map((entry, idx) => (
                  <Cell
                    key={entry.name}
                    fill={entry.color}
                    fillOpacity={hovered === null || hovered === idx ? 1 : 0.4}
                  />
                ))}
              </Pie>
              <Tooltip
                content={
                  <BrutalistTooltip
                    valueFormatter={(v) => {
                      const pct = total > 0 ? ((v / total) * 100).toFixed(1) : "0";
                      return `${valueFormatter ? valueFormatter(v) : v.toLocaleString()} (${pct}%)`;
                    }}
                  />
                }
              />
            </PieChart>
          </ResponsiveContainer>
        )}
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center px-3">
          <span className="font-display font-medium text-xl text-white tabular-nums">
            {activeItem
              ? valueFormatter
                ? valueFormatter(activeItem.value)
                : activeItem.value.toLocaleString()
              : centerValue}
          </span>
          <span className="font-mono text-[8.5px] uppercase tracking-[0.12em] text-white/50 truncate max-w-[92px]">
            {activeItem ? activeItem.name : centerLabel}
          </span>
        </div>
      </div>

      <div className="sm:col-span-6 space-y-2">
        {data.map((d) => {
          const pct = total > 0 ? ((d.value / total) * 100).toFixed(1) : "0.0";
          const nzIdx = nonZero.findIndex((x) => x.name === d.name);
          return (
            <button
              key={d.name}
              type="button"
              onMouseEnter={() => nzIdx >= 0 && setHovered(nzIdx)}
              onMouseLeave={() => setHovered(null)}
              onClick={() => onSliceClick?.(d)}
              className={`w-full flex items-center justify-between gap-2 px-3 py-2 border text-left transition-colors ${
                onSliceClick ? "cursor-pointer" : "cursor-default"
              } ${
                hovered === nzIdx && nzIdx >= 0
                  ? "bg-[#191920] border-white/40"
                  : "bg-[#0B0B0E] border-white/10"
              }`}
            >
              <span className="inline-flex items-center gap-2 text-xs text-white/80 min-w-0">
                <span className="h-2.5 w-2.5 shrink-0" style={{ backgroundColor: d.color }} />
                <span className="truncate">{d.name}</span>
              </span>
              <span className="font-mono text-[10.5px] text-white tabular-nums shrink-0">
                {valueFormatter ? valueFormatter(d.value) : d.value.toLocaleString()}{" "}
                <span className="text-white/40">({pct}%)</span>
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

/* ── 5. Finance 6-Month Cashflow ComposedChart ──────────────── */

export function CashflowComposedChart({
  data,
}: {
  data: { month: string; revenue: number; expenses: number }[];
}) {
  const enriched = useMemo(
    () =>
      data.map((d) => ({
        ...d,
        label: fmtMonthLabel(d.month),
        net: d.revenue - d.expenses,
      })),
    [data],
  );

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-4 font-mono text-[10px] uppercase tracking-[0.12em] text-white/55">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 bg-[#84CC3D]" /> Collected
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 bg-[#F02B42]" /> Expenses
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-0.5 w-4 bg-[#3EA898]" /> Net Balance
        </span>
      </div>
      <div className="h-[250px] w-full">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={enriched} margin={{ top: 10, right: 12, left: -8, bottom: 0 }}>
            <CartesianGrid stroke="rgba(255,255,255,0.07)" strokeDasharray="3 4" vertical={false} />
            <XAxis
              dataKey="label"
              tick={{ fill: "rgba(255,255,255,0.6)", fontSize: 10, fontFamily: "monospace" }}
              axisLine={{ stroke: "rgba(255,255,255,0.14)" }}
              tickLine={false}
            />
            <YAxis
              tickFormatter={(v: number) => (v === 0 ? "₦0" : fmtNaira(v))}
              tick={{ fill: "rgba(255,255,255,0.45)", fontSize: 9.5, fontFamily: "monospace" }}
              axisLine={false}
              tickLine={false}
            />
            <Tooltip
              cursor={{ fill: "rgba(255,255,255,0.04)" }}
              content={<BrutalistTooltip valueFormatter={(v) => fmtNaira(v)} />}
            />
            <Bar dataKey="revenue" name="Collected" fill={SIGNAL.lime} maxBarSize={28} />
            <Bar dataKey="expenses" name="Expenses" fill={SIGNAL.crimson} maxBarSize={28} />
            <Line
              type="monotone"
              dataKey="net"
              name="Net"
              stroke={SIGNAL.teal}
              strokeWidth={2.2}
              dot={{ r: 3.5, fill: SIGNAL.teal, stroke: "#070707", strokeWidth: 1.5 }}
            />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

/* ── 6. Due-by-Due Stacked Collection BarChart ──────────────── */

export function DuesCollectionChart({
  data,
}: {
  data: {
    id: string;
    title: string;
    amount: number;
    mandatory: boolean;
    paidCount: number;
    targetCount: number;
    rate: number;
  }[];
}) {
  const chartData = useMemo(
    () =>
      data.map((d) => ({
        name: d.title.length > 22 ? `${d.title.slice(0, 21)}…` : d.title,
        fullTitle: d.title,
        paid: d.paidCount,
        remaining: Math.max(0, d.targetCount - d.paidCount),
        rate: d.rate,
        amount: d.amount,
        mandatory: d.mandatory,
      })),
    [data],
  );

  if (chartData.length === 0) {
    return <p className="text-xs text-white/45 py-6">No payment dues configured for the active session.</p>;
  }

  const height = Math.max(200, chartData.length * 46);

  return (
    <div style={{ height }} className="w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={chartData} layout="vertical" margin={{ top: 6, right: 20, left: 10, bottom: 6 }}>
          <CartesianGrid stroke="rgba(255,255,255,0.06)" strokeDasharray="3 4" horizontal={false} />
          <XAxis
            type="number"
            allowDecimals={false}
            tick={{ fill: "rgba(255,255,255,0.45)", fontSize: 10, fontFamily: "monospace" }}
            axisLine={{ stroke: "rgba(255,255,255,0.14)" }}
            tickLine={false}
          />
          <YAxis
            type="category"
            dataKey="name"
            width={150}
            tick={{ fill: "rgba(255,255,255,0.8)", fontSize: 10.5 }}
            axisLine={false}
            tickLine={false}
          />
          <Tooltip
            cursor={{ fill: "rgba(255,255,255,0.04)" }}
            content={
              <BrutalistTooltip
                valueFormatter={(v, name, p) =>
                  name === "Paid"
                    ? `${v} (${p?.rate ?? 0}%) · ${fmtNaira(Number(p?.amount || 0))}`
                    : `${v} left`
                }
              />
            }
          />
          <Bar dataKey="paid" name="Paid" stackId="a" barSize={20}>
            {chartData.map((d) => (
              <Cell key={d.fullTitle} fill={d.mandatory ? SIGNAL.lime : SIGNAL.violet} />
            ))}
          </Bar>
          <Bar dataKey="remaining" name="Remaining" stackId="a" fill="rgba(255,255,255,0.12)" barSize={20} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

/* ── 7. Generic Interactive Horizontal BarChart ─────────────── */

export function RankedBarChart({
  data,
  color = SIGNAL.violet,
  valueLabel = "Users",
  height,
}: {
  data: { label: string; value: number; color?: string }[];
  color?: string;
  valueLabel?: string;
  height?: number;
}) {
  const sorted = useMemo(() => [...data].sort((a, b) => b.value - a.value), [data]);
  const computedH = height ?? Math.max(200, sorted.length * 38);

  if (sorted.length === 0) {
    return (
      <div className="py-10 text-center font-mono text-[10px] uppercase tracking-[0.14em] text-white/35 border border-dashed border-white/10">
        No activity recorded yet
      </div>
    );
  }

  return (
    <div style={{ height: computedH }} className="w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={sorted} layout="vertical" margin={{ top: 4, right: 20, left: 6, bottom: 4 }}>
          <CartesianGrid stroke="rgba(255,255,255,0.06)" strokeDasharray="3 4" horizontal={false} />
          <XAxis
            type="number"
            allowDecimals={false}
            tick={{ fill: "rgba(255,255,255,0.45)", fontSize: 10, fontFamily: "monospace" }}
            axisLine={{ stroke: "rgba(255,255,255,0.14)" }}
            tickLine={false}
          />
          <YAxis
            type="category"
            dataKey="label"
            width={126}
            tick={{ fill: "rgba(255,255,255,0.8)", fontSize: 10, fontFamily: "monospace" }}
            axisLine={false}
            tickLine={false}
          />
          <Tooltip
            cursor={{ fill: "rgba(255,255,255,0.04)" }}
            content={<BrutalistTooltip valueFormatter={(v) => v.toLocaleString()} />}
          />
          <Bar dataKey="value" name={valueLabel} barSize={18}>
            {sorted.map((item) => (
              <Cell key={item.label} fill={item.color || color} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

/* ── 8. Single Mini Radial Gauge (Programs & Ops) ───────────── */

export function MiniGauge({
  label,
  value,
  sublabel,
  color,
}: {
  label: string;
  value: number;
  sublabel: string;
  color: string;
}) {
  const clamped = Math.max(0, Math.min(100, Math.round(value)));
  const data = [{ name: label, value: clamped, fill: color }];
  return (
    <div className="bg-[#0B0B0E] border border-white/10 p-3 flex items-center gap-3">
      <div className="relative h-16 w-16 shrink-0">
        <ResponsiveContainer width="100%" height="100%">
          <RadialBarChart
            cx="50%"
            cy="50%"
            innerRadius="68%"
            outerRadius="100%"
            barSize={7}
            data={data}
            startAngle={90}
            endAngle={-270}
          >
            <PolarAngleAxis type="number" domain={[0, 100]} angleAxisId={0} tick={false} />
            <RadialBar background={{ fill: "rgba(255,255,255,0.08)" }} dataKey="value" />
          </RadialBarChart>
        </ResponsiveContainer>
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <span className="font-mono text-[11px] font-bold text-white tabular-nums">{clamped}%</span>
        </div>
      </div>
      <div className="min-w-0">
        <p className="font-mono text-[9.5px] font-bold uppercase tracking-[0.12em] text-white/75 truncate">
          {label}
        </p>
        <p className="font-mono text-[9.5px] text-white/45 mt-0.5 truncate">{sublabel}</p>
      </div>
    </div>
  );
}
