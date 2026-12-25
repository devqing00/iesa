"use client";

import Link from "next/link";
import { TACTILE_CRIMSON, TACTILE_SNOW } from "@/components/student/StudentPrimitives";

export default function AdminError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="min-h-[420px] bg-[#121215] border border-white/[0.12] border-t-[3px] border-t-[#F02B42] text-white flex items-center justify-center px-6 py-16">
      <div className="max-w-lg w-full space-y-6">
        <div className="space-y-2">
          <p className="font-mono text-[10px] font-bold uppercase tracking-[0.18em] text-[#F02B42]">
            Admin Console · Error Boundary
          </p>
          <h2 className="font-display !font-medium text-2xl sm:text-3xl tracking-[-0.03em] text-white">
            Something interrupted this view
          </h2>
          <p className="text-sm text-white/60 leading-relaxed">
            This admin page encountered an unexpected issue. You can retry loading it or return to the overview console.
          </p>
        </div>

        {process.env.NODE_ENV === "development" && (
          <div className="bg-[#09090B] border border-white/15 p-4">
            <p className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[#F02B42] mb-1.5">
              Diagnostic Message
            </p>
            <p className="text-xs font-mono text-white/80 break-all leading-relaxed">
              {error.message}
            </p>
          </div>
        )}

        <div className="flex flex-wrap items-center">
          <button
            type="button"
            onClick={reset}
            className={`${TACTILE_CRIMSON} nd-tactile-join-left px-6 py-2.5 text-[11px] font-mono font-bold uppercase tracking-[0.12em] cursor-pointer`}
          >
            Try Again
          </button>
          <Link
            href="/admin/dashboard"
            className={`${TACTILE_SNOW} nd-tactile-join-right px-6 py-2.5 text-[11px] font-mono font-bold uppercase tracking-[0.12em]`}
          >
            Admin Overview →
          </Link>
        </div>
      </div>
    </div>
  );
}
