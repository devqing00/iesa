import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "IT & SIWES Placement Directory | IESA UI",
  description:
    "Searchable reference guide of companies where University of Ibadan Industrial & Production Engineering seniors completed 400L IT, 300L SIWES, and 200L SWEP.",
};

export default function PlacementsLayout({ children }: { children: React.ReactNode }) {
  return children;
}
