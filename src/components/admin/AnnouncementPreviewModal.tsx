"use client";

import React, { useState } from "react";
import { Paperclip, Send } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/context/AuthContext";
import { getApiUrl } from "@/lib/api";
import { GearSpinner } from "@/components/ui/GearSpinner";
import { ADMIN_SELECT, AdminModal } from "@/components/admin/AdminModal";
import { TACTILE_CRIMSON, TACTILE_GHOST } from "@/components/student/StudentPrimitives";
import type { AnnouncementAttachment } from "@/lib/api/types";

interface SampleStudent {
  firstName: string;
  lastName: string;
  matricNumber: string;
  currentLevel: string;
  department: string;
}

const SAMPLE_STUDENTS: SampleStudent[] = [
  {
    firstName: "Alex",
    lastName: "Adetayo",
    matricNumber: "219800",
    currentLevel: "400L",
    department: "Industrial Engineering",
  },
  {
    firstName: "Chioma",
    lastName: "Eze",
    matricNumber: "230412",
    currentLevel: "100L",
    department: "Industrial Engineering",
  },
  {
    firstName: "Ibrahim",
    lastName: "Danladi",
    matricNumber: "224510",
    currentLevel: "300L",
    department: "Mechanical Engineering",
  },
];

interface AnnouncementPreviewModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  content: string;
  priority: string;
  targetAudience?: string;
  audience?: string;
  targetLevels?: string[];
  attachments: AnnouncementAttachment[];
  scheduledFor?: string | null;
}

export default function AnnouncementPreviewModal({
  isOpen,
  onClose,
  title,
  content,
  priority,
  targetAudience,
  audience,
  targetLevels = [],
  attachments = [],
}: AnnouncementPreviewModalProps) {
  const effectiveAudience = audience ?? targetAudience ?? "all";
  const { user, getAccessToken } = useAuth();
  const [selectedStudent, setSelectedStudent] = useState<SampleStudent>(SAMPLE_STUDENTS[0]);
  const [viewTab, setViewTab] = useState<"email" | "portal">("email");
  const [sendingTest, setSendingTest] = useState(false);

  const interpolate = (text: string, student: SampleStudent) => {
    if (!text) return "";
    const fullName = `${student.firstName} ${student.lastName}`.trim();
    return text.replace(/\{\{\s*([\w]+)\s*\}\}/g, (_, key: string) => {
      const k = key.toLowerCase();
      if (k === "first_name" || k === "firstname") return student.firstName;
      if (k === "last_name" || k === "lastname") return student.lastName;
      if (k === "student_name" || k === "studentname" || k === "name" || k === "full_name") return fullName;
      if (k === "matric_no" || k === "matricno" || k === "matric_number") return student.matricNumber;
      if (k === "level" || k === "current_level") return student.currentLevel;
      if (k === "department" || k === "dept") return student.department;
      if (k === "email") return user?.email || "student@stu.ui.edu.ng";
      return `{{${key}}}`;
    });
  };

  const resolvedTitle = interpolate(title || "Announcement Title", selectedStudent);
  const resolvedContent = interpolate(content || "<p>Announcement content...</p>", selectedStudent);

  const handleSendTestEmail = async () => {
    if (!user?.email) {
      toast.error("Your admin account has no associated email address.");
      return;
    }

    setSendingTest(true);
    try {
      let token = await getAccessToken();
      if (!token) token = await getAccessToken(true);
      if (!token) {
        toast.error("Authentication session expired. Please sign in again.");
        return;
      }

      const payload = {
        title,
        content,
        priority,
        targetAudience: effectiveAudience,
        targetLevels,
        attachments,
        sampleStudent: selectedStudent,
      };

      let res = await fetch(getApiUrl("/api/v1/announcements/send-test-email"), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(payload),
      });

      if (res.status === 401) {
        const freshToken = await getAccessToken(true);
        if (freshToken) {
          res = await fetch(getApiUrl("/api/v1/announcements/send-test-email"), {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${freshToken}`,
            },
            body: JSON.stringify(payload),
          });
        }
      }

      if (!res.ok) {
        const errorData = (await res.json().catch(() => ({}))) as { detail?: string };
        throw new Error(errorData.detail || "Failed to send test email");
      }

      toast.success(`Test preview email sent to ${user.email}.`);
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to send test email");
    } finally {
      setSendingTest(false);
    }
  };

  return (
    <AdminModal
      isOpen={isOpen}
      onClose={onClose}
      title="Live Preview & Dispatch"
      description="Verify personalized tags and rendering before broadcasting to students."
      kicker="DISPATCH SIMULATOR"
      accentColor="#3EA898"
      size="xl"
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            className={`${TACTILE_GHOST} nd-tactile-join-left px-4 py-2 font-mono text-[10.5px] font-bold uppercase tracking-[0.12em] cursor-pointer`}
          >
            Close
          </button>
          <button
            type="button"
            onClick={handleSendTestEmail}
            disabled={sendingTest}
            className={`${TACTILE_CRIMSON} nd-tactile-join-right inline-flex items-center gap-2 px-5 py-2 font-mono text-[10.5px] font-bold uppercase tracking-[0.12em] disabled:opacity-50 cursor-pointer`}
            title={`Send a test email to ${user?.email || "your email"}`}
          >
            {sendingTest ? (
              <>
                <GearSpinner size={13} tone="light" label="Sending" />
                <span>Sending Test...</span>
              </>
            ) : (
              <>
                <Send className="h-3.5 w-3.5" />
                <span>Send Test Email</span>
              </>
            )}
          </button>
        </>
      }
    >
      <div className="space-y-4">
        {/* Controls */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 bg-[#0B0B0E] border border-white/12">
          <div className="flex items-center gap-2.5 flex-1 min-w-0">
            <span className="font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-white/50 shrink-0">
              Preview as:
            </span>
            <select
              value={selectedStudent.matricNumber}
              onChange={(e) => {
                const s = SAMPLE_STUDENTS.find((st) => st.matricNumber === e.target.value);
                if (s) setSelectedStudent(s);
              }}
              aria-label="Select sample student"
              className={`${ADMIN_SELECT} !py-1.5 !text-xs max-w-xs`}
            >
              {SAMPLE_STUDENTS.map((s) => (
                <option key={s.matricNumber} value={s.matricNumber}>
                  {s.firstName} {s.lastName} ({s.currentLevel} · {s.matricNumber})
                </option>
              ))}
            </select>
          </div>

          <div className="inline-flex border border-white/15 bg-[#121215] p-0.5 shrink-0">
            <button
              type="button"
              onClick={() => setViewTab("email")}
              className={`px-3 py-1.5 font-mono text-[10px] font-bold uppercase tracking-[0.1em] transition-colors cursor-pointer ${
                viewTab === "email"
                  ? "bg-white text-[#070707]"
                  : "text-white/60 hover:text-white"
              }`}
            >
              Email View
            </button>
            <button
              type="button"
              onClick={() => setViewTab("portal")}
              className={`px-3 py-1.5 font-mono text-[10px] font-bold uppercase tracking-[0.1em] transition-colors cursor-pointer ${
                viewTab === "portal"
                  ? "bg-white text-[#070707]"
                  : "text-white/60 hover:text-white"
              }`}
            >
              Student Portal
            </button>
          </div>
        </div>

        {/* Preview Canvas */}
        <div className="p-4 sm:p-6 bg-[#0B0B0E] border border-white/10">
          {viewTab === "email" ? (
            <div className="max-w-xl mx-auto bg-white text-[#141418] border border-white/15 p-6 sm:p-8 text-left font-sans">
              <div className="pb-4 mb-5 border-b border-black/10">
                <p className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-black/45 mb-1">
                  Subject
                </p>
                <p className="font-display font-semibold text-base text-[#070707] leading-snug">
                  {resolvedTitle}
                </p>
              </div>

              <div
                className="text-sm text-[#27272A] leading-relaxed prose prose-sm max-w-none [&_p]:mb-4 [&_p]:min-h-[1.25rem] [&_img]:max-w-full [&_img]:h-auto [&_img]:block [&_img]:my-4 [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5 [&_hr]:border-0 [&_hr]:border-t [&_hr]:border-black/15 [&_hr]:my-6 [&_blockquote]:border-l-2 [&_blockquote]:border-black/25 [&_blockquote]:pl-4 [&_blockquote]:italic [&_blockquote]:text-black/60 [&_a]:text-[#8E74D1] [&_a]:font-semibold [&_a]:underline"
                dangerouslySetInnerHTML={{ __html: resolvedContent }}
              />

              {attachments.length > 0 && (
                <div className="mt-6 pt-4 border-t border-black/10 space-y-2">
                  <p className="font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-black/45">
                    Attachments ({attachments.length})
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {attachments.map((att, i) => (
                      <span
                        key={att.id || i}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 bg-[#F4F4F5] border border-black/12 text-xs font-medium text-[#141418]"
                      >
                        <Paperclip className="h-3 w-3 text-black/50" />
                        <span>{att.name}</span>
                      </span>
                    ))}
                  </div>
                </div>
              )}

              <div className="mt-7">
                <span className="inline-block bg-[#070707] text-white px-4 py-2 font-mono text-[10.5px] font-bold uppercase tracking-[0.1em]">
                  Open in Dashboard →
                </span>
              </div>

              <div className="mt-8 pt-4 border-t border-black/10 text-xs text-black/45 leading-relaxed">
                Industrial Engineering Students&apos; Association · University of Ibadan
                <br />
                Department of Industrial &amp; Production Engineering
              </div>
            </div>
          ) : (
            <div className="max-w-lg mx-auto bg-white text-[#070707] border-2 border-[#070707] p-6 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <span className="px-2 py-0.5 bg-[#070707] text-[#84CC3D] font-mono text-[10px] font-bold uppercase tracking-[0.12em]">
                  {priority}
                </span>
                <span className="font-mono text-[10px] uppercase tracking-[0.1em] text-black/45">
                  Just now
                </span>
              </div>

              <h3 className="font-display font-semibold text-xl text-[#070707] leading-snug">
                {resolvedTitle}
              </h3>

              <div
                className="text-sm text-[#27272A] leading-relaxed prose prose-sm max-w-none [&_p]:mb-4 [&_p]:min-h-[1.25rem] [&_img]:max-w-full [&_img]:h-auto [&_img]:block [&_img]:my-4 [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5 [&_hr]:border-0 [&_hr]:border-t [&_hr]:border-black/15 [&_hr]:my-5 [&_a]:text-[#8E74D1] [&_a]:font-semibold [&_a]:underline"
                dangerouslySetInnerHTML={{ __html: resolvedContent }}
              />

              {attachments.length > 0 && (
                <div className="pt-3 border-t border-dashed border-black/20 space-y-2">
                  <p className="font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-black/50">
                    Attached Files
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {attachments.map((att, i) => (
                      <div
                        key={att.id || i}
                        className="flex items-center gap-2 px-2.5 py-2 bg-[#F4F4F5] border border-black/15 text-xs font-medium text-[#070707] truncate"
                      >
                        <Paperclip className="h-3 w-3 shrink-0 text-black/50" />
                        <span className="truncate">{att.name}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </AdminModal>
  );
}
