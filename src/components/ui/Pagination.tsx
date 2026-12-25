"use client";

interface PaginationProps {
  page: number;
  totalPages: number;
  onPage: (p: number) => void;
  className?: string;
  variant?: "light" | "dark";
}

export default function Pagination({
  page,
  totalPages,
  onPage,
  className = "",
  variant = "light",
}: PaginationProps) {
  if (totalPages <= 1) return null;

  // Build page window: show up to 5 pages centred on current
  const pages: (number | "…")[] = [];
  if (totalPages <= 7) {
    for (let i = 1; i <= totalPages; i++) pages.push(i);
  } else {
    pages.push(1);
    if (page > 3) pages.push("…");
    for (let i = Math.max(2, page - 1); i <= Math.min(totalPages - 1, page + 1); i++) pages.push(i);
    if (page < totalPages - 2) pages.push("…");
    pages.push(totalPages);
  }

  const btn = (label: string | number, target: number, active = false, disabled = false) => (
    <button
      key={`${label}-${target}`}
      type="button"
      onClick={() => !disabled && onPage(target)}
      disabled={disabled}
      className={
        variant === "dark"
          ? [
              "h-9 min-w-[2.25rem] px-2.5 border font-mono text-xs font-bold transition-colors",
              active
                ? "bg-white border-white text-[#070707]"
                : disabled
                  ? "bg-white/[0.02] border-white/10 text-white/25 cursor-not-allowed"
                  : "bg-[#141418] border-white/15 text-white/75 hover:border-white/45 hover:text-white cursor-pointer",
            ].join(" ")
          : [
              "h-9 min-w-[2.25rem] px-2 rounded-xl border-[3px] font-display font-black text-sm transition-all",
              active
                ? "bg-navy border-lime text-snow"
                : disabled
                  ? "bg-ghost border-cloud text-slate cursor-not-allowed"
                  : "bg-snow border-navy text-navy hover:bg-ghost press-3 press-black",
            ].join(" ")
      }
    >
      {label}
    </button>
  );

  return (
    <div className={`flex items-center justify-center gap-1.5 ${className}`}>
      {btn("‹", page - 1, false, page === 1)}
      {pages.map((p, i) =>
        p === "…" ? (
          <span
            key={`ellipsis-${i}`}
            className={`h-9 min-w-[2.25rem] flex items-center justify-center font-bold text-sm ${
              variant === "dark" ? "text-white/35 font-mono" : "text-slate"
            }`}
          >
            …
          </span>
        ) : (
          btn(p, p as number, p === page)
        )
      )}
      {btn("›", page + 1, false, page === totalPages)}
    </div>
  );
}
