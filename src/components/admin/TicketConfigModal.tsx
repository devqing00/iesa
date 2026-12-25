"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import { toast } from "sonner";
import { getApiUrl } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import RichTextEditor from "@/components/ui/RichTextEditor";
import { GearSpinner } from "@/components/ui/GearSpinner";
import {
  ADMIN_INPUT,
  ADMIN_LABEL,
  AdminModal,
} from "@/components/admin/AdminModal";
import {
  TACTILE_CRIMSON,
  TACTILE_GHOST,
  TACTILE_SNOW,
} from "@/components/student/StudentPrimitives";

const DEFAULT_CONFERENCE_HTML = `<p>Dear <strong>{{first_name}}</strong>,</p>

<p>Thank you for choosing to be part of this year’s experience and for securing the <strong>Paid Attendee ticket</strong>.</p>

<p>Your <strong>Personalized Conference Ticket</strong> is attached to this email. 🎟️</p>

<p>Kindly take a moment to confirm the details on your ticket and if there is an error on it, send a WhatsApp message to Alex <a href="https://wa.link/1bdrt1" target="_blank" rel="noopener noreferrer" style="color:#F02B42 !important;font-weight:700;text-decoration:underline;"><strong><u>here</u></strong></a>.</p>

<p>This ticket contains your registered identity and serves as your confirmation for the Paid attendee package.</p>

<p><strong>Important:</strong> This ticket is assigned specifically to you. Please do not share or transfer it without contacting the conference organizers.</p>

<p>Remember, as a paid attendee, you get more. Your decision to register as a paid attendee comes with additional benefits beyond the regular conference experience.</p>

<h2>📍 <strong>Conference Details</strong></h2>
<p>Date: <strong><em>SEPTEMBER 10TH, 2026</em></strong></p>
<p>Venue: <strong><em>KAAF AUDITORIUM, HUMAN NUTRITION &amp; DIETETICS</em></strong></p>
<p>Time: <strong><em>9AM</em></strong></p>

<p>Want Your Own <strong><em>‘I will be attending’</em></strong> Personalized Conference Flyer to let everyone know you're coming?, We can design one for you!</p>
<p>If you're interested, send a message to <strong>Samuel</strong> here:<br>
👉 <a href="https://wa.link/gu2156" target="_blank" rel="noopener noreferrer" style="color:#F02B42 !important;font-weight:700;text-decoration:underline;"><strong><u>https://wa.link/gu2156</u></strong></a></p>

<p>Join the conference group for more updates <a href="https://chat.whatsapp.com/G2p8sAbGUxWIas4caTZWdY?s=cl&amp;p=a&amp;ilr=1" target="_blank" rel="noopener noreferrer" style="color:#F02B42 !important;font-weight:700;text-decoration:underline;"><strong><u>here</u></strong></a>.</p>

<p>Once again, thank you for registering as a paid attendee.</p>

<p><strong>See you at the conference!</strong> 🔥</p>

<p><em>Warm regards,</em><br>
<strong>Conference Team</strong><br>
Forge the Future Conference<br>
IESA Process Day 2026</p>`;

interface DraggableBoxProps {
  id: string;
  label: string;
  x: number;
  y: number;
  w: number;
  h: number;
  imageBounds: { width: number; height: number };
  onChange: (id: string, newPos: { x: number; y: number; w: number; h: number }) => void;
  color?: string;
}

function DraggableBox({ id, label, x, y, w, h, imageBounds, onChange, color = "#14b8a6" }: DraggableBoxProps) {
  const [isDragging, setIsDragging] = useState(false);
  const [isResizing, setIsResizing] = useState(false);
  const [startPos, setStartPos] = useState({ clientX: 0, clientY: 0, initX: x, initY: y, initW: w, initH: h });

  const handleMouseDown = (e: React.MouseEvent, type: "drag" | "resize") => {
    e.stopPropagation();
    e.preventDefault();
    if (type === "drag") setIsDragging(true);
    else setIsResizing(true);
    setStartPos({ clientX: e.clientX, clientY: e.clientY, initX: x, initY: y, initW: w, initH: h });
  };

  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (!isDragging && !isResizing) return;
      if (!imageBounds.width || !imageBounds.height) return;

      const dx = ((e.clientX - startPos.clientX) / imageBounds.width) * 100;
      const dy = ((e.clientY - startPos.clientY) / imageBounds.height) * 100;

      if (isDragging) {
        onChange(id, {
          x: Math.max(0, Math.min(100 - w, startPos.initX + dx)),
          y: Math.max(0, Math.min(100 - h, startPos.initY + dy)),
          w,
          h,
        });
      } else if (isResizing) {
        onChange(id, {
          x,
          y,
          w: Math.max(5, Math.min(100 - x, startPos.initW + dx)),
          h: Math.max(5, Math.min(100 - y, startPos.initH + dy)),
        });
      }
    };
    const handleMouseUp = () => {
      setIsDragging(false);
      setIsResizing(false);
    };

    if (isDragging || isResizing) {
      window.addEventListener("mousemove", handleMouseMove);
      window.addEventListener("mouseup", handleMouseUp);
    }
    return () => {
      window.removeEventListener("mousemove", handleMouseMove);
      window.removeEventListener("mouseup", handleMouseUp);
    };
  }, [isDragging, isResizing, startPos, imageBounds, x, y, w, h, id, onChange]);

  return (
    <div
      onMouseDown={(e) => handleMouseDown(e, "drag")}
      style={{
        left: `${x}%`,
        top: `${y}%`,
        width: `${w}%`,
        height: `${h}%`,
        borderColor: color,
        backgroundColor: `${color}33`,
      }}
      className="absolute border-2 border-dashed flex flex-col items-center justify-center cursor-move touch-none z-10 hover:z-20 group"
    >
      <span style={{ backgroundColor: color }} className="text-white text-[10px] font-bold px-1.5 py-0.5 rounded shadow-sm whitespace-nowrap opacity-80 group-hover:opacity-100">
        {label}
      </span>
      <div
        onMouseDown={(e) => handleMouseDown(e, "resize")}
        style={{ backgroundColor: color }}
        className="absolute bottom-0 right-0 w-3 h-3 cursor-se-resize hover:scale-150 transition-transform"
      />
    </div>
  );
}

interface BoxBounds {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface TicketConfig {
  templateUrl?: string;
  qrCode?: BoxBounds;
  studentName?: BoxBounds;
  matricNumber?: BoxBounds;
  emailSubject?: string;
  emailContent?: string;
}

interface TicketConfigModalProps {
  paymentId: string;
  paymentTitle: string;
  paidCount: number;
  existingConfig?: TicketConfig | unknown;
  onClose: () => void;
  onConfigSaved: () => void;
}

export default function TicketConfigModal({ paymentId, paymentTitle, paidCount, existingConfig, onClose, onConfigSaved }: TicketConfigModalProps) {
  const initialConfig = (existingConfig && typeof existingConfig === "object" ? existingConfig : undefined) as TicketConfig | undefined;
  const { user, getAccessToken } = useAuth();
  const [step, setStep] = useState<1 | 2 | 3>(initialConfig?.templateUrl ? 2 : 1);
  const [templateUrl, setTemplateUrl] = useState(initialConfig?.templateUrl || "");
  const [uploading, setUploading] = useState(false);
  
  // Coordinate states
  const [qrCode, setQrCode] = useState<BoxBounds>(initialConfig?.qrCode || { x: 70, y: 70, w: 20, h: 20 });
  const [studentName, setStudentName] = useState<BoxBounds>(initialConfig?.studentName || { x: 10, y: 70, w: 50, h: 10 });
  const [matricNumber, setMatricNumber] = useState<BoxBounds>(initialConfig?.matricNumber || { x: 10, y: 85, w: 40, h: 5 });
  
  // Custom Message & Subject states
  const [emailSubject, setEmailSubject] = useState(
    initialConfig?.emailSubject || (
      paymentTitle.toLowerCase().includes("conference") 
        ? "Your IESA Process Day 2026 Paid Ticket is here 🎟️" 
        : `Your Ticket: ${paymentTitle}`
    )
  );

  const [emailContent, setEmailContent] = useState(
    initialConfig?.emailContent || (
      paymentTitle.toLowerCase().includes("conference")
        ? DEFAULT_CONFERENCE_HTML
        : `<p>Dear <strong>{{first_name}}</strong>,</p><p>Your personalized ticket for <strong>${paymentTitle}</strong> is attached to this email.</p><p>Please present the QR code on your ticket at the entrance for verification.</p>`
    )
  );

  const [testEmail, setTestEmail] = useState(user?.email || "adetayoalexander12@gmail.com");
  const [sendingTest, setSendingTest] = useState(false);

  const [imageBounds, setImageBounds] = useState({ width: 0, height: 0 });
  const imgRef = useRef<HTMLImageElement>(null);

  const [saving, setSaving] = useState(false);
  const [dispatching, setDispatching] = useState(false);

  const handleResize = useCallback(() => {
    if (imgRef.current) {
      setImageBounds({
        width: imgRef.current.clientWidth,
        height: imgRef.current.clientHeight,
      });
    }
  }, []);

  useEffect(() => {
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, [handleResize]);

  const handleImageLoad = () => {
    handleResize();
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 5 * 1024 * 1024) {
      toast.error("File size must be under 5MB");
      return;
    }

    setUploading(true);
    try {
      const token = await getAccessToken();
      const formData = new FormData();
      formData.append("file", file);

      const res = await fetch(getApiUrl(`/api/v1/payments/${paymentId}/ticket-template`), {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: formData,
      });

      if (!res.ok) {
        throw new Error("Failed to upload template");
      }

      const data = await res.json();
      setTemplateUrl(data.url);
      toast.success("Template uploaded successfully!");
      setStep(2);
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to upload template");
    } finally {
      setUploading(false);
    }
  };

  const handleBoxChange = (id: string, newPos: { x: number; y: number; w: number; h: number }) => {
    if (id === "qrCode") setQrCode(newPos);
    else if (id === "studentName") setStudentName(newPos);
    else if (id === "matricNumber") setMatricNumber(newPos);
  };

  const saveConfig = async () => {
    setSaving(true);
    try {
      const token = await getAccessToken();
      const payload = {
        templateUrl,
        qrCode,
        studentName,
        matricNumber,
        fontFamily: "Helvetica",
        emailSubject,
        emailContent,
      };

      const res = await fetch(getApiUrl(`/api/v1/payments/${paymentId}/ticket-config`), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(payload),
      });

      if (!res.ok) throw new Error("Failed to save configuration");
      
      toast.success("Ticket design & message saved!");
      onConfigSaved();
      setStep(3);
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to save design");
    } finally {
      setSaving(false);
    }
  };

  const sendTestEmail = async () => {
    if (!testEmail || !testEmail.includes("@")) {
      toast.error("Please enter a valid test email address");
      return;
    }
    setSendingTest(true);
    try {
      const token = await getAccessToken();
      const res = await fetch(getApiUrl(`/api/v1/payments/${paymentId}/send-tickets`), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          subject: emailSubject,
          content: emailContent,
          testEmail: testEmail.trim(),
        }),
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.detail || err.message || "Failed to send test email");
      }

      toast.success(`Test ticket email sent to ${testEmail}! Check your inbox.`);
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to send test email");
    } finally {
      setSendingTest(false);
    }
  };

  const dispatchTickets = async () => {
    if (!window.confirm(`Are you sure you want to dispatch tickets to all ${paidCount} paid students?`)) {
      return;
    }
    setDispatching(true);
    try {
      const token = await getAccessToken();
      const res = await fetch(getApiUrl(`/api/v1/payments/${paymentId}/send-tickets`), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          subject: emailSubject,
          content: emailContent,
        }),
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        const nestedMsg =
          err?.error && typeof err.error === "object" ? err.error.message : undefined;
        throw new Error(nestedMsg || err.detail || err.message || "Failed to dispatch tickets");
      }
      
      const data = await res.json();
      toast.success(`Started dispatching tickets to ${data.count} students!`);
      onClose();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to dispatch tickets");
    } finally {
      setDispatching(false);
    }
  };


  return (
    <AdminModal
      isOpen
      onClose={onClose}
      kicker="TICKET GENERATOR"
      title={paymentTitle || "Configure Ticket"}
      description="Upload a blank template, place QR and name fields, and send personalized PNG tickets to paid attendees."
      accentColor="#E0B434"
      size="full"
    >
      <div className="space-y-6">
        {/* Stepper */}
        <div className="grid grid-cols-3 border border-white/15 bg-[#0B0B0E]">
          {[1, 2, 3].map((s) => (
            <div
              key={s}
              className={`px-3 py-2.5 text-center font-mono text-[10px] font-bold uppercase tracking-[0.12em] border-r border-white/10 last:border-r-0 ${
                step === s
                  ? "bg-[#84CC3D] text-[#070707]"
                  : step > s
                    ? "bg-white/10 text-[#84CC3D]"
                    : "text-white/40"
              }`}
            >
              Step {s}: {s === 1 ? "Upload Design" : s === 2 ? "Map Details" : "Dispatch"}
            </div>
          ))}
        </div>

        {/* Step Content */}
        <div className="flex flex-col items-center">
          {step === 1 && (
            <div className="max-w-md w-full space-y-6 py-4">
              <div className="text-center space-y-2">
                <div className="w-16 h-16 mx-auto bg-[#8E74D1]/15 border border-[#8E74D1]/50 flex items-center justify-center mb-4">
                  <svg className="w-7 h-7 text-[#C4B5FD]" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12" />
                  </svg>
                </div>
                <h4 className="font-display font-medium text-2xl text-white">Upload Ticket Template</h4>
                <p className="text-sm text-white/60">
                  Upload your blank ticket design (JPEG/PNG). High-resolution portrait or landscape works best.
                </p>
              </div>

              <div className="relative border border-dashed border-white/25 bg-[#0B0B0E] p-10 text-center hover:border-[#84CC3D] hover:bg-white/[0.03] transition-colors">
                <input
                  type="file"
                  accept="image/png, image/jpeg, image/jpg"
                  onChange={handleFileUpload}
                  disabled={uploading}
                  className="absolute inset-0 w-full h-full opacity-0 cursor-pointer disabled:cursor-not-allowed"
                />
                <span className="font-mono text-xs font-bold uppercase tracking-[0.12em] text-white">
                  {uploading ? "Uploading..." : "Click or drag image here"}
                </span>
                <p className="font-mono text-[10px] text-white/45 mt-2">MAX 5MB · PNG OR JPEG</p>
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="w-full flex flex-col items-center">
              <div className="w-full max-w-4xl bg-[#0B0B0E] border border-white/15 p-4 mb-4 flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-3">
                  <span className="font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-white/50">Fields:</span>
                  <div className="flex flex-wrap gap-2">
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 font-mono text-[10px] font-bold bg-[#14b8a6]/15 text-[#5eead4] border border-[#14b8a6]/50">
                      <span className="w-2 h-2 bg-[#14b8a6]" /> QR Code
                    </span>
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 font-mono text-[10px] font-bold bg-[#8b5cf6]/15 text-[#c4b5fd] border border-[#8b5cf6]/50">
                      <span className="w-2 h-2 bg-[#8b5cf6]" /> Student Name
                    </span>
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 font-mono text-[10px] font-bold bg-[#f59e0b]/15 text-[#fcd34d] border border-[#f59e0b]/50">
                      <span className="w-2 h-2 bg-[#f59e0b]" /> Matric Number
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setStep(1)}
                  className="font-mono text-[10px] font-bold uppercase tracking-[0.1em] text-white/70 hover:text-white cursor-pointer"
                >
                  Change Image
                </button>
              </div>

              {/* Canvas Preview Area */}
              <div className="relative border border-white/20 overflow-hidden bg-black max-w-4xl w-full select-none">
                <img
                  ref={imgRef}
                  src={templateUrl}
                  alt="Ticket Template"
                  onLoad={handleImageLoad}
                  className="w-full h-auto block pointer-events-none"
                />

                {imageBounds.width > 0 && (
                  <>
                    <DraggableBox
                      id="qrCode"
                      label="QR Code"
                      x={qrCode.x}
                      y={qrCode.y}
                      w={qrCode.w}
                      h={qrCode.h}
                      color="#14b8a6"
                      imageBounds={imageBounds}
                      onChange={handleBoxChange}
                    />
                    <DraggableBox
                      id="studentName"
                      label="Student Name"
                      x={studentName.x}
                      y={studentName.y}
                      w={studentName.w}
                      h={studentName.h}
                      color="#8b5cf6"
                      imageBounds={imageBounds}
                      onChange={handleBoxChange}
                    />
                    <DraggableBox
                      id="matricNumber"
                      label="Matric Number"
                      x={matricNumber.x}
                      y={matricNumber.y}
                      w={matricNumber.w}
                      h={matricNumber.h}
                      color="#f59e0b"
                      imageBounds={imageBounds}
                      onChange={handleBoxChange}
                    />
                  </>
                )}
              </div>

              <div className="w-full max-w-4xl flex flex-wrap items-center justify-between gap-3 mt-6">
                <p className="font-mono text-[10.5px] text-white/50">
                  Drag boxes to position. Drag bottom-right handles to resize bounds.
                </p>
                <div className="flex items-center gap-[6px]">
                  <button
                    type="button"
                    onClick={() => setStep(1)}
                    className={`${TACTILE_GHOST} nd-tactile-join-left py-2.5 px-5 font-mono text-[10.5px] font-bold uppercase tracking-[0.12em] cursor-pointer`}
                  >
                    Back
                  </button>
                  <button
                    type="button"
                    onClick={saveConfig}
                    disabled={saving}
                    className={`${TACTILE_SNOW} nd-tactile-join-right py-2.5 px-6 font-mono text-[10.5px] font-bold uppercase tracking-[0.12em] disabled:opacity-50 inline-flex items-center gap-2 cursor-pointer`}
                  >
                    {saving ? (
                      <>
                        <GearSpinner size={13} tone="dark" label="Saving design" />
                        <span>Saving...</span>
                      </>
                    ) : (
                      <span>Save &amp; Continue →</span>
                    )}
                  </button>
                </div>
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="w-full max-w-4xl space-y-6 py-2">
              {/* Summary Header */}
              <div className="bg-[#0B0B0E] border border-white/15 border-l-4 border-l-[#E0B434] p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="w-2 h-2 bg-[#3EA898]" />
                    <p className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-white/55">
                      Personalized Ticket Dispatch
                    </p>
                  </div>
                  <p className="font-display font-medium text-2xl text-white mt-0.5 tabular-nums">
                    {paidCount} Paid Attendee{paidCount === 1 ? "" : "s"}
                  </p>
                </div>
                <div className="border border-white/15 bg-white/[0.04] px-3 py-1.5 font-mono text-[10px] font-bold uppercase tracking-[0.08em] text-white/75">
                  Personalized PNG ticket attached
                </div>
              </div>

              {/* Subject Line Input */}
              <div className="space-y-1.5 text-left">
                <div className="flex items-center justify-between">
                  <label className={ADMIN_LABEL}>Email Subject Line</label>
                  <span className="font-mono text-[10px] text-white/45">Supports placeholders</span>
                </div>
                <input
                  type="text"
                  value={emailSubject}
                  onChange={(e) => setEmailSubject(e.target.value)}
                  placeholder="e.g. Your IESA Process Day 2026 Paid Ticket is here"
                  className={ADMIN_INPUT}
                />
              </div>

              {/* Rich Text Editor with Placeholders */}
              <div className="space-y-1.5 text-left">
                <div className="flex items-center justify-between">
                  <label className={ADMIN_LABEL}>Email Body Message</label>
                  <span className="font-mono text-[10px] text-white/45">Click variable chip to insert</span>
                </div>
                <div className="border border-white/20 overflow-hidden bg-white text-[#070707]">
                  <RichTextEditor
                    value={emailContent}
                    onChange={(val) => setEmailContent(val)}
                    minHeight="min-h-[300px]"
                    availableVariables={[
                      { label: "First Name", value: "{{first_name}}", description: "Student's first name (e.g. Samuel)" },
                      { label: "Full Name", value: "{{student_name}}", description: "Full student name (e.g. Samuel Oluwafemi Toriola)" },
                      { label: "Matric No", value: "{{matric_number}}", description: "Matriculation number (e.g. 258451)" },
                    ]}
                  />
                </div>
              </div>

              {/* Test Email Section */}
              <div className="bg-[#0B0B0E] border border-white/15 p-4 text-left space-y-3">
                <div>
                  <h5 className="font-display font-medium text-sm text-white">Send a Test Email First</h5>
                  <p className="text-xs text-white/55 mt-0.5">
                    Check the formatting and attached PNG ticket in your inbox before sending to all paid attendees.
                  </p>
                </div>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="email"
                    value={testEmail}
                    onChange={(e) => setTestEmail(e.target.value)}
                    placeholder="your-email@example.com"
                    className={`${ADMIN_INPUT} flex-1`}
                  />
                  <button
                    type="button"
                    onClick={sendTestEmail}
                    disabled={sendingTest}
                    className={`${TACTILE_GHOST} px-5 py-2.5 font-mono text-[10.5px] font-bold uppercase tracking-[0.12em] disabled:opacity-50 inline-flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer`}
                  >
                    {sendingTest ? (
                      <>
                        <GearSpinner size={13} tone="light" label="Sending test" />
                        <span>Sending...</span>
                      </>
                    ) : (
                      <span>Send Test Email</span>
                    )}
                  </button>
                </div>
              </div>

              {/* Action Buttons */}
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-[6px] pt-2">
                <button
                  type="button"
                  onClick={() => setStep(2)}
                  className={`${TACTILE_GHOST} sm:nd-tactile-join-left py-3 px-5 font-mono text-[10.5px] font-bold uppercase tracking-[0.12em] cursor-pointer`}
                >
                  ← Back to Layout
                </button>
                <button
                  type="button"
                  onClick={dispatchTickets}
                  disabled={dispatching || paidCount === 0}
                  className={`${TACTILE_CRIMSON} sm:nd-tactile-join-right flex-1 py-3 px-6 font-mono text-[10.5px] font-bold uppercase tracking-[0.12em] disabled:opacity-50 inline-flex items-center justify-center gap-2 cursor-pointer`}
                >
                  {dispatching ? (
                    <>
                      <GearSpinner size={13} tone="light" label="Sending tickets" />
                      <span>Sending Tickets...</span>
                    </>
                  ) : (
                    <span>Send Tickets to All ({paidCount} Students)</span>
                  )}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </AdminModal>
  );
}
