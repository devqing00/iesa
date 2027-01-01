import type { Metadata } from "next";
import { JsonLd } from "@/components/seo/JsonLd";
import { buildPageMetadata, getBreadcrumbJsonLd } from "@/lib/seo";

export const metadata: Metadata = buildPageMetadata({
  title: "Our History",
  description:
    "Explore the history and milestones of the Industrial Engineering Students' Association at the University of Ibadan from 2018 to the present session.",
  path: "/history",
});

export default function HistoryLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <>
      <JsonLd
        data={getBreadcrumbJsonLd([
          { name: "Home", path: "/" },
          { name: "History", path: "/history" },
        ])}
      />
      {children}
    </>
  );
}
