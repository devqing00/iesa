"use client";

import React, { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useAuth } from "@/context/AuthContext";
import { useDM } from "@/context/DMContext";
import { getApiUrl } from "@/lib/api";
import { buildMessagesHref } from "@/lib/messaging";
import { GearSpinner } from "@/components/ui/GearSpinner";
import { useScrollLock } from "@/hooks/useScrollLock";

interface MiniConversation {
  otherUserId: string;
  otherUserName: string;
  lastMessage: string;
  lastAt?: string | null;
  unreadCount: number;
  isOnline?: boolean;
}

interface MiniMessage {
  id: string;
  senderId: string;
  recipientId: string;
  content: string;
  createdAt?: string | null;
  isRead?: boolean;
}

const emptySubscribe = () => () => {};

function formatMiniTime(iso?: string | null): string {
  if (!iso) return "";
  const diff = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return "now";
  if (mins < 60) return `${mins}m`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h`;
  return `${Math.floor(hrs / 24)}d`;
}

function formatMsgClock(iso?: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

const OPEN_CHAT_DOCK_EVENT = "iesa:open-chat-dock";

export interface OpenChatDockPayload {
  userId: string;
  userName?: string;
  prefillMessage?: string;
  context?: string;
}

export function openChatDock(payload: OpenChatDockPayload) {
  if (typeof window === "undefined" || !payload.userId) return;
  window.dispatchEvent(new CustomEvent<OpenChatDockPayload>(OPEN_CHAT_DOCK_EVENT, { detail: payload }));
}

export default function FloatingMessagesWidget({
  mode = "student",
}: {
  mode?: "student" | "alumni";
} = {}) {
  const pathname = usePathname();
  const { user, getAccessToken } = useAuth();
  const { totalUnread, isConnected, subscribe, markConversationRead, syncTotalUnread } = useDM();

  const isAlumniMode = mode === "alumni";
  const threadHref = (peerId: string) =>
    isAlumniMode
      ? `/alumni/mentorship?tab=messages&peer=${encodeURIComponent(peerId)}`
      : `/dashboard/messages?dmUserId=${encodeURIComponent(peerId)}`;
  const openAllHref = isAlumniMode
    ? "/alumni/mentorship?tab=messages"
    : buildMessagesHref({ context: "floating_widget" });

  const mounted = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );
  const [open, setOpen] = useState(false);
  const [showTop, setShowTop] = useState(false);
  const [loading, setLoading] = useState(false);
  const [conversations, setConversations] = useState<MiniConversation[]>([]);

  // Active inline thread state
  const [activeConv, setActiveConv] = useState<MiniConversation | null>(null);
  const [messages, setMessages] = useState<MiniMessage[]>([]);
  const [loadingMsgs, setLoadingMsgs] = useState(false);
  const [draft, setDraft] = useState("");
  const [messageContext, setMessageContext] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [threadNotice, setThreadNotice] = useState<string | null>(null);
  const [sendError, setSendError] = useState<string | null>(null);

  const panelRef = useRef<HTMLDivElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const activeConvRef = useRef<MiniConversation | null>(null);
  const openRef = useRef(false);

  useEffect(() => {
    activeConvRef.current = activeConv;
  }, [activeConv]);

  useEffect(() => {
    openRef.current = open;
  }, [open]);

  // Track scroll position to seamlessly animate the Go-To-Top button inside the shared dock
  useEffect(() => {
    let rafPending = false;
    const update = () => {
      rafPending = false;
      setShowTop(window.scrollY > 240);
    };
    const onScroll = () => {
      if (rafPending) return;
      rafPending = true;
      requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const loadPreview = useCallback(async () => {
    if (!user?.id) return;
    setLoading(true);
    try {
      const token = await getAccessToken();
      const res = await fetch(getApiUrl("/api/v1/messages/conversations"), {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) return;
      const data = await res.json();
      if (Array.isArray(data)) {
        const unreadSum = data.reduce(
          (sum: number, c: Record<string, unknown>) => sum + Number(c.unreadCount || 0),
          0
        );
        syncTotalUnread(unreadSum);
        setConversations(
          data.slice(0, 6).map((c: Record<string, unknown>) => ({
            otherUserId: String(c.otherUserId || ""),
            otherUserName: String(c.otherUserName || "Member"),
            lastMessage: String(c.lastMessage || "No message preview"),
            lastAt: c.lastAt ? String(c.lastAt) : null,
            unreadCount: Number(c.unreadCount || 0),
            isOnline: Boolean(c.isOnline),
          }))
        );
      }
    } catch {
      // non-critical preview widget
    } finally {
      setLoading(false);
    }
  }, [user?.id, getAccessToken, syncTotalUnread]);

  const markPeerRead = useCallback(
    async (peerId: string, unreadCount: number) => {
      try {
        const token = await getAccessToken();
        const res = await fetch(
          getApiUrl(`/api/v1/messages/conversation/${encodeURIComponent(peerId)}/read`),
          {
            method: "POST",
            headers: token ? { Authorization: `Bearer ${token}` } : {},
          }
        );
        if (res.ok) {
          if (unreadCount > 0) markConversationRead(peerId, unreadCount);
          setConversations((prev) =>
            prev.map((c) => (c.otherUserId === peerId ? { ...c, unreadCount: 0 } : c))
          );
        }
      } catch {
        // non-fatal
      }
    },
    [getAccessToken, markConversationRead]
  );

  const loadThread = useCallback(
    async (conv: MiniConversation) => {
      if (!user?.id) return;
      setLoadingMsgs(true);
      setSendError(null);
      setThreadNotice(null);
      try {
        const token = await getAccessToken();
        const res = await fetch(
          getApiUrl(`/api/v1/messages/conversation/${encodeURIComponent(conv.otherUserId)}`),
          {
            headers: token ? { Authorization: `Bearer ${token}` } : {},
          }
        );
        if (!res.ok) {
          setSendError("Could not load this conversation.");
          return;
        }
        const data = await res.json();
        const rawList = Array.isArray(data?.messages) ? data.messages : [];
        const normalized: MiniMessage[] = rawList
          .slice(-40)
          .map((m: Record<string, unknown>) => ({
            id: String(m.id || m._id || `${m.senderId}-${m.createdAt}`),
            senderId: String(m.senderId || ""),
            recipientId: String(m.recipientId || ""),
            content: String(m.content || ""),
            createdAt: m.createdAt ? String(m.createdAt) : null,
            isRead: Boolean(m.isRead),
          }));
        setMessages(normalized);
        if (conv.unreadCount > 0) {
          void markPeerRead(conv.otherUserId, conv.unreadCount);
        }
      } catch {
        setSendError("Could not load this conversation.");
      } finally {
        setLoadingMsgs(false);
      }
    },
    [user?.id, getAccessToken, markPeerRead]
  );

  const openConversation = useCallback(
    (conv: MiniConversation, initialDraft = "", context: string | null = null) => {
      setActiveConv(conv);
      setMessages([]);
      setDraft(initialDraft);
      setMessageContext(context);
      setSendError(null);
      setThreadNotice(null);
      void loadThread(conv);
      requestAnimationFrame(() => inputRef.current?.focus());
    },
    [loadThread]
  );

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeConv || !user?.id) return;
    const text = draft.trim();
    if (!text || sending) return;

    setSending(true);
    setSendError(null);
    setThreadNotice(null);

    try {
      const token = await getAccessToken();
      const res = await fetch(getApiUrl("/api/v1/messages/send"), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          recipientId: activeConv.otherUserId,
          content: text,
          ...(messageContext ? { context: messageContext } : {}),
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        const detail =
          typeof data?.detail === "string" ? data.detail : "Failed to send reply.";
        setSendError(detail);
        return;
      }

      const returned = data?.data || data;
      const newMsg: MiniMessage = {
        id: String(returned?.id || returned?._id || `local-${Date.now()}`),
        senderId: user.id,
        recipientId: activeConv.otherUserId,
        content: text,
        createdAt: returned?.createdAt ? String(returned.createdAt) : new Date().toISOString(),
        isRead: false,
      };

      setMessages((prev) =>
        prev.some((m) => m.id === newMsg.id) ? prev : [...prev, newMsg]
      );
      setDraft("");
      setMessageContext(null);
      setConversations((prev) => {
        const updated = prev.map((c) =>
          c.otherUserId === activeConv.otherUserId
            ? { ...c, lastMessage: text, lastAt: newMsg.createdAt }
            : c
        );
        return updated;
      });
      if (data?.messageRequest) {
        setThreadNotice("Sent as a message request.");
      }
      requestAnimationFrame(() => inputRef.current?.focus());
    } catch {
      setSendError("Network error. Try again.");
    } finally {
      setSending(false);
    }
  };

  // Load preview when opened
  useEffect(() => {
    if (open) {
      void loadPreview();
    }
  }, [open, loadPreview]);

  // Listen for programmatic requests to open a specific DM directly in the dock
  useEffect(() => {
    const onOpenDock = (event: Event) => {
      const detail = (event as CustomEvent<OpenChatDockPayload>).detail;
      if (!detail?.userId) return;
      setOpen(true);
      openConversation(
        {
          otherUserId: detail.userId,
          otherUserName: detail.userName || "Member",
          lastMessage: "",
          unreadCount: 0,
        },
        detail.prefillMessage || "",
        detail.context || null
      );
    };
    window.addEventListener(OPEN_CHAT_DOCK_EVENT, onOpenDock);
    return () => window.removeEventListener(OPEN_CHAT_DOCK_EVENT, onOpenDock);
  }, [openConversation]);

  // Subscribe to shared DMContext WebSocket for live incoming replies in the open dock
  useEffect(() => {
    if (!user?.id) return;
    return subscribe((event) => {
      if (event.type !== "new_message" || !event.data) return;
      const msg = event.data as Record<string, unknown>;
      const senderId = String(msg.senderId || "");
      const recipientId = String(msg.recipientId || "");
      const content = String(msg.content || "");
      const id = String(msg.id || msg._id || `ws-${Date.now()}`);
      const createdAt = msg.createdAt ? String(msg.createdAt) : new Date().toISOString();

      const current = activeConvRef.current;
      if (
        openRef.current &&
        current &&
        (senderId === current.otherUserId || recipientId === current.otherUserId)
      ) {
        setMessages((prev) =>
          prev.some((m) => m.id === id)
            ? prev
            : [...prev, { id, senderId, recipientId, content, createdAt, isRead: false }]
        );
        if (senderId === current.otherUserId) {
          void markPeerRead(current.otherUserId, 1);
        }
      }

      if (openRef.current) {
        void loadPreview();
      }
    });
  }, [subscribe, user?.id, markPeerRead, loadPreview]);

  // Scroll to bottom when messages change inside an open thread
  useEffect(() => {
    if (open && activeConv && messages.length > 0) {
      bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
    }
  }, [open, activeConv, messages.length]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (panelRef.current && !panelRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (activeConvRef.current) {
          setActiveConv(null);
        } else {
          setOpen(false);
        }
      }
    };
    document.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const hideChat = isAlumniMode
    ? pathname === "/alumni/mentorship"
    : pathname === "/dashboard/messages";

  useScrollLock(Boolean(mounted && user && open && !hideChat));

  if (!mounted || !user) return null;

  return createPortal(
    <div
      ref={panelRef}
      data-floating-dock="true"
      className="fixed bottom-0 right-0 z-[56] flex flex-col items-end"
    >
      {/* Expandable Compact Messages Popup (List or Inline Thread) */}
      {open && !hideChat && (
        <div className="mb-2 mr-2 w-[calc(100vw-1.5rem)] max-w-[360px]" data-lenis-prevent>
          <section
            aria-label={activeConv ? `Chat with ${activeConv.otherUserName}` : "Recent messages preview"}
            className="border-2 border-[#070707] nd-modal-in bg-white text-[#070707] overflow-hidden flex flex-col overscroll-contain"
          >
            {/* Header */}
            <div className="bg-[#0B0B0B] text-white px-3.5 py-2.5 flex items-center justify-between gap-2 border-b border-white/10">
              {activeConv ? (
                <>
                  <div className="flex items-center gap-2 min-w-0">
                    <button
                      type="button"
                      onClick={() => {
                        setActiveConv(null);
                        setSendError(null);
                        setThreadNotice(null);
                        void loadPreview();
                      }}
                      aria-label="Back to conversations"
                      className="inline-flex h-6 w-6 shrink-0 items-center justify-center border border-white/15 text-white/75 hover:border-white hover:text-white transition-colors"
                    >
                      <svg aria-hidden="true" className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2}>
                        <path strokeLinecap="square" d="M15 19l-7-7 7-7" />
                      </svg>
                    </button>
                    <span
                      className={`h-2 w-2 shrink-0 ${activeConv.isOnline ? "bg-[#3EA898]" : "bg-white/30"}`}
                      aria-hidden="true"
                    />
                    <h3 className="font-display !font-medium text-sm text-white truncate">
                      {activeConv.otherUserName}
                    </h3>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <Link
                      href={threadHref(activeConv.otherUserId)}
                      onClick={() => setOpen(false)}
                      title="Open full conversation"
                      aria-label="Open full conversation"
                      className="inline-flex h-6 w-6 items-center justify-center border border-white/15 text-white/75 hover:border-[#F02B42] hover:bg-[#F02B42] hover:text-white transition-colors"
                    >
                      <svg aria-hidden="true" className="h-3 w-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2}>
                        <path strokeLinecap="square" d="M7 17L17 7M9 7h8v8" />
                      </svg>
                    </Link>
                    <button
                      type="button"
                      onClick={() => setOpen(false)}
                      aria-label="Close messages"
                      className="inline-flex h-6 w-6 items-center justify-center border border-white/15 text-white/60 hover:border-white hover:text-white transition-colors"
                    >
                      ×
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className={`h-2 w-2 shrink-0 ${isConnected ? "bg-[#3EA898]" : "bg-white/30"}`}
                      aria-hidden="true"
                    />
                    <h3 className="font-display !font-medium text-sm text-white truncate">
                      Messages
                    </h3>
                    {totalUnread > 0 && (
                      <span className="px-1.5 py-0.5 bg-[#F02B42] text-white font-mono text-[9px] font-bold leading-none">
                        {totalUnread > 9 ? "9+" : totalUnread}
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => setOpen(false)}
                    aria-label="Close messages preview"
                    className="inline-flex h-6 w-6 items-center justify-center border border-white/15 text-white/60 hover:border-white hover:text-white transition-colors"
                  >
                    ×
                  </button>
                </>
              )}
            </div>

            {/* Body: Inline Thread View vs Conversation List */}
            {activeConv ? (
              <>
                <div
                  data-lenis-prevent
                  className="h-[260px] overflow-y-auto overscroll-contain px-3.5 py-3 space-y-2.5 bg-[#FAFAFA]"
                >
                  {loadingMsgs ? (
                    <div className="h-full flex items-center justify-center">
                      <GearSpinner size={18} className="text-[#070707]" label="Loading thread" />
                    </div>
                  ) : messages.length === 0 ? (
                    <div className="h-full flex items-center justify-center text-center text-xs text-black/50 px-4">
                      No messages yet. Say hello below.
                    </div>
                  ) : (
                    messages.map((msg) => {
                      const isMine = msg.senderId === user.id;
                      return (
                        <div
                          key={msg.id}
                          className={`flex flex-col ${isMine ? "items-end" : "items-start"}`}
                        >
                          <div
                            className={`max-w-[85%] px-3 py-2 text-xs leading-relaxed break-words ${
                              isMine
                                ? "bg-[#0B0B0B] text-white"
                                : "bg-white text-[#070707] border border-black/15"
                            }`}
                          >
                            {msg.content}
                          </div>
                          {msg.createdAt && (
                            <span className="mt-0.5 font-mono text-[9px] text-black/40">
                              {formatMsgClock(msg.createdAt)}
                            </span>
                          )}
                        </div>
                      );
                    })
                  )}
                  <div ref={bottomRef} />
                </div>

                {(sendError || threadNotice) && (
                  <div
                    className={`px-3.5 py-1.5 text-[10px] font-mono border-t ${
                      sendError
                        ? "bg-[#FFF1F2] text-[#B91C1C] border-[#F02B42]/20"
                        : "bg-[#ECF6F4] text-[#0F766E] border-[#3EA898]/25"
                    }`}
                  >
                    {sendError || threadNotice}
                  </div>
                )}

                <form
                  onSubmit={handleSend}
                  className="border-t border-black/10 bg-white p-2.5 flex items-center gap-2"
                >
                  <input
                    ref={inputRef}
                    type="text"
                    value={draft}
                    onChange={(e) => {
                      setDraft(e.target.value);
                      if (sendError) setSendError(null);
                    }}
                    placeholder="Write a reply…"
                    aria-label="Reply message"
                    className="min-w-0 flex-1 border border-black/20 bg-[#FAFAFA] px-2.5 py-2 text-xs text-[#070707] placeholder:text-black/40 focus:border-[#070707] focus:bg-white focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={!draft.trim() || sending}
                    data-cursor="button"
                    className="shrink-0 bg-[#0B0B0B] px-3.5 py-2 text-xs font-bold text-white transition-colors hover:bg-[#F02B42] disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-[#0B0B0B]"
                  >
                    {sending ? "…" : "Send"}
                  </button>
                </form>

                <div className="border-t border-black/10 bg-[#FAFAFA] px-3.5 py-2 flex items-center justify-between text-[10px] font-mono">
                  <button
                    type="button"
                    onClick={() => {
                      setActiveConv(null);
                      void loadPreview();
                    }}
                    className="text-black/55 hover:text-[#070707] transition-colors"
                  >
                    ← All chats
                  </button>
                  <Link
                    href={threadHref(activeConv.otherUserId)}
                    onClick={() => setOpen(false)}
                    className="text-[#070707] font-bold hover:text-[#F02B42] transition-colors"
                  >
                    Open main page →
                  </Link>
                </div>
              </>
            ) : (
              <>
                <div
                  data-lenis-prevent
                  className="max-h-[280px] overflow-y-auto overscroll-contain divide-y divide-black/[0.08]"
                >
                  {loading && conversations.length === 0 ? (
                    <div className="py-8 flex items-center justify-center">
                      <GearSpinner size={18} className="text-[#070707]" label="Loading messages" />
                    </div>
                  ) : conversations.length === 0 ? (
                    <div className="px-4 py-8 text-center text-xs text-black/55">
                      No conversations yet. Start a thread with a classmate or alumni mentor.
                    </div>
                  ) : (
                    conversations.map((conv) => (
                      <button
                        key={conv.otherUserId}
                        type="button"
                        onClick={() => openConversation(conv)}
                        className={`w-full text-left flex items-start gap-3 px-4 py-3 transition-colors ${
                          conv.unreadCount > 0 ? "bg-[#ECF6F4]/60 hover:bg-[#ECF6F4]" : "hover:bg-[#FAFAFA]"
                        }`}
                      >
                        <div className="relative h-8 w-8 shrink-0 bg-[#0B0B0B] text-white flex items-center justify-center font-mono text-[10px] font-bold">
                          {conv.otherUserName.slice(0, 2).toUpperCase()}
                          {conv.isOnline && (
                            <span className="nd-keep-circle absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full bg-[#3EA898] border border-white" />
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <p className="text-xs font-bold text-[#070707] truncate">
                              {conv.otherUserName}
                            </p>
                            <span className="font-mono text-[9px] text-black/45 shrink-0">
                              {formatMiniTime(conv.lastAt)}
                            </span>
                          </div>
                          <div className="flex items-center justify-between gap-2 mt-0.5">
                            <p className="text-[11px] text-black/60 truncate">{conv.lastMessage}</p>
                            {conv.unreadCount > 0 && (
                              <span className="px-1.5 py-0.5 bg-[#F02B42] text-white font-mono text-[9px] font-bold leading-none shrink-0">
                                {conv.unreadCount > 9 ? "9+" : conv.unreadCount}
                              </span>
                            )}
                          </div>
                        </div>
                      </button>
                    ))
                  )}
                </div>

                <div className="border-t border-black/10 bg-[#FAFAFA] px-4 py-3">
                  <Link
                    href={openAllHref}
                    onClick={() => setOpen(false)}
                    data-cursor="button"
                    className="inline-flex w-full items-center justify-between bg-[#0B0B0B] text-white hover:bg-[#F02B42] transition-colors px-4 py-2.5 text-xs font-bold"
                  >
                    <span>Open Messages Page</span>
                    <span aria-hidden="true">→</span>
                  </Link>
                </div>
              </>
            )}
          </section>
        </div>
      )}

      {/* Single Unified Shadowless Corner Dock: Chat + seamlessly animated Go-To-Top */}
      <div className="flex items-stretch bg-[#141414] border-t border-l border-white/15 overflow-visible">
        {!hideChat && (
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            data-cursor="button"
            aria-label={`Messages${totalUnread > 0 ? ` (${totalUnread} unread)` : ""}`}
            aria-expanded={open}
            className={`relative flex h-10 w-10 items-center justify-center text-white transition-colors ${
              open ? "bg-[#F02B42]" : "hover:bg-[#F02B42]"
            }`}
          >
            {open ? (
              <svg aria-hidden="true" className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="square" d="M6 18L18 6M6 6l12 12" />
              </svg>
            ) : (
              <svg aria-hidden="true" className="h-4 w-4" viewBox="0 0 24 24" fill="currentColor">
                <path d="M4.913 2.658c2.075-.27 4.19-.408 6.337-.408 2.147 0 4.262.139 6.337.408 1.922.25 3.291 1.861 3.405 3.727a4.403 4.403 0 00-1.032-.211 50.89 50.89 0 00-8.42 0c-2.358.196-4.04 2.19-4.04 4.434v4.286a4.47 4.47 0 002.433 3.984L7.28 21.53A.75.75 0 016 21v-4.03a48.527 48.527 0 01-1.087-.128C2.905 16.58 1.5 14.833 1.5 12.862V6.638c0-1.97 1.405-3.718 3.413-3.979z" />
                <path d="M15.75 7.5c-1.376 0-2.739.057-4.086.169C10.124 7.797 9 9.103 9 10.609v4.285c0 1.507 1.128 2.814 2.67 2.94 1.243.102 2.5.157 3.768.165l2.782 2.781a.75.75 0 001.28-.53v-2.39l.33-.026c1.542-.125 2.67-1.433 2.67-2.94v-4.286c0-1.505-1.125-2.811-2.664-2.94A49.392 49.392 0 0015.75 7.5z" />
              </svg>
            )}

            {totalUnread > 0 && (
              <span
                aria-hidden="true"
                className="pointer-events-none absolute -top-2 -right-2 z-10 inline-flex min-w-[16px] h-[16px] items-center justify-center bg-[#F02B42] px-1 text-[9px] font-mono font-bold leading-none text-white"
              >
                {totalUnread > 99 ? "99+" : totalUnread > 9 ? "9+" : totalUnread}
              </span>
            )}
          </button>
        )}

        {/* Seamlessly animated Go-To-Top button inside the exact same card */}
        <div
          className={`flex overflow-hidden transition-[width,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
            showTop ? "w-10 opacity-100" : "w-0 opacity-0 pointer-events-none"
          } ${!hideChat && showTop ? "border-l border-white/15" : ""}`}
        >
          <button
            type="button"
            aria-label="Scroll back to top"
            tabIndex={showTop ? 0 : -1}
            data-cursor="button"
            onClick={() => window.dispatchEvent(new CustomEvent("iesa:scroll-top"))}
            className="flex h-10 w-10 shrink-0 items-center justify-center text-white hover:bg-[#F02B42] transition-colors"
          >
            <svg
              width="13"
              height="13"
              viewBox="0 0 12 12"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
            >
              <path d="M6 10V2M6 2L2 6M6 2l4 4" />
            </svg>
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
