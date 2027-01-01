"use client";

import { Suspense } from "react";
import { GearSpinner } from "@/components/ui/GearSpinner";
import { ReceiptViewer } from "@/components/payments/ReceiptViewer";

export default function ReceiptPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-[60vh] bg-[#F2F2F2] flex items-center justify-center">
          <GearSpinner size={30} className="text-[#070707]" label="Loading receipt" />
        </div>
      }
    >
      <ReceiptViewer
        fallbackHref="/dashboard/payments"
        fallbackLabel="Back to Payments"
        receiptPath="/dashboard/receipt"
      />
    </Suspense>
  );
}
