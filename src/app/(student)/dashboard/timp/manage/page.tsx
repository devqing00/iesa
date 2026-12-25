"use client";

import { withAuth } from "@/lib/withAuth";
import { AdminTimpPage } from "@/components/timp/AdminTimpPortal";

function StudentTimpManagePage() {
  return <AdminTimpPage />;
}

export default withAuth(StudentTimpManagePage, {
  anyPermission: ["timp:manage"],
});
