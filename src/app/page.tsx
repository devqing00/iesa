import type { Metadata } from "next";
import { LandingPage } from "@/components/landing/LandingPage";
import { JsonLd } from "@/components/seo/JsonLd";
import { HOME_FAQS } from "@/lib/homeFaqs";
import { buildPageMetadata, getFaqJsonLd } from "@/lib/seo";

export const metadata: Metadata = {
  ...buildPageMetadata({
    title: "IESA UI — Industrial Engineering Students' Association, University of Ibadan",
    description:
      "Official platform of the Industrial Engineering Students' Association, Department of Industrial & Production Engineering, University of Ibadan. Access study resources, IEPOD, IT & SIWES placements, events, and press.",
    path: "/",
  }),
  title: {
    absolute:
      "IESA UI — Industrial Engineering Students' Association, University of Ibadan",
  },
};

export default function Home() {
  return (
    <>
      <JsonLd
        data={getFaqJsonLd(
          HOME_FAQS.map((item) => ({
            question: item.q,
            answer: item.a,
          })),
        )}
      />
      <LandingPage />
    </>
  );
}
