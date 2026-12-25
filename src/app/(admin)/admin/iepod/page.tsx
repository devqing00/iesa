import { redirect } from "next/navigation";

export default function AdminIepodRedirectPage() {
  redirect("/dashboard/iepod/manage");
}
