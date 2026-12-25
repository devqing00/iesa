"use client";

import Link from "next/link";
import { TACTILE_CRIMSON, TACTILE_LIGHT } from "@/components/student/StudentPrimitives";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="min-h-screen bg-[#F2F2F2] flex items-center justify-center p-6">
      <div className="w-full max-w-md bg-white border-2 border-[#070707] shadow-[6px_6px_0_0_#070707]">
        <div className="h-2 bg-[#F02B42]" />
        <div className="bg-[#070707] text-white px-7 py-5">
          <p className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-[#F02B42]">
            iesaui® · Unexpected Error
          </p>
          <h1 className="font-display font-bold text-2xl tracking-[-0.03em] mt-1">
            Something went wrong
          </h1>
        </div>
        <div className="p-7 space-y-5">
          <p className="text-sm text-black/65 leading-relaxed">
            This page ran into an unexpected problem. Try loading it again or head back home.
          </p>
          {process.env.NODE_ENV === "development" && (
            <div className="bg-[#070707] text-white/80 border-l-4 border-l-[#E0B434] p-4">
              <p className="font-mono text-[9.5px] font-bold uppercase tracking-[0.14em] text-[#E0B434] mb-1">
                Error Details
              </p>
              <p className="font-mono text-xs break-all leading-relaxed">{error.message}</p>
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
            <Link href="/" className={`${TACTILE_LIGHT} px-5 py-2.5 text-xs font-bold`}>
              Go Home
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
