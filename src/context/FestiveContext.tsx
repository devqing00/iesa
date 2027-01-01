"use client";

import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { getApiUrl } from "@/lib/api";
import {
  resolveFestiveSeason,
  type FestiveOverrideConfig,
  type FestiveSeason,
} from "@/lib/festive";

interface FestiveContextValue {
  season: FestiveSeason | null;
  config: FestiveOverrideConfig;
  loading: boolean;
  refresh: () => Promise<void>;
}

const DEFAULT_CONFIG: FestiveOverrideConfig = {
  mode: "auto",
  showInEmails: true,
};

// Safe default so isolated unit tests or components outside FestiveProvider never throw.
const FestiveContext = createContext<FestiveContextValue>({
  season: resolveFestiveSeason(null),
  config: DEFAULT_CONFIG,
  loading: false,
  refresh: async () => {},
});

export function FestiveProvider({ children }: { children: React.ReactNode }) {
  const [config, setConfig] = useState<FestiveOverrideConfig>(DEFAULT_CONFIG);
  const [season, setSeason] = useState<FestiveSeason | null>(() =>
    resolveFestiveSeason(null)
  );
  const [loading, setLoading] = useState(false);

  const fetchFestive = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(getApiUrl("/api/v1/settings/festive"), {
        cache: "no-store",
      });
      if (!res.ok) return;
      const data = (await res.json()) as {
        config?: FestiveOverrideConfig;
        active?: FestiveSeason | null;
      };
      if (data.config) {
        setConfig(data.config);
        setSeason(
          data.active !== undefined
            ? data.active
            : resolveFestiveSeason(data.config)
        );
      }
    } catch {
      // Keep synchronous calendar resolution on offline/network errors
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchFestive();
  }, [fetchFestive]);

  return (
    <FestiveContext.Provider value={{ season, config, loading, refresh: fetchFestive }}>
      {children}
    </FestiveContext.Provider>
  );
}

export function useFestive(): FestiveContextValue {
  return useContext(FestiveContext);
}
