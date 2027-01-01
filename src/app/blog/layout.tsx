import type { Metadata } from "next";
import { JsonLd } from "@/components/seo/JsonLd";
import {
  buildPageMetadata,
  getBreadcrumbJsonLd,
  getCollectionPageJsonLd,
} from "@/lib/seo";

const DESCRIPTION =
  "News, technical articles, student stories, and departmental updates published by IESA Press at the University of Ibadan.";

export const metadata: Metadata = buildPageMetadata({
  title: "Blog & Press",
  description: DESCRIPTION,
  path: "/blog",
});

export default function BlogLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <>
      <JsonLd
        data={[
          getCollectionPageJsonLd({
            name: "IESA UI Press & Blog",
            description: DESCRIPTION,
            path: "/blog",
            type: "Blog",
          }),
          getBreadcrumbJsonLd([
            { name: "Home", path: "/" },
            { name: "Blog & Press", path: "/blog" },
          ]),
        ]}
      />
      {children}
    </>
  );
}
