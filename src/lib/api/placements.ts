/**
 * IT & SIWES Placement Directory API Client
 * Primary audience: 300L & 400L UI IPE students (with optional alumni contributions).
 */

import { getApiUrl } from "./client";

export type ProgramType = "IT 400L" | "SIWES 300L" | "SWEP 200L";
export type PlacementStatus = "pending" | "approved" | "rejected";

export interface PlacementEntry {
  id: string;
  companyName: string;
  companyNormalized: string;
  state: string;
  area: string;
  specialization: string;
  programType: ProgramType;
  roleTitle: string;
  sessionCompleted: string;
  applicationMethod: string;
  applicationWindow: string;
  stipendBand: string;
  tips: string;
  contributorLevel: string;
  shareContact: boolean;
  contactName: string;
  contactInfo: string;
  status: PlacementStatus;
  createdAt: string;
  updatedAt: string;
  adminNote?: string;
  submittedByName?: string;
  submittedByEmail?: string;
  source?: string;
}

export interface PlacementCompanyGroup {
  companyNormalized: string;
  companyName: string;
  placementCount: number;
  states: string[];
  areas: string[];
  specializations: string[];
  programTypes: ProgramType[];
  sessions: string[];
  verifiedAlumniCount: number;
  hasOptInContact: boolean;
  entries: PlacementEntry[];
}

export interface PlacementsListResponse {
  isAuthenticated: boolean;
  totalEntries: number;
  totalCompanies: number;
  companies: PlacementCompanyGroup[];
  entries: PlacementEntry[];
}

export interface PlacementsMetaResponse {
  stats: {
    totalRecords: number;
    totalCompanies: number;
    totalStates: number;
    it400Count: number;
    siwes300Count: number;
  };
  filters: {
    states: string[];
    specializations: string[];
    sessions: string[];
    programTypes: ProgramType[];
  };
  options: {
    specializations: string[];
    applicationMethods: string[];
    stipendBands: string[];
  };
}

export interface PlacementSubmitPayload {
  companyName: string;
  state: string;
  area?: string;
  specialization: string;
  programType: ProgramType;
  roleTitle?: string;
  sessionCompleted: string;
  applicationMethod?: string;
  applicationWindow?: string;
  stipendBand?: string;
  tips?: string;
  shareContact?: boolean;
  contactName?: string;
  contactInfo?: string;
}

export const NIGERIAN_STATES = [
  "Lagos",
  "Oyo",
  "Ogun",
  "FCT - Abuja",
  "Rivers",
  "Kaduna",
  "Kano",
  "Delta",
  "Edo",
  "Enugu",
  "Anambra",
  "Akwa Ibom",
  "Cross River",
  "Kwara",
  "Osun",
  "Ondo",
  "Ekiti",
  "Abia",
  "Imo",
  "Plateau",
  "Bayelsa",
  "Other / Remote",
] as const;

export const PLACEMENT_SPECIALIZATIONS = [
  "Manufacturing & Production",
  "FMCG & Consumer Goods",
  "Supply Chain & Logistics",
  "Oil, Gas & Petrochemicals",
  "Energy & Power",
  "Quality & Process Control",
  "Operations & Maintenance",
  "Construction & Engineering",
  "Tech, Data & Automation",
  "Consulting & Finance",
  "Telecoms & Infrastructure",
  "Automotive & Aerospace",
  "Other",
] as const;

export const APPLICATION_METHODS = [
  "Company Portal",
  "Cold Email / Drop-off",
  "Departmental Letter",
  "Senior / Staff Referral",
  "Career Fair / Event",
  "LinkedIn / Job Board",
  "Other",
] as const;

export const STIPEND_BANDS = [
  "Prefer not to say",
  "Unpaid",
  "₦10k – ₦30k / mo",
  "₦30k – ₦50k / mo",
  "₦50k – ₦100k / mo",
  "₦100k+ / mo",
] as const;

export const PROGRAM_TYPES: ProgramType[] = ["IT 400L", "SIWES 300L", "SWEP 200L"];

export async function fetchPlacementsMeta(): Promise<PlacementsMetaResponse> {
  const res = await fetch(getApiUrl("/api/v1/placements/meta"), { cache: "no-store" });
  if (!res.ok) throw new Error("Failed to load directory filters");
  return res.json();
}

export async function fetchPlacements(
  params: {
    q?: string;
    state?: string;
    specialization?: string;
    programType?: string;
    session?: string;
  },
  token?: string | null,
): Promise<PlacementsListResponse> {
  const qs = new URLSearchParams();
  if (params.q?.trim()) qs.set("q", params.q.trim());
  if (params.state && params.state !== "all") qs.set("state", params.state);
  if (params.specialization && params.specialization !== "all") qs.set("specialization", params.specialization);
  if (params.programType && params.programType !== "all") qs.set("program_type", params.programType);
  if (params.session && params.session !== "all") qs.set("session", params.session);
  const headers: Record<string, string> = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(getApiUrl(`/api/v1/placements/${qs.toString() ? `?${qs.toString()}` : ""}`), {
    headers,
    cache: "no-store",
  });
  if (!res.ok) throw new Error("Failed to load placements");
  return res.json();
}

export async function fetchMyPlacements(token: string): Promise<PlacementEntry[]> {
  const res = await fetch(getApiUrl("/api/v1/placements/my"), {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) throw new Error("Failed to load your submissions");
  return res.json();
}

export async function submitPlacement(payload: PlacementSubmitPayload, token: string) {
  const res = await fetch(getApiUrl("/api/v1/placements/"), {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.detail || "Failed to submit placement");
  return data;
}

export async function deleteOwnPlacement(id: string, token: string) {
  const res = await fetch(getApiUrl(`/api/v1/placements/${id}`), {
    method: "DELETE",
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.detail || "Failed to delete submission");
  }
}
