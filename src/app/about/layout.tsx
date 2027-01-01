import type { Metadata } from "next";
import { JsonLd } from "@/components/seo/JsonLd";
import {
  buildPageMetadata,
  getBreadcrumbJsonLd,
  getCollectionPageJsonLd,
} from "@/lib/seo";

const DESCRIPTION =
  "Learn about the Industrial Engineering Students' Association at the University of Ibadan — our mission, academic structure, student initiatives, and impact across the Department of Industrial & Production Engineering.";

export const metadata: Metadata = buildPageMetadata({
  title: "About IESA",
  description: DESCRIPTION,
  path: "/about",
});

export default function AboutLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <>
      <JsonLd
        data={[
          getCollectionPageJsonLd({
            name: "About IESA UI",
            description: DESCRIPTION,
            path: "/about",
            type: "AboutPage",
          }),
          getBreadcrumbJsonLd([
            { name: "Home", path: "/" },
            { name: "About", path: "/about" },
          ]),
        ]}
      />
      {children}
    </>
  );
}
