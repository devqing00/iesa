"use client";

import { withAuth } from "@/lib/withAuth";
import { ClassRepPortal } from "@/components/class-rep/ClassRepPortal";

function StudentClassRepPage() {
  return <ClassRepPortal />;
}

export default withAuth(StudentClassRepPage, {
  requiredPermission: "class_rep:view_cohort",
});
