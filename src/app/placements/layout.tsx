import type { Metadata } from "next";
import { JsonLd } from "@/components/seo/JsonLd";
import {
  buildPageMetadata,
  getBreadcrumbJsonLd,
  getCollectionPageJsonLd,
} from "@/lib/seo";

const DESCRIPTION =
  "Searchable reference guide of companies where University of Ibadan Industrial & Production Engineering seniors completed 400L IT, 300L SIWES, and 200L SWEP placements. Filter by location, sector, and program.";

export const metadata: Metadata = buildPageMetadata({
  title: "IT & SIWES Placement Directory",
  description: DESCRIPTION,
  path: "/placements",
  keywords: [
    "UI IPE IT Placement Directory",
    "SIWES Industrial Engineering Nigeria",
    "400L IT University of Ibadan",
    "300L SIWES Companies Lagos Ibadan",
    "SWEP Industrial Engineering UI",
  ],
});

export default function PlacementsLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <>
      <JsonLd
        data={[
          getCollectionPageJsonLd({
            name: "IT & SIWES Placement Directory — IESA UI",
            description: DESCRIPTION,
            path: "/placements",
            type: "CollectionPage",
          }),
          getBreadcrumbJsonLd([
            { name: "Home", path: "/" },
            { name: "IT & SIWES Placement Directory", path: "/placements" },
          ]),
        ]}
      />
      {children}
    </>
  );
}
