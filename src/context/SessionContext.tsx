"use client";

/**
 * SessionContext - The Core of Time Travel Feature
 *
 * This context manages the "current session" state, enabling users to
 * switch between academic years and view historical data.
 *
 * Key Concepts:
 * 1. currentSession: The active session being viewed (defaults to active academic session)
 * 2. Time Travel: Switching sessions filters ALL data across the entire app
 * 3. Session-Aware APIs: All API calls automatically include currentSession.id
 */

import React, {
  createContext,
  useContext,
  useState,
  useEffect,
  ReactNode,
  useCallback,
  useMemo,
} from "react";
import { useAuth } from "./AuthContext";
import { getApiUrl, setSessionIdGetter } from "@/lib/api";

// Session Type Definitions
export interface Session {
  id: string;
  name: string; // e.g., "2024/2025"
  isActive: boolean;
  currentSemester: 1 | 2;
  startDate: string;
  endDate: string;
}

export interface SessionSummary {
  id: string;
  name: string;
  isActive: boolean;
  currentSemester: number;
}

interface SessionContextType {
  currentSession: Session | null;
  allSessions: SessionSummary[];
  isLoading: boolean;
  error: string | null;
  switchSession: (sessionId: string) => void;
  refreshSessions: () => Promise<void>;
}

const SessionContext = createContext<SessionContextType | undefined>(undefined);

export const useSession = () => {
  const context = useContext(SessionContext);
  if (!context) {
    throw new Error("useSession must be used within a SessionProvider");
  }
  return context;
};

interface SessionProviderProps {
  children: ReactNode;
}

export const SessionProvider: React.FC<SessionProviderProps> = ({
  children,
}) => {
  const { user, loading: authLoading, getAccessToken } = useAuth();
  const [currentSession, setCurrentSession] = useState<Session | null>(null);
  const [allSessions, setAllSessions] = useState<SessionSummary[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  /**
   * Fetch all available sessions
   */
  const fetchSessions = useCallback(async (token: string) => {
    try {
      const response = await fetch(getApiUrl("/api/v1/sessions/"), {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      if (!response.ok) {
        const errorText = await response.text();
        throw new Error(`Failed to fetch sessions: ${response.status} ${response.statusText}`);
      }

      const sessions: SessionSummary[] = await response.json();
      setAllSessions(sessions);
    } catch (err) {
      setError("Failed to load academic sessions");
    }
  }, []);

  /**
   * Fetch the active academic session (default)
   */
  const fetchActiveSession = useCallback(async (token: string) => {
    try {
      const response = await fetch(getApiUrl("/api/v1/sessions/active"), {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      if (!response.ok) {
        const errorText = await response.text();
        throw new Error(`Failed to fetch active session: ${response.status} ${response.statusText}`);
      }

      const activeSession: Session = await response.json();
      
      // Ensure we have an 'id' field (handle both _id and id from backend)
      const rawActive = activeSession as Session & { _id?: string };
      const normalizedSession: Session = {
        ...activeSession,
        id: activeSession.id || rawActive._id || "",
      };
      
      setCurrentSession(normalizedSession);

      // Store in localStorage for persistence
      localStorage.setItem("currentSessionId", normalizedSession.id);
    } catch (err) {
      setError("No active academic session found. Please create and activate a session in the Sessions page.");
    } finally {
      setIsLoading(false);
    }
  }, []);

  /**
   * Switch to a different session (Time Travel!)
   * Returns true on success, false on failure.
   */
  const switchSession = useCallback(
    async (sessionId: string): Promise<boolean> => {
      if (!user) return false;
      // Guard against stale/invalid IDs
      if (!sessionId || sessionId === "undefined" || sessionId === "null") return false;

      setIsLoading(true);
      setError(null);

      try {
        const token = await getAccessToken();
        if (!token) return false;
        const response = await fetch(getApiUrl(`/api/v1/sessions/${sessionId}`), {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        });

        if (!response.ok) {
          localStorage.removeItem("currentSessionId");
          return false;
        }

        const session: Session = await response.json();
        
        // Ensure we have an 'id' field (handle both _id and id from backend)
        const rawSession = session as Session & { _id?: string };
        const normalizedSession: Session = {
          ...session,
          id: session.id || rawSession._id || "",
        };
        
        setCurrentSession(normalizedSession);

        // Store preference
        localStorage.setItem("currentSessionId", normalizedSession.id);
        return true;
      } catch (err) {
        localStorage.removeItem("currentSessionId");
        return false;
      } finally {
        setIsLoading(false);
      }
    },
    [user, getAccessToken]
  );

  /**
   * Refresh sessions list AND active session details
   * (call after creating/editing sessions to ensure UI is in sync)
   */
  const refreshSessions = useCallback(async () => {
    if (!user) return;

    try {
      const token = await getAccessToken();
      if (!token) return;
      
      // Refresh the sessions list
      await fetchSessions(token);
      
      // If current session is the active one, refetch it to get updated details (dates, etc.)
      if (currentSession?.isActive) {
        // Refetch active session to get updated fields like dates
        try {
          const response = await fetch(getApiUrl("/api/v1/sessions/active"), {
            headers: {
              Authorization: `Bearer ${token}`,
            },
          });

          if (response.ok) {
            const activeSession: Session = await response.json();
            const rawActive = activeSession as Session & { _id?: string };
            const normalizedSession: Session = {
              ...activeSession,
              id: activeSession.id || rawActive._id || "",
            };
            setCurrentSession(normalizedSession);
            localStorage.setItem("currentSessionId", normalizedSession.id);
          }
        } catch (err) {
        }
      } else if (currentSession?.id) {
        // If viewing a non-active session, refetch that specific session
        try {
          const response = await fetch(getApiUrl(`/api/v1/sessions/${currentSession.id}`), {
            headers: {
              Authorization: `Bearer ${token}`,
            },
          });

          if (response.ok) {
            const session: Session = await response.json();
            const rawSession = session as Session & { _id?: string };
            const normalizedSession: Session = {
              ...session,
              id: session.id || rawSession._id || "",
            };
            setCurrentSession(normalizedSession);
            localStorage.setItem("currentSessionId", normalizedSession.id);
          }
        } catch (err) {
        }
      }
    } catch (err) {
    }
  }, [user, getAccessToken, fetchSessions, currentSession]);

  /**
   * Initialize session data when user logs in
   */
  useEffect(() => {
    const initializeSessions = async () => {
      if (!user || authLoading) return;

      setIsLoading(true);
      setError(null);

      try {
        const token = await getAccessToken();
        if (!token) return;

        // Check if user had a preferred session stored
        const rawStoredId = localStorage.getItem("currentSessionId");
        // Guard against stale "undefined" / "null" strings saved in a previous bad state
        const storedSessionId =
          rawStoredId && rawStoredId !== "undefined" && rawStoredId !== "null"
            ? rawStoredId
            : null;

        if (storedSessionId) {
          // Try to load stored session first; fall back to active if it fails
          const ok = await switchSession(storedSessionId);
          if (!ok) {
            await fetchActiveSession(token);
          }
        } else {
          // Clear any stale value
          if (rawStoredId) localStorage.removeItem("currentSessionId");
          // No stored preference, load active session
          await fetchActiveSession(token);
        }

        // Load all sessions for dropdown
        await fetchSessions(token);
      } catch (err) {
        setError("Failed to initialize sessions");
        setIsLoading(false);
      }
    };

    initializeSessions();
  }, [user, authLoading, fetchActiveSession, fetchSessions, switchSession]);

  // Wire session ID getter for API service layer
  useEffect(() => {
    setSessionIdGetter(() => currentSession?.id ?? null);
  }, [currentSession]);

  const value: SessionContextType = useMemo(
    () => ({
      currentSession,
      allSessions,
      isLoading,
      error,
      switchSession,
      refreshSessions,
    }),
    [currentSession, allSessions, isLoading, error, switchSession, refreshSessions]
  );

  return (
    <SessionContext.Provider value={value}>{children}</SessionContext.Provider>
  );
};
