"use client";

import { useEffect, useState } from "react";
import { Modal } from "@/components/ui/Modal";
import { useStudentDashboard } from "@/hooks/useData";
import { TACTILE_DARK } from "@/components/student/StudentPrimitives";

const LAST_SEEN_CONTEXT_KEY = "last_seen_academic_context";

interface LastSeenContext {
  sessionName: string;
  semester: number;
  isExamPeriod: boolean;
}

interface PopupContent {
  title: string;
  message: string;
  type: "semester" | "exam" | "session";
}

function detectContextUpdate(current: LastSeenContext): PopupContent | null {
  if (typeof window === "undefined") return null;
  const stored = window.localStorage.getItem(LAST_SEEN_CONTEXT_KEY);
  if (!stored) {
    window.localStorage.setItem(LAST_SEEN_CONTEXT_KEY, JSON.stringify(current));
    return null;
  }
  try {
    const lastSeen = JSON.parse(stored) as LastSeenContext;
    window.localStorage.setItem(LAST_SEEN_CONTEXT_KEY, JSON.stringify(current));
    if (lastSeen.sessionName !== current.sessionName) {
      return {
        title: `Welcome to ${current.sessionName}.`,
        message: "A new academic session has begun. Check your updated timetable, dues, and calendar.",
        type: "session",
      };
    }
    if (lastSeen.semester !== current.semester) {
      return {
        title: `Semester ${current.semester} is Live.`,
        message: "Your timetable and academic notices have updated for the new semester.",
        type: "semester",
      };
    }
    if (!lastSeen.isExamPeriod && current.isExamPeriod) {
      return {
        title: "Exam Period Started.",
        message: "Your dashboard is focused for exams. Wishing you the very best in every paper.",
        type: "exam",
      };
    }
    if (lastSeen.isExamPeriod && !current.isExamPeriod) {
      return {
        title: "Exams Concluded.",
        message: "Well done getting through exams. Take time to rest and reset.",
        type: "exam",
      };
    }
  } catch {
    window.localStorage.setItem(LAST_SEEN_CONTEXT_KEY, JSON.stringify(current));
  }
  return null;
}

export function ContextPopup() {
  const { data } = useStudentDashboard();
  const [popupContent, setPopupContent] = useState<PopupContent | null>(null);

  useEffect(() => {
    if (!data?.academicContext) return;
    const current: LastSeenContext = {
      sessionName: data.academicContext.sessionName,
      semester: data.academicContext.currentSemester,
      isExamPeriod: data.academicContext.isExamPeriod,
    };
    const next = detectContextUpdate(current);
    if (!next) return;
    const id = window.setTimeout(() => setPopupContent(next), 0);
    return () => window.clearTimeout(id);
  }, [data?.academicContext]);

  if (!popupContent) return null;

  const isExam = popupContent.type === "exam";

  return (
    <Modal isOpen={true} onClose={() => setPopupContent(null)} title="Academic Update" size="md">
      <div className="space-y-4">
        <div
          className={`border-2 border-[#070707] border-l-4 p-4 ${
            isExam ? "border-l-[#F02B42] bg-[#FFF1F2]" : "border-l-[#84CC3D] bg-[#F5F9EE]"
          }`}
        >
          <p className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-black/55 mb-1">
            {isExam ? "Exam Notice" : "Session Update"}
          </p>
          <h3 className="font-display font-bold text-2xl text-[#070707] tracking-[-0.03em]">
            {popupContent.title}
          </h3>
        </div>
        <p className="text-sm text-black/70 leading-relaxed">{popupContent.message}</p>
        <button
          type="button"
          onClick={() => setPopupContent(null)}
          className={`w-full justify-center py-3 text-xs font-bold ${TACTILE_DARK}`}
        >
          Got It
        </button>
      </div>
    </Modal>
  );
}
