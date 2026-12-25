"use client";

import { useAuth } from "@/context/AuthContext";
import { useState, useEffect } from "react";
import { getApiUrl, getMyRoles, getMyEnrollments } from "@/lib/api";
import type { Role, Enrollment } from "@/lib/api";
import { isInstitutionalEmail } from "@/lib/emailUtils";
import Link from "next/link";
import { toast } from "sonner";
import { OnboardingModal } from "@/components/ui/OnboardingModal";
import { GearSpinner } from "@/components/ui/GearSpinner";
import {
  FilmGrainOverlay,
  HeroToroidalVortexCanvas,
  LinedGrid,
} from "@/components/landing/MotionPrimitives";
import { TextReveal } from "@/components/landing/TextReveal";
import {
  TACTILE_CRIMSON,
  TACTILE_LIGHT,
} from "@/components/student/StudentPrimitives";

/* ─── types ─── */
interface UserProfile {
  _id: string;
  email: string;
  firstName: string;
  lastName: string;
  matricNumber?: string;
  department: string;
  phone?: string;
  bio?: string;
  currentLevel?: string;
  admissionYear?: number;
  profilePictureUrl?: string;
  personalEmail?: string;
  institutionalEmail?: string;
  skills?: string[];
  dateOfBirth?: string;
  gender?: "male" | "female";
  hasCompletedOnboarding?: boolean;
  emailVerified?: boolean;
  createdAt: string;
  // Dual Email System
  emailType?: "institutional" | "personal";
  secondaryEmail?: string;
  secondaryEmailType?: "institutional" | "personal";
  secondaryEmailVerified?: boolean;
  notificationEmailPreference?: "primary" | "secondary" | "both";
}

export default function ProfilePage() {
  const { user, getAccessToken, refreshProfile } = useAuth();
  const [isEditing, setIsEditing] = useState(false);
  const [loading, setLoading] = useState(false);
  const [fetchLoading, setFetchLoading] = useState(true);
  const [error, setError] = useState("");
  const [successMessage, setSuccessMessage] = useState("");
  const [profileData, setProfileData] = useState<UserProfile | null>(null);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [showImageModal, setShowImageModal] = useState(false);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [resendingVerification, setResendingVerification] = useState(false);
  const [primaryResendCooldown, setPrimaryResendCooldown] = useState(0);
  const [secondaryResendCooldown, setSecondaryResendCooldown] = useState(0);
  const [showOnboardingFlow, setShowOnboardingFlow] = useState(false);

  useEffect(() => {
    if (primaryResendCooldown <= 0 && secondaryResendCooldown <= 0) return;
    const t = window.setInterval(() => {
      setPrimaryResendCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
      setSecondaryResendCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(t);
  }, [primaryResendCooldown, secondaryResendCooldown]);

  /* ─── secondary email state ─── */
  const [secondaryEmailInput, setSecondaryEmailInput] = useState("");
  const [addingSecondaryEmail, setAddingSecondaryEmail] = useState(false);
  const [showAddSecondaryForm, setShowAddSecondaryForm] = useState(false);
  const [removingSecondaryEmail, setRemovingSecondaryEmail] = useState(false);
  const [resendingSecondaryVerification, setResendingSecondaryVerification] = useState(false);
  const [savingNotifPref, setSavingNotifPref] = useState(false);

  /* ─── roles state ─── */
  const [myRoles, setMyRoles] = useState<Role[]>([]);
  /* ─── enrollments state ─── */
  const [enrollments, setEnrollments] = useState<Enrollment[]>([]);

  const [formData, setFormData] = useState<{
    firstName: string;
    lastName: string;
    matricNumber: string;
    phone: string;
    bio: string;
    personalEmail: string;
    dateOfBirth: string;
    gender: "" | "male" | "female";
  }>({
    firstName: "",
    lastName: "",
    matricNumber: "",
    phone: "",
    bio: "",
    personalEmail: "",
    dateOfBirth: "",
    gender: "",
  });

  /* ─── fetch profile ─── */
  useEffect(() => {
    const fetchProfile = async () => {
      if (!user) return;
      try {
        setFetchLoading(true);
        const token = await getAccessToken();
        const response = await fetch(getApiUrl("/api/v1/users/me"), {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!response.ok) throw new Error("Failed to fetch profile");
        const data = await response.json();
        setProfileData(data);
        setFormData({
          firstName: data.firstName || "",
          lastName: data.lastName || "",
          matricNumber: data.matricNumber || "",
          phone: data.phone || "",
          bio: data.bio || "",
          personalEmail: data.personalEmail || "",
          dateOfBirth: data.dateOfBirth ? String(data.dateOfBirth).split("T")[0] : "",
          gender: data.gender === "male" || data.gender === "female" ? data.gender : "",
        });
      } catch {
        setError("Failed to load profile data");
      } finally {
        setFetchLoading(false);
      }
    };
    fetchProfile();
  }, [user]);

  /* ─── fetch roles ─── */
  useEffect(() => {
    getMyRoles()
      .then((roles) => setMyRoles(roles.filter((r) => r.isActive)))
      .catch(() => {});
  }, []);

  /* ─── fetch enrollments ─── */
  useEffect(() => {
    getMyEnrollments()
      .then((data) => setEnrollments(data))
      .catch(() => {});
  }, []);

  /* ─── save profile ─── */
  const handleSave = async () => {
    if (!user) return;
    setLoading(true);
    setError("");
    setSuccessMessage("");
    try {
      const token = await getAccessToken();
      const payload = {
        firstName: formData.firstName,
        lastName: formData.lastName,
        matricNumber: formData.matricNumber || undefined,
        phone: formData.phone,
        bio: formData.bio,
        dateOfBirth: formData.dateOfBirth || undefined,
        gender: formData.gender || undefined,
      };

      const response = await fetch(getApiUrl("/api/v1/users/me"), {
        method: "PATCH",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.detail || "Failed to update profile");
      }
      const updatedData = await response.json();
      setProfileData(updatedData);
      void refreshProfile();
      setSuccessMessage("Profile updated successfully!");
      setIsEditing(false);
      setTimeout(() => setSuccessMessage(""), 3000);
      toast.success("Profile updated!");
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to update profile");
    } finally {
      setLoading(false);
    }
  };

  const handleCancel = () => {
    if (profileData) {
      setFormData({
        firstName: profileData.firstName || "",
        lastName: profileData.lastName || "",
        matricNumber: profileData.matricNumber || "",
        phone: profileData.phone || "",
        bio: profileData.bio || "",
        personalEmail: profileData.personalEmail || "",
        dateOfBirth: profileData.dateOfBirth ? String(profileData.dateOfBirth).split("T")[0] : "",
        gender: profileData.gender === "male" || profileData.gender === "female" ? profileData.gender : "",
      });
    }
    setIsEditing(false);
    setError("");
  };

  /* ─── complete onboarding from profile page ─── */
  const handleOnboardingComplete = async () => {
    setShowOnboardingFlow(false);
    if (!profileData?.admissionYear) {
      toast.error("Admission year missing — please edit your profile first.");
      setIsEditing(true);
      return;
    }
    if (!profileData.matricNumber) {
      toast.error("Matric number missing — please edit your profile first.");
      setIsEditing(true);
      return;
    }
    if (!profileData.phone) {
      toast.error("Phone number missing — please edit your profile first.");
      setIsEditing(true);
      return;
    }
    if (!profileData.gender) {
      toast.error("Gender missing — complete onboarding to select your gender.");
      setShowOnboardingFlow(true);
      return;
    }
    try {
      const token = await getAccessToken();
      const res = await fetch(getApiUrl("/api/v1/students/complete-registration"), {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          firstName: profileData.firstName,
          lastName: profileData.lastName,
          matricNumber: profileData.matricNumber,
          phone: profileData.phone,
          level: profileData.currentLevel || "100L",
          admissionYear: profileData.admissionYear,
          gender: profileData.gender,
          dateOfBirth: profileData.dateOfBirth ? String(profileData.dateOfBirth).split("T")[0] : undefined,
        }),
      });
      const responseData = await res.json();
      if (res.ok) {
        await refetchProfile();
        toast.success("Onboarding complete! Welcome to IESA.");
      } else if (res.status === 409) {
        await refetchProfile();
      } else {
        toast.error(responseData.detail || "Could not complete onboarding. Please check your profile details.");
        setIsEditing(true);
      }
    } catch {
      toast.error("Failed to complete onboarding. Please try again.");
    }
  };

  /* ─── refetch profile helper ─── */
  const refetchProfile = async () => {
    if (!user) return;
    try {
      const token = await getAccessToken();
      const response = await fetch(getApiUrl("/api/v1/users/me"), {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (response.ok) {
        const data = await response.json();
        setProfileData(data);
      }
    } catch { /* silent */ }
  };

  /* ─── secondary email: add ─── */
  const handleAddSecondaryEmail = async () => {
    if (!secondaryEmailInput.trim()) return;
    setAddingSecondaryEmail(true);
    setError("");
    try {
      const token = await getAccessToken();
      const response = await fetch(getApiUrl("/api/v1/students/secondary-email"), {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ email: secondaryEmailInput.trim() }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.detail || "Failed to add secondary email");
      toast.success("Secondary email added!", { description: "Check your inbox for a verification link." });
      setShowAddSecondaryForm(false);
      setSecondaryEmailInput("");
      await refetchProfile();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Failed to add secondary email";
      setError(msg);
      toast.error(msg);
    } finally {
      setAddingSecondaryEmail(false);
    }
  };

  /* ─── secondary email: remove ─── */
  const handleRemoveSecondaryEmail = async () => {
    if (!confirm("Remove your secondary email? This action cannot be undone.")) return;
    setRemovingSecondaryEmail(true);
    try {
      const token = await getAccessToken();
      const response = await fetch(getApiUrl("/api/v1/students/secondary-email"), {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.detail || "Failed to remove secondary email");
      toast.success("Secondary email removed.");
      await refetchProfile();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to remove secondary email");
    } finally {
      setRemovingSecondaryEmail(false);
    }
  };

  /* ─── secondary email: resend verification ─── */
  const handleResendSecondaryVerification = async () => {
    if (secondaryResendCooldown > 0) return;
    setResendingSecondaryVerification(true);
    try {
      const token = await getAccessToken();
      const response = await fetch(getApiUrl("/api/v1/students/secondary-email/resend-verification"), {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        const msg = String(data?.detail || data?.error?.message || data?.message || "Failed to resend verification");
        const m = msg.match(/(\d+)s/);
        const retrySec = Number(response.headers.get("Retry-After")) || (m ? Number(m[1]) : response.status === 429 ? 60 : 0);
        if (retrySec > 0) setSecondaryResendCooldown(retrySec);
        throw new Error(msg);
      }
      setSecondaryResendCooldown(Number(data?.cooldownSeconds || 60));
      toast.success(data.message || "Verification email sent!");
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to resend verification");
    } finally {
      setResendingSecondaryVerification(false);
    }
  };

  /* ─── notification preference ─── */
  const handleNotificationPrefChange = async (pref: "primary" | "secondary" | "both") => {
    setSavingNotifPref(true);
    try {
      const token = await getAccessToken();
      const response = await fetch(getApiUrl("/api/v1/students/notification-preference"), {
        method: "PATCH",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ preference: pref }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.detail || "Failed to update preference");
      toast.success(`Notifications set to: ${pref}`);
      await refetchProfile();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to update preference");
    } finally {
      setSavingNotifPref(false);
    }
  };

  /* ─── image upload (auto-compresses large photos client-side) ─── */
  const [imageModalError, setImageModalError] = useState("");

  useEffect(() => {
    if (!showImageModal) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !uploadingImage) {
        setShowImageModal(false);
        setImagePreview(null);
        setSelectedFile(null);
        setImageModalError("");
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [showImageModal, uploadingImage]);

  const compressAvatarIfNeeded = async (file: File): Promise<File> => {
    // Already small enough — upload as-is
    if (file.size <= 1.8 * 1024 * 1024) return file;

    return new Promise((resolve, reject) => {
      const img = new Image();
      const objectUrl = URL.createObjectURL(file);
      img.onload = () => {
        URL.revokeObjectURL(objectUrl);
        const MAX_DIM = 1000;
        let { width, height } = img;
        if (width > MAX_DIM || height > MAX_DIM) {
          const ratio = Math.min(MAX_DIM / width, MAX_DIM / height);
          width = Math.round(width * ratio);
          height = Math.round(height * ratio);
        }
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          resolve(file);
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        canvas.toBlob(
          (blob) => {
            if (!blob) {
              reject(new Error("Could not optimize image"));
              return;
            }
            const baseName = file.name.replace(/\.[^.]+$/, "") || "avatar";
            resolve(new File([blob], `${baseName}.jpg`, { type: "image/jpeg" }));
          },
          "image/jpeg",
          0.86,
        );
      };
      img.onerror = () => {
        URL.revokeObjectURL(objectUrl);
        reject(new Error("Could not read selected image"));
      };
      img.src = objectUrl;
    });
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    // Reset input immediately so picking the same file again still fires onChange
    e.target.value = "";
    if (!file) return;

    if (!file.type.startsWith("image/")) {
      const msg = "Please select a valid image file (JPEG, PNG, or WebP).";
      setError(msg);
      toast.error(msg);
      return;
    }
    if (file.size > 15 * 1024 * 1024) {
      const msg = "Image is too large (max 15MB). Please choose a smaller photo.";
      setError(msg);
      toast.error(msg);
      return;
    }

    setError("");
    setImageModalError("");

    try {
      const prepared = await compressAvatarIfNeeded(file);
      if (prepared.size > 5 * 1024 * 1024) {
        const msg = "Image is still over 5MB after compression. Please pick a smaller photo.";
        setError(msg);
        toast.error(msg);
        return;
      }

      const reader = new FileReader();
      reader.onloadend = () => {
        setImagePreview(reader.result as string);
        setSelectedFile(prepared);
        setShowImageModal(true);
      };
      reader.onerror = () => {
        toast.error("Failed to preview selected image.");
      };
      reader.readAsDataURL(prepared);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Could not process selected image";
      setError(msg);
      toast.error(msg);
    }
  };

  const confirmImageUpload = async () => {
    if (!selectedFile || !user) return;
    setUploadingImage(true);
    setError("");
    setImageModalError("");
    try {
      const token = await getAccessToken();
      const fd = new FormData();
      fd.append("file", selectedFile);
      const response = await fetch(getApiUrl("/api/v1/users/me/profile-picture"), {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: fd,
      });
      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        throw new Error(errorData.detail || `Upload failed (${response.status})`);
      }
      const updatedData = await response.json();
      setProfileData(updatedData);
      await refreshProfile();
      setSuccessMessage("Profile picture updated!");
      setTimeout(() => setSuccessMessage(""), 3000);
      toast.success("Profile picture updated!");
      setShowImageModal(false);
      setImagePreview(null);
      setSelectedFile(null);
      setImageModalError("");
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Failed to upload image";
      setError(msg);
      setImageModalError(msg);
      toast.error(msg);
    } finally {
      setUploadingImage(false);
    }
  };

  const cancelImageUpload = () => {
    setShowImageModal(false);
    setImagePreview(null);
    setSelectedFile(null);
    setImageModalError("");
  };

  /* ─── skeleton ─── */
  if (fetchLoading) {
    return (
      <div className="min-h-screen bg-ghost p-4 sm:p-6 lg:p-8">
        <div className="max-w-6xl mx-auto space-y-6">
          <div className="h-44 bg-white border-2 border-black/15 animate-pulse" />
          <div className="h-64 bg-white border-2 border-black/15 animate-pulse" />
          <div className="h-80 bg-white border-2 border-black/15 animate-pulse" />
        </div>
      </div>
    );
  }

  if (!profileData) {
    return (
      <div className="min-h-screen bg-ghost p-4 sm:p-6 lg:p-8">
        <div className="max-w-6xl mx-auto flex items-center justify-center min-h-[60vh]">
          <div className="bg-[#0B0B0B] border-2 border-[#070707] border-t-4 border-t-[#F02B42] p-8 text-center">
            <p className="font-display font-black text-lg text-snow">Failed to load profile</p>
            <p className="text-sm text-snow/50 mt-2">Please try refreshing the page.</p>
          </div>
        </div>
      </div>
    );
  }

  const fullName = `${profileData.firstName} ${profileData.lastName}`;
  const initials = `${profileData.firstName?.[0] || ""}${profileData.lastName?.[0] || ""}`.toUpperCase();
  const inputBase = "w-full px-3.5 py-2.5 text-sm border transition-colors";
  const inputEditing = `${inputBase} border-[#070707] bg-white text-[#070707] focus:outline-none focus:border-[#F02B42]`;
  const inputDisabled = `${inputBase} border-black/15 bg-[#F5F5F5] text-black/60 cursor-not-allowed`;

  /* ─── categorise roles ─── */
  const ROLE_META: Record<string, { label: string; color: string; bg: string; icon: "exec" | "unit" | "class" }> = {
    president: { label: "President", color: "text-snow", bg: "bg-lime-light", icon: "exec" },
    vice_president: { label: "Vice President", color: "text-snow", bg: "bg-lime-light", icon: "exec" },
    general_secretary: { label: "General Secretary", color: "text-teal", bg: "bg-teal-light", icon: "exec" },
    assistant_general_secretary: { label: "Asst. General Secretary", color: "text-teal", bg: "bg-teal-light", icon: "exec" },
    treasurer: { label: "Treasurer", color: "text-sunny", bg: "bg-sunny-light", icon: "exec" },
    social_director: { label: "Social Director", color: "text-lavender", bg: "bg-lavender-light", icon: "exec" },
    sports_secretary: { label: "Sports Secretary", color: "text-teal", bg: "bg-teal-light", icon: "exec" },
    assistant_sports_secretary: { label: "Asst. Sports Secretary", color: "text-teal", bg: "bg-teal-light", icon: "exec" },
    pro: { label: "PRO", color: "text-coral", bg: "bg-coral-light", icon: "exec" },
    financial_secretary: { label: "Financial Secretary", color: "text-sunny", bg: "bg-sunny-light", icon: "exec" },
    public_relations_officer: { label: "PRO", color: "text-coral", bg: "bg-coral-light", icon: "exec" },
    director_of_socials: { label: "Director of Socials", color: "text-lavender", bg: "bg-lavender-light", icon: "exec" },
    director_of_sports: { label: "Director of Sports", color: "text-teal", bg: "bg-teal-light", icon: "exec" },
    director_of_welfare: { label: "Director of Welfare", color: "text-coral", bg: "bg-coral-light", icon: "exec" },
    class_rep: { label: "Class Representative", color: "text-lavender", bg: "bg-lavender-light", icon: "class" },
    assistant_class_rep: { label: "Asst. Class Rep", color: "text-lavender", bg: "bg-lavender-light", icon: "class" },
    press_head: { label: "Press Team Head", color: "text-coral", bg: "bg-coral-light", icon: "unit" },
    press_editor_in_chief: { label: "Editor-in-Chief", color: "text-coral", bg: "bg-coral-light", icon: "unit" },
    press_member: { label: "Press Member", color: "text-coral", bg: "bg-coral-light", icon: "unit" },
    timp_lead: { label: "TIMP Lead", color: "text-teal", bg: "bg-teal-light", icon: "unit" },
    ics_head: { label: "ICS Team Head", color: "text-coral", bg: "bg-coral-light", icon: "unit" },
    ics_member: { label: "ICS Member", color: "text-coral", bg: "bg-coral-light", icon: "unit" },
    team_head_industrial_visit: { label: "Industrial Visit Team Head", color: "text-teal", bg: "bg-teal-light", icon: "unit" },
    team_industrial_visit_member: { label: "Industrial Visit Team", color: "text-teal", bg: "bg-teal-light", icon: "unit" },
    team_head_conference: { label: "Conference Team Head", color: "text-lavender", bg: "bg-lavender-light", icon: "unit" },
    team_conference_member: { label: "Conference Team", color: "text-lavender", bg: "bg-lavender-light", icon: "unit" },
    team_head_logistics: { label: "Logistics Team Head", color: "text-sunny", bg: "bg-sunny-light", icon: "unit" },
    team_logistics_member: { label: "Logistics Team", color: "text-sunny", bg: "bg-sunny-light", icon: "unit" },
    team_head_welfare: { label: "Welfare Team Head", color: "text-coral", bg: "bg-coral-light", icon: "unit" },
    team_welfare_member: { label: "Welfare Team", color: "text-coral", bg: "bg-coral-light", icon: "unit" },
    team_head_alumni_relations: { label: "Alumni & External Relations Head", color: "text-teal", bg: "bg-teal-light", icon: "unit" },
    team_alumni_relations_member: { label: "Alumni & External Relations", color: "text-teal", bg: "bg-teal-light", icon: "unit" },
    team_head_dinner_award: { label: "Dinner & Award Team Head", color: "text-lavender", bg: "bg-lavender-light", icon: "unit" },
    team_dinner_award_member: { label: "Dinner & Award Team", color: "text-lavender", bg: "bg-lavender-light", icon: "unit" },
    committee_academic_member: { label: "Academic Team", color: "text-sunny", bg: "bg-sunny-light", icon: "unit" },
    committee_welfare_member: { label: "Welfare Team (Legacy)", color: "text-coral", bg: "bg-coral-light", icon: "unit" },
    committee_sports_member: { label: "Sports Team", color: "text-teal", bg: "bg-teal-light", icon: "unit" },
    committee_socials_member: { label: "Socials Team", color: "text-lavender", bg: "bg-lavender-light", icon: "unit" },
  };

  function getRoleMeta(position: string) {
    return ROLE_META[position] || {
      label: position.replace(/_/g, " ").replace(/\b\w/g, (l) => l.toUpperCase()),
      color: "text-slate",
      bg: "bg-cloud",
      icon: "unit" as const,
    };
  }

  const execRoles = myRoles.filter((r) => getRoleMeta(r.position).icon === "exec");
  const unitRoles = myRoles.filter((r) => getRoleMeta(r.position).icon === "unit");
  const classRoles = myRoles.filter((r) => getRoleMeta(r.position).icon === "class");

  return (
    <div className="min-h-screen bg-[#F2F2F2] text-[#070707] relative">
      {showOnboardingFlow && (
        <OnboardingModal
          onComplete={handleOnboardingComplete}
          onSkip={() => setShowOnboardingFlow(false)}
        />
      )}

      {/* ════════════════════════════════════════
          FULL-VIEWPORT SLIM OBSIDIAN IDENTITY HERO
      ════════════════════════════════════════ */}
      <div className="flex flex-col min-h-[calc(100svh-44px)]">
        <section className="relative flex-1 flex flex-col justify-center bg-[#070707] text-white border-b border-white/[0.12] overflow-x-clip">
          <LinedGrid dark withTicks />
          <HeroToroidalVortexCanvas variant="hero" />
          <FilmGrainOverlay opacity={0.48} />

          <div className="relative z-10 mx-auto w-full max-w-[1440px] px-4 sm:px-8 lg:px-10 py-14 sm:py-20">
            <div className="max-w-3xl mx-auto flex flex-col items-center text-center space-y-5">
              <div className="relative flex-shrink-0">
                <div className="w-24 h-24 sm:w-28 sm:h-28 border-2 border-[#F02B42] overflow-hidden bg-[#141414]">
                  {profileData.profilePictureUrl ? (
                    <img src={profileData.profilePictureUrl} alt={fullName} className="w-full h-full object-cover" />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center">
                      <span className="font-display font-bold text-3xl text-white">{initials}</span>
                    </div>
                  )}
                </div>
                <label className="absolute -bottom-2 -right-2 w-9 h-9 bg-[#F02B42] border-2 border-[#070707] flex items-center justify-center cursor-pointer hover:bg-[#d92137] transition-colors">
                  <input type="file" accept="image/*" onChange={handleImageUpload} className="hidden" disabled={uploadingImage} />
                  {uploadingImage ? (
                    <GearSpinner size={16} className="text-white" label="Uploading photo" />
                  ) : (
                    <svg aria-hidden="true" className="w-4 h-4 text-white" fill="none" stroke="currentColor" strokeWidth={2.5} viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M6.827 6.175A2.31 2.31 0 015.186 7.23c-.38.054-.757.112-1.134.175C2.999 7.58 2.25 8.507 2.25 9.574V18a2.25 2.25 0 002.25 2.25h15A2.25 2.25 0 0021.75 18V9.574c0-1.067-.75-1.994-1.802-2.169a47.865 47.865 0 00-1.134-.175 2.31 2.31 0 01-1.64-1.055l-.822-1.316a2.192 2.192 0 00-1.736-1.039 48.774 48.774 0 00-5.232 0 2.192 2.192 0 00-1.736 1.039l-.821 1.316z" />
                      <path strokeLinecap="round" strokeLinejoin="round" d="M16.5 12.75a4.5 4.5 0 11-9 0 4.5 4.5 0 019 0zM18.75 10.5h.008v.008h-.008V10.5z" />
                    </svg>
                  )}
                </label>
              </div>

              <div className="space-y-2">
                <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-white/45 block">
                  Student Profile · {profileData.department || "UI IPE"}
                </span>
                <TextReveal
                  as="h1"
                  trigger="onAppear"
                  duration={140}
                  pause={0}
                  delay={0}
                  text={fullName}
                  revealColor="#F02B42"
                  revealColor2="#FFFFFF"
                  beforeColor="rgba(255,255,255,0.14)"
                  afterColor="#FFFFFF"
                  className="font-display font-normal tracking-[-0.035em] text-4xl sm:text-5xl text-white leading-[1.04]"
                />
                <p className="font-mono text-xs text-white/60 break-all">
                  {profileData.institutionalEmail || profileData.email}
                </p>
              </div>

              <Link
                href="/dashboard"
                data-cursor="button"
                className="px-4 py-2 border border-white/25 font-mono text-[10px] font-bold uppercase tracking-wider text-white/80 hover:text-white hover:bg-white/10 transition-colors"
              >
                ← Back to Overview
              </Link>
            </div>
          </div>
        </section>

        {/* Full-width 4-tile signal strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 border-b border-[#070707]">
          {[
            { label: "Level", value: profileData.currentLevel || "Student", bg: "#8E74D1", ink: "#FFFFFF" },
            { label: "Matric No.", value: profileData.matricNumber || "—", bg: "#F02B42", ink: "#FFFFFF" },
            { label: "Status", value: profileData.hasCompletedOnboarding ? "Active" : "Pending", bg: profileData.hasCompletedOnboarding ? "#84CC3D" : "#E0B434", ink: "#070707" },
            { label: "Admission", value: String(profileData.admissionYear || "—"), bg: "#3EA898", ink: "#070707" },
          ].map((tile) => (
            <div
              key={tile.label}
              className="px-4 sm:px-7 py-4 sm:py-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 sm:gap-3 border-black/15 border-r [&:nth-child(2n)]:border-r-0 lg:[&:nth-child(2n)]:border-r lg:last:border-r-0 border-b lg:border-b-0 [&:nth-last-child(-n+2)]:border-b-0 min-w-0"
              style={{ backgroundColor: tile.bg, color: tile.ink }}
            >
              <span className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] opacity-85">
                {tile.label}
              </span>
              <span className="font-display font-bold text-lg sm:text-2xl leading-none truncate">
                {tile.value}
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* ════════════════════════════════════════
          DRAFTING WORKSPACE CANVAS
      ════════════════════════════════════════ */}
      <section className="relative overflow-x-clip bg-[#F2F2F2]">
        <LinedGrid withTicks />
        <div className="relative z-10 mx-auto max-w-[1440px] px-4 sm:px-8 lg:px-10 py-8 sm:py-12 space-y-8">
          {successMessage && (
            <div className="bg-[#EAF6DE] border-2 border-[#84CC3D] p-4 flex items-center gap-3">
              <span className="px-2 py-0.5 bg-[#84CC3D] text-[#070707] font-mono text-[10px] font-bold uppercase shrink-0">SAVED</span>
              <span className="font-bold text-sm text-[#070707]">{successMessage}</span>
            </div>
          )}
          {error && (
            <div className="bg-[#FFF1F2] border-2 border-[#F02B42] p-4 flex items-center justify-between gap-3">
              <span className="font-bold text-sm text-[#070707]">{error}</span>
              <button type="button" onClick={() => setError("")} className="font-mono text-base font-bold text-[#F02B42] hover:opacity-75">×</button>
            </div>
          )}

        {/* ════════════════════════════════════════
            ROLES & MEMBERSHIPS
        ════════════════════════════════════════ */}
        {myRoles.length > 0 && (
          <div className="space-y-4">
            <span className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-[#5A3FA3] block">
              Roles &amp; Memberships
            </span>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {/* Executive Roles */}
              {execRoles.map((role) => {
                const meta = getRoleMeta(role.position);
                return (
                  <div key={role.id} className="bg-white border-2 border-[#070707] border-t-4 border-t-[#8E74D1] p-5">
                    <div className="flex items-start gap-3">
                      <div className="w-10 h-10 bg-[#8E74D1] text-white flex items-center justify-center flex-shrink-0 border border-[#070707]">
                        <svg aria-hidden="true" className="w-5 h-5 text-navy" viewBox="0 0 24 24" fill="currentColor">
                          <path fillRule="evenodd" d="M12.516 2.17a.75.75 0 0 0-1.032 0 11.209 11.209 0 0 1-7.877 3.08.75.75 0 0 0-.722.515A12.74 12.74 0 0 0 2.25 9.75c0 5.942 4.064 10.933 9.563 12.348a.749.749 0 0 0 .374 0c5.499-1.415 9.563-6.406 9.563-12.348 0-1.39-.223-2.73-.635-3.985a.75.75 0 0 0-.722-.516l-.143.001c-2.996 0-5.717-1.17-7.734-3.08Zm3.094 8.016a.75.75 0 1 0-1.22-.872l-3.236 4.53L9.53 12.22a.75.75 0 0 0-1.06 1.06l2.25 2.25a.75.75 0 0 0 1.14-.094l3.75-5.25Z" clipRule="evenodd" />
                        </svg>
                      </div>
                      <div className="min-w-0">
                        <div className="text-[10px] font-bold uppercase tracking-[0.12em] text-navy/50">Executive</div>
                        <div className="font-display font-black text-sm text-navy leading-tight">{meta.label}</div>
                        {role.customTitle && (
                          <div className="text-[10px] text-navy/60 mt-0.5">{role.customTitle}</div>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}

              {/* Team Roles */}
              {unitRoles.map((role) => {
                const meta = getRoleMeta(role.position);
                return (
                  <div key={role.id} className="bg-white border-2 border-[#070707] border-t-4 border-t-[#3EA898] p-5">
                    <div className="flex items-start gap-3">
                      <div className="w-10 h-10 bg-[#3EA898] text-[#070707] flex items-center justify-center flex-shrink-0 border border-[#070707]">
                        <svg aria-hidden="true" className="w-5 h-5" viewBox="0 0 24 24" fill="currentColor">
                          <path fillRule="evenodd" d="M8.25 6.75a3.75 3.75 0 1 1 7.5 0 3.75 3.75 0 0 1-7.5 0ZM15.75 9.75a3 3 0 1 1 6 0 3 3 0 0 1-6 0ZM2.25 9.75a3 3 0 1 1 6 0 3 3 0 0 1-6 0ZM6.31 15.117A6.745 6.745 0 0 1 12 12a6.745 6.745 0 0 1 6.709 7.498.75.75 0 0 1-.372.568A18.034 18.034 0 0 1 12 21.75c-2.676 0-5.216-.584-7.499-1.632Z" clipRule="evenodd" />
                        </svg>
                      </div>
                      <div className="min-w-0">
                        <div className="font-mono text-[9px] font-bold uppercase tracking-[0.14em] text-black/45">
                          {role.position.includes("head") || role.position.includes("lead") ? "Team Lead" : "Member"}
                        </div>
                        <div className="font-display font-bold text-sm text-[#070707] leading-tight mt-0.5">{meta.label}</div>
                      </div>
                    </div>
                  </div>
                );
              })}

              {/* Class Rep Roles */}
              {classRoles.map((role) => {
                const meta = getRoleMeta(role.position);
                return (
                  <div key={role.id} className="bg-white border-2 border-[#070707] border-t-4 border-t-[#E0B434] p-5">
                    <div className="flex items-start gap-3">
                      <div className="w-10 h-10 bg-[#E0B434] text-[#070707] flex items-center justify-center flex-shrink-0 border border-[#070707]">
                        <svg aria-hidden="true" className="w-5 h-5" viewBox="0 0 24 24" fill="currentColor">
                          <path d="M11.7 2.805a.75.75 0 0 1 .6 0A60.65 60.65 0 0 1 22.83 8.72a.75.75 0 0 1-.231 1.337 49.948 49.948 0 0 0-9.902 3.912l-.003.002-.34.18a.75.75 0 0 1-.707 0A50.88 50.88 0 0 0 7.5 12.173v-.224c0-.131.067-.248.172-.311a54.615 54.615 0 0 1 4.653-2.52.75.75 0 0 0-.65-1.352 56.123 56.123 0 0 0-4.78 2.589 1.858 1.858 0 0 0-.859 1.228 49.803 49.803 0 0 0-4.634-1.527.75.75 0 0 1-.231-1.337A60.653 60.653 0 0 1 11.7 2.805Z" />
                          <path d="M13.06 15.473a48.45 48.45 0 0 1 7.666-3.282c.134 1.414.22 2.843.255 4.284a.75.75 0 0 1-.46.711 47.87 47.87 0 0 0-8.105 4.342.75.75 0 0 1-.832 0 47.87 47.87 0 0 0-8.104-4.342.75.75 0 0 1-.461-.71c.035-1.442.121-2.87.255-4.286a48.4 48.4 0 0 1 6.39 2.57l.09.045a3.11 3.11 0 0 0 2.823.19l.195-.098a48.6 48.6 0 0 1 .288-.139Z" />
                        </svg>
                      </div>
                      <div className="min-w-0">
                        <div className="font-mono text-[9px] font-bold uppercase tracking-[0.14em] text-black/45">Class Role</div>
                        <div className="font-display font-bold text-sm text-[#070707] leading-tight mt-0.5">{meta.label}</div>
                        {role.level && (
                          <div className="font-mono text-[10px] text-black/55 mt-0.5">{String(role.level).endsWith("L") ? role.level : `${role.level}L`}</div>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* ════════════════════════════════════════
            PERSONAL INFORMATION
        ════════════════════════════════════════ */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2">
            {/* section header */}
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
              <span className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-[#B8192C]">
                Personal Information
              </span>
              {!isEditing ? (
                <button
                  onClick={() => setIsEditing(true)}
                  data-cursor="button"
                  className={`${TACTILE_LIGHT} px-4 py-2 text-xs font-bold gap-2`}
                >
                  Edit Profile
                </button>
              ) : (
                <div className="flex gap-2">
                  <button
                    onClick={handleCancel}
                    disabled={loading}
                    data-cursor="button"
                    className={`${TACTILE_LIGHT} px-4 py-2 text-xs font-bold`}
                  >
                    Cancel
                  </button>
                  <button
                    onClick={handleSave}
                    disabled={loading}
                    data-cursor="button"
                    className={`${TACTILE_CRIMSON} px-5 py-2 text-xs font-bold gap-2 disabled:opacity-50`}
                  >
                    {loading ? (
                      <><GearSpinner size={12} className="text-white" label="Saving" />Saving...</>
                    ) : "Save Changes"}
                  </button>
                </div>
              )}
            </div>

            {/* form card */}
            <div className="bg-white border-2 border-[#070707] border-t-4 border-t-[#F02B42] p-5 sm:p-8">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                {/* First Name */}
                <div className="space-y-1.5">
                  <label htmlFor="p-fn" className="text-[10px] font-bold uppercase tracking-[0.12em] text-navy/60 flex items-center gap-1.5">
                    <span className="w-1.5 h-1.5 rounded-full bg-teal" />First Name
                  </label>
                  <input id="p-fn" type="text" value={isEditing ? formData.firstName : profileData.firstName} onChange={(e) => setFormData({ ...formData, firstName: e.target.value })} disabled={!isEditing} className={isEditing ? inputEditing : inputDisabled} />
                </div>

                {/* Last Name */}
                <div className="space-y-1.5">
                  <label htmlFor="p-ln" className="text-[10px] font-bold uppercase tracking-[0.12em] text-navy/60 flex items-center gap-1.5">
                    <span className="w-1.5 h-1.5 rounded-full bg-lavender" />Last Name
                  </label>
                  <input id="p-ln" type="text" value={isEditing ? formData.lastName : profileData.lastName} onChange={(e) => setFormData({ ...formData, lastName: e.target.value })} disabled={!isEditing} className={isEditing ? inputEditing : inputDisabled} />
                </div>

                {/* Primary Email */}
                <div className="space-y-1.5 md:col-span-2">
                  <label className="text-[10px] font-bold uppercase tracking-[0.12em] text-navy/60 flex items-center gap-1.5">
                    <span className="w-1.5 h-1.5 rounded-full bg-coral" />Primary Email
                    {profileData.emailType === "institutional" ? (
                      <span className="ml-1 px-2 py-0.5 rounded-lg bg-teal-light border border-navy/20 text-[9px] font-bold uppercase tracking-wider text-navy">Institutional</span>
                    ) : (
                      <span className="ml-1 px-2 py-0.5 rounded-lg bg-lavender-light border border-navy/20 text-[9px] font-bold uppercase tracking-wider text-navy">Personal</span>
                    )}
                    {profileData.emailVerified ? (
                      <span className="ml-1 px-2 py-0.5 rounded-lg bg-teal/20 text-[9px] font-bold text-navy">Verified</span>
                    ) : (
                      <span className="ml-1 px-2 py-0.5 rounded-lg bg-coral/20 text-[9px] font-bold text-navy">Unverified</span>
                    )}
                  </label>
                  <input type="email" value={profileData.email} disabled className={inputDisabled} title="Primary email address" />
                </div>

                {/* Secondary Email Section */}
                <div className="space-y-3 md:col-span-2">
                  <label className="text-[10px] font-bold uppercase tracking-[0.12em] text-navy/60 flex items-center gap-1.5">
                    <span className="w-1.5 h-1.5 rounded-full bg-sunny" />Secondary Email
                    {profileData.secondaryEmail && (
                      <>
                        {profileData.secondaryEmailType === "institutional" ? (
                          <span className="ml-1 px-2 py-0.5 rounded-lg bg-teal-light border border-navy/20 text-[9px] font-bold uppercase tracking-wider text-navy">Institutional</span>
                        ) : (
                          <span className="ml-1 px-2 py-0.5 rounded-lg bg-lavender-light border border-navy/20 text-[9px] font-bold uppercase tracking-wider text-navy">Personal</span>
                        )}
                        {profileData.secondaryEmailVerified ? (
                          <span className="ml-1 px-2 py-0.5 rounded-lg bg-teal/20 text-[9px] font-bold text-navy">Verified</span>
                        ) : (
                          <span className="ml-1 px-2 py-0.5 rounded-lg bg-coral/20 text-[9px] font-bold text-navy">Unverified</span>
                        )}
                      </>
                    )}
                  </label>

                  {profileData.secondaryEmail ? (
                    <div className="space-y-2">
                      <input type="email" value={profileData.secondaryEmail} disabled className={inputDisabled} title="Secondary email address" />
                      <div className="flex flex-wrap gap-2">
                        {!profileData.secondaryEmailVerified && (
                          <button
                            type="button"
                            onClick={handleResendSecondaryVerification}
                            disabled={resendingSecondaryVerification || secondaryResendCooldown > 0}
                            className="px-3 py-1.5 bg-[#E0B434] border-2 border-[#070707] font-mono font-bold text-[10px] uppercase text-[#070707] hover:brightness-95 transition disabled:opacity-50 inline-flex items-center gap-1.5"
                          >
                            {resendingSecondaryVerification && <GearSpinner size={12} className="text-navy" />}
                            {resendingSecondaryVerification
                              ? "Sending..."
                              : secondaryResendCooldown > 0
                                ? `Resend in ${secondaryResendCooldown}s`
                                : "Resend Verification"}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={handleRemoveSecondaryEmail}
                          disabled={removingSecondaryEmail}
                          className="px-3 py-1.5 bg-[#FFF1F2] border border-[#F02B42]/50 font-mono font-bold text-[10px] uppercase text-[#B8192C] hover:bg-[#F02B42] hover:text-white transition disabled:opacity-50"
                        >
                          {removingSecondaryEmail ? "Removing..." : "Remove"}
                        </button>
                      </div>
                    </div>
                  ) : showAddSecondaryForm ? (
                    <div className="space-y-2">
                      <div className="flex gap-2">
                        <input
                          type="email"
                          value={secondaryEmailInput}
                          onChange={(e) => setSecondaryEmailInput(e.target.value)}
                          placeholder={profileData.emailType === "institutional" ? "yourname@gmail.com" : "yourname@stu.ui.edu.ng"}
                          className={inputEditing + " flex-1"}
                        />
                        <button
                          type="button"
                          onClick={handleAddSecondaryEmail}
                          disabled={addingSecondaryEmail || !secondaryEmailInput.trim()}
                          className="px-4 py-2 bg-[#84CC3D] border-2 border-[#070707] font-mono font-bold text-[10px] uppercase text-[#070707] hover:brightness-95 transition disabled:opacity-50 whitespace-nowrap"
                        >
                          {addingSecondaryEmail ? "Adding..." : "Add"}
                        </button>
                      </div>
                      <div className="flex items-center justify-between">
                        <p className="text-[10px] text-slate">
                          {profileData.emailType === "institutional"
                            ? "Add a personal email (e.g., Gmail, Yahoo)"
                            : "Add your institutional email (@stu.ui.edu.ng)"}
                        </p>
                        <button type="button" onClick={() => { setShowAddSecondaryForm(false); setSecondaryEmailInput(""); }} className="text-[10px] text-slate hover:text-navy underline">
                          Cancel
                        </button>
                      </div>
                      {secondaryEmailInput && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(secondaryEmailInput) && (
                        <div className="flex items-center gap-1.5">
                          {isInstitutionalEmail(secondaryEmailInput) ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-teal-light border border-navy/20 text-[9px] font-bold text-navy">Institutional</span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-lavender-light border border-navy/20 text-[9px] font-bold text-navy">Personal</span>
                          )}
                          {isInstitutionalEmail(secondaryEmailInput) === (profileData.emailType === "institutional") && (
                            <span className="text-[10px] text-coral font-bold">Must be {profileData.emailType === "institutional" ? "personal" : "institutional"} email</span>
                          )}
                        </div>
                      )}
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setShowAddSecondaryForm(true)}
                      className="px-4 py-2 bg-[#FAFAFA] border-2 border-black/25 font-mono font-bold text-[10px] uppercase text-[#070707] hover:border-[#070707] transition"
                    >
                      + Add {profileData.emailType === "institutional" ? "Personal" : "Institutional"} Email
                    </button>
                  )}
                </div>

                {/* Matric */}
                <div className="space-y-1.5">
                  <label htmlFor="p-mat" className="text-[10px] font-bold uppercase tracking-[0.12em] text-navy/60 flex items-center gap-1.5">
                    <span className="w-1.5 h-1.5 rounded-full bg-teal" />Matric Number
                  </label>
                  <input
                    id="p-mat"
                    type="text"
                    value={isEditing ? formData.matricNumber : profileData.matricNumber || "Not Set"}
                    onChange={(e) => setFormData({ ...formData, matricNumber: e.target.value })}
                    disabled={!isEditing}
                    placeholder={isEditing ? "e.g. 236123" : undefined}
                    className={isEditing ? inputEditing : inputDisabled}
                  />
                </div>

                {/* Level */}
                <div className="space-y-1.5">
                  <label htmlFor="p-lvl" className="text-[10px] font-bold uppercase tracking-[0.12em] text-navy/60 flex items-center gap-1.5">
                    <span className="w-1.5 h-1.5 rounded-full bg-lavender" />Current Level
                  </label>
                  <input id="p-lvl" type="text" value={profileData.currentLevel || "Not Set"} disabled className={inputDisabled} />
                </div>

                {/* Phone */}
                <div className="space-y-1.5">
                  <label htmlFor="p-ph" className="text-[10px] font-bold uppercase tracking-[0.12em] text-navy/60 flex items-center gap-1.5">
                    <span className="w-1.5 h-1.5 rounded-full bg-coral" />Phone Number
                  </label>
                  <input id="p-ph" type="tel" value={isEditing ? formData.phone : profileData.phone || ""} onChange={(e) => setFormData({ ...formData, phone: e.target.value })} disabled={!isEditing} placeholder="+234..." className={isEditing ? inputEditing : inputDisabled} />
                </div>

                {/* Date of Birth */}
                <div className="space-y-1.5">
                  <label htmlFor="p-dob" className="text-[10px] font-bold uppercase tracking-[0.12em] text-navy/60 flex items-center gap-1.5">
                    <span className="w-1.5 h-1.5 rounded-full bg-lavender" />Date of Birth
                  </label>
                  <input id="p-dob" type="date" value={isEditing ? formData.dateOfBirth : profileData.dateOfBirth || ""} onChange={(e) => setFormData({ ...formData, dateOfBirth: e.target.value })} disabled={!isEditing} className={isEditing ? inputEditing : inputDisabled} />
                </div>

                {/* Gender */}
                <div className="space-y-1.5">
                  <label htmlFor="p-gender" className="text-[10px] font-bold uppercase tracking-[0.12em] text-navy/60 flex items-center gap-1.5">
                    <span className="w-1.5 h-1.5 rounded-full bg-coral" />Gender
                  </label>
                  {isEditing ? (
                    <select
                      id="p-gender"
                      value={formData.gender}
                      onChange={(e) => setFormData({ ...formData, gender: e.target.value as "" | "male" | "female" })}
                      className={inputEditing}
                    >
                      <option value="">Select gender</option>
                      <option value="male">Male</option>
                      <option value="female">Female</option>
                    </select>
                  ) : (
                    <input
                      id="p-gender"
                      type="text"
                      value={profileData.gender ? (profileData.gender === "male" ? "Male" : "Female") : "Not Set"}
                      disabled
                      className={inputDisabled}
                    />
                  )}
                </div>

                {/* Department */}
                <div className="space-y-1.5">
                  <label htmlFor="p-dept" className="text-[10px] font-bold uppercase tracking-[0.12em] text-navy/60 flex items-center gap-1.5">
                    <span className="w-1.5 h-1.5 rounded-full bg-sunny" />Department
                  </label>
                  <input id="p-dept" type="text" value={profileData.department} disabled className={inputDisabled} />
                </div>

                {/* Bio */}
                <div className="md:col-span-2 space-y-1.5">
                  <label className="text-[10px] font-bold uppercase tracking-[0.12em] text-navy/60 flex items-center gap-1.5">
                    <span className="w-1.5 h-1.5 rounded-full bg-teal" />Bio
                  </label>
                  <textarea
                    value={isEditing ? formData.bio : profileData.bio || ""}
                    onChange={(e) => setFormData({ ...formData, bio: e.target.value })}
                    disabled={!isEditing}
                    placeholder="Tell us about yourself..."
                    rows={4}
                    maxLength={500}
                    className={`resize-none ${isEditing ? inputEditing : inputDisabled}`}
                  />
                  {isEditing && (
                    <p className="text-[10px] font-bold text-slate text-right">{formData.bio.length}/500</p>
                  )}
                </div>
              </div>
            </div>

            {/* Notification Preference Card */}
            {profileData.secondaryEmail && profileData.secondaryEmailVerified && (
              <div className="mt-5 bg-white border-2 border-[#070707] border-t-4 border-t-[#8E74D1] p-5 sm:p-6 space-y-4">
                <div className="space-y-1">
                  <h3 className="font-display font-bold text-base text-[#070707]">
                    Notification Email
                  </h3>
                  <p className="text-xs text-black/55">Choose where you receive email notifications.</p>
                </div>
                <div className="space-y-2">
                  {(["primary", "secondary", "both"] as const).map((pref) => {
                    const isActive = (profileData.notificationEmailPreference || "primary") === pref;
                    const labels: Record<string, string> = {
                      primary: `Primary (${profileData.email})`,
                      secondary: `Secondary (${profileData.secondaryEmail})`,
                      both: "Both emails",
                    };
                    return (
                      <button
                        key={pref}
                        type="button"
                        disabled={savingNotifPref}
                        onClick={() => handleNotificationPrefChange(pref)}
                        className={`w-full flex items-center gap-3 px-4 py-3 border-2 transition-colors text-left ${
                          isActive
                            ? "border-[#070707] bg-[#84CC3D]/25"
                            : "border-black/15 bg-[#FAFAFA] hover:border-[#070707]"
                        } ${savingNotifPref ? "opacity-50" : ""}`}
                      >
                        <span className={`w-4 h-4 border-2 border-[#070707] flex items-center justify-center shrink-0 ${isActive ? "bg-[#070707]" : "bg-white"}`}>
                          {isActive && <span className="w-1.5 h-1.5 bg-white" />}
                        </span>
                        <span className={`text-xs break-all ${isActive ? "font-bold text-[#070707]" : "font-medium text-black/70"}`}>
                          {labels[pref]}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* ════════════════════════════════════════
              ACCOUNT STATUS SIDEBAR
          ════════════════════════════════════════ */}
          <div className="lg:col-span-1 space-y-4">
            <span className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-[#15574D] block">
              Account Status
            </span>

            <div className="bg-white border-2 border-[#070707] border-t-4 border-t-[#3EA898] p-5 space-y-3">
              {/* profile status */}
              <div className="flex items-center justify-between p-3 bg-[#FAFAFA] border border-black/15">
                <span className="font-mono text-[10px] font-bold uppercase text-black/65">Profile</span>
                <span className={`px-2 py-0.5 font-mono font-bold text-[9px] uppercase ${profileData.hasCompletedOnboarding ? "bg-[#84CC3D] text-[#070707]" : "bg-[#F02B42] text-white"}`}>
                  {profileData.hasCompletedOnboarding ? "Complete" : "Incomplete"}
                </span>
              </div>

              {/* email status */}
              <div className="flex items-center justify-between p-3 bg-[#FAFAFA] border border-black/15">
                <span className="font-mono text-[10px] font-bold uppercase text-black/65">Email</span>
                <span className={`px-2 py-0.5 font-mono font-bold text-[9px] uppercase ${profileData.emailVerified ? "bg-[#3EA898] text-[#070707]" : "bg-[#F02B42] text-white"}`}>
                  {profileData.emailVerified ? "Verified" : "Unverified"}
                </span>
              </div>
              {!profileData.emailVerified && (
                <div className="space-y-2">
                  <button
                    type="button"
                    disabled={resendingVerification || primaryResendCooldown > 0}
                    onClick={async () => {
                      if (primaryResendCooldown > 0) return;
                      setResendingVerification(true);
                      try {
                        const token = await getAccessToken();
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
                          setPrimaryResendCooldown(Number(data?.cooldownSeconds || 60));
                          toast.success(data.message || "Verification email sent!");
                        } else {
                          const msg = String(data?.detail || data?.error?.message || data?.message || "Failed to send verification email");
                          const m = msg.match(/(\d+)s/);
                          const retrySec = Number(res.headers.get("Retry-After")) || (m ? Number(m[1]) : res.status === 429 ? 60 : 0);
                          if (retrySec > 0) setPrimaryResendCooldown(retrySec);
                          toast.error(msg);
                        }
                      } catch {
                        toast.error("Failed to send verification email");
                      } finally {
                        setResendingVerification(false);
                      }
                    }}
                    className="w-full py-2 bg-[#8E74D1]/15 border-2 border-[#8E74D1] font-mono font-bold text-[10px] uppercase text-[#5A3FA3] hover:bg-[#8E74D1] hover:text-white transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
                  >
                    {resendingVerification && <GearSpinner size={14} className="text-navy" />}
                    {resendingVerification
                      ? "Sending..."
                      : primaryResendCooldown > 0
                        ? `Resend in ${primaryResendCooldown}s`
                        : "Resend Verification Email"}
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        const token = await getAccessToken(true);
                        await fetch(getApiUrl("/api/v1/auth/sync-email-verified"), {
                          method: "POST",
                          headers: token ? { Authorization: `Bearer ${token}` } : {},
                        });
                        await refetchProfile();
                        toast.info("Checked verification status.");
                      } catch {
                        toast.error("Could not refresh verification status");
                      }
                    }}
                    className="w-full py-1.5 border border-black/20 font-mono font-bold text-[10px] uppercase text-black/65 hover:border-[#070707] hover:text-[#070707] transition-colors"
                  >
                    I Confirmed It — Refresh Status ↻
                  </button>
                </div>
              )}

              {/* onboarding status */}
              <div className="flex items-center justify-between p-3 bg-[#FAFAFA] border border-black/15">
                <div className="flex items-center gap-2">
                  <svg aria-hidden="true" className="w-4 h-4 text-navy" fill="currentColor" viewBox="0 0 20 20">
                    <path fillRule="evenodd" d="M16.403 12.652a3 3 0 000-5.304 3 3 0 00-3.75-3.751 3 3 0 00-5.305 0 3 3 0 00-3.751 3.75 3 3 0 000 5.305 3 3 0 003.75 3.751 3 3 0 005.305 0 3 3 0 003.751-3.75zm-2.546-4.46a.75.75 0 00-1.214-.882l-3.483 4.79-1.88-1.88a.75.75 0 10-1.06 1.061l2.5 2.5a.75.75 0 001.137-.089l4-5.5z" clipRule="evenodd" />
                  </svg>
                  <span className="text-body font-bold text-xs text-navy">Onboarding</span>
                </div>
                <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-lg font-display font-bold text-[10px] uppercase tracking-[0.08em] ${profileData.hasCompletedOnboarding ? "bg-teal/20 text-teal" : "bg-sunny/20 text-sunny"}`}>
                  <span className={`w-1.5 h-1.5 rounded-full ${profileData.hasCompletedOnboarding ? "bg-teal" : "bg-sunny"}`} />
                  {profileData.hasCompletedOnboarding ? "Done" : "Pending"}
                </span>
              </div>

              {/* onboarding CTA — only shown when pending */}
              {!profileData.hasCompletedOnboarding && (
                <div className="space-y-2">
                  {(!profileData.matricNumber || !profileData.phone || !profileData.admissionYear || !profileData.gender) ? (
                    <div className="p-3 bg-[#FFF1F2] border border-[#F02B42]/40">
                      <p className="text-[11px] font-display font-bold text-navy">Complete your profile first</p>
                      <p className="text-[10px] text-navy/60 mt-0.5 leading-relaxed">Add your matric number, phone number, gender, and admission year, then return here to finish onboarding.</p>
                      <button
                        onClick={() => { setIsEditing(true); window.scrollTo({ top: 0, behavior: "smooth" }); }}
                        className="mt-2 text-[11px] font-display font-bold text-coral hover:underline"
                      >
                        Edit Profile →
                      </button>
                    </div>
                  ) : (
                    <button
                      onClick={() => setShowOnboardingFlow(true)}
                      className="w-full py-2.5 bg-[#84CC3D] border-2 border-[#070707] font-mono font-bold text-[11px] uppercase text-[#070707] flex items-center justify-center gap-2 hover:brightness-95 transition"
                    >
                      <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <path d="M5 13l4 4L19 7" />
                      </svg>
                      Complete Onboarding
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* quick links */}
            <div className="bg-[#0B0B0B] text-white border-2 border-[#070707] border-t-4 border-t-[#84CC3D] p-5 space-y-2.5">
              <div className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-white/50">Quick Links</div>
              <div className="flex flex-col gap-2">
                <Link href="/dashboard/payments" className="text-sm font-bold text-white hover:text-[#84CC3D] transition-colors">
                  Payments →
                </Link>
                <Link href="/dashboard/settings" className="text-sm font-bold text-white hover:text-[#3EA898] transition-colors">
                  Settings →
                </Link>
              </div>
            </div>
          </div>
        </div>

        {/* ════════════════════════════════════════
            ENROLLMENT HISTORY
        ════════════════════════════════════════ */}
        {enrollments.length > 0 && (
          <div className="mt-6 space-y-4">
            <span className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-black/55 block">Enrollment History</span>
            <div className="bg-white text-[#070707] border-2 border-[#070707] overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead>
                    <tr className="border-b-2 border-[#070707] bg-[#0B0B0B] text-white">
                      <th className="text-left p-4 font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-white/75">Session</th>
                      <th className="text-left p-4 font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-white/75">Level</th>
                      <th className="text-left p-4 font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-white/75">Enrolled On</th>
                    </tr>
                  </thead>
                  <tbody>
                    {enrollments.map((e, i) => (
                      <tr key={e.id || i} className="border-b border-black/10 last:border-b-0 hover:bg-[#FAFAFA] transition-colors">
                        <td className="p-4">
                          <span className="font-bold text-sm text-[#070707]">{e.session?.name || "—"}</span>
                          {e.session?.isActive && (
                            <span className="ml-2 px-1.5 py-0.5 bg-[#84CC3D] font-mono text-[9px] font-bold uppercase tracking-wider text-[#070707]">Active</span>
                          )}
                        </td>
                        <td className="p-4">
                          <span className="px-2.5 py-1 bg-[#070707] text-white font-mono text-xs font-bold">
                            {e.level ? `${String(e.level).replace(/L$/i, "")}L` : "—"}
                          </span>
                        </td>
                        <td className="p-4 font-mono text-xs text-black/60">
                          {new Date(e.createdAt).toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric" })}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}
        </div>
      </section>

      {/* ════════════════════════════════════════
          IMAGE MODAL
      ════════════════════════════════════════ */}
      {showImageModal && (
        <div
          className="fixed inset-0 bg-black/75 backdrop-blur-[2px] z-[70] flex items-center justify-center px-4 py-4 sm:p-6"
          onClick={() => !uploadingImage && cancelImageUpload()}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Preview new profile photo"
            onClick={(e) => e.stopPropagation()}
            className="bg-white border-2 border-[#070707] shadow-[6px_6px_0_0_#070707] max-w-md w-full overflow-hidden max-h-[calc(100vh-2rem)] sm:max-h-[85vh] flex flex-col"
          >
            {/* header */}
            <div className="bg-[#0B0B0B] text-white border-b-2 border-[#070707] px-5 py-4 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <span className="w-2.5 h-2.5 bg-[#F02B42]" />
                <h2 className="font-display font-bold text-base text-white">
                  {selectedFile ? "Preview New Photo" : "Profile Picture"}
                </h2>
              </div>
              <button
                type="button"
                onClick={cancelImageUpload}
                disabled={uploadingImage}
                className="w-8 h-8 flex items-center justify-center border border-white/25 text-white/80 hover:text-white hover:border-white transition-colors cursor-pointer disabled:opacity-40"
                aria-label="Close"
              >
                ×
              </button>
            </div>

            <div data-lenis-prevent className="p-5 space-y-4 flex-1 overflow-y-auto minimal-scroll">
              {imageModalError && (
                <div className="bg-[#FFF1F2] border-2 border-[#F02B42] p-3 text-xs font-semibold text-[#A81124]">
                  {imageModalError}
                </div>
              )}

              {/* preview */}
              <div className="w-full aspect-square max-w-[260px] mx-auto border-2 border-[#070707] overflow-hidden bg-[#F5F5F3]">
                <img
                  src={imagePreview || profileData.profilePictureUrl || ""}
                  alt="Preview"
                  className="w-full h-full object-cover"
                />
              </div>

              {/* file info */}
              {selectedFile && (
                <div className="bg-[#FAFAFA] border border-black/20 p-3">
                  <p className="font-bold text-xs text-[#070707] truncate">{selectedFile.name}</p>
                  <p className="font-mono text-[10px] uppercase tracking-[0.08em] text-black/55 mt-1">
                    {(selectedFile.size / 1024).toFixed(1)} KB · {selectedFile.type}
                  </p>
                </div>
              )}

              {/* tip */}
              <div className="bg-[#FBF6E6] border border-[#E0B434] p-3">
                <p className="text-[11px] text-[#070707]/75">
                  <strong className="font-mono uppercase text-[10px] text-[#7A5900] mr-1.5">Tip</strong>
                  Centered face photos crop cleanly into your navbar and profile square. Large photos are automatically optimized.
                </p>
              </div>
            </div>

            {/* actions */}
            <div className="px-5 py-4 border-t-2 border-[#070707] bg-[#F5F5F3] flex justify-end">
              <div className="inline-flex gap-0">
                <button
                  type="button"
                  onClick={cancelImageUpload}
                  disabled={uploadingImage}
                  className={`${TACTILE_LIGHT} nd-tactile-join-left px-4 py-2.5 font-mono text-xs font-bold uppercase tracking-[0.08em] cursor-pointer disabled:opacity-50`}
                >
                  Cancel
                </button>
                {selectedFile && (
                  <button
                    type="button"
                    onClick={confirmImageUpload}
                    disabled={uploadingImage}
                    className={`${TACTILE_CRIMSON} nd-tactile-join-right px-5 py-2.5 font-mono text-xs font-bold uppercase tracking-[0.08em] cursor-pointer disabled:opacity-50 inline-flex items-center justify-center gap-2`}
                  >
                    {uploadingImage ? (
                      <>
                        <GearSpinner size={14} accentColor="#FFFFFF" />
                        Uploading...
                      </>
                    ) : (
                      "Upload Photo"
                    )}
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
