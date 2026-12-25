"use client";

import React, { createContext, useContext, useEffect, useState, useCallback, useRef, useMemo } from "react";
import { useRouter } from "next/navigation";
import {
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signInWithPopup,
  signOut as firebaseSignOut,
  onAuthStateChanged,
  sendPasswordResetEmail,
  sendEmailVerification,
  fetchSignInMethodsForEmail,
  type User as FirebaseUser,
} from "firebase/auth";
import { auth, googleProvider } from "@/lib/firebase";
import { getApiUrl, setTokenGetter } from "@/lib/api";
import { sanitizeReturnToPath } from "@/lib/authRedirect";
import { isAlumni, resolvePortalReturnTo } from "@/lib/studentAccess";

// ──────────────────────────────────────────────
// Types
// ──────────────────────────────────────────────

export interface UserProfile {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  matricNumber?: string;
  department: string;
  role: "student" | "admin" | "exco";
  phone?: string;
  bio?: string;
  profilePictureUrl?: string;
  emailVerified?: boolean;
  hasCompletedOnboarding?: boolean;
  level?: string;
  currentLevel?: string;
  admissionYear?: number;
  skills?: string[];
  // Dual Email System
  emailType?: "institutional" | "personal";
  secondaryEmail?: string;
  secondaryEmailType?: "institutional" | "personal";
  secondaryEmailVerified?: boolean;
  notificationEmailPreference?: "primary" | "secondary" | "both";
  notificationChannelPreference?: "email" | "in_app" | "both";
  notificationCategories?: Record<string, boolean>;
  authProvider?: string;
  dateOfBirth?: string;
  isExternalStudent?: boolean;
  gender?: "male" | "female";
  openToMentorship?: boolean;
  mentorshipBio?: string;
  graduationYear?: number;
  currentCompany?: string;
  currentRole?: string;
  industry?: string;
  location?: string;
  linkedinUrl?: string;
  portfolioUrl?: string;
  openToReferrals?: boolean;
  publicSpotlightOptIn?: boolean;
  showEmailInDirectory?: boolean;
  bookingUrl?: string;
  monthlyMentorshipCap?: number;
  showOnDonorRoll?: boolean;
  alumniVerificationStatus?: "verified" | "pending" | "rejected";
  graduatedFromSessionId?: string;
  seenGuides?: string[];
}

export interface RegisterProfileExtra {
  firstName?: string;
  lastName?: string;
  matricNumber?: string;
  phone?: string;
  level?: string;
  admissionYear?: number;
  graduationYear?: number;
  currentCompany?: string;
  currentRole?: string;
  industry?: string;
  location?: string;
  linkedinUrl?: string;
  role?: string;
  department?: string;
  dateOfBirth?: string;
  gender?: "male" | "female";
}

interface AuthContextType {
  user: UserProfile | null;
  userProfile: UserProfile | null; // alias for backward compat
  loading: boolean;
  firebaseUser: FirebaseUser | null;
  signInWithEmail: (email: string, password: string, redirectTo?: string) => Promise<void>;
  signInWithGoogle: (redirectTo?: string, extra?: RegisterProfileExtra) => Promise<boolean>;
  signUpWithEmail: (
    email: string,
    password: string,
    extra?: RegisterProfileExtra,
    redirectTo?: string
  ) => Promise<void>;
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  getAccessToken: (forceRefresh?: boolean) => Promise<string | null>;
  sendPasswordReset: (email: string) => Promise<void>;
  sendVerificationEmail: () => Promise<{ message: string; cooldownSeconds?: number }>;
  markGuideSeen: (toolId: string) => Promise<void>;
}

const AuthContext = createContext<AuthContextType>({
  user: null,
  userProfile: null,
  loading: true,
  firebaseUser: null,
  signInWithEmail: async () => {},
  signInWithGoogle: async () => false,
  signUpWithEmail: async () => {},
  signOut: async () => {},
  refreshProfile: async () => {},
  getAccessToken: async (_forceRefresh?: boolean) => null,
  sendPasswordReset: async () => {},
  sendVerificationEmail: async () => ({ message: "" }),
  markGuideSeen: async () => {},
});

export const useAuth = () => useContext(AuthContext);

// ──────────────────────────────────────────────
// Firebase error → human-readable message
// ──────────────────────────────────────────────

function mapFirebaseError(err: unknown): string {
  const code = (err as { code?: string })?.code ?? "";
  const rawMsg = (err as { message?: string })?.message ?? "";

  switch (code) {
    case "auth/user-not-found":
      return "No account found with this email address. Did you mean to register?";
    case "auth/wrong-password":
      return "Incorrect password. Please check it and try again.";
    case "auth/invalid-credential":
      // Firebase v9.22+ bundles both cases — show a safe combined message
      return "Incorrect email or password. Please check your credentials and try again.";
    case "auth/email-already-in-use":
      return "An account with this email already exists. Try signing in instead.";
    case "auth/invalid-email":
      return "That doesn't look like a valid email address.";
    case "auth/weak-password":
      return "Password is too weak — use at least 8 characters with uppercase, lowercase, and a number.";
    case "auth/user-disabled":
      return "This account has been suspended. Please contact support.";
    case "auth/too-many-requests":
      return "Too many failed attempts. Please wait a moment and try again, or reset your password.";
    case "auth/network-request-failed":
      return "Network error — check your internet connection and try again.";
    case "auth/popup-closed-by-user":
    case "auth/cancelled-popup-request":
      return "";
    case "auth/popup-blocked":
      return "Google sign-in popup was blocked. Please allow popups for this site and try again.";
    case "auth/account-exists-with-different-credential":
      return "An account with this email exists. Try signing in with email and password instead.";
    case "auth/requires-recent-login":
      return "For security, please sign out and sign back in before doing this.";
    case "auth/operation-not-allowed":
      return "This sign-in method is not enabled. Please contact support.";
    case "auth/missing-password":
      return "Please enter your password.";
    case "auth/missing-email":
      return "Please enter your email address.";
    default:
      return rawMsg
        .replace(/^Firebase:\s*/i, "")
        .replace(/\s*\(auth\/[^)]+\)\.?\s*$/, "")
        .trim() || "Something went wrong. Please try again.";
  }
}

// ──────────────────────────────────────────────
// Provider
// ──────────────────────────────────────────────

export const AuthProvider = ({ children }: { children: React.ReactNode }) => {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [loading, setLoading] = useState(true);
  const router = useRouter();
  const fbUserRef = useRef<FirebaseUser | null>(null);

  /**
   * Get Firebase ID token (auto-refreshes if expired, supports forceRefresh).
   */
  const getAccessToken = useCallback(async (forceRefresh = false): Promise<string | null> => {
    const currentUser = fbUserRef.current || auth.currentUser;
    if (!currentUser) return null;
    try {
      return await currentUser.getIdToken(forceRefresh);
    } catch {
      return null;
    }
  }, []);

  /**
   * Fetch the current user profile from the backend.
   */
  const fetchUserProfile = useCallback(async (forceRefresh = false): Promise<UserProfile | null> => {
    const token = await getAccessToken(forceRefresh);
    if (!token) return null;

    try {
      let res = await fetch(getApiUrl("/api/v1/users/me"), {
        headers: { Authorization: `Bearer ${token}` },
      });

      if (res.status === 401 && !forceRefresh) {
        const refreshed = await getAccessToken(true);
        if (refreshed) {
          res = await fetch(getApiUrl("/api/v1/users/me"), {
            headers: { Authorization: `Bearer ${refreshed}` },
          });
        }
      }

      if (!res.ok) return null;

      const profile = await res.json();
      return { ...profile, id: profile._id || profile.id };
    } catch {
      return null;
    }
  }, [getAccessToken]);

  const resolvePostAuthPath = useCallback((profile: UserProfile | null, redirectTo?: string) => {
    return resolvePortalReturnTo(profile, sanitizeReturnToPath(redirectTo));
  }, []);

  const getEmailSignInMethods = useCallback(async (email?: string | null): Promise<string[]> => {
    const normalizedEmail = (email || "").trim().toLowerCase();
    if (!normalizedEmail) return [];
    try {
      return await fetchSignInMethodsForEmail(auth, normalizedEmail);
    } catch {
      return [];
    }
  }, []);

  const getProviderMismatchMessage = useCallback(
    (methods: string[], attemptedProvider: "password" | "google"): string | null => {
      const hasPassword = methods.includes("password");
      const hasGoogle = methods.includes("google.com");

      if (attemptedProvider === "password" && hasGoogle && !hasPassword) {
        return "This email is linked to Google sign-in. Please continue with Google instead.";
      }

      if (attemptedProvider === "google" && hasPassword && !hasGoogle) {
        return "This email is linked to email and password. Please sign in with your password instead.";
      }

      return null;
    },
    []
  );

  /**
   * Send profile data to backend after Firebase account creation.
   * Idempotent — safe to call multiple times.
   */
  const registerProfile = useCallback(
    async (
      fbUser: FirebaseUser,
      extra?: RegisterProfileExtra
    ) => {
      const buildPayload = (idToken: string) => {
        const body: Record<string, unknown> = {
          firebaseIdToken: idToken,
          firstName: extra?.firstName || fbUser.displayName?.split(" ")[0] || "New",
          lastName: extra?.lastName || fbUser.displayName?.split(" ").slice(1).join(" ") || "User",
        };
        if (extra?.matricNumber)   body.matricNumber = extra.matricNumber;
        if (extra?.phone)          body.phone = extra.phone;
        if (extra?.level)          body.level = extra.level;
        if (extra?.admissionYear)  body.admissionYear = extra.admissionYear;
        if (extra?.graduationYear) body.graduationYear = extra.graduationYear;
        if (extra?.currentCompany) body.currentCompany = extra.currentCompany;
        if (extra?.currentRole)    body.currentRole = extra.currentRole;
        if (extra?.industry)       body.industry = extra.industry;
        if (extra?.location)       body.location = extra.location;
        if (extra?.linkedinUrl)    body.linkedinUrl = extra.linkedinUrl;
        if (extra?.role)           body.role = extra.role;
        if (extra?.department)     body.department = extra.department;
        if (extra?.dateOfBirth)    body.dateOfBirth = extra.dateOfBirth;
        if (extra?.gender)         body.gender = extra.gender;
        return body;
      };

      let token = await fbUser.getIdToken();
      let res = await fetch(getApiUrl("/api/v1/auth/register-profile"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(buildPayload(token)),
      });

      if (res.status === 401) {
        await new Promise((r) => setTimeout(r, 250));
        token = await fbUser.getIdToken(true);
        res = await fetch(getApiUrl("/api/v1/auth/register-profile"), {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(buildPayload(token)),
        });
      }

      if (!res.ok) {
        const err = await res.json().catch(() => ({ detail: "Profile creation failed" }));
        throw new Error(err.detail || "Profile creation failed");
      }

      return res.json();
    },
    []
  );

  /**
   * Bootstrap: listen for Firebase auth state changes.
   */
  useEffect(() => {
    // Wire token getter for API service layer
    setTokenGetter(async () => getAccessToken());

    // Safety timeout: if Firebase never calls onAuthStateChanged (e.g. old Safari
    // where Firebase v11 silently fails due to missing structuredClone), force
    // loading=false after 8s so the UI is never permanently blocked.
    const safetyTimer = setTimeout(() => {
      setLoading((prev) => {
        if (prev) {
          console.warn("[AuthContext] Firebase auth timed out — forcing loading=false");
        }
        return false;
      });
    }, 8000);

    const unsubscribe = onAuthStateChanged(auth, async (fbUser) => {
      clearTimeout(safetyTimer); // Firebase responded — cancel the safety timer
      fbUserRef.current = fbUser;
      setFirebaseUser(fbUser);

      if (fbUser) {
        // User is signed in — try to fetch backend profile
        const profile = await fetchUserProfile();
        if (profile) {
          setUser(profile);
        } else {
          // No backend profile yet (e.g. Google sign-in without register-profile)
          setUser(null);
        }
      } else {
        setUser(null);
      }

      setLoading(false);
    });

    return () => {
      clearTimeout(safetyTimer);
      unsubscribe();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ─── Auth methods ────────────────────────────

  const signInWithEmail = useCallback(async (email: string, password: string, redirectTo?: string) => {
    let credential;
    try {
      credential = await signInWithEmailAndPassword(auth, email, password);
    } catch (err) {
      const code = (err as { code?: string })?.code ?? "";
      if (
        code === "auth/invalid-credential" ||
        code === "auth/wrong-password" ||
        code === "auth/user-not-found"
      ) {
        const methods = await getEmailSignInMethods(email);
        const providerMismatchMessage = getProviderMismatchMessage(methods, "password");
        if (providerMismatchMessage) {
          throw new Error(providerMismatchMessage);
        }
      }

      const msg = mapFirebaseError(err);
      throw new Error(msg || "Failed to sign in. Please try again.");
    }
    const fbUser = credential.user;
    fbUserRef.current = fbUser;
    setFirebaseUser(fbUser);

    // Fetch profile
    const token = await fbUser.getIdToken();
    const res = await fetch(getApiUrl("/api/v1/users/me"), {
      headers: { Authorization: `Bearer ${token}` },
    });

    if (!res.ok) {
      const errBody = await res.json().catch(() => null);
      if (res.status === 404) {
        throw new Error("Account not found. Please register first.");
      }
      throw new Error(
        errBody?.detail || `Unable to verify session (${res.status}). Please try again.`,
      );
    }

    const profile = await res.json();
    const normalized = { ...profile, id: profile._id || profile.id };
    setUser(normalized);

    router.push(resolvePostAuthPath(normalized, redirectTo));
  }, [router, resolvePostAuthPath, getEmailSignInMethods, getProviderMismatchMessage]);

  const signInWithGoogle = useCallback(async (redirectTo?: string, extra?: RegisterProfileExtra): Promise<boolean> => {
    let credential;
    try {
      credential = await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const code = (err as { code?: string })?.code ?? "";
      if (code === "auth/account-exists-with-different-credential") {
        const conflictEmail = (err as { customData?: { email?: string } })?.customData?.email;
        const methods = await getEmailSignInMethods(conflictEmail);
        const providerMismatchMessage = getProviderMismatchMessage(methods, "google");
        if (providerMismatchMessage) {
          throw new Error(providerMismatchMessage);
        }

        if (conflictEmail) {
          throw new Error(`An account for ${conflictEmail} already exists with a different sign-in method.`);
        }
      }

      const msg = mapFirebaseError(err);
      if (!msg) return false; // popup closed — silently ignore
      throw new Error(msg);
    }
    const fbUser = credential.user;
    fbUserRef.current = fbUser;
    setFirebaseUser(fbUser);

    // Try register-profile (idempotent — creates or returns existing)
    await registerProfile(fbUser, extra);

    // Fetch full profile (force-refresh token fallback if immediate lookup misses)
    const profile = (await fetchUserProfile()) || (await fetchUserProfile(true));
    if (profile) {
      setUser(profile);
      router.push(resolvePostAuthPath(profile, redirectTo));
    }
    return true;
  }, [
    router,
    registerProfile,
    fetchUserProfile,
    resolvePostAuthPath,
    getEmailSignInMethods,
    getProviderMismatchMessage,
  ]);

  const signUpWithEmail = useCallback(
    async (
      email: string,
      password: string,
      extra?: {
        firstName?: string;
        lastName?: string;
        matricNumber?: string;
        phone?: string;
        level?: string;
        admissionYear?: number;
        graduationYear?: number;
        currentCompany?: string;
        currentRole?: string;
        industry?: string;
        location?: string;
        linkedinUrl?: string;
        role?: string;
        department?: string;
        dateOfBirth?: string;
        gender?: "male" | "female";
      },
      redirectTo?: string
    ) => {
      let credential;
      try {
        credential = await createUserWithEmailAndPassword(auth, email, password);
      } catch (err) {
        const code = (err as { code?: string })?.code ?? "";
        if (code === "auth/email-already-in-use") {
          const methods = await getEmailSignInMethods(email);
          const providerMismatchMessage = getProviderMismatchMessage(methods, "password");
          if (providerMismatchMessage) {
            throw new Error(providerMismatchMessage);
          }
        }

        const msg = mapFirebaseError(err);
        throw new Error(msg || "Failed to create account. Please try again.");
      }
      const fbUser = credential.user;
      fbUserRef.current = fbUser;
      setFirebaseUser(fbUser);

      // Send Firebase email verification
      const isAlumniSignup = isAlumni(extra?.level);
      const verifyDest = isAlumniSignup ? "/alumni/mentorship" : "/dashboard";
      const actionCodeSettings = {
        url: `${window.location.origin}${verifyDest}`,
        handleCodeInApp: false,
      };
      await sendEmailVerification(fbUser, actionCodeSettings);

      // Create backend profile
      await registerProfile(fbUser, extra);

      // Fetch profile
      const profile = await fetchUserProfile();
      if (profile) {
        setUser(profile);
        router.push(resolvePostAuthPath(profile, redirectTo));
      }
    },
    [
      router,
      registerProfile,
      fetchUserProfile,
      resolvePostAuthPath,
      getEmailSignInMethods,
      getProviderMismatchMessage,
    ]
  );

  const handleSignOut = useCallback(async () => {
    try {
      await firebaseSignOut(auth);
    } catch {
      // ignore — still clear local state
    }

    fbUserRef.current = null;
    setFirebaseUser(null);
    setUser(null);
    router.push("/");
  }, [router]);

  const refreshProfile = useCallback(async () => {
    try {
      await fbUserRef.current?.reload();
    } catch {
      // non-fatal
    }
    const profile = await fetchUserProfile(true);
    if (profile) setUser(profile);
  }, [fetchUserProfile]);

  const handleSendPasswordReset = useCallback(async (email: string) => {
    await sendPasswordResetEmail(auth, email);
  }, []);

  const handleSendVerificationEmail = useCallback(async () => {
    const token = await getAccessToken(true);
    if (token) {
      const res = await fetch(getApiUrl("/api/v1/auth/resend-verification"), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ target: "primary" }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        const cd = Number(data?.cooldownSeconds ?? data?.retryAfterSeconds ?? 60);
        return {
          message: String(data?.message || "Verification email sent!"),
          cooldownSeconds: Number.isFinite(cd) && cd > 0 ? cd : 60,
        };
      }
      // Never bypass backend rate-limit / validation via direct Firebase fallback
      const retryHeader = Number(res.headers.get("Retry-After"));
      const msg = String(data?.detail || data?.error?.message || data?.message || "Could not send verification email.");
      const matchSec = msg.match(/(\d+)s/);
      const retryAfterSeconds =
        Number.isFinite(retryHeader) && retryHeader > 0
          ? retryHeader
          : matchSec
            ? Number(matchSec[1])
            : res.status === 429
              ? 60
              : undefined;
      const err = new Error(msg) as Error & { retryAfterSeconds?: number };
      err.retryAfterSeconds = retryAfterSeconds;
      throw err;
    }
    const currentUser = fbUserRef.current;
    if (currentUser) {
      const dest = isAlumni(user?.currentLevel) ? "/alumni/mentorship" : "/dashboard/profile";
      await sendEmailVerification(currentUser, {
        url: `${window.location.origin}${dest}`,
        handleCodeInApp: false,
      });
      return { message: "Verification email dispatched.", cooldownSeconds: 60 };
    }
    throw new Error("Please sign in again before requesting verification.");
  }, [getAccessToken, user?.currentLevel]);

  const markGuideSeen = useCallback(
    async (toolId: string) => {
      const normalized = toolId.trim();
      if (!normalized) return;
      setUser((prev) => {
        if (!prev) return prev;
        const current = prev.seenGuides ?? [];
        if (current.includes(normalized)) return prev;
        return { ...prev, seenGuides: [...current, normalized] };
      });
      try {
        const token = await getAccessToken();
        if (!token) return;
        await fetch(getApiUrl("/api/v1/users/me/seen-guides"), {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ toolId: normalized }),
        });
      } catch {
        // Non-blocking: localStorage fallback still prevents repeat opens locally
      }
    },
    [getAccessToken]
  );

  const contextValue = useMemo(
    () => ({
      user,
      userProfile: user,
      loading,
      firebaseUser,
      signInWithEmail,
      signInWithGoogle,
      signUpWithEmail,
      signOut: handleSignOut,
      refreshProfile,
      getAccessToken,
      sendPasswordReset: handleSendPasswordReset,
      sendVerificationEmail: handleSendVerificationEmail,
      markGuideSeen,
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [user, loading, firebaseUser]
  );

  return (
    <AuthContext.Provider value={contextValue}>
      {children}
    </AuthContext.Provider>
  );
};
