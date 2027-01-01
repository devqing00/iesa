"use client";

import { Suspense } from "react";
import { GearSpinner } from "@/components/ui/GearSpinner";
import { ReceiptViewer } from "@/components/payments/ReceiptViewer";

export default function AlumniReceiptPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-[60vh] bg-[#F2F2F2] flex items-center justify-center">
          <GearSpinner size={30} className="text-[#070707]" label="Loading receipt" />
        </div>
      }
    >
      <ReceiptViewer
        fallbackHref="/alumni/dues"
        fallbackLabel="Back to Dues & Receipts"
        receiptPath="/alumni/receipt"
      />
    </Suspense>
  );
}
