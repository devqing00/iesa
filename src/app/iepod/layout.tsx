import type { Metadata } from "next";
import { JsonLd } from "@/components/seo/JsonLd";
import { buildPageMetadata, getBreadcrumbJsonLd } from "@/lib/seo";

export const metadata: Metadata = buildPageMetadata({
  title: "IEPOD Hub",
  description:
    "Industrial Engineering Product & Open Day (IEPOD) at the University of Ibadan — discover your engineering niche, build a team, meet industry leaders, and tackle real case challenges.",
  path: "/iepod",
  keywords: [
    "IEPOD",
    "IEPOD UI",
    "Industrial Engineering Open Day",
    "University of Ibadan Engineering Hackathon",
    "IESA UI IEPOD",
  ],
});

export default function IepodLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <>
      <JsonLd
        data={getBreadcrumbJsonLd([
          { name: "Home", path: "/" },
          { name: "IEPOD Hub", path: "/iepod" },
        ])}
      />
      {children}
    </>
  );
}
