import type { Metadata } from "next";
import { JsonLd } from "@/components/seo/JsonLd";
import {
  buildPageMetadata,
  getBreadcrumbJsonLd,
  getCollectionPageJsonLd,
} from "@/lib/seo";

const DESCRIPTION =
  "Browse upcoming and past events from the Industrial Engineering Students' Association at the University of Ibadan — workshops, industrial visits, seminars, conferences, and socials.";

export const metadata: Metadata = buildPageMetadata({
  title: "Events",
  description: DESCRIPTION,
  path: "/events",
});

export default function EventsLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <>
      <JsonLd
        data={[
          getCollectionPageJsonLd({
            name: "IESA UI Events",
            description: DESCRIPTION,
            path: "/events",
            type: "CollectionPage",
          }),
          getBreadcrumbJsonLd([
            { name: "Home", path: "/" },
            { name: "Events", path: "/events" },
          ]),
        ]}
      />
      {children}
    </>
  );
}
