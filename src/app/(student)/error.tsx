"use client";

import Link from "next/link";
import { TACTILE_CRIMSON, TACTILE_LIGHT } from "@/components/student/StudentPrimitives";

export default function DashboardError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="min-h-[60vh] bg-[#F2F2F2] flex items-center justify-center p-6">
      <div className="max-w-md w-full bg-white border-2 border-[#070707] border-t-4 border-t-[#F02B42] p-8 space-y-5">
        <div className="space-y-1.5">
          <span className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-[#F02B42]">
            Student Portal · Page Error
          </span>
          <h2 className="font-display font-bold text-2xl text-[#070707] tracking-[-0.03em]">
            Unable to load this page
          </h2>
        </div>

        <p className="text-sm text-black/65 leading-relaxed">
          Something interrupted this view. Your other dashboard pages are still available.
        </p>

        {process.env.NODE_ENV === "development" && (
          <div className="bg-[#070707] text-white/80 p-3.5 border-l-4 border-l-[#F02B42]">
            <p className="font-mono text-xs break-all">{error.message}</p>
          </div>
        )}

        <div className="flex flex-wrap gap-2.5">
          <button
            type="button"
            onClick={reset}
            className={`${TACTILE_CRIMSON} px-5 py-2.5 text-xs font-bold`}
          >
            Try Again
          </button>
          <Link href="/dashboard" className={`${TACTILE_LIGHT} px-5 py-2.5 text-xs font-bold`}>
            Back to Dashboard
          </Link>
        </div>
      </div>
    </div>
  );
}
