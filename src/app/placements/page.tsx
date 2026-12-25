import React from "react";
import { LandingHeader } from "@/components/landing/LandingHeader";
import { LandingFooter } from "@/components/landing/LandingFooter";
import {
  NeidenCursor,
  ProgressiveBottomBlur,
  ScrollEdgeProgressAndTopBtn,
  SmoothScrollController,
} from "@/components/landing/MotionPrimitives";
import { PlacementsDirectory } from "@/components/placements/PlacementsDirectory";
import "@/styles/neiden.css";

export default function PublicPlacementsPage() {
  return (
    <div className="nd-root nd-font-sans relative min-h-screen bg-[#070707] text-white selection:bg-[#F02B42] selection:text-white overflow-x-clip">
      <SmoothScrollController />
      <NeidenCursor />
      <ProgressiveBottomBlur />
      <ScrollEdgeProgressAndTopBtn />
      <LandingHeader />

      <main id="main-content" className="relative pt-14 sm:pt-16">
        <PlacementsDirectory variant="public" />
      </main>

      <LandingFooter />
    </div>
  );
}
