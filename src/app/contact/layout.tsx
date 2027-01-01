import type { Metadata } from "next";
import { JsonLd } from "@/components/seo/JsonLd";
import {
  buildPageMetadata,
  getBreadcrumbJsonLd,
  getCollectionPageJsonLd,
} from "@/lib/seo";

const DESCRIPTION =
  "Contact the Industrial Engineering Students' Association (IESA) at the University of Ibadan for general inquiries (info@iesaui.org), partnerships, or portal support (support@iesaui.org).";

export const metadata: Metadata = buildPageMetadata({
  title: "Contact Us",
  description: DESCRIPTION,
  path: "/contact",
});

export default function ContactLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <>
      <JsonLd
        data={[
          getCollectionPageJsonLd({
            name: "Contact IESA UI",
            description: DESCRIPTION,
            path: "/contact",
            type: "ContactPage",
          }),
          getBreadcrumbJsonLd([
            { name: "Home", path: "/" },
            { name: "Contact", path: "/contact" },
          ]),
        ]}
      />
      {children}
    </>
  );
}
