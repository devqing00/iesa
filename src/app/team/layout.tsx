import type { Metadata } from "next";
import { JsonLd } from "@/components/seo/JsonLd";
import { buildPageMetadata, getBreadcrumbJsonLd } from "@/lib/seo";

export const metadata: Metadata = buildPageMetadata({
  title: "Leadership Team & Executives",
  description:
    "Meet the active-session IESA UI leadership — Central Executive Council, Class Representatives, and Unit Heads serving Industrial & Production Engineering at the University of Ibadan.",
  path: "/team",
});

export default function TeamLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <>
      <JsonLd
        data={getBreadcrumbJsonLd([
          { name: "Home", path: "/" },
          { name: "Leadership Team", path: "/team" },
        ])}
      />
      {children}
    </>
  );
}
