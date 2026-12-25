import type { Metadata } from "next";
import { AboutPageView } from "@/components/about/AboutPageView";

export const metadata: Metadata = {
  title: "About IESA® | Industrial & Production Engineering · University of Ibadan",
  description:
    "Discover the mission, philosophy, milestones, and student leadership driving IESA at the University of Ibadan.",
};

export default function AboutPage() {
  return <AboutPageView />;
}
