import { redirect } from "next/navigation";

export default function AdminTimpRedirectPage() {
  redirect("/dashboard/timp/manage");
}
