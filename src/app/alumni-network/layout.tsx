import type { Metadata } from "next";
import { JsonLd } from "@/components/seo/JsonLd";
import { buildPageMetadata, getBreadcrumbJsonLd } from "@/lib/seo";

export const metadata: Metadata = buildPageMetadata({
  title: "Alumni Network",
  description:
    "Connect with University of Ibadan Industrial & Production Engineering graduates, explore career spotlights, mentorship programs, and talent partnerships with UI IPE.",
  path: "/alumni-network",
});

export default function AlumniNetworkLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <>
      <JsonLd
        data={getBreadcrumbJsonLd([
          { name: "Home", path: "/" },
          { name: "Alumni Network", path: "/alumni-network" },
        ])}
      />
      {children}
    </>
  );
}
