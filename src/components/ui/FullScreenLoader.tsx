"use client";

import { usePathname } from "next/navigation";
import { EcosystemKind, EcosystemPreloaderView, getEcosystemFromPath } from "./EcosystemRouteTransition";

type FullScreenLoaderProps = {
  size?: "sm" | "md";
  label?: string;
  ecosystem?: EcosystemKind;
};

export default function FullScreenLoader({ label, ecosystem }: FullScreenLoaderProps) {
  const pathname = usePathname();
  const eco = ecosystem ?? getEcosystemFromPath(pathname);
  const slug = label ? label.replace(/\.\.\.$/, "").trim().toUpperCase() : undefined;

  return <EcosystemPreloaderView ecosystem={eco} pct={68} targetSlug={slug} />;
}
