"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { useAuth } from "@/context/AuthContext";
import { getApiUrl, getWsUrl } from "@/lib/api";
import { MentorshipContextStrip } from "./MentorshipContextStrip";
import { TACTILE_CRIMSON } from "./AlumniPrimitives";

interface ConversationSummary {
  otherUserId: string;
  otherName: string;
  lastMessage: string;
  lastAt?: string | null;
  unreadCount: number;
}

interface DirectMessage {
  id: string;
  senderId: string;
  recipientId: string;
  content: string;
  createdAt?: string | null;
}

const QUICK_REPLIES = [
  "Thanks for reaching out! Happy to chat.",
  "What time works best for a quick 15-min call?",
  "Feel free to drop your CV or LinkedIn link here.",
];

function renderWithLinks(text: string, isMine: boolean) {
  const parts = text.split(/(https?:\/\/[^\s]+)/g);
  return parts.map((part, idx) =>
    /^https?:\/\//.test(part) ? (
      <a
        key={idx}
        href={part}
        target="_blank"
        rel="noopener noreferrer"
        className={`underline break-all font-semibold ${
          isMine ? "text-[#3EA898] hover:text-white" : "text-[#0F766E] hover:text-[#070707]"
        }`}
      >
        {part}
      </a>
    ) : (
      <React.Fragment key={idx}>{part}</React.Fragment>
    ),
  );
}

function formatBubbleTime(iso?: string | null) {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

export function AlumniMessagesPanel({ initialPeerId }: { initialPeerId?: string | null }) {
  const { user, getAccessToken } = useAuth();
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [activePeerId, setActivePeerId] = useState<string | null>(initialPeerId || null);
  const [activePeerName, setActivePeerName] = useState<string>("Direct Chat");
  const [mobileShowThread, setMobileShowThread] = useState<boolean>(Boolean(initialPeerId));
  const [messages, setMessages] = useState<DirectMessage[]>([]);
  const [draft, setDraft] = useState("");
  const [loadingConvs, setLoadingConvs] = useState(true);
  const [loadingMsgs, setLoadingMsgs] = useState(false);
  const [sending, setSending] = useState(false);

  const activePeerIdRef = useRef<string | null>(activePeerId);
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    activePeerIdRef.current = activePeerId;
  }, [activePeerId]);

  const loadConversations = useCallback(async () => {
    if (!user?.id) return;
    try {
      const token = await getAccessToken();
      const res = await fetch(getApiUrl("/api/v1/messages/conversations"), {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) return;
      const data = await res.json();
      const list: ConversationSummary[] = Array.isArray(data)
        ? data.map((c: Record<string, unknown>) => ({
            otherUserId: String(c.otherUserId || c.userId || ""),
            otherName: String(c.otherUserName || c.otherName || c.name || "UI IPE Member"),
            lastMessage: String(c.lastMessage || ""),
            lastAt: c.lastAt ? String(c.lastAt) : null,
            unreadCount: Number(c.unreadCount || 0),
          }))
        : [];
      setConversations(list);

      const current = activePeerIdRef.current;
      if (initialPeerId && !current) {
        const match = list.find((item) => item.otherUserId === initialPeerId);
        if (match) setActivePeerName(match.otherName);
        setActivePeerId(initialPeerId);
        setMobileShowThread(true);
      } else if (!current && list.length > 0) {
        setActivePeerId(list[0].otherUserId);
        setActivePeerName(list[0].otherName);
      } else if (current) {
        const match = list.find((item) => item.otherUserId === current);
        if (match) setActivePeerName(match.otherName);
      }
    } finally {
      setLoadingConvs(false);
    }
  }, [user?.id, getAccessToken, initialPeerId]);

  const loadThread = useCallback(
    async (peerId: string) => {
      if (!peerId || !user?.id) return;
      setLoadingMsgs(true);
      try {
        const token = await getAccessToken();
        const headers: Record<string, string> = token ? { Authorization: `Bearer ${token}` } : {};
        const res = await fetch(getApiUrl(`/api/v1/messages/conversation/${peerId}`), {
          headers,
        });
        if (res.ok) {
          const data = await res.json();
          const raw = Array.isArray(data) ? data : Array.isArray(data?.messages) ? data.messages : [];
          setMessages(
            raw.map((m: Record<string, unknown>) => ({
              id: String(m.id || m._id || Math.random()),
              senderId: String(m.senderId || ""),
              recipientId: String(m.recipientId || ""),
              content: String(m.content || ""),
              createdAt: m.createdAt ? String(m.createdAt) : null,
            })),
          );
          if (data?.otherUser?.name) setActivePeerName(String(data.otherUser.name));
          fetch(getApiUrl(`/api/v1/messages/conversation/${peerId}/read`), {
            method: "POST",
            headers,
          })
            .then((r) => {
              if (r.ok) {
                setConversations((prev) =>
                  prev.map((c) => (c.otherUserId === peerId ? { ...c, unreadCount: 0 } : c)),
                );
              }
            })
            .catch(() => {});
        } else {
          toast.error("Could not load this conversation.");
        }
      } finally {
        setLoadingMsgs(false);
      }
    },
    [user?.id, getAccessToken],
  );

  useEffect(() => {
    loadConversations();
  }, [loadConversations]);

  useEffect(() => {
    if (activePeerId) loadThread(activePeerId);
  }, [activePeerId, loadThread]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length]);

  // Live WebSocket listener
  useEffect(() => {
    if (!user?.id) return;
    let ws: WebSocket | null = null;
    let cancelled = false;

    getAccessToken().then((token) => {
      if (cancelled || !token) return;
      try {
        ws = new WebSocket(getWsUrl(`/api/v1/messages/ws?token=${encodeURIComponent(token)}`));
        ws.onmessage = (evt) => {
          try {
            const msg = JSON.parse(evt.data);
            if (msg?.type === "new_message" && msg?.data) {
              const d = msg.data;
              const current = activePeerIdRef.current;
              if (current && (d.senderId === current || d.recipientId === current)) {
                setMessages((prev) => {
                  if (prev.some((p) => p.id === d.id)) return prev;
                  return [
                    ...prev,
                    {
                      id: String(d.id),
                      senderId: String(d.senderId),
                      recipientId: String(d.recipientId),
                      content: String(d.content || ""),
                      createdAt: d.createdAt,
                    },
                  ];
                });
              }
              loadConversations();
            }
          } catch {
            // ignore malformed event
          }
        };
      } catch {
        // WS optional fallback
      }
    });

    return () => {
      cancelled = true;
      if (ws) ws.close();
    };
  }, [user?.id, getAccessToken, loadConversations]);

  const sendText = async (text: string) => {
    if (!activePeerId || !text.trim()) return;
    setSending(true);
    try {
      const token = await getAccessToken();
      const res = await fetch(getApiUrl("/api/v1/messages/send"), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ recipientId: activePeerId, content: text.trim() }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json?.detail || "Could not send message");
      setDraft("");
      if (json?.messageRequest) {
        toast.success("Message request sent! They can reply once accepted.");
      } else {
        await loadThread(activePeerId);
        await loadConversations();
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Message failed");
    } finally {
      setSending(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void sendText(draft);
  };

  return (
    <div className="bg-white text-[#070707] border-2 border-[#070707] grid grid-cols-1 lg:grid-cols-12 min-h-[540px] max-h-[75vh] overflow-hidden">
      {/* Threads Sidebar */}
      <aside
        className={`lg:col-span-4 border-b lg:border-b-0 lg:border-r-2 border-[#070707] bg-[#FAFAFA] flex flex-col min-h-0 ${
          mobileShowThread && activePeerId ? "hidden lg:flex" : "flex"
        }`}
      >
        <div className="p-4 border-b-2 border-[#070707] bg-white flex items-center justify-between shrink-0">
          <span className="font-display font-bold text-base text-[#070707]">Conversations</span>
          <span className="px-2 py-0.5 bg-[#0B0B0B] text-white font-mono text-[10px] font-bold">
            {conversations.length}
          </span>
        </div>

        {loadingConvs ? (
          <div className="p-5 font-mono text-xs text-black/50">Loading conversations…</div>
        ) : conversations.length === 0 && !activePeerId ? (
          <div className="p-6 text-xs text-black/60 leading-relaxed">
            Accept a student mentorship request or message any graduate from the Directory to start a chat here.
          </div>
        ) : (
          <div className="divide-y divide-black/10 overflow-y-auto flex-1">
            {conversations.map((conv) => {
              const active = activePeerId === conv.otherUserId;
              return (
                <button
                  key={conv.otherUserId}
                  type="button"
                  onClick={() => {
                    setActivePeerId(conv.otherUserId);
                    setActivePeerName(conv.otherName);
                    setMobileShowThread(true);
                  }}
                  className={`w-full text-left p-4 transition-colors ${
                    active ? "bg-[#0B0B0B] text-white" : "hover:bg-black/5 text-[#070707]"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-sm truncate">{conv.otherName}</span>
                    {conv.unreadCount > 0 && (
                      <span className="px-1.5 py-0.5 bg-[#F02B42] text-white font-mono text-[9px] font-bold shrink-0">
                        {conv.unreadCount}
                      </span>
                    )}
                  </div>
                  {conv.lastMessage && (
                    <p className={`text-xs mt-1 truncate ${active ? "text-white/65" : "text-black/55"}`}>
                      {conv.lastMessage}
                    </p>
                  )}
                </button>
              );
            })}
          </div>
        )}
      </aside>

      {/* Active Chat Column */}
      <div
        className={`lg:col-span-8 flex flex-col min-h-0 bg-white ${
          !mobileShowThread || !activePeerId ? "hidden lg:flex" : "flex"
        }`}
      >
        {/* Thread header */}
        <div className="px-4 py-3 border-b border-black/15 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setMobileShowThread(false)}
              className="lg:hidden px-2 py-1 border border-black/20 font-mono text-[10px] font-bold uppercase shrink-0"
            >
              ← Back
            </button>
            <span className="font-display font-bold text-base text-[#070707] truncate">
              {activePeerName}
            </span>
          </div>
          <span className="font-mono text-[9px] uppercase tracking-wider text-black/45 shrink-0">
            Direct Chat
          </span>
        </div>

        {/* Live Mentorship Context & Meeting Link Strip */}
        {activePeerId && (
          <MentorshipContextStrip
            peerId={activePeerId}
            onUpdated={() => {
              void loadThread(activePeerId);
              void loadConversations();
            }}
          />
        )}

        {/* Messages Scroll Area */}
        <div className="flex-1 overflow-y-auto px-4 py-4 space-y-3 bg-[#F7F7F7] min-h-[260px]">
          {!activePeerId ? (
            <div className="h-full flex items-center justify-center text-xs font-mono text-black/45">
              Select a conversation to start messaging.
            </div>
          ) : loadingMsgs ? (
            <div className="h-full flex items-center justify-center font-mono text-xs text-black/45">
              Loading messages…
            </div>
          ) : messages.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center gap-3 py-8">
              <p className="font-mono text-xs text-black/50">No messages yet. Say hello below!</p>
              <div className="flex flex-wrap justify-center gap-1.5 max-w-md">
                {QUICK_REPLIES.map((qr) => (
                  <button
                    key={qr}
                    type="button"
                    onClick={() => setDraft(qr)}
                    className="px-2.5 py-1.5 bg-white border border-black/20 text-[11px] text-[#070707] hover:border-[#070707] transition-colors"
                  >
                    {qr}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((m) => {
              const isMine = m.senderId === user?.id;
              return (
                <div key={m.id} className={`flex ${isMine ? "justify-end" : "justify-start"}`}>
                  <div
                    className={`max-w-[82%] px-3.5 py-2.5 border border-[#070707] text-sm leading-relaxed break-words ${
                      isMine ? "bg-[#0B0B0B] text-white" : "bg-white text-[#070707]"
                    }`}
                  >
                    <p className="whitespace-pre-wrap">{renderWithLinks(m.content, isMine)}</p>
                    {m.createdAt && (
                      <span
                        className={`block font-mono text-[9px] mt-1 ${
                          isMine ? "text-white/45 text-right" : "text-black/40"
                        }`}
                      >
                        {formatBubbleTime(m.createdAt)}
                      </span>
                    )}
                  </div>
                </div>
              );
            })
          )}
          <div ref={bottomRef} />
        </div>

        {/* Composer */}
        <form onSubmit={handleSubmit} className="p-3 border-t-2 border-[#070707] bg-white space-y-2 shrink-0">
          {activePeerId && messages.length > 0 && messages.length <= 2 && (
            <div className="flex flex-wrap gap-1.5">
              {QUICK_REPLIES.map((qr) => (
                <button
                  key={qr}
                  type="button"
                  onClick={() => setDraft(qr)}
                  className="px-2 py-1 bg-[#FAFAFA] border border-black/15 text-[10px] text-black/65 hover:border-[#070707] hover:text-[#070707] transition-colors"
                >
                  {qr}
                </button>
              ))}
            </div>
          )}
          <div className="flex gap-2 items-end">
            <textarea
              rows={1}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  void sendText(draft);
                }
              }}
              disabled={!activePeerId || sending}
              placeholder="Write a message… (Enter to send)"
              className="flex-1 bg-[#FAFAFA] border border-black/25 px-3.5 py-2.5 text-sm text-[#070707] placeholder:text-black/40 focus:border-[#070707] focus:bg-white focus:outline-none resize-none max-h-28 disabled:opacity-50"
            />
            <button
              type="submit"
              disabled={!activePeerId || !draft.trim() || sending}
              className={`${TACTILE_CRIMSON} px-5 py-2.5 text-xs font-bold shrink-0 disabled:opacity-45 disabled:cursor-not-allowed`}
            >
              {sending ? "…" : "Send"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
