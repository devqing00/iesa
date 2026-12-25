import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Alumni Network | IESA UI",
  description:
    "Connect with University of Ibadan Industrial & Production Engineering graduates, explore career spotlights, and partner with UI IPE.",
  openGraph: {
    title: "Alumni Network | IESA UI",
    description:
      "Graduated UI Industrial & Production Engineers, mentorship, referrals, and open chapter partnerships.",
  },
};

export default function AlumniNetworkLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
