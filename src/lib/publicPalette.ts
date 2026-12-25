export type PublicSignalKey =
  | "crimson"
  | "lime"
  | "teal"
  | "lavender"
  | "sunny"
  | "coral";

export interface PublicSignalToken {
  key: PublicSignalKey;
  hex: string;
  deepHex: string;
  shadowHex: string;
  badgeCls: string;
  softTagCls: string;
  barCls: string;
  depthCls: string;
  tactileCls: string;
  textLightCls: string;
  textDarkCls: string;
  hoverTextLightCls: string;
  hoverBadgeCls: string;
  activeBorderCls: string;
}

/**
 * Refined, eye-suiting architectural signal palette for public pages.
 * Calibrated to harmonize with Obsidian (#070707 / #111111) and Drafting Paper (#F5F5F5 / #FFFFFF).
 */
export const PUBLIC_SIGNALS: Record<PublicSignalKey, PublicSignalToken> = {
  crimson: {
    key: "crimson",
    hex: "#F02B42",
    deepHex: "#B8182C",
    shadowHex: "#941425",
    badgeCls: "bg-[#F02B42] text-white",
    softTagCls: "border-[#F02B42]/35 bg-[#FDF1F3] text-[#9E1426]",
    barCls: "bg-[#F02B42]",
    depthCls: "nd-depth-crimson",
    tactileCls: "nd-tactile nd-tactile-crimson",
    textLightCls: "text-[#B8182C]",
    textDarkCls: "text-[#F02B42]",
    hoverTextLightCls: "group-hover:text-[#B8182C]",
    hoverBadgeCls: "group-hover:bg-[#F02B42] group-hover:text-white",
    activeBorderCls: "border-[#F02B42]",
  },
  lime: {
    key: "lime",
    hex: "#84CC3D",
    deepHex: "#375B10",
    shadowHex: "#4A781A",
    badgeCls: "bg-[#84CC3D] text-[#070707]",
    softTagCls: "border-[#84CC3D]/55 bg-[#F2F7EB] text-[#2D4B0C]",
    barCls: "bg-[#84CC3D]",
    depthCls: "nd-depth-lime",
    tactileCls: "nd-tactile nd-tactile-lime",
    textLightCls: "text-[#375B10]",
    textDarkCls: "text-[#84CC3D]",
    hoverTextLightCls: "group-hover:text-[#375B10]",
    hoverBadgeCls: "group-hover:bg-[#84CC3D] group-hover:text-[#070707]",
    activeBorderCls: "border-[#84CC3D]",
  },
  teal: {
    key: "teal",
    hex: "#3EA898",
    deepHex: "#15574D",
    shadowHex: "#1E665B",
    badgeCls: "bg-[#3EA898] text-[#070707]",
    softTagCls: "border-[#3EA898]/50 bg-[#ECF6F4] text-[#114A42]",
    barCls: "bg-[#3EA898]",
    depthCls: "nd-depth-teal",
    tactileCls: "nd-tactile nd-tactile-teal",
    textLightCls: "text-[#15574D]",
    textDarkCls: "text-[#3EA898]",
    hoverTextLightCls: "group-hover:text-[#15574D]",
    hoverBadgeCls: "group-hover:bg-[#3EA898] group-hover:text-[#070707]",
    activeBorderCls: "border-[#3EA898]",
  },
  lavender: {
    key: "lavender",
    hex: "#8E74D1",
    deepHex: "#4B3682",
    shadowHex: "#523E8A",
    badgeCls: "bg-[#8E74D1] text-white",
    softTagCls: "border-[#8E74D1]/45 bg-[#F4F1FA] text-[#3F2D70]",
    barCls: "bg-[#8E74D1]",
    depthCls: "nd-depth-lavender",
    tactileCls: "nd-tactile nd-tactile-lavender",
    textLightCls: "text-[#4B3682]",
    textDarkCls: "text-[#A792E0]",
    hoverTextLightCls: "group-hover:text-[#4B3682]",
    hoverBadgeCls: "group-hover:bg-[#8E74D1] group-hover:text-white",
    activeBorderCls: "border-[#8E74D1]",
  },
  sunny: {
    key: "sunny",
    hex: "#E0B434",
    deepHex: "#6F5300",
    shadowHex: "#8C6C10",
    badgeCls: "bg-[#E0B434] text-[#070707]",
    softTagCls: "border-[#E0B434]/60 bg-[#FBF7EA] text-[#5C4400]",
    barCls: "bg-[#E0B434]",
    depthCls: "nd-depth-sunny",
    tactileCls: "nd-tactile nd-tactile-sunny",
    textLightCls: "text-[#6F5300]",
    textDarkCls: "text-[#E0B434]",
    hoverTextLightCls: "group-hover:text-[#6F5300]",
    hoverBadgeCls: "group-hover:bg-[#E0B434] group-hover:text-[#070707]",
    activeBorderCls: "border-[#E0B434]",
  },
  coral: {
    key: "coral",
    hex: "#D96846",
    deepHex: "#872E15",
    shadowHex: "#8A371E",
    badgeCls: "bg-[#D96846] text-[#070707]",
    softTagCls: "border-[#D96846]/45 bg-[#FBF1EE] text-[#7A2912]",
    barCls: "bg-[#D96846]",
    depthCls: "nd-depth-coral",
    tactileCls: "nd-tactile nd-tactile-coral",
    textLightCls: "text-[#872E15]",
    textDarkCls: "text-[#E07F60]",
    hoverTextLightCls: "group-hover:text-[#872E15]",
    hoverBadgeCls: "group-hover:bg-[#D96846] group-hover:text-[#070707]",
    activeBorderCls: "border-[#D96846]",
  },
};

export const SIGNAL_SEQUENCE: PublicSignalKey[] = [
  "crimson",
  "lime",
  "teal",
  "lavender",
  "sunny",
  "coral",
];

export function getSignalByIndex(idx: number): PublicSignalToken {
  const key =
    SIGNAL_SEQUENCE[
      ((idx % SIGNAL_SEQUENCE.length) + SIGNAL_SEQUENCE.length) %
        SIGNAL_SEQUENCE.length
    ];
  return PUBLIC_SIGNALS[key];
}

export function getArticleCategorySignal(category?: string): PublicSignalToken {
  const norm = (category || "").trim().toLowerCase();
  switch (norm) {
    case "feature":
      return PUBLIC_SIGNALS.lavender;
    case "event_coverage":
    case "news":
      return PUBLIC_SIGNALS.crimson;
    case "academic":
    case "campus_life":
      return PUBLIC_SIGNALS.teal;
    case "interview":
      return PUBLIC_SIGNALS.sunny;
    case "tech":
    case "sports":
      return PUBLIC_SIGNALS.lime;
    case "opinion":
      return PUBLIC_SIGNALS.coral;
    default:
      return PUBLIC_SIGNALS.lavender;
  }
}

export function getEventCategorySignal(category?: string): PublicSignalToken {
  const upper = (category || "").trim().toUpperCase();
  if (upper.includes("IEPOD") || upper.includes("CONFERENCE")) {
    return PUBLIC_SIGNALS.crimson;
  }
  if (
    upper.includes("WORKSHOP") ||
    upper.includes("TECH") ||
    upper.includes("CLINIC")
  ) {
    return PUBLIC_SIGNALS.lime;
  }
  if (
    upper.includes("TOUR") ||
    upper.includes("INDUSTRIAL") ||
    upper.includes("PLANT")
  ) {
    return PUBLIC_SIGNALS.teal;
  }
  if (
    upper.includes("ACADEMIC") ||
    upper.includes("SEMINAR") ||
    upper.includes("ORIENTATION")
  ) {
    return PUBLIC_SIGNALS.lavender;
  }
  if (
    upper.includes("SOCIAL") ||
    upper.includes("DINNER") ||
    upper.includes("AWARD")
  ) {
    return PUBLIC_SIGNALS.sunny;
  }
  return PUBLIC_SIGNALS.coral;
}
