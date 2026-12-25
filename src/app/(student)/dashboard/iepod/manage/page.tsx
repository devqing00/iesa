"use client";

import { withAuth } from "@/lib/withAuth";
import { AdminIepodPage } from "@/components/iepod/AdminIepodPortal";

function StudentIepodManagePage() {
  return <AdminIepodPage />;
}

export default withAuth(StudentIepodManagePage, {
  anyPermission: ["iepod:manage", "iepod:view"],
});
