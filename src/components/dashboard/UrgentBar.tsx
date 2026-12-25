"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { X, AlertTriangle } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { getApiUrl } from "@/lib/api";

interface UrgentAnnouncement {
  _id?: string;
  id?: string;
  title: string;
  content: string;
  priority: string;
  createdAt: string;
  isRead?: boolean;
}

export default function UrgentBar() {
  const { user, getAccessToken } = useAuth();
  const [urgents, setUrgents] = useState<UrgentAnnouncement[]>([]);
  const [dismissed, setDismissed] = useState<Set<string>>(new Set());

  useEffect(() => {
    let cancelled = false;

    const load = async () => {
      if (!user) return;
      try {
        const token = await getAccessToken();
        const res = await fetch(getApiUrl("/api/v1/announcements"), {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!res.ok || cancelled) return;
        const data: UrgentAnnouncement[] = await res.json();
        if (!cancelled) {
          setUrgents(
            data.filter((a) => (a.priority === "urgent" || a.priority === "high") && !a.isRead),
          );
        }
      } catch {
        // silent
      }
    };

    void load();
    const interval = setInterval(() => void load(), 180_000);
    const handleSSE = () => void load();
    window.addEventListener("sse:notification", handleSSE);

    return () => {
      cancelled = true;
      clearInterval(interval);
      window.removeEventListener("sse:notification", handleSSE);
    };
  }, [user, getAccessToken]);

  const markRead = async (id: string) => {
    try {
      const token = await getAccessToken();
      await fetch(getApiUrl(`/api/v1/announcements/${id}/read`), {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      });
    } catch {
      // silent
    }
    setDismissed((prev) => new Set(prev).add(id));
  };

  const visible = urgents.filter((a) => !dismissed.has(a._id || a.id || ""));
  if (visible.length === 0) return null;

  return (
    <div className="bg-[#F02B42] text-white border-b-2 border-[#070707] px-4 md:px-6 lg:px-8 py-2.5">
      <div className="flex items-center gap-3">
        <AlertTriangle className="h-4 w-4 shrink-0" />
        <div className="flex-1 min-w-0 flex items-center gap-2">
          {visible.length > 1 && (
            <span className="bg-[#070707] text-white font-mono text-[10px] font-bold px-1.5 py-0.5 shrink-0">
              {visible.length}
            </span>
          )}
          <p className="font-mono text-[11px] font-bold uppercase tracking-[0.06em] truncate">
            {visible[0].title}
            {visible.length > 1 ? ` (+${visible.length - 1} more)` : ""}
          </p>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          <Link
            href="/dashboard/announcements"
            className="font-mono text-[10px] font-bold uppercase tracking-[0.1em] underline underline-offset-2 hover:opacity-80"
          >
            View
          </Link>
          <button
            type="button"
            onClick={() => {
              visible.forEach((a) => {
                const id = a._id || a.id || "";
                if (id) void markRead(id);
              });
            }}
            aria-label="Dismiss urgent notice"
            className="h-6 w-6 border border-white/40 hover:bg-[#070707] hover:border-[#070707] flex items-center justify-center transition-colors cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}
