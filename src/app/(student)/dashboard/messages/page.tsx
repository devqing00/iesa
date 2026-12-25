"use client";

import { useEffect, useState, useCallback, useRef } from "react";
import PublicProfileModal from "@/components/profile/PublicProfileModal";
import { useRouter, useSearchParams } from "next/navigation";
import { useAuth } from "@/context/AuthContext";
import { MentorshipContextStrip } from "@/components/alumni/MentorshipContextStrip";
import {
  ALUMNI_CHAT_STARTERS,
  PEER_CHAT_STARTERS,
  getAudioContextCtor,
  getSpeechRecognitionCtor,
  type SpeechRecognitionLike,
} from "@/components/messages/MessageUtils";
import { getApiUrl } from "@/lib/api";
import { useDM } from "@/context/DMContext";
import { toast } from "sonner";
import { ConfirmModal } from "@/components/ui/Modal";

/* ─── Types ─────────────────────────────────────────────────────── */

interface Conversation {
  conversationKey: string;
  otherUserId: string;
  otherUserName: string;
  otherUserEmail: string;
  isOnline?: boolean;
  lastSeenAt?: string | null;
  lastMessage: string;
  lastSenderId: string;
  lastAt: string;
  unreadCount: number;
  isBlocked?: boolean;
  mutedUntil?: string | null;
  otherUserLevel?: string | null;
  isAlumni?: boolean;
}

interface ReplyTo {
  id: string;
  content: string;
  senderName: string;
  senderId: string;
  hasAttachment?: boolean;
}

interface Attachment {
  url: string;
  name: string;
  size: number;
  type: string;
  resourceType: string;
}

interface Reaction {
  userId: string;
  emoji: string;
  createdAt: string;
}

interface Message {
  id: string;
  senderId: string;
  recipientId: string;
  content: string;
  isRead: boolean;
  createdAt: string;
  deliveredAt?: string | null;
  readAt?: string | null;
  deletedAt?: string | null;
  replyTo?: ReplyTo | null;
  attachments?: Attachment[];
  reactions?: Reaction[];
  isPinned?: boolean;
  transcription?: string | null;
}

interface SearchUser {
  id: string;
  name: string;
  email: string;
  level?: string;
  connectionStatus?: "connected" | "pending" | "none";
}

interface MessageRequest {
  requestId: string;
  user: { id: string; name: string; email: string; level?: string };
  message: string;
  createdAt: string;
}

interface ConnectionRequest {
  requestId: string;
  user: { id: string; name: string; email: string; level?: string };
  createdAt: string;
}

interface ConnectedUser {
  connectionId: string;
  user: { id: string; name: string; email: string; level?: string };
  connectedAt: string;
}

interface SearchResult {
  id: string;
  conversationKey: string;
  senderId: string;
  recipientId: string;
  content: string;
  createdAt: string;
  otherUserId: string;
  otherUserName: string;
}

/* ─── Helpers ───────────────────────────────────────────────────── */

function timeAgo(dateStr: string): string {
  const diff = Date.now() - new Date(dateStr).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return "Just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(dateStr).toLocaleDateString("en-NG", {
    month: "short",
    day: "numeric",
  });
}

function formatLastSeenLabel(lastSeenAt?: string | null): string | null {
  if (!lastSeenAt) return null;
  return `Last seen ${timeAgo(lastSeenAt)}`;
}

function formatTime(dateStr: string): string {
  return new Date(dateStr).toLocaleTimeString("en-NG", {
    hour: "2-digit",
    minute: "2-digit",
  });
}

function formatDate(dateStr: string): string {
  const d = new Date(dateStr);
  const today = new Date();
  const yesterday = new Date(today);
  yesterday.setDate(yesterday.getDate() - 1);

  if (d.toDateString() === today.toDateString()) return "Today";
  if (d.toDateString() === yesterday.toDateString()) return "Yesterday";
  return d.toLocaleDateString("en-NG", {
    weekday: "short",
    month: "short",
    day: "numeric",
  });
}

function formatDateTimeShort(dateStr: string): string {
  const d = new Date(dateStr);
  return d.toLocaleString("en-NG", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function initials(name: string): string {
  return name
    .split(" ")
    .map((n) => n[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
}

const VN_PLAY_EVENT = "iesa:vn-play";

function getAttachmentPreviewLabel(attachments?: Attachment[]): string {
  if (!attachments || attachments.length === 0) return "Sent an attachment";
  if (attachments.length > 1) return `Sent ${attachments.length} attachments`;

  const attachment = attachments[0];
  const type = (attachment.type || "").toLowerCase();
  const resourceType = (attachment.resourceType || "").toLowerCase();

  if (type.startsWith("audio/")) return "Sent a voice note";
  if (resourceType === "image" || type.startsWith("image/")) return "Sent a photo";
  if (resourceType === "video" || type.startsWith("video/")) return "Sent a video";
  return "Sent a file";
}

function AudioWaveformPlayer({ attachment }: { attachment: Attachment }) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const playerIdRef = useRef(`vn-${Math.random().toString(36).slice(2, 11)}`);
  const [duration, setDuration] = useState(0);
  const [currentTime, setCurrentTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [samples, setSamples] = useState<number[]>([]);

  const formatSeconds = (secs: number) => {
    const safe = Math.max(0, Math.floor(secs));
    const m = Math.floor(safe / 60);
    const s = safe % 60;
    return `${m}:${String(s).padStart(2, "0")}`;
  };

  useEffect(() => {
    let active = true;
    const run = async () => {
      try {
        const res = await fetch(attachment.url);
        if (!res.ok) throw new Error("Failed to fetch audio");
        const arrayBuffer = await res.arrayBuffer();
        const AudioCtx = window.AudioContext || (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return;
        const ctx = new AudioCtx();
        const decoded = await ctx.decodeAudioData(arrayBuffer.slice(0));
        const data = decoded.getChannelData(0);
        const bars = 40;
        const blockSize = Math.max(1, Math.floor(data.length / bars));
        const next: number[] = [];
        for (let i = 0; i < bars; i += 1) {
          let sum = 0;
          const start = i * blockSize;
          const end = Math.min(start + blockSize, data.length);
          for (let j = start; j < end; j += 1) sum += Math.abs(data[j]);
          const avg = sum / Math.max(1, end - start);
          next.push(Math.max(10, Math.min(100, avg * 220)));
        }
        if (active) setSamples(next);
        void ctx.close();
      } catch {
        if (active) setSamples(Array.from({ length: 40 }, (_, i) => 25 + ((i * 13) % 60)));
      }
    };
    void run();
    return () => {
      active = false;
    };
  }, [attachment.url]);

  useEffect(() => {
    const handleOtherPlayerStart = (event: Event) => {
      const detail = (event as CustomEvent<{ playerId?: string }>).detail;
      if (!detail || detail.playerId === playerIdRef.current) return;
      const audio = audioRef.current;
      if (audio && !audio.paused) {
        audio.pause();
      }
    };

    window.addEventListener(VN_PLAY_EVENT, handleOtherPlayerStart as EventListener);
    return () => {
      window.removeEventListener(VN_PLAY_EVENT, handleOtherPlayerStart as EventListener);
    };
  }, []);

  const progress = duration > 0 ? Math.min(1, currentTime / duration) : 0;
  const playedBars = Math.floor(progress * Math.max(1, samples.length));

  return (
    <div className="rounded-xl border-[2px] border-cloud bg-snow/60 px-3 py-2.5">
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => {
            const audio = audioRef.current;
            if (!audio) return;
            if (audio.paused) {
              window.dispatchEvent(new CustomEvent(VN_PLAY_EVENT, { detail: { playerId: playerIdRef.current } }));
              void audio.play();
            }
            else audio.pause();
          }}
          className="w-8 h-8 rounded-lg bg-lime border-[2px] border-navy text-navy flex items-center justify-center press-1 press-navy"
          aria-label={playing ? "Pause voice note" : "Play voice note"}
        >
          {playing ? (
            <svg aria-hidden="true" className="w-4 h-4" viewBox="0 0 24 24" fill="currentColor"><path d="M6 5h4v14H6zM14 5h4v14h-4z" /></svg>
          ) : (
            <svg aria-hidden="true" className="w-4 h-4" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z" /></svg>
          )}
        </button>
        <div className="flex-1 flex items-end gap-[2px] h-8">
          {samples.map((h, idx) => (
            <span
              key={`${attachment.url}-${idx}`}
              className={`w-[2px] rounded-full transition-[height,background-color] duration-150 ${idx <= playedBars ? "bg-teal" : "bg-navy/20"}`}
              style={{
                height: `${playing ? Math.max(10, Math.min(100, h * (0.75 + 0.25 * Math.sin((currentTime * 8) + idx * 0.65)))) : h}%`,
              }}
            />
          ))}
        </div>
      </div>
      <div className="mt-1 flex items-center justify-between text-[10px] text-slate font-medium">
        <span>{attachment.name}</span>
        <span>{formatSeconds(currentTime)} / {formatSeconds(duration)}</span>
      </div>
      <audio
        ref={audioRef}
        src={attachment.url}
        preload="metadata"
        onLoadedMetadata={(e) => setDuration(e.currentTarget.duration || 0)}
        onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime || 0)}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => setPlaying(false)}
        className="hidden"
      />
    
    </div>
  );
}

/* ─── Tabs ──────────────────────────────────────────────────────── */

type SidebarTab = "chats" | "requests" | "connections";

/* ─── Component ─────────────────────────────────────────────────── */

export default function MessagesPage() {

  const [profileModalUserId, setProfileModalUserId] = useState<string | null>(null);
  const [chatFilter, setChatFilter] = useState<"all" | "unread" | "alumni" | "students">("all");
  const [showScrollDown, setShowScrollDown] = useState(false);
  const messagesScrollRef = useRef<HTMLDivElement | null>(null);
  const { getAccessToken, userProfile } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();
  const { subscribe, setMessagesPageOpen, syncTotalUnread, sendWsMessage } = useDM();
  const currentUserId = userProfile?.id || "";
  // Stable ref so event handler closures always read the latest value
  const currentUserIdRef = useRef(currentUserId);
  currentUserIdRef.current = currentUserId;

  /* ── State: Core ── */
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [selectedConv, setSelectedConv] = useState<Conversation | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [otherUser, setOtherUser] = useState<{
    id: string;
    name: string;
    email: string;
    lastSeenAt?: string | null;
  } | null>(null);
  const [newMessage, setNewMessage] = useState("");
  const [sending, setSending] = useState(false);
  const [loadingConvs, setLoadingConvs] = useState(true);
  const [loadingMsgs, setLoadingMsgs] = useState(false);
  const [isConnected, setIsConnected] = useState(false);
  const [isBlocked, setIsBlocked] = useState(false);
  const [blockedByMe, setBlockedByMe] = useState(false);
  const [conversationMutedUntil, setConversationMutedUntil] = useState<string | null>(null);

  /* ── State: Tabs ── */
  const [sidebarTab, setSidebarTab] = useState<SidebarTab>("chats");

  /* ── State: Search ── */
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<SearchUser[]>([]);
  const [searching, setSearching] = useState(false);
  const searchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  /* ── State: Requests ── */
  const [msgRequests, setMsgRequests] = useState<MessageRequest[]>([]);
  const [connRequests, setConnRequests] = useState<ConnectionRequest[]>([]);
  const [loadingRequests, setLoadingRequests] = useState(false);

  /* ── State: Connections ── */
  const [connections, setConnections] = useState<ConnectedUser[]>([]);
  const [loadingConnections, setLoadingConnections] = useState(false);

  /* ── State: Mute ── */
  const [muteInfo, setMuteInfo] = useState<{
    muted: boolean;
    mutedUntil?: string;
    reason?: string;
  } | null>(null);

  /* ── State: Modals ── */
  const [blockModal, setBlockModal] = useState<{
    open: boolean;
    userId: string;
    name: string;
  }>({ open: false, userId: "", name: "" });
  const [reportModal, setReportModal] = useState(false);
  const [reportReason, setReportReason] = useState("");
  const [reportSubmitting, setReportSubmitting] = useState(false);

  /* ── Mobile view toggle ── */
  const [showThread, setShowThread] = useState(false);
  const [threadToolsOpen, setThreadToolsOpen] = useState(false);

  /* ── Scroll ref ── */
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const isInitialScrollRef = useRef(true);
  const messageRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const [highlightedMessageId, setHighlightedMessageId] = useState<string | null>(null);

  /* ── selectedConv stable ref (for WS event handlers) ── */
  const selectedConvRef = useRef<Conversation | null>(null);
  selectedConvRef.current = selectedConv;

  /* ── Conversations ref for syncing unread on unmount ── */
  const conversationsRef = useRef<Conversation[]>([]);
  conversationsRef.current = conversations;
  const deepLinkHandledRef = useRef<string>("");

  /* ── State: Typing Indicator ── */
  const [otherTyping, setOtherTyping] = useState(false);
  const typingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastTypingSentRef = useRef(0);

  /* ── State: Reply ── */
  const [replyTo, setReplyTo] = useState<Message | null>(null);

  /* ── State: Attachment Preview ── */
  const [attachmentPreview, setAttachmentPreview] = useState<Attachment | null>(null);

  /* ── State: File Upload ── */
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const voiceChunksRef = useRef<Blob[]>([]);
  const speechRecognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const transcriptionRef = useRef<string>("");
  const [recordingVoice, setRecordingVoice] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const recordingTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  
  const visualizerCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const animationFrameRef = useRef<number | null>(null);

  const [isRecordingLocked, setIsRecordingLocked] = useState(false);
  const [dragOffset, setDragOffset] = useState({ x: 0, y: 0 });
  const [isCanceling, setIsCanceling] = useState(false);
  const dragStartRef = useRef<{ x: number, y: number, time: number } | null>(null);

  /* ── State: Message Search ── */
  const [inChatSearchOpen, setInChatSearchOpen] = useState(false);
  const [inChatQuery, setInChatQuery] = useState("");
  const [inChatMatches, setInChatMatches] = useState<string[]>([]);
  const [inChatCurrentIndex, setInChatCurrentIndex] = useState(0);

  useEffect(() => {
    if (!inChatQuery) {
      setInChatMatches([]);
      setInChatCurrentIndex(0);
      return;
    }
    const matches = messages
      .filter((m) => m.content?.toLowerCase().includes(inChatQuery.toLowerCase()))
      .map((m) => m.id);
    setInChatMatches(matches);
    setInChatCurrentIndex(0);
  }, [inChatQuery, messages]);

  const scrollToMatch = (index: number) => {
    if (inChatMatches.length === 0) return;
    const msgId = inChatMatches[index];
    const el = messageRefs.current[msgId];
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  };

  const nextMatch = () => {
    const nextIdx = (inChatCurrentIndex + 1) % inChatMatches.length;
    setInChatCurrentIndex(nextIdx);
    scrollToMatch(nextIdx);
  };

  const prevMatch = () => {
    const prevIdx = (inChatCurrentIndex - 1 + inChatMatches.length) % inChatMatches.length;
    setInChatCurrentIndex(prevIdx);
    scrollToMatch(prevIdx);
  };

  const renderHighlightedContent = (text: string, query: string, msgId: string) => {
    if (!query) return text;
    const parts = text.split(new RegExp(`(${query})`, 'gi'));
    const isCurrent = inChatMatches[inChatCurrentIndex] === msgId;
    return (
      <>
        {parts.map((part, i) =>
          part.toLowerCase() === query.toLowerCase() ? (
            <mark key={i} className={`rounded-sm px-1 py-0.5 shadow-sm transition-all ${isCurrent ? "bg-sunny text-navy font-black border-2 border-navy scale-110" : "bg-sunny text-navy font-bold"}`}>
              {part}
            </mark>
          ) : (
            part
          )
        )}
      </>
    );
  };

  const [msgSearchOpen, setMsgSearchOpen] = useState(false);
  const [msgSearchQuery, setMsgSearchQuery] = useState("");
  const [msgSearchResults, setMsgSearchResults] = useState<SearchResult[]>([]);
  const [msgSearching, setMsgSearching] = useState(false);
  const msgSearchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  /* ── State: Pinned Messages ── */
  const [pinnedOpen, setPinnedOpen] = useState(false);
  const [pinnedMessages, setPinnedMessages] = useState<Message[]>([]);
  const [loadingPinned, setLoadingPinned] = useState(false);

  /* ── State: Emoji Picker ── */
  const [emojiPickerMsgId, setEmojiPickerMsgId] = useState<string | null>(null);

  /* ── State: Active message actions (replaces hover) ── */
  const [activeMsgId, setActiveMsgId] = useState<string | null>(null);

  /* ── State: Context menu (long-press / right-click) ── */
  const [contextMenu, setContextMenu] = useState<{
    msgId: string;
    x: number;
    y: number;
  } | null>(null);

  /* ── State: Swipe tracking ── */
  const swipeRef = useRef<{
    startX: number;
    startY: number;
    msgId: string;
    swiping: boolean;
    currentOffset: number;
    longPressTimer: ReturnType<typeof setTimeout> | null;
  } | null>(null);
  const [swipeOffsets, setSwipeOffsets] = useState<Record<string, number>>({});

  /* ═══ API Helpers ═══ */

  const apiFetch = useCallback(
    async (path: string, opts?: RequestInit) => {
      const token = await getAccessToken();
      return fetch(getApiUrl(path), {
        ...opts,
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
          ...(opts?.headers || {}),
        },
      });
    },
    [getAccessToken]
  );

  /* ── Fetch conversations ── */
  const fetchConversations = useCallback(async () => {
    try {
      const res = await apiFetch("/api/v1/messages/conversations");
      if (!res.ok) throw new Error();
      const data: Conversation[] = await res.json();
      setConversations(data);
      // Keep context badge in sync with actual unread totals from the API
      syncTotalUnread(data.reduce((s, c) => s + c.unreadCount, 0));
    } catch {
      toast.error("Could not load conversations");
    } finally {
      setLoadingConvs(false);
    }
  }, [apiFetch, syncTotalUnread]);

  /* ── Fetch mute status ── */
  const fetchMuteStatus = useCallback(async () => {
    try {
      const res = await apiFetch("/api/v1/messages/mute-status");
      if (res.ok) setMuteInfo(await res.json());
    } catch {
    }
  }, [apiFetch]);

  /* ── Fetch messages for a conversation ── */
  const fetchMessages = useCallback(
    async (otherUserId: string) => {
      setLoadingMsgs(true);
      try {
        const res = await apiFetch(
          `/api/v1/messages/conversation/${otherUserId}?pageSize=50`
        );
        if (!res.ok) throw new Error();
        const data = await res.json();
        setMessages(data.messages || []);
        setOtherUser(data.otherUser || null);
        setIsConnected(data.isConnected ?? false);
        setIsBlocked(data.isBlocked ?? false);
        setBlockedByMe(data.blockedByMe ?? false);
        setConversationMutedUntil(data.mutedUntil ?? null);

        // Mark as read
        await apiFetch(
          `/api/v1/messages/conversation/${otherUserId}/read`,
          { method: "POST" }
        );
        fetchConversations();
      } catch {
        toast.error("Failed to load messages");
      } finally {
        setLoadingMsgs(false);
      }
    },
    [apiFetch, fetchConversations]
  );

  /* ── Fetch requests ── */
  const fetchRequests = useCallback(async () => {
    setLoadingRequests(true);
    try {
      const [msgRes, connRes] = await Promise.all([
        apiFetch("/api/v1/messages/requests"),
        apiFetch("/api/v1/messages/connections/pending"),
      ]);
      if (msgRes.ok) setMsgRequests(await msgRes.json());
      if (connRes.ok) setConnRequests(await connRes.json());
    } catch {
    } finally {
      setLoadingRequests(false);
    }
  }, [apiFetch]);

  /* ── Fetch connections ── */
  const fetchConnectionsList = useCallback(async () => {
    setLoadingConnections(true);
    try {
      const res = await apiFetch("/api/v1/messages/connections");
      if (res.ok) setConnections(await res.json());
    } catch {
    } finally {
      setLoadingConnections(false);
    }
  }, [apiFetch]);

  /* ═══ Actions ═══ */

  /* ── Send message ── */
  const handleSend = async () => {
    if (!newMessage.trim() || !selectedConv || sending) return;

    const content = newMessage.trim();
    const replyId = replyTo?.id || null;
    setSending(true);
    setNewMessage("");
    setReplyTo(null);
    try {
      const res = await apiFetch("/api/v1/messages/send", {
        method: "POST",
        body: JSON.stringify({
          recipientId: selectedConv.otherUserId,
          content,
          replyToId: replyId,
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => null);
        throw new Error(err?.detail || "Failed to send");
      }
      const data = await res.json();
      if (data.messageRequest) {
        toast.info("Message request sent! They need to accept before you can chat.");
      }
    } catch (e) {
      setNewMessage(content);
      toast.error(e instanceof Error ? e.message : "Failed to send message");
    } finally {
      setSending(false);
    }
  };

  /* ── Connect / Follow ── */
  const handleConnect = async (userId: string) => {
    try {
      const res = await apiFetch("/api/v1/messages/connections/request", {
        method: "POST",
        body: JSON.stringify({ userId }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => null);
        throw new Error(err?.detail || "Failed");
      }
      const data = await res.json();
      const msg = data.status === "accepted"
          ? "Connected! You can now message each other."
          : "Connection request sent!";
      toast.success(msg);
      fetchConnectionsList();
      fetchRequests();
      // Update search results in-place
      setSearchResults((prev) =>
        prev.map((u) =>
          u.id === userId
            ? { ...u, connectionStatus: data.status === "accepted" ? "connected" : "pending" }
            : u
        )
      );
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed to send request");
    }
  };

  /* ── Respond to connection request ── */
  const respondConnection = async (requestId: string, action: "accept" | "decline") => {
    try {
      const res = await apiFetch(
        `/api/v1/messages/connections/${requestId}/respond`,
        { method: "POST", body: JSON.stringify({ action }) }
      );
      if (!res.ok) throw new Error();
      if (action === "accept") toast.success("Connection accepted!");
      else toast.info("Request declined");
      fetchRequests();
      fetchConnectionsList();
    } catch {
      toast.error("Failed to respond");
    }
  };

  /* ── Respond to message request ── */
  const respondMessageRequest = async (requestId: string, action: "accept" | "decline") => {
    try {
      const res = await apiFetch(
        `/api/v1/messages/requests/${requestId}/respond`,
        { method: "POST", body: JSON.stringify({ action }) }
      );
      if (!res.ok) throw new Error();
      if (action === "accept") toast.success("Request accepted! You can now chat.");
      else toast.info("Request declined");
      fetchRequests();
      fetchConversations();
      fetchConnectionsList();
    } catch {
      toast.error("Failed to respond");
    }
  };

  /* ── Block user ── */
  const handleBlock = async () => {
    if (!blockModal.userId) return;
    try {
      const res = await apiFetch("/api/v1/messages/block", {
        method: "POST",
        body: JSON.stringify({ userId: blockModal.userId }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => null);
        throw new Error(err?.detail || "Failed");
      }
      toast.success(`${blockModal.name} has been blocked`);
      setBlockModal({ open: false, userId: "", name: "" });
      // If viewing their conversation, update state
      if (selectedConv?.otherUserId === blockModal.userId) {
        setIsBlocked(true);
        setBlockedByMe(true);
      }
      fetchConversations();
      fetchConnectionsList();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed to block");
    }
  };

  /* ── Unblock user ── */
  const handleUnblock = async (userId: string) => {
    try {
      const res = await apiFetch(`/api/v1/messages/block/${userId}`, {
        method: "DELETE",
      });
      if (!res.ok) throw new Error();
      toast.success("User unblocked");
      if (selectedConv?.otherUserId === userId) {
        setIsBlocked(false);
        setBlockedByMe(false);
      }
      fetchConversations();
    } catch {
      toast.error("Failed to unblock");
    }
  };

  /* ── Report user ── */
  const handleReport = async () => {
    if (!selectedConv || !reportReason.trim()) return;
    setReportSubmitting(true);
    try {
      const res = await apiFetch("/api/v1/messages/report", {
        method: "POST",
        body: JSON.stringify({
          reportedUserId: selectedConv.otherUserId,
          reason: reportReason.trim(),
          messageIds: messages
            .filter((m) => m.senderId === selectedConv.otherUserId)
            .slice(-5)
            .map((m) => m.id),
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => null);
        throw new Error(err?.detail || "Failed");
      }
      toast.success("Report submitted. An admin will review it.");
      setReportModal(false);
      setReportReason("");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed to report");
    } finally {
      setReportSubmitting(false);
    }
  };

  /* ── Remove connection ── */
  const handleRemoveConnection = async (userId: string) => {
    try {
      const res = await apiFetch(`/api/v1/messages/connections/${userId}`, {
        method: "DELETE",
      });
      if (!res.ok) throw new Error();
      toast.info("Connection removed");
      fetchConnectionsList();
    } catch {
      toast.error("Failed to remove connection");
    }
  };

  /* ── Upload file attachment ── */
  const handleFileUpload = async (file: File, transcriptionText?: string) => {
    if (!selectedConv || uploading) return;
    if (file.size > 10 * 1024 * 1024) {
      toast.error("File too large. Maximum size is 10MB.");
      return;
    }
    setUploading(true);
    try {
      const token = await getAccessToken();
      const formData = new FormData();
      formData.append("file", file);
      formData.append("recipientId", selectedConv.otherUserId);
      if (transcriptionText) {
        formData.append("transcription", transcriptionText);
      }
      const res = await fetch(getApiUrl("/api/v1/messages/upload-attachment"), {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: formData,
      });
      if (!res.ok) {
        const err = await res.json().catch(() => null);
        throw new Error(err?.detail || "Upload failed");
      }
      // Message is created server-side and delivered via WS
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed to upload file");
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const jumpToMessage = useCallback((messageId?: string | null) => {
    if (!messageId) return;
    const target = messageRefs.current[messageId];
    if (!target) {
      toast.info("Original message is outside the current loaded window.");
      return;
    }
    target.scrollIntoView({ behavior: "smooth", block: "center" });
    setHighlightedMessageId(messageId);
    window.setTimeout(() => {
      setHighlightedMessageId((prev) => (prev === messageId ? null : prev));
    }, 1800);
  }, []);

  const muteConversation = async (durationHours: 8 | 24 | 168) => {
    if (!selectedConv) return;
    try {
      const res = await apiFetch(`/api/v1/messages/conversation/${selectedConv.otherUserId}/mute`, {
        method: "POST",
        body: JSON.stringify({ durationHours }),
      });
      if (!res.ok) throw new Error();
      const payload = await res.json();
      setConversationMutedUntil(payload.mutedUntil || null);
      setConversations((prev) =>
        prev.map((conv) =>
          conv.otherUserId === selectedConv.otherUserId
            ? { ...conv, mutedUntil: payload.mutedUntil || null }
            : conv
        )
      );
      toast.success(`Conversation muted for ${durationHours === 168 ? "7 days" : `${durationHours} hours`}.`);
    } catch {
      toast.error("Failed to mute conversation");
    }
  };

  const unmuteConversation = async () => {
    if (!selectedConv) return;
    try {
      const res = await apiFetch(`/api/v1/messages/conversation/${selectedConv.otherUserId}/mute`, {
        method: "DELETE",
      });
      if (!res.ok) throw new Error();
      setConversationMutedUntil(null);
      setConversations((prev) =>
        prev.map((conv) =>
          conv.otherUserId === selectedConv.otherUserId
            ? { ...conv, mutedUntil: null }
            : conv
        )
      );
      toast.success("Conversation unmuted");
    } catch {
      toast.error("Failed to unmute conversation");
    }
  };

  const stopVoiceRecording = useCallback((cancel = false) => {
    if (cancel) setIsCanceling(true);
    
    if (recordingTimerRef.current) {
      clearInterval(recordingTimerRef.current);
      recordingTimerRef.current = null;
    }
    if (animationFrameRef.current) {
      cancelAnimationFrame(animationFrameRef.current);
      animationFrameRef.current = null;
    }
    if (audioContextRef.current) {
      void audioContextRef.current.close();
      audioContextRef.current = null;
    }
    analyserRef.current = null;

    if (speechRecognitionRef.current) {
      try {
        speechRecognitionRef.current.stop();
      } catch (e) {}
    }

    mediaRecorderRef.current?.stop();
    mediaStreamRef.current?.getTracks().forEach((track) => track.stop());
    mediaStreamRef.current = null;
    setRecordingVoice(false);
    setIsRecordingLocked(false);
    setDragOffset({ x: 0, y: 0 });
    dragStartRef.current = null;
  }, []);

  const startVoiceRecording = async () => {
    if (!isConnected || uploading || recordingVoice) return;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;
      const recorder = new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;
      voiceChunksRef.current = [];
      setRecordingSeconds(0);
      transcriptionRef.current = "";
      setIsRecordingLocked(false);
      setDragOffset({ x: 0, y: 0 });
      setIsCanceling(false);

      // Setup BabelFish (Web Speech API)
      const SpeechRecognition = getSpeechRecognitionCtor();
      if (SpeechRecognition) {
        const recognition = new SpeechRecognition();
        recognition.continuous = true;
        recognition.interimResults = true;
        recognition.lang = 'en-US';
        
        recognition.onresult = (event) => {
          let currentTranscript = "";
          for (let i = 0; i < event.results.length; i++) {
            currentTranscript += event.results[i][0].transcript;
          }
          transcriptionRef.current = currentTranscript;
        };
        
        recognition.start();
        speechRecognitionRef.current = recognition;
      }

      const AudioCtx = getAudioContextCtor();
      if (AudioCtx) {
        const audioCtx = new AudioCtx();
        audioContextRef.current = audioCtx;
        const source = audioCtx.createMediaStreamSource(stream);
        const analyser = audioCtx.createAnalyser();
        analyser.fftSize = 256;
        source.connect(analyser);
        analyserRef.current = analyser;

        const drawVisualizer = () => {
          if (!analyserRef.current || !visualizerCanvasRef.current) return;
          const canvas = visualizerCanvasRef.current;
          const ctx = canvas.getContext("2d");
          if (!ctx) return;
          const width = canvas.width;
          const height = canvas.height;
          const dataArray = new Uint8Array(analyserRef.current.frequencyBinCount);
          analyserRef.current.getByteFrequencyData(dataArray);

          ctx.clearRect(0, 0, width, height);
          const barWidth = 4;
          const gap = 2;
          const bars = Math.floor(width / (barWidth + gap));
          
          for (let i = 0; i < bars; i++) {
            const val = dataArray[i * 2] || 0;
            const percent = val / 255;
            const barHeight = Math.max(4, percent * height);
            
            // It will be red if canceling, teal otherwise
            ctx.fillStyle = "#14b8a6";
            ctx.beginPath();
            ctx.roundRect(i * (barWidth + gap), height / 2 - barHeight / 2, barWidth, barHeight, 2);
            ctx.fill();
          }
          animationFrameRef.current = requestAnimationFrame(drawVisualizer);
        };
        drawVisualizer();
      }

      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) voiceChunksRef.current.push(event.data);
      };

      recorder.onstop = () => {
        const chunks = voiceChunksRef.current;
        voiceChunksRef.current = [];
        const mimeType = recorder.mimeType || "audio/webm";
        const ext = mimeType.includes("ogg") ? "ogg" : mimeType.includes("mp4") ? "m4a" : "webm";
        const blob = new Blob(chunks, { type: mimeType });
        const file = new File([blob], `voice-note-${Date.now()}.${ext}`, { type: mimeType });
        const finalTranscription = transcriptionRef.current;
        
        // Use a functional state check since isCanceling might be stale in closure
        setIsCanceling(currentIsCanceling => {
           if (file.size > 0 && !currentIsCanceling) {
             void handleFileUpload(file, finalTranscription);
           }
           transcriptionRef.current = "";
           return currentIsCanceling;
        });
      };

      recorder.start();
      setRecordingVoice(true);
      recordingTimerRef.current = setInterval(() => {
        setRecordingSeconds((prev) => prev + 1);
      }, 1000);
    } catch {
      toast.error("Microphone access is required to record voice notes.");
    }
  };

  const handleRecordPointerDown = (e: React.PointerEvent) => {
    if (uploading || !isConnected) return;
    if (recordingVoice) {
      if (isRecordingLocked) {
        stopVoiceRecording(false);
      }
      return;
    }
    dragStartRef.current = { x: e.clientX, y: e.clientY, time: Date.now() };
    e.currentTarget.setPointerCapture(e.pointerId);
    void startVoiceRecording();
  };

  const handleRecordPointerMove = (e: React.PointerEvent) => {
    if (!recordingVoice || isRecordingLocked || !dragStartRef.current) return;
    const dragX = e.clientX - dragStartRef.current.x;
    const dragY = e.clientY - dragStartRef.current.y;
    
    const moveX = Math.min(0, dragX); // only left
    const moveY = Math.min(0, dragY); // only up
    
    if (moveX < -120) {
      stopVoiceRecording(true);
      toast.info("Recording cancelled");
      return;
    }
    if (moveY < -80) {
      setIsRecordingLocked(true);
      setDragOffset({ x: 0, y: 0 });
      dragStartRef.current = null;
      toast.info("Recording locked");
      return;
    }
    
    setDragOffset({ x: moveX, y: moveY });
    setIsCanceling(moveX < -40);
  };

  const handleRecordPointerUp = (e: React.PointerEvent) => {
    if (!recordingVoice || isRecordingLocked) return;
    e.currentTarget.releasePointerCapture(e.pointerId);
    
    if (dragStartRef.current) {
      const elapsed = Date.now() - dragStartRef.current.time;
      const dx = Math.abs(e.clientX - dragStartRef.current.x);
      const dy = Math.abs(e.clientY - dragStartRef.current.y);
      if (elapsed < 300 && dx < 10 && dy < 10) {
        setIsRecordingLocked(true);
        dragStartRef.current = null;
        setDragOffset({ x: 0, y: 0 });
        toast.info("Recording locked");
        return;
      }
    }
    
    stopVoiceRecording(isCanceling);
  };

  /* ── Delete message ── */
  const handleDeleteMessage = async (messageId: string, scope: 'me' | 'everyone') => {
    try {
      const res = await apiFetch(`/api/v1/messages/message/${messageId}?scope=${scope}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        const err = await res.json().catch(() => null);
        throw new Error(err?.detail || "Failed to delete");
      }
      toast.success("Message deleted");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed to delete");
    }
  };

  /* ── Pin / Unpin message ── */
  const handlePinMessage = async (messageId: string, isPinned: boolean) => {
    try {
      const res = await apiFetch(`/api/v1/messages/message/${messageId}/pin`, {
        method: isPinned ? "DELETE" : "POST",
      });
      if (!res.ok) {
        const err = await res.json().catch(() => null);
        throw new Error(err?.detail || "Failed");
      }
      toast.success(isPinned ? "Message unpinned" : "Message pinned");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed");
    }
  };

  /* ── Add / Remove reaction ── */
  const handleReaction = async (messageId: string, emoji: string) => {
    const msg = messages.find((m) => m.id === messageId);
    if (!msg) return;
    const existing = msg.reactions?.find(
      (r) => r.userId === currentUserId && r.emoji === emoji
    );
    try {
      if (existing) {
        await apiFetch(
          `/api/v1/messages/message/${messageId}/react/${encodeURIComponent(emoji)}`,
          { method: "DELETE" }
        );
      } else {
        const res = await apiFetch(
          `/api/v1/messages/message/${messageId}/react`,
          { method: "POST", body: JSON.stringify({ emoji }) }
        );
        if (!res.ok) {
          const err = await res.json().catch(() => null);
          throw new Error(err?.detail || "Failed");
        }
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed to react");
    }
    setEmojiPickerMsgId(null);
  };

  /* ── Fetch pinned messages ── */
  const fetchPinned = useCallback(async () => {
    if (!selectedConv) return;
    setLoadingPinned(true);
    try {
      const res = await apiFetch(
        `/api/v1/messages/conversation/${selectedConv.otherUserId}/pinned`
      );
      if (res.ok) setPinnedMessages(await res.json());
    } catch { /* silent */ }
    finally { setLoadingPinned(false); }
  }, [apiFetch, selectedConv]);

  /* ── Message search ── */
  useEffect(() => {
    if (msgSearchTimerRef.current) clearTimeout(msgSearchTimerRef.current);
    if (!msgSearchQuery || msgSearchQuery.length < 2) {
      setMsgSearchResults([]);
      return;
    }
    msgSearchTimerRef.current = setTimeout(async () => {
      setMsgSearching(true);
      try {
        const res = await apiFetch(
          `/api/v1/messages/search?q=${encodeURIComponent(msgSearchQuery)}`
        );
        if (res.ok) setMsgSearchResults(await res.json());
      } catch { /* silent */ }
      finally { setMsgSearching(false); }
    }, 400);
    return () => {
      if (msgSearchTimerRef.current) clearTimeout(msgSearchTimerRef.current);
    };
  }, [msgSearchQuery, apiFetch]);

  /* ── Typing indicator: send ── */
  const sendTypingIndicator = useCallback(() => {
    if (!selectedConv) return;
    const now = Date.now();
    if (now - lastTypingSentRef.current < 2000) return; // Throttle to every 2s
    lastTypingSentRef.current = now;
    sendWsMessage({ type: "typing", recipientId: selectedConv.otherUserId });
  }, [selectedConv, sendWsMessage]);

  /* ── Touch gesture handlers (swipe-to-reply + long-press context menu) ── */
  const SWIPE_THRESHOLD = 60; // px to trigger reply
  const LONG_PRESS_MS = 500;

  const handleTouchStart = useCallback((e: React.TouchEvent, msgId: string, isDeleted: boolean) => {
    if (isDeleted) return;
    const touch = e.touches[0];
    const timer = setTimeout(() => {
      // Long press → open context menu at touch position
      if (swipeRef.current && !swipeRef.current.swiping) {
        setContextMenu({ msgId, x: touch.clientX, y: touch.clientY });
        swipeRef.current = null;
        // Subtle haptic feedback if available
        if (navigator.vibrate) navigator.vibrate(30);
      }
    }, LONG_PRESS_MS);
    swipeRef.current = { startX: touch.clientX, startY: touch.clientY, msgId, swiping: false, currentOffset: 0, longPressTimer: timer };
  }, []);

  const handleTouchMove = useCallback((e: React.TouchEvent) => {
    if (!swipeRef.current) return;
    const touch = e.touches[0];
    const deltaX = touch.clientX - swipeRef.current.startX;
    const deltaY = Math.abs(touch.clientY - swipeRef.current.startY);

    // If vertical scroll is dominant, cancel horizontal swipe
    if (deltaY > 20 && !swipeRef.current.swiping) {
      if (swipeRef.current.longPressTimer) clearTimeout(swipeRef.current.longPressTimer);
      swipeRef.current = null;
      return;
    }

    // Cancel long-press if user moves
    if (Math.abs(deltaX) > 10 || deltaY > 10) {
      if (swipeRef.current.longPressTimer) clearTimeout(swipeRef.current.longPressTimer);
      swipeRef.current.longPressTimer = null;
    }

    // Only allow swipe right (positive deltaX) for reply gesture
    if (deltaX > 10) {
      swipeRef.current.swiping = true;
      const capped = Math.min(deltaX, SWIPE_THRESHOLD + 20);
      swipeRef.current.currentOffset = capped;
      const capturedMsgId = swipeRef.current.msgId; // capture before async setState callback
      setSwipeOffsets((prev) => ({ ...prev, [capturedMsgId]: capped }));
    }
  }, [SWIPE_THRESHOLD]);

  const handleTouchEnd = useCallback(() => {
    if (!swipeRef.current) return;
    if (swipeRef.current.longPressTimer) clearTimeout(swipeRef.current.longPressTimer);
    const { msgId, swiping, currentOffset } = swipeRef.current;

    if (swiping && currentOffset >= SWIPE_THRESHOLD) {
      // Trigger reply
      const msg = messages.find((m) => m.id === msgId);
      if (msg && !msg.deletedAt) {
        setReplyTo(msg);
        if (navigator.vibrate) navigator.vibrate(15);
      }
    }

    // Reset swipe offset with animation
    setSwipeOffsets((prev) => {
      const next = { ...prev };
      delete next[msgId];
      return next;
    });
    swipeRef.current = null;
  }, [SWIPE_THRESHOLD, messages]);

  /* ── Desktop: toggle action bar on click, dismiss on outside click ── */
  const handleMsgClick = useCallback((msgId: string, isDeleted: boolean) => {
    if (isDeleted) return;
    setActiveMsgId((prev) => (prev === msgId ? null : msgId));
    setEmojiPickerMsgId(null);
  }, []);

  /* ── Right-click context menu (desktop) ── */
  const handleMsgContextMenu = useCallback((e: React.MouseEvent, msgId: string, isDeleted: boolean) => {
    if (isDeleted) return;
    e.preventDefault();
    setContextMenu({ msgId, x: e.clientX, y: e.clientY });
    setActiveMsgId(null);
  }, []);

  const getContextMenuPosition = useCallback((x: number, y: number) => {
    if (typeof window === "undefined") return { left: x, top: y, width: 200 };
    const width = window.innerWidth < 768 ? Math.min(250, window.innerWidth - 24) : 200;
    const height = 320;
    const left = Math.max(12, Math.min(x, window.innerWidth - width - 12));
    const top = Math.max(12, Math.min(y, window.innerHeight - height - 12));
    return { left, top, width };
  }, []);

  /* ── Close menus on outside click ── */
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      if (contextMenu && !target.closest("[data-msg-context-menu]")) {
        setContextMenu(null);
      }
      if (threadToolsOpen && !target.closest("[data-thread-tools]")) {
        setThreadToolsOpen(false);
      }
      if (activeMsgId && !target.closest("[data-msg-actions]") && !target.closest("[data-msg-bubble]")) {
        setActiveMsgId(null);
        setEmojiPickerMsgId(null);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [contextMenu, activeMsgId, threadToolsOpen]);

  useEffect(() => {
    return () => {
      if (recordingTimerRef.current) clearInterval(recordingTimerRef.current);
      mediaStreamRef.current?.getTracks().forEach((track) => track.stop());
    };
  }, []);



  /* ═══ Navigation ═══ */

  const startConversation = useCallback((user: { id: string; name: string; email: string }) => {
    const existingConv = conversations.find((c) => c.otherUserId === user.id);
    const conv: Conversation = existingConv || {
      conversationKey: "",
      otherUserId: user.id,
      otherUserName: user.name,
      otherUserEmail: user.email,
      lastMessage: "",
      lastSenderId: "",
      lastAt: new Date().toISOString(),
      unreadCount: 0,
      mutedUntil: null,
    };
    setSelectedConv(conv);
    setOtherUser({ id: user.id, name: user.name, email: user.email, lastSeenAt: null });
    setSearchQuery("");
    setSearchResults([]);
    setShowThread(true);
    isInitialScrollRef.current = true;
    fetchMessages(user.id);
  }, [conversations, fetchMessages]);

  const selectConversation = useCallback((conv: Conversation) => {
    setSelectedConv(conv);
    setShowThread(true);
    isInitialScrollRef.current = true;
    // Immediately clear unread count locally (server-side mark-read happens in fetchMessages)
    if (conv.unreadCount > 0) {
      setConversations((prev) =>
        prev.map((c) =>
          c.otherUserId === conv.otherUserId ? { ...c, unreadCount: 0 } : c
        )
      );
    }
    fetchMessages(conv.otherUserId);
  }, [fetchMessages]);

  const openConversationFromDeepLink = useCallback(() => {
    const tabParam = (searchParams.get("tab") || "").trim().toLowerCase();
    const filterParam = (searchParams.get("filter") || "").trim().toLowerCase();
    const searchParam = (searchParams.get("search") || "").trim();
    const dmUserId =
      searchParams.get("dmUserId")?.trim() ||
      searchParams.get("peer")?.trim() ||
      searchParams.get("userId")?.trim() ||
      "";

    // Handle tab / filter / search deep links even when no specific user ID is passed
    if (!dmUserId) {
      if (!tabParam && !filterParam && !searchParam) return;
      const navKey = `nav|${tabParam}|${filterParam}|${searchParam}`;
      if (deepLinkHandledRef.current === navKey) return;
      deepLinkHandledRef.current = navKey;

      if (tabParam === "requests") {
        setSidebarTab("requests");
      } else if (tabParam === "connections" || tabParam === "people") {
        setSidebarTab("connections");
      } else if (tabParam === "chats") {
        setSidebarTab("chats");
      }
      if (filterParam === "unread" || filterParam === "alumni" || filterParam === "students" || filterParam === "all") {
        setSidebarTab("chats");
        setChatFilter(filterParam);
      }
      if (searchParam) {
        setSidebarTab("chats");
        setSearchQuery(searchParam);
      }
      router.replace("/dashboard/messages", { scroll: false });
      return;
    }

    if (dmUserId === currentUserIdRef.current || loadingConvs) return;

    const dmName = searchParams.get("dmName")?.trim() || "";
    const dmEmail = searchParams.get("dmEmail")?.trim() || "";
    const prefill = searchParams.get("prefill")?.trim() || "";
    const context = searchParams.get("context")?.trim() || "";
    const contextLabel = searchParams.get("contextLabel")?.trim() || "";
    const deepLinkKey = `${dmUserId}|${prefill}|${context}|${contextLabel}`;

    if (deepLinkHandledRef.current === deepLinkKey) return;
    deepLinkHandledRef.current = deepLinkKey;

    // Always bring the target chat into view in the sidebar
    setSidebarTab("chats");
    setChatFilter("all");

    const existing = conversations.find((conv) => conv.otherUserId === dmUserId);
    if (existing) {
      selectConversation(existing);
    } else {
      startConversation({
        id: dmUserId,
        name: dmName || "New conversation",
        email: dmEmail,
      });
    }

    if (prefill) {
      setNewMessage(prefill);
    }

    router.replace("/dashboard/messages", { scroll: false });
  }, [conversations, loadingConvs, router, searchParams, selectConversation, startConversation]);

  /* ═══ Effects ═══ */

  /* ── Search users ── */
  useEffect(() => {
    if (searchTimerRef.current) clearTimeout(searchTimerRef.current);
    if (searchQuery.length < 2) {
      setSearchResults([]);
      return;
    }
    searchTimerRef.current = setTimeout(async () => {
      setSearching(true);
      try {
        const res = await apiFetch(
          `/api/v1/messages/search-users?q=${encodeURIComponent(searchQuery)}`
        );
        if (res.ok) setSearchResults(await res.json());
      } catch {
        /* silent */
      } finally {
        setSearching(false);
      }
    }, 300);
    return () => {
      if (searchTimerRef.current) clearTimeout(searchTimerRef.current);
    };
  }, [searchQuery, apiFetch]);

  /* ── Tab data loading ── */
  useEffect(() => {
    if (sidebarTab === "requests") fetchRequests();
    if (sidebarTab === "connections") fetchConnectionsList();
  }, [sidebarTab, fetchRequests, fetchConnectionsList]);

  useEffect(() => {
    openConversationFromDeepLink();
  }, [openConversationFromDeepLink]);

  /* ── Initial load + WS ── */
  useEffect(() => {
    // Tell context this page is open so it stops double-counting unreads
    setMessagesPageOpen(true);
    fetchConversations();
    fetchMuteStatus();
    return () => {
      // Sync the latest unread totals back to DMContext before closing
      const total = conversationsRef.current.reduce((s, c) => s + c.unreadCount, 0);
      syncTotalUnread(total);
      setMessagesPageOpen(false);
    };
  }, [setMessagesPageOpen, fetchConversations, fetchMuteStatus, syncTotalUnread]);

  /* ── Subscribe to global DM WebSocket events from DMContext ── */
  useEffect(() => {
    return subscribe((packet) => {
      if (packet.type === "new_message") {
        const msg = packet.data;
        const activeConv = selectedConvRef.current;
        const meId = currentUserIdRef.current;

        // Append message to thread if conversation is open
        if (
          activeConv &&
          (msg.senderId === activeConv.otherUserId ||
            msg.recipientId === activeConv.otherUserId)
        ) {
          setMessages((prev) =>
            prev.some((m) => m.id === msg.id)
              ? prev
              : [
                  ...prev,
                  {
                    id: msg.id,
                    senderId: msg.senderId,
                    recipientId: msg.recipientId,
                    content: msg.content,
                    isRead: msg.isRead,
                    createdAt: msg.createdAt,
                    deliveredAt: msg.deliveredAt || null,
                    replyTo: msg.replyTo || null,
                    attachments: msg.attachments || [],
                    reactions: [],
                    isPinned: false,
                  },
                ]
          );
          // Clear typing when a message arrives
          if (msg.senderId !== meId) setOtherTyping(false);
        }

        // Update conversation list with latest message + unread count
        setConversations((prev) => {
          const otherUserId =
            msg.senderId === meId ? msg.recipientId : msg.senderId;
          const existing = prev.find((c) => c.otherUserId === otherUserId);
          const currentActive = selectedConvRef.current;

          if (existing) {
            const updated: Conversation = {
              ...existing,
              lastMessage: msg.content ? msg.content.slice(0, 100) : getAttachmentPreviewLabel(msg.attachments),
              lastSenderId: msg.senderId,
              lastAt: msg.createdAt,
              unreadCount:
                msg.senderId !== meId &&
                currentActive?.otherUserId !== otherUserId
                  ? existing.unreadCount + 1
                  : existing.unreadCount,
            };
            return [updated, ...prev.filter((c) => c !== existing)];
          }

          return [
            {
              conversationKey: msg.conversationKey,
              otherUserId,
              otherUserName: msg.senderName || "Unknown",
              otherUserEmail: "",
              isOnline: false,
              lastSeenAt: null,
              lastMessage: msg.content ? msg.content.slice(0, 100) : getAttachmentPreviewLabel(msg.attachments),
              lastSenderId: msg.senderId,
              lastAt: msg.createdAt,
              unreadCount: msg.senderId !== meId ? 1 : 0,
            },
            ...prev,
          ];
        });
      }

      if (packet.type === "messages_read") {
        const { conversationKey, readBy, readAt } = packet.data;
        const activeConv = selectedConvRef.current;

        if (activeConv?.conversationKey === conversationKey) {
          setMessages((prev) =>
            prev.map((m) =>
              m.recipientId === readBy && !m.isRead
                ? {
                    ...m,
                    isRead: true,
                    deliveredAt: m.deliveredAt || readAt || new Date().toISOString(),
                    readAt: readAt || new Date().toISOString(),
                  }
                : m
            )
          );
        }

        setConversations((prev) =>
          prev.map((c) =>
            c.conversationKey === conversationKey
              ? { ...c, unreadCount: 0 }
              : c
          )
        );
      }

      if (packet.type === "typing") {
        const activeConv = selectedConvRef.current;
        if (activeConv && packet.data?.senderId === activeConv.otherUserId) {
          setOtherTyping(true);
          if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
          typingTimerRef.current = setTimeout(() => setOtherTyping(false), 3000);
        }
      }

      if (packet.type === "message_deleted") {
        const { messageId, conversationKey } = packet.data;
        const activeConv = selectedConvRef.current;
        if (activeConv?.conversationKey === conversationKey) {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === messageId
                ? { ...m, deletedAt: packet.data.deletedAt, content: "" }
                : m
            )
          );
        }
      }

      if (packet.type === "message_pinned") {
        const { messageId, conversationKey, isPinned } = packet.data;
        const activeConv = selectedConvRef.current;
        if (activeConv?.conversationKey === conversationKey) {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === messageId ? { ...m, isPinned } : m
            )
          );
        }
      }

      if (packet.type === "reaction_updated") {
        const { messageId, conversationKey, reaction, action } = packet.data;
        const activeConv = selectedConvRef.current;
        if (activeConv?.conversationKey === conversationKey) {
          setMessages((prev) =>
            prev.map((m) => {
              if (m.id !== messageId) return m;
              const reactions = [...(m.reactions || [])];
              if (action === "add") {
                if (!reactions.find((r) => r.userId === reaction.userId && r.emoji === reaction.emoji)) {
                  reactions.push(reaction);
                }
              } else {
                const idx = reactions.findIndex(
                  (r) => r.userId === reaction.userId && r.emoji === reaction.emoji
                );
                if (idx >= 0) reactions.splice(idx, 1);
              }
              return { ...m, reactions };
            })
          );
        }
      }

      if (
        packet.type === "connection_request" ||
        packet.type === "message_request"
      ) {
        fetchRequests();
      }

      if (
        packet.type === "connection_accepted" ||
        packet.type === "message_request_accepted"
      ) {
        fetchConnectionsList();
        fetchConversations();
      }

      if (packet.type === "muted") {
        fetchMuteStatus();
      }
    });
  }, [subscribe, fetchRequests, fetchConnectionsList, fetchConversations, fetchMuteStatus]);

  useEffect(() => {
    const timer = setInterval(() => {
      void fetchConversations();
    }, 20_000);
    return () => clearInterval(timer);
  }, [fetchConversations]);

  /* ── Auto-scroll ── */
  useEffect(() => {
    if (messages.length === 0) return;
    // Instant scroll on initial load / conversation switch, smooth for new messages
    const behavior = isInitialScrollRef.current ? "auto" as const : "smooth" as const;
    isInitialScrollRef.current = false;
    requestAnimationFrame(() => {
      messagesEndRef.current?.scrollIntoView({ behavior });
    });
  }, [messages]);

  useEffect(() => {
    setThreadToolsOpen(false);
  }, [selectedConv?.otherUserId]);

  /* ── Group messages by date ── */
  const groupedMessages: { date: string; msgs: Message[] }[] = [];
  let lastDate = "";
  for (const msg of messages) {
    const d = formatDate(msg.createdAt);
    if (d !== lastDate) {
      groupedMessages.push({ date: d, msgs: [msg] });
      lastDate = d;
    } else {
      groupedMessages[groupedMessages.length - 1].msgs.push(msg);
    }
  }

  const selectedUserOnline = selectedConv
    ? conversations.find((c) => c.otherUserId === selectedConv.otherUserId)?.isOnline
    : false;
  const selectedUserLastSeen = selectedConv
    ? conversations.find((c) => c.otherUserId === selectedConv.otherUserId)?.lastSeenAt || otherUser?.lastSeenAt
    : null;
  const selectedUserLastSeenLabel = formatLastSeenLabel(selectedUserLastSeen);

  const totalUnread = conversations.reduce((s, c) => s + c.unreadCount, 0);
  const totalRequests = msgRequests.length + connRequests.length;

  const isConvAlumni = (c: Conversation) => {
    const lvl = String(c.otherUserLevel || "").toLowerCase();
    return Boolean(c.isAlumni || lvl.includes("alumni") || lvl.includes("grad"));
  };

  const filteredConversations = conversations.filter((conv) => {
    if (chatFilter === "unread") return conv.unreadCount > 0;
    if (chatFilter === "alumni") return isConvAlumni(conv);
    if (chatFilter === "students") return !isConvAlumni(conv);
    return true;
  });

  // Esc key closes search / reply / mobile thread
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (inChatSearchOpen) {
        setInChatSearchOpen(false);
        setInChatQuery("");
        return;
      }
      if (msgSearchOpen) {
        setMsgSearchOpen(false);
        return;
      }
      if (replyTo) {
        setReplyTo(null);
        return;
      }
      if (showThread && typeof window !== "undefined" && window.innerWidth < 768) {
        setShowThread(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [inChatSearchOpen, msgSearchOpen, replyTo, showThread]);

  /* ═══ Render ═══ */
  return (
    <main id="main-content" className="min-h-screen bg-[#F2F2F2] text-[#070707]">
      {/* Compact Dark Obsidian Header */}
      <section className="bg-[#070707] text-white border-b-2 border-[#070707]">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-8 lg:px-10 py-5 flex flex-wrap items-center justify-between gap-4">
          <div className="min-w-0">
            <span className="font-mono text-[9px] uppercase tracking-[0.2em] text-white/45 block">
              Direct Messaging · Students &amp; Alumni
            </span>
            <h1 className="font-display font-normal tracking-[-0.03em] text-2xl sm:text-3xl text-white mt-0.5 leading-tight">
              Messages.
            </h1>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="px-3 py-1 bg-[#141414] border border-white/15 font-mono text-[10px] font-bold uppercase text-white/80">
              {conversations.length} Chats
            </span>
            {totalUnread > 0 && (
              <span className="px-3 py-1 bg-[#F02B42] font-mono text-[10px] font-bold uppercase text-white">
                {totalUnread} Unread
              </span>
            )}
            {totalRequests > 0 && (
              <span className="px-3 py-1 bg-[#E0B434] font-mono text-[10px] font-bold uppercase text-[#070707]">
                {totalRequests} Requests
              </span>
            )}
          </div>
        </div>
      </section>

      <div className="max-w-[1440px] mx-auto px-4 sm:px-8 lg:px-10 py-4 sm:py-6">
        {/* ── Mute Banner ── */}
        {muteInfo?.muted && (
          <div className="mb-4 bg-[#FFF1F2] border-2 border-[#F02B42] p-4 flex items-start gap-3">
            <span className="px-2 py-0.5 bg-[#F02B42] text-white font-mono text-[9px] font-bold uppercase shrink-0 mt-0.5">
              Muted
            </span>
            <div>
              <p className="font-bold text-[#070707] text-sm">Messaging Suspended</p>
              <p className="text-black/65 text-xs mt-0.5">
                Suspended until{" "}
                {new Date(muteInfo.mutedUntil!).toLocaleDateString("en-NG", { month: "long", day: "numeric", year: "numeric" })}.
                {muteInfo.reason && ` Reason: ${muteInfo.reason}`}
              </p>
            </div>
          </div>
        )}

        {/* ── Layout ── */}
        <div className="flex gap-4 h-[calc(100svh-172px)] min-h-[500px]">
          {/* ═══ SIDEBAR ═══ */}
          <div
            className={`w-full md:w-[22rem] md:shrink-0 flex flex-col bg-white border-2 border-[#070707] overflow-hidden ${
              showThread ? "hidden md:flex" : "flex"
            }`}
          >
            {/* Sidebar Tabs */}
            <div className="grid grid-cols-3 border-b-2 border-[#070707] bg-white" role="tablist">
              {(
                [
                  { key: "chats", label: "Chats", badge: totalUnread, activeBg: "#F02B42", activeInk: "#FFFFFF" },
                  { key: "requests", label: "Requests", badge: totalRequests, activeBg: "#E0B434", activeInk: "#070707" },
                  { key: "connections", label: "People", badge: 0, activeBg: "#3EA898", activeInk: "#070707" },
                ] as const
              ).map((tab, idx) => {
                const active = sidebarTab === tab.key;
                return (
                  <button
                    key={tab.key}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setSidebarTab(tab.key)}
                    className={`py-2.5 font-mono text-[10px] font-bold uppercase tracking-wider transition-colors flex items-center justify-center gap-1.5 ${
                      idx > 0 ? "border-l-2 border-[#070707]" : ""
                    }`}
                    style={{
                      backgroundColor: active ? tab.activeBg : "#FFFFFF",
                      color: active ? tab.activeInk : "rgba(7,7,7,0.6)",
                    }}
                  >
                    <span>{tab.label}</span>
                    {tab.badge > 0 && (
                      <span
                        className="px-1.5 py-0.5 font-mono text-[9px] font-bold leading-none"
                        style={{
                          backgroundColor: active ? "#070707" : "#F02B42",
                          color: "#FFFFFF",
                        }}
                      >
                        {tab.badge > 9 ? "9+" : tab.badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {/* ── Chats Tab ── */}
            {sidebarTab === "chats" && (
              <>
                {/* Search bar */}
                <div className="p-2.5 border-b border-black/15 flex items-center gap-2 bg-[#FAFAFA]">
                  <div className="relative flex-1">
                    <svg
                      className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-black/45"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth={2}
                    >
                      <circle cx="11" cy="11" r="8" />
                      <path d="M21 21l-4.35-4.35" />
                    </svg>
                    <input
                      type="text"
                      placeholder="Search students or alumni…"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      className="w-full pl-8 pr-3 py-2 bg-white border border-black/25 text-xs text-[#070707] placeholder:text-black/40 focus:border-[#070707] focus:outline-none transition-colors"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => setMsgSearchOpen(true)}
                    className="p-2 bg-white border border-black/25 text-black/60 hover:text-[#070707] hover:border-[#070707] transition-colors shrink-0"
                    title="Global Message Search"
                  >
                    <svg aria-hidden="true" className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                      <circle cx="11" cy="11" r="8" />
                      <path d="M21 21l-4.35-4.35" />
                    </svg>
                  </button>
                </div>

                {/* Chats Quick Filter Chips */}
                <div className="grid grid-cols-4 border-b border-black/15 bg-white">
                  {(
                    [
                      { key: "all", label: "All" },
                      { key: "unread", label: "Unread" },
                      { key: "alumni", label: "Alumni" },
                      { key: "students", label: "Peers" },
                    ] as const
                  ).map((f, idx) => (
                    <button
                      key={f.key}
                      type="button"
                      onClick={() => setChatFilter(f.key)}
                      className={`py-1.5 font-mono text-[9px] font-bold uppercase tracking-wider transition-colors ${
                        idx > 0 ? "border-l border-black/10" : ""
                      } ${
                        chatFilter === f.key
                          ? "bg-[#0B0B0B] text-white"
                          : "bg-white text-black/55 hover:bg-black/5"
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>

                {/* Search results */}
                  {(searchResults.length > 0 || searching) && (
                    <div className="mt-2 bg-snow border-[2px] border-navy rounded-xl shadow-[4px_4px_0_0_#000] overflow-hidden max-h-56 overflow-y-auto">
                      {searching ? (
                        <div className="p-3 text-center text-slate text-sm">
                          Searching...
                        </div>
                      ) : (
                        searchResults.map((u) => (
                          <div
                            key={u.id}
                            className="flex items-center justify-between px-3 py-2.5 border-b border-cloud last:border-0 hover:bg-ghost transition-colors"
                          >
                            <button
                              onClick={() => startConversation(u)}
                              className="flex items-center gap-2.5 min-w-0 flex-1 text-left"
                            >
                              <div className="w-8 h-8 rounded-full bg-lavender-light border-[2px] border-navy flex items-center justify-center shrink-0">
                                <span className="font-display font-black text-[10px] text-navy">
                                  {initials(u.name)}
                                </span>
                              </div>
                              <div className="min-w-0">
                                <div className="font-bold text-xs text-navy truncate">{u.name}</div>
                                <div className="text-[10px] text-slate truncate">
                                  {u.email}
                                  {u.level && <span className="ml-1 text-lavender font-medium">{u.level}</span>}
                                </div>
                              </div>
                            </button>
                            {/* Connection button in search */}
                            {u.connectionStatus === "connected" ? (
                              <span className="text-[9px] font-bold text-teal bg-teal-light px-1.5 py-0.5 rounded-lg shrink-0">
                                Connected
                              </span>
                            ) : u.connectionStatus === "pending" ? (
                              <span className="text-[9px] font-bold text-sunny bg-sunny-light px-1.5 py-0.5 rounded-lg shrink-0">
                                Pending
                              </span>
                            ) : (
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleConnect(u.id);
                                }}
                                className="text-[9px] font-bold text-navy bg-lime px-1.5 py-0.5 rounded-lg shrink-0 hover:bg-lime-dark transition-colors"
                              >
                                Connect
                              </button>
                            )}
                          </div>
                        ))
                      )}
                    </div>
                  )}

                {/* Conversation list */}
                <div className="flex-1 overflow-y-auto">
                  {loadingConvs ? (
                    <div className="flex items-center justify-center py-12">
                      <div className="w-8 h-8 border-4 border-lime border-t-transparent rounded-full animate-spin" />
                    </div>
                  ) : filteredConversations.length === 0 ? (
                    <div className="flex flex-col items-center justify-center py-12 px-6 text-center">
                      <p className="font-display font-bold text-[#070707] text-sm">
                        {chatFilter === "all" ? "No conversations yet" : `No ${chatFilter} chats`}
                      </p>
                      <p className="text-black/50 text-xs mt-1">
                        {chatFilter === "all"
                          ? "Search for a student or alumnus above to start chatting."
                          : "Switch back to All to see every thread."}
                      </p>
                    </div>
                  ) : (
                    filteredConversations.map((conv) => (
                      <button
                        key={conv.conversationKey || conv.otherUserId}
                        onClick={() => selectConversation(conv)}
                        className={`w-full text-left px-3.5 py-3 border-b border-black/10 transition-colors ${
                          selectedConv?.otherUserId === conv.otherUserId
                            ? "bg-[#0B0B0B]/5 border-l-4 border-l-[#F02B42]"
                            : "hover:bg-[#FAFAFA]"
                        }`}
                      >
                        <div className="flex items-center gap-3">
                          {/* Sharp 0px Avatar */}
                          <div className={`relative w-10 h-10 border-2 border-[#070707] flex items-center justify-center shrink-0 ${
                            conv.isBlocked ? "bg-black/10" : isConvAlumni(conv) ? "bg-[#3EA898]" : "bg-[#8E74D1]"
                          }`}>
                            <span className={`font-display font-bold text-xs ${conv.isBlocked || isConvAlumni(conv) ? "text-[#070707]" : "text-white"}`}>
                              {initials(conv.otherUserName)}
                            </span>
                            {conv.isOnline && !conv.isBlocked && (
                              <span className="absolute -bottom-0.5 -right-0.5 inline-flex h-2.5 w-2.5 bg-[#84CC3D] border border-[#070707]" />
                            )}
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between">
                              <span className={`font-bold text-sm truncate flex items-center gap-1 ${
                                conv.isBlocked ? "text-slate line-through" : "text-navy"
                              }`}>
                                <span className="truncate">{conv.otherUserName}</span>
                                {conv.mutedUntil && (
                                  <svg aria-hidden="true" className="w-3 h-3 text-slate shrink-0" viewBox="0 0 24 24" fill="currentColor">
                                    <path d="M6 10v4h4l5 5V5l-5 5H6Zm10.7-1.7a1 1 0 0 1 1.4 0l1 1 1-1a1 1 0 1 1 1.4 1.4l-1 1 1 1a1 1 0 1 1-1.4 1.4l-1-1-1 1a1 1 0 1 1-1.4-1.4l1-1-1-1a1 1 0 0 1 0-1.4Z" />
                                  </svg>
                                )}
                              </span>
                              <span className="text-[10px] text-slate ml-2 shrink-0">
                                {timeAgo(conv.lastAt)}
                              </span>
                            </div>
                            <div className="flex items-center justify-between mt-0.5">
                              <span className="text-xs text-slate truncate">
                                {conv.lastSenderId === currentUserId && (
                                  <span className="text-navy-muted">You: </span>
                                )}
                                {conv.isBlocked ? "Blocked" : conv.lastMessage}
                              </span>
                              {conv.unreadCount > 0 && (
                                <span className="ml-2 inline-flex items-center justify-center min-w-[18px] h-[18px] rounded-md bg-coral text-snow text-[10px] font-bold px-1 shrink-0">
                                  {conv.unreadCount}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                      </button>
                    ))
                  )}
                </div>
              </>
            )}

            {/* ── Requests Tab ── */}
            {sidebarTab === "requests" && (
              <div className="flex-1 overflow-y-auto">
                {loadingRequests ? (
                  <div className="flex items-center justify-center py-12">
                    <div className="w-8 h-8 border-4 border-lime border-t-transparent rounded-full animate-spin" />
                  </div>
                ) : msgRequests.length === 0 && connRequests.length === 0 ? (
                  <div className="flex flex-col items-center justify-center py-12 px-6 text-center">
                    <div className="w-14 h-14 rounded-2xl bg-teal-light flex items-center justify-center mb-3">
                      <svg aria-hidden="true" className="w-7 h-7 text-teal" viewBox="0 0 24 24" fill="currentColor">
                        <path d="M6.25 6.375a4.125 4.125 0 1 1 8.25 0 4.125 4.125 0 0 1-8.25 0ZM3.25 19.125a7.125 7.125 0 0 1 14.25 0v.003l-.001.119a.75.75 0 0 1-.363.63 13.067 13.067 0 0 1-6.761 1.873c-2.472 0-4.786-.684-6.76-1.873a.75.75 0 0 1-.364-.63l-.001-.122ZM19.75 7.5a.75.75 0 0 0-1.5 0v2.25H16a.75.75 0 0 0 0 1.5h2.25v2.25a.75.75 0 0 0 1.5 0v-2.25H22a.75.75 0 0 0 0-1.5h-2.25V7.5Z" />
                      </svg>
                    </div>
                    <p className="font-bold text-navy text-sm">No pending requests</p>
                    <p className="text-slate text-xs mt-1">
                      Connection and message requests will appear here
                    </p>
                  </div>
                ) : (
                  <>
                    {/* Message Requests */}
                    {msgRequests.length > 0 && (
                      <div>
                        <div className="px-3 pt-3 pb-1">
                          <span className="text-label text-slate">Message Requests</span>
                        </div>
                        {msgRequests.map((req) => (
                          <div key={req.requestId} className="px-3 py-3 border-b border-cloud">
                            <div className="flex items-start gap-2.5">
                              <div className="w-9 h-9 rounded-full bg-sunny-light border-[2px] border-navy flex items-center justify-center shrink-0">
                                <span className="font-display font-black text-[10px] text-navy">
                                  {initials(req.user.name)}
                                </span>
                              </div>
                              <div className="min-w-0 flex-1">
                                <div className="font-bold text-xs text-navy">{req.user.name}</div>
                                <div className="text-[10px] text-slate">{req.user.email}</div>
                                {req.message && (
                                  <p className="mt-1.5 text-xs text-navy bg-ghost rounded-lg px-2.5 py-1.5 italic">
                                    &ldquo;{req.message}&rdquo;
                                  </p>
                                )}
                                <div className="flex gap-2 mt-2">
                                  <button
                                    onClick={() => respondMessageRequest(req.requestId, "accept")}
                                    className="text-[10px] font-bold bg-lime text-navy px-3 py-1 rounded-lg border-[2px] border-navy press-2 press-navy"
                                  >
                                    Accept
                                  </button>
                                  <button
                                    onClick={() => respondMessageRequest(req.requestId, "decline")}
                                    className="text-[10px] font-bold bg-ghost text-navy px-3 py-1 rounded-lg border-[2px] border-cloud hover:border-coral hover:bg-coral-light transition-colors"
                                  >
                                    Decline
                                  </button>
                                </div>
                              </div>
                              <span className="text-[9px] text-slate shrink-0">{timeAgo(req.createdAt)}</span>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Connection Requests */}
                    {connRequests.length > 0 && (
                      <div>
                        <div className="px-3 pt-3 pb-1">
                          <span className="text-label text-slate">Connection Requests</span>
                        </div>
                        {connRequests.map((req) => (
                          <div key={req.requestId} className="px-3 py-3 border-b border-cloud">
                            <div className="flex items-center gap-2.5">
                              <div className="w-9 h-9 rounded-full bg-lavender-light border-[2px] border-navy flex items-center justify-center shrink-0">
                                <span className="font-display font-black text-[10px] text-navy">
                                  {initials(req.user.name)}
                                </span>
                              </div>
                              <div className="min-w-0 flex-1">
                                <div className="font-bold text-xs text-navy">{req.user.name}</div>
                                <div className="text-[10px] text-slate">{req.user.email}</div>
                              </div>
                              <div className="flex gap-1.5 shrink-0">
                                <button
                                  onClick={() => respondConnection(req.requestId, "accept")}
                                  className="text-[10px] font-bold bg-lime text-navy px-2.5 py-1 rounded-lg border-[2px] border-navy press-2 press-navy"
                                >
                                  Accept
                                </button>
                                <button
                                  onClick={() => respondConnection(req.requestId, "decline")}
                                  className="text-[10px] font-bold bg-ghost text-navy px-2.5 py-1 rounded-lg border-[2px] border-cloud hover:border-coral transition-colors"
                                >
                                  Decline
                                </button>
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </>
                )}
              </div>
            )}

            {/* ── Connections Tab ── */}
            {sidebarTab === "connections" && (
              <div className="flex-1 overflow-y-auto">
                {loadingConnections ? (
                  <div className="flex items-center justify-center py-12">
                    <div className="w-8 h-8 border-4 border-lime border-t-transparent rounded-full animate-spin" />
                  </div>
                ) : connections.length === 0 ? (
                  <div className="flex flex-col items-center justify-center py-12 px-6 text-center">
                    <div className="w-14 h-14 rounded-2xl bg-lime-light flex items-center justify-center mb-3">
                      <svg aria-hidden="true" className="w-7 h-7 text-lime-dark" viewBox="0 0 24 24" fill="currentColor">
                        <path d="M8.25 6.75a3.75 3.75 0 1 1 7.5 0 3.75 3.75 0 0 1-7.5 0ZM15.75 9.75a3 3 0 1 1 6 0 3 3 0 0 1-6 0ZM2.25 9.75a3 3 0 1 1 6 0 3 3 0 0 1-6 0ZM6.31 15.117A6.745 6.745 0 0 1 12 12a6.745 6.745 0 0 1 6.709 7.498.75.75 0 0 1-.372.568A12.696 12.696 0 0 1 12 21.75c-2.305 0-4.47-.612-6.337-1.684a.75.75 0 0 1-.372-.568 6.787 6.787 0 0 1 1.019-4.38Z" clipRule="evenodd" />
                      </svg>
                    </div>
                    <p className="font-bold text-navy text-sm">No connections yet</p>
                    <p className="text-slate text-xs mt-1">
                      Search for students and send connection requests
                    </p>
                  </div>
                ) : (
                  connections.map((conn) => (
                    <div
                      key={conn.connectionId}
                      className="flex items-center gap-2.5 px-3 py-3 border-b border-cloud hover:bg-ghost/50 transition-colors"
                    >
                      <button
                        onClick={() => startConversation(conn.user)}
                        className="flex items-center gap-2.5 min-w-0 flex-1 text-left"
                      >
                        <div className="w-9 h-9 rounded-full bg-teal-light border-[2px] border-navy flex items-center justify-center shrink-0">
                          <span className="font-display font-black text-[10px] text-navy">
                            {initials(conn.user.name)}
                          </span>
                        </div>
                        <div className="min-w-0">
                          <div className="font-bold text-xs text-navy truncate">{conn.user.name}</div>
                          <div className="text-[10px] text-slate truncate">{conn.user.email}</div>
                        </div>
                      </button>
                      <button
                        onClick={() => handleRemoveConnection(conn.user.id)}
                        className="text-[9px] font-bold text-slate hover:text-coral px-1.5 py-0.5 rounded transition-colors shrink-0"
                        title="Remove connection"
                      >
                        Remove
                      </button>
                    </div>
                  ))
                )}
              </div>
            )}
          </div>

          {/* ═══ THREAD ═══ */}
          <div
            className={`flex-1 flex flex-col bg-white border-2 border-[#070707] overflow-hidden ${
              showThread ? "flex" : "hidden md:flex"
            }`}
          >
            {selectedConv ? (
              <>
                {/* Thread header */}
                <div className="px-4 py-3 border-b-[2px] border-cloud flex items-center gap-3">
                  <button
                    onClick={() => setShowThread(false)}
                    className="md:hidden p-1 rounded-lg hover:bg-ghost transition-colors"
                    aria-label="Back to conversations"
                  >
                    <svg aria-hidden="true" className="w-5 h-5 text-navy" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                      <path d="M15 19l-7-7 7-7" />
                    </svg>
                  </button>
                  <div className={`w-9 h-9 rounded-full border-[2px] border-navy flex items-center justify-center shrink-0 ${
                    isBlocked ? "bg-cloud" : "bg-teal-light"
                  }`}>
                    <span className="font-display font-black text-xs text-navy">
                      {initials(otherUser?.name || selectedConv.otherUserName)}
                    </span>
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="font-bold text-sm text-navy truncate">
                      {otherUser?.name || selectedConv.otherUserName}
                    </div>
                    <div className="text-[10px] text-slate">
                      {otherTyping ? (
                        <span className="text-teal font-medium animate-pulse">typing...</span>
                      ) : conversationMutedUntil ? (
                        <span className="text-slate">Conversation muted until {formatDateTimeShort(conversationMutedUntil)}</span>
                      ) : isBlocked
                        ? blockedByMe
                          ? "You blocked this user"
                          : "This user has blocked you"
                        : selectedUserOnline
                          ? "Online now"
                          : selectedUserLastSeenLabel
                            ? selectedUserLastSeenLabel
                        : isConnected
                          ? (<div className="flex items-center gap-1.5"><div className="w-2.5 h-2.5 rounded-full bg-[#10B981] border border-navy shadow-[1px_1px_0_0_#000]"></div><span className="text-[#10B981] font-bold tracking-tight">Online now</span></div>)
                          : "Not connected"}
                    </div>
                  </div>
                  {/* Action buttons */}
                  <div className="hidden lg:flex items-center gap-1 shrink-0">
                    {/* Message search */}
                    <button
                      onClick={() => setInChatSearchOpen(true)}
                      className="p-1.5 rounded-lg text-slate hover:text-navy hover:bg-ghost transition-colors"
                      title="Search in chat"
                    >
                      <svg aria-hidden="true" className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                        <circle cx="11" cy="11" r="8" />
                        <path d="M21 21l-4.35-4.35" />
                      </svg>
                    </button>
                    {/* Pinned messages */}
                    <button
                      onClick={() => { setPinnedOpen(true); fetchPinned(); }}
                      className="p-1.5 rounded-lg text-slate hover:text-navy hover:bg-ghost transition-colors"
                      title="Pinned messages"
                    >
                      <svg aria-hidden="true" className="w-4 h-4" viewBox="0 0 24 24" fill="currentColor">
                        <path d="M16 4a1 1 0 00-1.4.2L12 8l-2.6-3.8A1 1 0 008 4a1 1 0 00-1 1v6.28l-2.6 3.12a1 1 0 00.2 1.4 1 1 0 00.6.2H11v5a1 1 0 002 0v-5h5.8a1 1 0 00.6-.2 1 1 0 00.2-1.4L17 11.28V5a1 1 0 00-1-1z" />
                      </svg>
                    </button>
                    {/* Report */}
                    {!isBlocked && (
                      <button
                        onClick={() => setReportModal(true)}
                        className="p-1.5 rounded-lg text-slate hover:text-coral hover:bg-coral-light transition-colors"
                        title="Report user"
                      >
                        <svg aria-hidden="true" className="w-4 h-4" viewBox="0 0 24 24" fill="currentColor">
                          <path fillRule="evenodd" d="M3 2.25a.75.75 0 0 1 .75.75v.54l1.838-.46a9.75 9.75 0 0 1 6.725.738l.108.054a8.25 8.25 0 0 0 5.58.652l3.109-.732a.75.75 0 0 1 .917.81 47.784 47.784 0 0 0 .005 10.337.75.75 0 0 1-.574.812l-3.114.733a9.75 9.75 0 0 1-6.594-.77l-.108-.054a8.25 8.25 0 0 0-5.69-.625l-1.81.452A.75.75 0 0 1 3 14.175V3a.75.75 0 0 1 .75-.75Z" clipRule="evenodd" />
                        </svg>
                      </button>
                    )}
                    {conversationMutedUntil ? (
                      <button
                        onClick={() => { void unmuteConversation(); }}
                        className="text-[10px] font-bold text-teal bg-teal-light px-2 py-1 rounded-lg hover:bg-teal/20 transition-colors"
                      >
                        Unmute
                      </button>
                    ) : (
                      <div className="flex items-center gap-1">
                        <button
                          onClick={() => { void muteConversation(8); }}
                          className="text-[10px] font-bold text-navy bg-ghost px-2 py-1 rounded-lg hover:bg-cloud transition-colors"
                          title="Mute for 8 hours"
                        >
                          8h
                        </button>
                        <button
                          onClick={() => { void muteConversation(24); }}
                          className="text-[10px] font-bold text-navy bg-ghost px-2 py-1 rounded-lg hover:bg-cloud transition-colors"
                          title="Mute for 24 hours"
                        >
                          24h
                        </button>
                        <button
                          onClick={() => { void muteConversation(168); }}
                          className="text-[10px] font-bold text-navy bg-ghost px-2 py-1 rounded-lg hover:bg-cloud transition-colors"
                          title="Mute for 7 days"
                        >
                          7d
                        </button>
                      </div>
                    )}
                    {/* Block / Unblock */}
                    {blockedByMe ? (
                      <button
                        onClick={() => handleUnblock(selectedConv.otherUserId)}
                        className="text-[10px] font-bold text-teal bg-teal-light px-2 py-1 rounded-lg hover:bg-teal/20 transition-colors"
                      >
                        Unblock
                      </button>
                    ) : !isBlocked ? (
                      <button
                        onClick={() =>
                          setBlockModal({
                            open: true,
                            userId: selectedConv.otherUserId,
                            name: otherUser?.name || selectedConv.otherUserName,
                          })
                        }
                        className="p-1.5 rounded-lg text-slate hover:text-coral hover:bg-coral-light transition-colors"
                        title="Block user"
                      >
                        <svg aria-hidden="true" className="w-4 h-4" viewBox="0 0 24 24" fill="currentColor">
                          <path fillRule="evenodd" d="M12 2.25c-5.385 0-9.75 4.365-9.75 9.75s4.365 9.75 9.75 9.75 9.75-4.365 9.75-9.75S17.385 2.25 12 2.25Zm-1.72 6.97a.75.75 0 1 0-1.06 1.06L10.94 12l-1.72 1.72a.75.75 0 1 0 1.06 1.06L12 13.06l1.72 1.72a.75.75 0 1 0 1.06-1.06L13.06 12l1.72-1.72a.75.75 0 1 0-1.06-1.06L12 10.94l-1.72-1.72Z" clipRule="evenodd" />
                        </svg>
                      </button>
                    ) : null}
                  </div>

                  <div className="relative lg:hidden shrink-0" data-thread-tools>
                    <button
                      onClick={() => setThreadToolsOpen((prev) => !prev)}
                      className="p-1.5 rounded-lg text-slate hover:text-navy hover:bg-ghost transition-colors"
                      aria-label="Thread tools"
                    >
                      <svg aria-hidden="true" className="w-5 h-5" viewBox="0 0 24 24" fill="currentColor">
                        <path d="M5.25 12a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3Zm6.75 0a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3Zm5.25 1.5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3Z" />
                      </svg>
                    </button>
                    {threadToolsOpen && (
                      <div className="absolute right-0 top-10 w-48 bg-snow border-[3px] border-navy rounded-xl shadow-[4px_4px_0_0_#000] z-30 py-1">
                        <button
                          onClick={() => { setInChatSearchOpen(true); setThreadToolsOpen(false); }}
                          className="w-full text-left px-3 py-2 text-sm text-navy hover:bg-ghost"
                        >
                          Search in chat
                        </button>
                        <button
                          onClick={() => { setPinnedOpen(true); fetchPinned(); setThreadToolsOpen(false); }}
                          className="w-full text-left px-3 py-2 text-sm text-navy hover:bg-ghost"
                        >
                          Pinned messages
                        </button>
                        {!isBlocked && (
                          <button
                            onClick={() => { setReportModal(true); setThreadToolsOpen(false); }}
                            className="w-full text-left px-3 py-2 text-sm text-navy hover:bg-ghost"
                          >
                            Report user
                          </button>
                        )}
                        {conversationMutedUntil ? (
                          <button
                            onClick={() => { void unmuteConversation(); setThreadToolsOpen(false); }}
                            className="w-full text-left px-3 py-2 text-sm text-teal hover:bg-ghost"
                          >
                            Unmute conversation
                          </button>
                        ) : (
                          <>
                            <button
                              onClick={() => { void muteConversation(8); setThreadToolsOpen(false); }}
                              className="w-full text-left px-3 py-2 text-sm text-navy hover:bg-ghost"
                            >
                              Mute 8 hours
                            </button>
                            <button
                              onClick={() => { void muteConversation(24); setThreadToolsOpen(false); }}
                              className="w-full text-left px-3 py-2 text-sm text-navy hover:bg-ghost"
                            >
                              Mute 24 hours
                            </button>
                            <button
                              onClick={() => { void muteConversation(168); setThreadToolsOpen(false); }}
                              className="w-full text-left px-3 py-2 text-sm text-navy hover:bg-ghost"
                            >
                              Mute 7 days
                            </button>
                          </>
                        )}
                        {blockedByMe ? (
                          <button
                            onClick={() => { handleUnblock(selectedConv.otherUserId); setThreadToolsOpen(false); }}
                            className="w-full text-left px-3 py-2 text-sm text-teal hover:bg-ghost"
                          >
                            Unblock user
                          </button>
                        ) : !isBlocked ? (
                          <button
                            onClick={() => {
                              setBlockModal({
                                open: true,
                                userId: selectedConv.otherUserId,
                                name: otherUser?.name || selectedConv.otherUserName,
                              });
                              setThreadToolsOpen(false);
                            }}
                            className="w-full text-left px-3 py-2 text-sm text-coral hover:bg-coral-light"
                          >
                            Block user
                          </button>
                        ) : null}
                      </div>
                    )}
                  </div>
                </div>

                  {inChatSearchOpen && (
                    <div className="flex items-center gap-2 px-4 py-2 border-b border-cloud bg-snow/90 backdrop-blur-md z-10 transition-all shrink-0">
                      <div className="relative flex-1 flex items-center bg-white border-2 border-cloud rounded-lg focus-within:border-navy focus-within:shadow-[2px_2px_0_0_#000] transition-all overflow-hidden">
                        <div className="pl-3 pr-2 text-slate">
                          <svg aria-hidden="true" className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}><circle cx="11" cy="11" r="8"/><path d="M21 21l-4.35-4.35"/></svg>
                        </div>
                        <input 
                          type="text" 
                          autoFocus
                          value={inChatQuery}
                          onChange={(e) => setInChatQuery(e.target.value)}
                          placeholder="Search in this conversation..."
                          className="flex-1 py-1.5 text-sm bg-transparent outline-none text-navy placeholder:text-slate"
                        />
                        {inChatMatches.length > 0 && (
                          <div className="text-xs text-slate font-medium pr-2 shrink-0">
                            {inChatCurrentIndex + 1} / {inChatMatches.length}
                          </div>
                        )}
                      </div>
                      
                      <div className="flex items-center gap-1 shrink-0">
                        <button 
                          onClick={prevMatch}
                          disabled={inChatMatches.length === 0}
                          className="p-1.5 rounded-md text-slate hover:text-navy hover:bg-ghost disabled:opacity-50 transition-colors"
                        >
                          <svg aria-hidden="true" className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}><path d="M18 15l-6-6-6 6"/></svg>
                        </button>
                        <button 
                          onClick={nextMatch}
                          disabled={inChatMatches.length === 0}
                          className="p-1.5 rounded-md text-slate hover:text-navy hover:bg-ghost disabled:opacity-50 transition-colors"
                        >
                          <svg aria-hidden="true" className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}><path d="M6 9l6 6 6-6"/></svg>
                        </button>
                        <button 
                          onClick={() => { setInChatSearchOpen(false); setInChatQuery(""); }}
                          className="p-1.5 rounded-md text-coral hover:bg-coral-light transition-colors ml-1"
                        >
                          <svg aria-hidden="true" className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}><path d="M18 6L6 18M6 6l12 12"/></svg>
                        </button>
                      </div>
                    </div>
                  )}
                  

                  {/* Mentorship context strip (auto-hides for normal peer DMs) */}
                  {selectedConv?.otherUserId && (
                    <MentorshipContextStrip
                      peerId={selectedConv.otherUserId}
                      onUpdated={() => {
                        if (selectedConv.otherUserId) {
                          void fetchMessages(selectedConv.otherUserId);
                        }
                      }}
                    />
                  )}

                {/* Messages area */}
                <div className="relative flex-1 min-h-0 flex flex-col">
                <div
                  ref={messagesScrollRef}
                  onScroll={(e) => {
                    const el = e.currentTarget;
                    const distFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
                    setShowScrollDown(distFromBottom > 180);
                  }}
                  className="flex-1 overflow-y-auto px-4 py-4 bg-[#F7F7F7]"
                >
                  {loadingMsgs ? (
                    <div className="flex items-center justify-center h-full">
                      <div className="w-7 h-7 border-2 border-[#070707] border-t-[#F02B42] animate-spin" />
                    </div>
                  ) : messages.length === 0 ? (
                    <div className="flex flex-col items-center justify-center h-full text-center px-4">
                      <p className="font-display font-bold text-[#070707] text-base">Start the conversation</p>
                      <p className="text-black/55 text-xs mt-1 max-w-sm">
                        {isConnected
                          ? `Say hello to ${otherUser?.name || selectedConv.otherUserName}`
                          : "You're not connected yet — your first message sends as a request."}
                      </p>
                      <div className="flex flex-wrap justify-center gap-2 mt-4 max-w-md">
                        {(isConvAlumni(selectedConv) ? ALUMNI_CHAT_STARTERS : PEER_CHAT_STARTERS).map((starter) => (
                          <button
                            key={starter}
                            type="button"
                            onClick={() => setNewMessage(starter)}
                            className="px-3 py-1.5 bg-white border border-black/25 text-xs text-[#070707] hover:border-[#070707] transition-colors"
                          >
                            {starter}
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : (
                    groupedMessages.map((group) => (
                      <div key={group.date}>
                        <div className="flex items-center gap-3 my-4">
                          <div className="flex-1 h-px bg-black/15" />
                          <span className="font-mono text-[9px] text-black/50 font-bold uppercase tracking-wider">
                            {group.date}
                          </span>
                          <div className="flex-1 h-px bg-black/15" />
                        </div>

                        {group.msgs.map((msg, msgIdx) => {
                          const isMine = msg.senderId === currentUserId;
                          const isDeleted = !!msg.deletedAt;
                          const prevMsg = msgIdx > 0 ? group.msgs[msgIdx - 1] : null;
                          const nextMsg = msgIdx < group.msgs.length - 1 ? group.msgs[msgIdx + 1] : null;
                          const prevSameSender = !!prevMsg && prevMsg.senderId === msg.senderId;
                          const nextSameSender = !!nextMsg && nextMsg.senderId === msg.senderId;
                          const isLastMyMsg =
                            isMine &&
                            msgIdx === group.msgs.length - 1 &&
                            group === groupedMessages[groupedMessages.length - 1];

                          // Group reactions by emoji
                          const reactionGroups: { emoji: string; count: number; myReaction: boolean }[] = [];
                          if (msg.reactions?.length) {
                            const map = new Map<string, { count: number; mine: boolean }>();
                            for (const r of msg.reactions) {
                              const existing = map.get(r.emoji) || { count: 0, mine: false };
                              existing.count++;
                              if (r.userId === currentUserId) existing.mine = true;
                              map.set(r.emoji, existing);
                            }
                            map.forEach((v, emoji) => reactionGroups.push({ emoji, count: v.count, myReaction: v.mine }));
                          }

                          const bubbleShapeClass = isMine
                            ? `border border-[#070707] ${!nextSameSender ? "border-r-2" : ""}`
                            : `border border-[#070707] ${!nextSameSender ? "border-l-2" : ""}`;

                          return (
                            <div
                              key={msg.id}
                              ref={(el) => {
                                messageRefs.current[msg.id] = el;
                              }}
                              className={`flex ${prevSameSender ? "mb-1" : "mt-3 mb-1.5"} group relative select-none ${isMine ? "justify-end" : "justify-start"}`}
                              style={{
                                transform: swipeOffsets[msg.id] ? `translateX(${swipeOffsets[msg.id]}px)` : undefined,
                                transition: swipeOffsets[msg.id] ? "none" : "transform 0.2s ease-out",
                              }}
                              onTouchStart={(e) => handleTouchStart(e, msg.id, isDeleted)}
                              onTouchMove={handleTouchMove}
                              onTouchEnd={handleTouchEnd}
                              onContextMenu={(e) => handleMsgContextMenu(e, msg.id, isDeleted)}
                              onClick={() => handleMsgClick(msg.id, isDeleted)}
                              data-msg-bubble
                            >
                              {/* Swipe-to-reply indicator */}
                              {swipeOffsets[msg.id] && swipeOffsets[msg.id] > 15 && (
                                <div
                                  className={`absolute left-0 top-1/2 -translate-y-1/2 -translate-x-full flex items-center justify-center transition-opacity ${
                                    swipeOffsets[msg.id] >= SWIPE_THRESHOLD ? "opacity-100" : "opacity-40"
                                  }`}
                                  style={{ marginLeft: "-8px" }}
                                >
                                  <div className={`w-8 h-8 rounded-full flex items-center justify-center transition-colors ${
                                    swipeOffsets[msg.id] >= SWIPE_THRESHOLD ? "bg-lime text-navy" : "bg-cloud text-slate"
                                  }`}>
                                    <svg aria-hidden="true" className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5}>
                                      <path d="M9 17l-5-5 5-5M4 12h16" />
                                    </svg>
                                  </div>
                                </div>
                              )}

                              <div className={`max-w-[75%] ${isMine ? "items-end" : "items-start"} flex flex-col`}>
                                {/* Reply preview */}
                                {msg.replyTo && !isDeleted && (
                                  <button
                                    type="button"
                                    onClick={() => jumpToMessage(msg.replyTo?.id)}
                                    className={`text-left w-fit max-w-[90%] text-[10px] mb-2 px-3 py-1.5 rounded-xl ${isMine ? "rounded-br-sm" : "rounded-bl-sm"} border-[2px] border-navy shadow-[2px_2px_0_0_#000] hover:-translate-y-0.5 transition-transform ${
                                      isMine ? "bg-lavender/90 text-snow self-end" : "bg-snow text-navy self-start"
                                    }`}
                                  >
                                    <span className={`font-bold ${isMine ? "text-snow" : "text-navy-muted"}`}>
                                      {msg.replyTo.senderId === currentUserId ? "You" : msg.replyTo.senderName}
                                    </span>
                                    <p className={`truncate max-w-[200px] ${isMine ? "text-snow/80" : "text-slate"}`}>
                                      {msg.replyTo.content || (msg.replyTo.hasAttachment ? "Attachment" : "")}
                                    </p>
                                  </button>
                                )}

                                {/* Pin indicator */}
                                {msg.isPinned && !isDeleted && (
                                  <div className={`flex w-fit items-center gap-1 text-[9px] border-[1px] shadow-[1px_1px_0_0_rgba(0,0,0,0.05)] px-2 py-0.5 rounded-full font-bold mb-1 ${
                                    isMine ? "bg-lavender/90 text-sunny border-navy/20 self-end" : "bg-white text-sunny border-cloud self-start"
                                  }`}>
                                    <svg aria-hidden="true" className="w-3 h-3" viewBox="0 0 24 24" fill="currentColor">
                                      <path d="M16 4a1 1 0 00-1.4.2L12 8l-2.6-3.8A1 1 0 008 4a1 1 0 00-1 1v6.28l-2.6 3.12a1 1 0 00.2 1.4 1 1 0 00.6.2H11v5a1 1 0 002 0v-5h5.8a1 1 0 00.6-.2 1 1 0 00.2-1.4L17 11.28V5a1 1 0 00-1-1z" />
                                    </svg>
                                    Pinned
                                  </div>
                                )}

                                <div
                                                                      className={`px-4 py-3 relative ${bubbleShapeClass} ${highlightedMessageId === msg.id || inChatMatches[inChatCurrentIndex] === msg.id ? "ring-2 ring-navy shadow-[4px_4px_0_0_#000]" : "shadow-[2px_2px_0_0_rgba(0,0,0,0.1)]"} ${
                                      isDeleted
                                        ? "bg-cloud/50 text-slate italic"
                                        : isMine
                                          ? "bg-lavender text-snow border-[1px] border-navy/20"
                                          : "bg-white text-navy border-[1px] border-cloud"
                                    } transition-all`}
                                >
                                  {/* Desktop action bar (click-triggered, persistent) — hidden on touch */}
                                  {activeMsgId === msg.id && !isDeleted && (
                                    <div
                                      className={`absolute -top-9 hidden md:flex items-center gap-0.5 bg-snow border-[2px] border-navy rounded-xl shadow-[3px_3px_0_0_#000] px-1 py-0.5 z-10 ${
                                        isMine ? "right-0" : "left-0"
                                      }`}
                                      data-msg-actions
                                      onClick={(e) => e.stopPropagation()}
                                    >
                                      {/* React */}
                                      <button
                                        onClick={(e) => { e.stopPropagation(); setEmojiPickerMsgId(emojiPickerMsgId === msg.id ? null : msg.id); }}
                                        className="p-1 rounded-lg hover:bg-ghost text-slate hover:text-navy transition-colors"
                                        title="React"
                                      >
                                        <svg aria-hidden="true" className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                                          <circle cx="12" cy="12" r="10" />
                                          <path d="M8 14s1.5 2 4 2 4-2 4-2M9 9h.01M15 9h.01" />
                                        </svg>
                                      </button>
                                      {/* Reply */}
                                      <button
                                        onClick={(e) => { e.stopPropagation(); setReplyTo(msg); setActiveMsgId(null); }}
                                        className="p-1 rounded-lg hover:bg-ghost text-slate hover:text-navy transition-colors"
                                        title="Reply"
                                      >
                                        <svg aria-hidden="true" className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                                          <path d="M9 17l-5-5 5-5M4 12h16" />
                                        </svg>
                                      </button>
                                      {/* Pin/Unpin */}
                                      <button
                                        onClick={(e) => { e.stopPropagation(); handlePinMessage(msg.id, !!msg.isPinned); setActiveMsgId(null); }}
                                        className="p-1 rounded-lg hover:bg-ghost text-slate hover:text-navy transition-colors"
                                        title={msg.isPinned ? "Unpin" : "Pin"}
                                      >
                                        <svg aria-hidden="true" className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="currentColor">
                                          <path d="M16 4a1 1 0 00-1.4.2L12 8l-2.6-3.8A1 1 0 008 4a1 1 0 00-1 1v6.28l-2.6 3.12a1 1 0 00.2 1.4 1 1 0 00.6.2H11v5a1 1 0 002 0v-5h5.8a1 1 0 00.6-.2 1 1 0 00.2-1.4L17 11.28V5a1 1 0 00-1-1z" />
                                        </svg>
                                      </button>
                                      {/* Delete */}
                                      <button
                                        onClick={(e) => { e.stopPropagation(); handleDeleteMessage(msg.id, 'me'); setActiveMsgId(null); }}
                                        className="p-1 rounded-lg hover:bg-coral-light text-slate hover:text-coral transition-colors"
                                        title="Delete for me"
                                      >
                                        <svg aria-hidden="true" className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                                          <path d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                                        </svg>
                                      </button>
                                      {isMine && !isDeleted && (
                                        <button
                                          onClick={(e) => { e.stopPropagation(); handleDeleteMessage(msg.id, 'everyone'); setActiveMsgId(null); }}
                                          className="p-1 rounded-lg hover:bg-coral text-slate hover:text-snow transition-colors"
                                          title="Delete for everyone"
                                        >
                                          <svg aria-hidden="true" className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                                            <path d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                                          </svg>
                                        </button>
                                      )}
                                    </div>
                                  )}

                                  {/* Emoji picker (attached to the action bar) */}
                                  {emojiPickerMsgId === msg.id && (
                                    <>
                                      <div
                                        className={`absolute -top-[4.25rem] hidden md:flex items-center gap-1 bg-snow border-[2px] border-navy rounded-xl shadow-[4px_4px_0_0_#000] px-2 py-1.5 z-20 ${
                                          isMine ? "right-0" : "left-0"
                                        }`}
                                        data-msg-actions
                                        onClick={(e) => e.stopPropagation()}
                                      >
                                        {["👍", "❤️", "😂", "😮", "😢", "🔥", "👎", "🎉"].map((emoji) => (
                                          <button
                                            key={emoji}
                                            onClick={(e) => { e.stopPropagation(); handleReaction(msg.id, emoji); setActiveMsgId(null); }}
                                            className="text-base hover:scale-125 transition-transform p-0.5"
                                          >
                                            {emoji}
                                          </button>
                                        ))}
                                      </div>
                                      <div
                                        className="fixed inset-x-3 bottom-3 md:hidden flex items-center justify-center gap-1 bg-snow border-[3px] border-navy rounded-xl shadow-[5px_5px_0_0_#000] px-3 py-2 z-40"
                                        data-msg-actions
                                        onClick={(e) => e.stopPropagation()}
                                      >
                                        {["👍", "❤️", "😂", "😮", "😢", "🔥", "👎", "🎉"].map((emoji) => (
                                          <button
                                            key={emoji}
                                            onClick={(e) => { e.stopPropagation(); handleReaction(msg.id, emoji); setActiveMsgId(null); }}
                                            className="text-xl active:scale-90 transition-transform p-0.5"
                                          >
                                            {emoji}
                                          </button>
                                        ))}
                                      </div>
                                    </>
                                  )}

                                  {isDeleted ? (
                                    <p className="text-sm">This message was deleted</p>
                                  ) : (
                                    <>
                                      {/* Attachments */}
                                      {msg.attachments && msg.attachments.length > 0 && (
                                        <div className="mb-1">
                                          {msg.attachments.map((att, i) => (
                                            att.resourceType === "image" ? (
                                              <button key={i} type="button" onClick={() => setAttachmentPreview(att)} className="block w-full text-left focus:outline-none">
                                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                                <img
                                                  src={att.url}
                                                  alt={att.name}
                                                  className="max-w-full max-h-56 rounded-xl border-[2px] border-cloud object-cover hover:opacity-90 transition-opacity cursor-zoom-in"
                                                />
                                              </button>
                                            ) : att.type?.startsWith("audio/") ? (
                              <div key={i} className="flex flex-col gap-2">
                                <AudioWaveformPlayer attachment={att} />
                                {msg.transcription && (
                                  <div className={`p-2.5 rounded-xl border-[1px] text-[11px] leading-relaxed ${isMine ? "bg-snow/10 border-snow/20 text-snow/90" : "bg-ghost border-cloud text-navy-muted"}`}>
                                    <span className="font-bold mr-1 opacity-75">Transcript:</span>
                                    {msg.transcription}
                                  </div>
                                )}
                              </div>
                            ) : (
                                              <a
                                                key={i}
                                                href={att.url}
                                                target="_blank"
                                                rel="noopener noreferrer"
                                                className="flex items-center gap-2 px-3 py-2 bg-snow/50 rounded-xl border-[2px] border-cloud hover:border-navy transition-colors"
                                              >
                                                <svg aria-hidden="true" className="w-4 h-4 text-lavender shrink-0" viewBox="0 0 24 24" fill="currentColor">
                                                  <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8l-6-6z" />
                                                  <path d="M14 2v6h6" />
                                                </svg>
                                                <div className="min-w-0">
                                                  <div className="text-xs font-bold text-navy truncate">{att.name}</div>
                                                  <div className="text-[9px] text-slate">
                                                    {att.size < 1024 ? `${att.size}B` : att.size < 1048576 ? `${(att.size / 1024).toFixed(1)}KB` : `${(att.size / 1048576).toFixed(1)}MB`}
                                                  </div>
                                                </div>
                                              </a>
                                            )
                                          ))}
                                        </div>
                                      )}
                                      {/* Text content */}
                                      {msg.content && (
                                        <p className={`text-sm whitespace-pre-wrap break-words leading-relaxed ${isMine && !isDeleted ? "text-snow" : "text-navy"}`}>
                                          {inChatQuery ? renderHighlightedContent(msg.content, inChatQuery, msg.id) : msg.content}
                                        </p>
                                      )}
                                    </>
                                  )}
                                  <div className={`flex items-center gap-1 mt-1 ${isMine ? "justify-end" : "justify-start"}`}>
                                    <span className="text-[10px] text-navy-muted">
                                      {formatTime(msg.createdAt)}
                                    </span>
                                    {isMine && !isDeleted && (
                                      <>
                                        {(() => {
                                          const isReadMsg = !!msg.isRead;
                                          const isDeliveredMsg = isReadMsg || !!msg.deliveredAt;
                                          if (!isDeliveredMsg) {
                                            return (
                                              <svg
                                                className="w-3 h-3 text-navy-muted"
                                                viewBox="0 0 24 24"
                                                fill="none"
                                                stroke="currentColor"
                                                strokeWidth={2.5}
                                                aria-label="Sent"
                                              >
                                                <path d="M20 6L9 17l-5-5" />
                                              </svg>
                                            );
                                          }
                                          return (
                                            <svg
                                              className={`w-3 h-3 ${isReadMsg ? "text-teal" : "text-navy-muted"}`}
                                              viewBox="0 0 24 24"
                                              fill="none"
                                              stroke="currentColor"
                                              strokeWidth={2.5}
                                              aria-label={isReadMsg ? "Read" : "Delivered"}
                                            >
                                              <path d="M18 7l-8.5 8.5L5 11M22 7l-8.5 8.5" />
                                            </svg>
                                          );
                                        })()}
                                        {msg.readAt && isLastMyMsg && (
                                          <span className="text-[9px] text-teal ml-0.5">
                                            Seen {formatTime(msg.readAt)}
                                          </span>
                                        )}
                                      </>
                                    )}
                                  </div>
                                </div>

                                {/* Reactions bar */}
                                {reactionGroups.length > 0 && (
                                  <div className={`flex flex-wrap gap-1 mt-1 ${isMine ? "justify-end" : "justify-start"}`}>
                                    {reactionGroups.map((rg) => (
                                      <button
                                        key={rg.emoji}
                                        onClick={() => handleReaction(msg.id, rg.emoji)}
                                        className={`inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-full border-[2px] border-navy shadow-[2px_2px_0_0_#000] transition-transform hover:-translate-y-0.5 font-bold ${
                                          rg.myReaction
                                            ? "bg-sunny text-navy"
                                            : isMine ? "bg-lavender text-snow" : "bg-snow text-navy"
                                        }`}
                                      >
                                        <span>{rg.emoji}</span>
                                        {rg.count > 1 && <span className="font-bold">{rg.count}</span>}
                                      </button>
                                    ))}
                                  </div>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    ))
                  )}
                  <div ref={messagesEndRef} />

                  {/* Context menu (long-press on mobile / right-click on desktop) */}
                  {contextMenu && (() => {
                    const ctxMsg = messages.find((m) => m.id === contextMenu.msgId);
                    if (!ctxMsg || ctxMsg.deletedAt) return null;
                    const isMineCtx = ctxMsg.senderId === currentUserId;
                    const menuPos = getContextMenuPosition(contextMenu.x, contextMenu.y);
                    return (
                      <div
                        className="fixed inset-0 z-50"
                        onClick={() => setContextMenu(null)}
                        onContextMenu={(e) => e.preventDefault()}
                      >
                        {/* Backdrop (mobile only) */}
                        <div className="absolute inset-0 bg-navy/10 md:bg-transparent" />
                        <div
                          data-msg-context-menu
                          className="absolute bg-snow border-[3px] border-navy rounded-2xl shadow-[5px_5px_0_0_#000] py-2 z-50 animate-fade-in origin-top-left"
                          style={{
                            left: menuPos.left,
                            top: menuPos.top,
                            width: menuPos.width,
                            animation: "popIn 0.25s cubic-bezier(0.34, 1.56, 0.64, 1) forwards"
                          }}
                          onClick={(e) => e.stopPropagation()}
                        >
                          <style>{`
                            @keyframes popIn {
                              0% { opacity: 0; transform: scale(0.9) translateY(10px); }
                              100% { opacity: 1; transform: scale(1) translateY(0); }
                            }
                            .stagger-item { opacity: 0; animation: fadeIn 0.2s ease forwards; }
                            @keyframes fadeIn { to { opacity: 1; transform: translateX(0); } }
                          `}</style>

                          {/* Quick reactions row */}
                          <div className="flex items-center gap-1 px-3 py-2 border-b border-cloud stagger-item" style={{ animationDelay: '0.05s' }}>
                            {["👍", "❤️", "😂", "😮", "🔥", "🎉"].map((emoji) => (
                              <button
                                key={emoji}
                                onClick={() => { handleReaction(contextMenu.msgId, emoji); setContextMenu(null); }}
                                className="text-xl hover:scale-125 active:scale-90 transition-transform p-1"
                              >
                                {emoji}
                              </button>
                            ))}
                          </div>

                          {/* Reply */}
                          <button
                            onClick={() => { setReplyTo(ctxMsg); setContextMenu(null); }}
                            className="w-full flex items-center gap-3 px-4 py-2.5 text-sm text-navy hover:bg-ghost transition-colors stagger-item"
                            style={{ animationDelay: '0.1s' }}
                          >
                            <svg aria-hidden="true" className="w-4 h-4 text-slate" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                              <path d="M9 17l-5-5 5-5M4 12h16" />
                            </svg>
                            Reply
                          </button>

                          {/* Copy */}
                          {ctxMsg.content && (
                            <button
                              onClick={() => { navigator.clipboard.writeText(ctxMsg.content); toast.success("Copied to clipboard"); setContextMenu(null); }}
                              className="w-full flex items-center gap-3 px-4 py-2.5 text-sm text-navy hover:bg-ghost transition-colors stagger-item"
                              style={{ animationDelay: '0.15s' }}
                            >
                              <svg aria-hidden="true" className="w-4 h-4 text-slate" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                                <path d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z" />
                              </svg>
                              Copy text
                            </button>
                          )}

                          {/* React (more options) */}
                          <button
                            onClick={() => { setEmojiPickerMsgId(contextMenu.msgId); setActiveMsgId(contextMenu.msgId); setContextMenu(null); }}
                            className="w-full flex items-center gap-3 px-4 py-2.5 text-sm text-navy hover:bg-ghost transition-colors stagger-item"
                            style={{ animationDelay: '0.2s' }}
                          >
                            <svg aria-hidden="true" className="w-4 h-4 text-slate" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                              <circle cx="12" cy="12" r="10" />
                              <path d="M8 14s1.5 2 4 2 4-2 4-2M9 9h.01M15 9h.01" />
                            </svg>
                            More reactions
                          </button>

                          {/* Pin/Unpin */}
                          <button
                            onClick={() => { handlePinMessage(contextMenu.msgId, !!ctxMsg.isPinned); setContextMenu(null); }}
                            className="w-full flex items-center gap-3 px-4 py-2.5 text-sm text-navy hover:bg-ghost transition-colors stagger-item"
                            style={{ animationDelay: '0.25s' }}
                          >
                            <svg aria-hidden="true" className="w-4 h-4 text-slate" viewBox="0 0 24 24" fill="currentColor">
                              <path d="M16 4a1 1 0 00-1.4.2L12 8l-2.6-3.8A1 1 0 008 4a1 1 0 00-1 1v6.28l-2.6 3.12a1 1 0 00.2 1.4 1 1 0 00.6.2H11v5a1 1 0 002 0v-5h5.8a1 1 0 00.6-.2 1 1 0 00.2-1.4L17 11.28V5a1 1 0 00-1-1z" />
                            </svg>
                            {ctxMsg.isPinned ? "Unpin" : "Pin message"}
                          </button>

                          {/* Delete Options */}
                          <div className="h-px bg-cloud mx-2 my-1" />
                          <button
                            onClick={() => { handleDeleteMessage(contextMenu.msgId, 'me'); setContextMenu(null); }}
                            className="w-full flex items-center gap-3 px-4 py-2.5 text-sm text-coral hover:bg-coral-light transition-colors stagger-item"
                            style={{ animationDelay: '0.3s' }}
                          >
                            <svg aria-hidden="true" className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                              <path d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                            </svg>
                            Delete for me
                          </button>
                          
                          {isMineCtx && !ctxMsg.deletedAt && (
                            <button
                              onClick={() => { handleDeleteMessage(contextMenu.msgId, 'everyone'); setContextMenu(null); }}
                              className="w-full flex items-center gap-3 px-4 py-2.5 text-sm text-coral hover:bg-coral-light transition-colors stagger-item"
                              style={{ animationDelay: '0.35s' }}
                            >
                              <svg aria-hidden="true" className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                                <path d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                              </svg>
                              Delete for everyone
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })()}
                </div>

                {showScrollDown && (
                  <button
                    type="button"
                    onClick={() => {
                      messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
                      setShowScrollDown(false);
                    }}
                    className="absolute bottom-3 right-4 z-10 px-3 py-1.5 bg-[#0B0B0B] text-white border-2 border-[#070707] font-mono text-[10px] font-bold uppercase tracking-wider hover:bg-[#F02B42] transition-colors"
                  >
                    ↓ Latest
                  </button>
                )}
                </div>

                {/* Message input */}
                {isBlocked ? (
                  <div className="px-4 py-4 border-t-[2px] border-cloud text-center">
                    <p className="text-slate text-sm">
                      {blockedByMe
                        ? "You blocked this user. Unblock to resume chatting."
                        : "You can't reply to this conversation."}
                    </p>
                  </div>
                ) : muteInfo?.muted ? (
                  <div className="px-4 py-4 border-t-[2px] border-cloud text-center">
                    <p className="text-coral text-sm font-bold">Messaging suspended</p>
                  </div>
                ) : (
                  <div className="px-4 py-3 border-t-[2px] border-cloud">
                    {!isConnected && (
                      <div className="mb-2 flex items-center gap-2 px-3 py-1.5 bg-sunny-light rounded-xl">
                        <svg aria-hidden="true" className="w-3.5 h-3.5 text-sunny shrink-0" viewBox="0 0 24 24" fill="currentColor">
                          <path fillRule="evenodd" d="M2.25 12c0-5.385 4.365-9.75 9.75-9.75s9.75 4.365 9.75 9.75-4.365 9.75-9.75 9.75S2.25 17.385 2.25 12Zm8.706-1.442c1.146-.573 2.437.463 2.126 1.706l-.709 2.836.042-.02a.75.75 0 0 1 .67 1.34l-.04.022c-1.147.573-2.438-.463-2.127-1.706l.71-2.836-.042.02a.75.75 0 1 1-.671-1.34l.041-.022ZM12 9a.75.75 0 1 0 0-1.5.75.75 0 0 0 0 1.5Z" clipRule="evenodd" />
                        </svg>
                        <span className="text-[10px] text-navy-muted">
                          Not connected — this will be sent as a message request
                        </span>
                      </div>
                    )}

                    {recordingVoice && isRecordingLocked && (
                      <div className="mb-2 flex items-center justify-between gap-2 px-3 py-2 bg-teal-50 rounded-xl border-[2px] border-teal-200 shadow-sm animate-slide-up">
                        <div className="flex items-center gap-3">
                          <span className="relative flex h-3 w-3">
                            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-teal opacity-75"></span>
                            <span className="relative inline-flex rounded-full h-3 w-3 bg-teal"></span>
                          </span>
                          <p className="text-xs font-bold text-navy w-10">{Math.floor(recordingSeconds / 60)}:{String(recordingSeconds % 60).padStart(2, "0")}</p>
                          <canvas ref={visualizerCanvasRef} width={80} height={24} className="opacity-80" />
                        </div>
                        <div className="flex items-center gap-2">
                           <button type="button" onClick={() => stopVoiceRecording(true)} className="p-1.5 rounded-lg hover:bg-coral-light text-slate hover:text-coral transition-colors" title="Cancel">
                              <svg aria-hidden="true" className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}><path d="M3 6h18M19 6v14a2 2 0 01-2 2H7a2 2 0 01-2-2V6m3 0V4a2 2 0 012-2h4a2 2 0 012 2v2" /></svg>
                           </button>
                           <button type="button" onClick={() => stopVoiceRecording(false)} className="px-3 py-1 rounded-lg bg-teal border-[2px] border-navy text-snow text-[10px] font-bold press-1 press-black flex items-center gap-1">
                              <svg aria-hidden="true" className="w-3 h-3" viewBox="0 0 24 24" fill="currentColor"><path d="M3.478 2.404a.75.75 0 0 0-.926.941l2.432 7.905H13.5a.75.75 0 0 1 0 1.5H4.984l-2.432 7.905a.75.75 0 0 0 .926.94 60.519 60.519 0 0 0 18.445-8.986.75.75 0 0 0 0-1.218A60.517 60.517 0 0 0 3.478 2.404Z" /></svg>
                              Send
                           </button>
                        </div>
                      </div>
                    )}

                    {/* Reply preview bar */}
                    {replyTo && (
                      <div className="mb-2 flex items-center gap-2 px-3 py-2 bg-lavender-light rounded-xl border-l-[3px] border-lavender">
                        <div className="flex-1 min-w-0">
                          <span className="text-[10px] font-bold text-lavender">
                            Replying to {replyTo.senderId === currentUserId ? "yourself" : (otherUser?.name || "them")}
                          </span>
                          <p className="text-xs text-navy-muted truncate">
                            {replyTo.content || (replyTo.attachments?.length ? getAttachmentPreviewLabel(replyTo.attachments).replace(/^Sent\s+/i, "") : "")}
                          </p>
                        </div>
                        <button
                          onClick={() => setReplyTo(null)}
                          className="p-1 rounded-lg hover:bg-ghost text-slate hover:text-navy transition-colors shrink-0"
                          aria-label="Cancel reply"
                        >
                          <svg aria-hidden="true" className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                            <path d="M18 6L6 18M6 6l12 12" />
                          </svg>
                        </button>
                      </div>
                    )}

                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        handleSend();
                      }}
                      className="flex items-end gap-2"
                    >
                      {/* File upload button */}
                      {isConnected && (
                        <>
                          <input
                            ref={fileInputRef}
                            type="file"
                            className="hidden"
                            title="Choose file to attach"
                            accept="image/*,audio/*,.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.zip"
                            onChange={(e) => {
                              const f = e.target.files?.[0];
                              if (f) handleFileUpload(f);
                            }}
                          />
                          {recordingVoice && !isRecordingLocked && (
                             <div className="absolute left-4 right-16 bottom-2 h-10 bg-snow rounded-xl border-[2px] border-navy shadow-[4px_4px_0_0_rgba(0,0,0,0.1)] flex items-center justify-between px-3 z-10 overflow-hidden animate-slide-up">
                                <div className="flex items-center gap-3">
                                  <span className="relative flex h-3 w-3">
                                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-coral opacity-75"></span>
                                    <span className="relative inline-flex rounded-full h-3 w-3 bg-coral"></span>
                                  </span>
                                  <p className="text-xs font-bold text-navy w-8">{Math.floor(recordingSeconds / 60)}:{String(recordingSeconds % 60).padStart(2, "0")}</p>
                                  <canvas ref={visualizerCanvasRef} width={60} height={24} className="opacity-80" />
                                </div>
                                <div className="flex items-center gap-1.5 text-navy text-[10px] font-bold opacity-60">
                                   {isCanceling ? (
                                      <span className="text-coral">Release to cancel</span>
                                   ) : (
                                      <>
                                         <svg aria-hidden="true" className="w-3 h-3 animate-pulse" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}><path d="M15 19l-7-7 7-7"/></svg>
                                         Slide to cancel
                                      </>
                                   )}
                                </div>
                             </div>
                           )}
                           <button
                              type="button"
                              onPointerDown={handleRecordPointerDown}
                              onPointerMove={handleRecordPointerMove}
                              onPointerUp={handleRecordPointerUp}
                              onPointerCancel={handleRecordPointerUp}
                              disabled={uploading}
                              className={`shrink-0 w-10 h-10 rounded-xl border-[2px] flex items-center justify-center transition-colors disabled:opacity-50 z-20 touch-none ${recordingVoice ? isCanceling ? "bg-coral text-snow border-navy shadow-sm" : "bg-teal text-snow border-navy shadow-sm" : "bg-ghost border-cloud text-slate hover:border-navy"}`}
                              style={{ transform: recordingVoice && !isRecordingLocked ? `translate(${dragOffset.x}px, ${dragOffset.y}px) scale(${isCanceling ? 1.05 : 1.1})` : undefined }}
                              title={recordingVoice ? "Recording..." : "Hold to record"}
                            >
                              <svg aria-hidden="true" className="w-5 h-5" viewBox="0 0 24 24" fill="currentColor">
                                <path d="M12 14a3 3 0 0 0 3-3V6a3 3 0 1 0-6 0v5a3 3 0 0 0 3 3Zm5-3a1 1 0 1 1 2 0 7 7 0 0 1-6 6.93V21h2a1 1 0 1 1 0 2H9a1 1 0 1 1 0-2h2v-3.07A7 7 0 0 1 5 11a1 1 0 1 1 2 0 5 5 0 1 0 10 0Z" />
                              </svg>
                              {recordingVoice && !isRecordingLocked && dragOffset.y === 0 && (
                                <div className="absolute -top-10 left-1/2 -translate-x-1/2 bg-navy text-snow text-[9px] px-2 py-1 rounded-md font-bold whitespace-nowrap shadow-sm pointer-events-none opacity-80 flex flex-col items-center animate-fade-in">
                                   <svg aria-hidden="true" className="w-3 h-3 mb-0.5 animate-bounce" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}><path d="M12 19V5M5 12l7-7 7 7"/></svg>
                                   Lock
                                </div>
                              )}
                            </button>
                          <button
                            type="button"
                            onClick={() => fileInputRef.current?.click()}
                            disabled={uploading}
                            className="shrink-0 w-10 h-10 rounded-xl bg-ghost border-[2px] border-cloud flex items-center justify-center hover:border-navy transition-colors disabled:opacity-50"
                            title="Attach file"
                          >
                            {uploading ? (
                              <div className="w-4 h-4 border-2 border-navy border-t-transparent rounded-full animate-spin" />
                            ) : (
                              <svg aria-hidden="true" className="w-5 h-5 text-slate" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                                <path d="M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48" />
                              </svg>
                            )}
                          </button>
                        </>
                      )}
                      <textarea
                        value={newMessage}
                        onChange={(e) => {
                          setNewMessage(e.target.value);
                          sendTypingIndicator();
                          // Auto-resize textarea
                          const el = e.target;
                          el.style.height = "auto";
                          el.style.height = Math.min(el.scrollHeight, 120) + "px";
                        }}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" && !e.shiftKey) {
                            e.preventDefault();
                            handleSend();
                          }
                        }}
                        placeholder={isConnected ? "Type a message... (Shift+Enter for new line)" : "Write your message request..."}
                        rows={1}
                        className="flex-1 resize-none px-4 py-2.5 bg-ghost border-[2px] border-cloud rounded-xl text-sm text-navy placeholder:text-slate focus:border-navy focus:outline-none transition-colors"
                        style={{ maxHeight: "120px" }}
                      />
                      <button
                        type="submit"
                        disabled={!newMessage.trim() || sending}
                        className="shrink-0 w-10 h-10 rounded-xl bg-lime border-[2px] border-navy flex items-center justify-center press-3 press-navy disabled:opacity-50 disabled:cursor-not-allowed transition-all"
                        aria-label="Send message"
                      >
                        {sending ? (
                          <div className="w-4 h-4 border-2 border-navy border-t-transparent rounded-full animate-spin" />
                        ) : (
                          <svg aria-hidden="true" className="w-5 h-5 text-navy" viewBox="0 0 24 24" fill="currentColor">
                            <path d="M3.478 2.404a.75.75 0 0 0-.926.941l2.432 7.905H13.5a.75.75 0 0 1 0 1.5H4.984l-2.432 7.905a.75.75 0 0 0 .926.94 60.519 60.519 0 0 0 18.445-8.986.75.75 0 0 0 0-1.218A60.517 60.517 0 0 0 3.478 2.404Z" />
                          </svg>
                        )}
                      </button>
                    </form>
                  </div>
                )}
              </>
            ) : (
              /* No conversation selected */
              <div className="flex flex-col items-center justify-center h-full text-center px-6">
                <div className="w-20 h-20 rounded-2xl bg-lavender-light flex items-center justify-center mb-4">
                  <svg aria-hidden="true" className="w-10 h-10 text-lavender" viewBox="0 0 24 24" fill="currentColor">
                    <path d="M4.913 2.658c2.075-.27 4.19-.408 6.337-.408 2.147 0 4.262.139 6.337.408 1.922.25 3.291 1.861 3.405 3.727a4.403 4.403 0 00-1.032-.211 50.89 50.89 0 00-8.42 0c-2.358.196-4.04 2.19-4.04 4.434v4.286a4.47 4.47 0 002.433 3.984L7.28 21.53A.75.75 0 016 21v-4.03a48.527 48.527 0 01-1.087-.128C2.905 16.58 1.5 14.833 1.5 12.862V6.638c0-1.97 1.405-3.718 3.413-3.979z" /><path d="M15.75 7.5c-1.376 0-2.739.057-4.086.169C10.124 7.797 9 9.103 9 10.609v4.285c0 1.507 1.128 2.814 2.67 2.94 1.243.102 2.5.157 3.768.165l2.782 2.781a.75.75 0 001.28-.53v-2.39l.33-.026c1.542-.125 2.67-1.433 2.67-2.94v-4.286c0-1.505-1.125-2.811-2.664-2.94A49.392 49.392 0 0015.75 7.5z" />
                  </svg>
                </div>
                <h2 className="font-display font-black text-lg text-navy">
                  Select a conversation
                </h2>
                <p className="text-slate text-sm mt-1 max-w-xs">
                  Choose a conversation from the left, or search for a student to start chatting
                </p>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* ═══ Modals ═══ */}

      {/* Block Confirm Modal */}
      <ConfirmModal
        isOpen={blockModal.open}
        onClose={() => setBlockModal({ open: false, userId: "", name: "" })}
        onConfirm={handleBlock}
        title="Block User"
        message={`Are you sure you want to block ${blockModal.name}? They won't be able to message you, and your connection will be removed.`}
        confirmLabel="Block"
        variant="danger"
      />

      {/* Report Modal */}
      {reportModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-navy/40 backdrop-blur-sm px-4"
          onClick={() => !reportSubmitting && setReportModal(false)}
        >
          <div
            className="bg-snow border-[3px] border-navy rounded-2xl shadow-[8px_8px_0_0_#000] w-full max-w-md p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="font-display font-black text-lg text-navy mb-1">
              Report User
            </h3>
            <p className="text-slate text-sm mb-4">
              Report{" "}
              <span className="font-bold text-navy">
                {otherUser?.name || selectedConv?.otherUserName}
              </span>{" "}
              for abusive behaviour. An admin will review this.
            </p>
            <textarea
              value={reportReason}
              onChange={(e) => setReportReason(e.target.value)}
              placeholder="Describe the issue (min 5 characters)..."
              rows={4}
              className="w-full px-4 py-3 bg-ghost border-[2px] border-cloud rounded-xl text-sm text-navy placeholder:text-slate focus:border-navy focus:outline-none transition-colors resize-none"
            />
            <div className="flex justify-end gap-2 mt-4">
              <button
                onClick={() => {
                  setReportModal(false);
                  setReportReason("");
                }}
                disabled={reportSubmitting}
                className="px-4 py-2 text-sm font-bold text-navy bg-ghost rounded-xl border-[2px] border-cloud hover:border-navy transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={handleReport}
                disabled={reportReason.trim().length < 5 || reportSubmitting}
                className="px-4 py-2 text-sm font-bold text-snow bg-coral rounded-xl border-[2px] border-navy press-3 press-navy disabled:opacity-50 transition-all"
              >
                {reportSubmitting ? "Submitting..." : "Submit Report"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Message Search Overlay */}
      {msgSearchOpen && (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center bg-navy/40 backdrop-blur-sm px-4 pt-20"
          onClick={() => { setMsgSearchOpen(false); setMsgSearchQuery(""); setMsgSearchResults([]); }}
        >
          <div
            className="bg-snow border-[3px] border-navy rounded-2xl shadow-[8px_8px_0_0_#000] w-full max-w-lg overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-4 border-b-[2px] border-cloud">
              <div className="flex items-center gap-2">
                <svg aria-hidden="true" className="w-5 h-5 text-slate shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                  <circle cx="11" cy="11" r="8" />
                  <path d="M21 21l-4.35-4.35" />
                </svg>
                <input
                  autoFocus
                  type="text"
                  placeholder="Search messages..."
                  value={msgSearchQuery}
                  onChange={(e) => setMsgSearchQuery(e.target.value)}
                  className="flex-1 bg-transparent text-sm text-navy placeholder:text-slate focus:outline-none"
                />
                <button
                  onClick={() => { setMsgSearchOpen(false); setMsgSearchQuery(""); setMsgSearchResults([]); }}
                  className="p-1 rounded-lg hover:bg-ghost text-slate"
                  title="Close search"
                >
                  <svg aria-hidden="true" className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                    <path d="M18 6L6 18M6 6l12 12" />
                  </svg>
                </button>
              </div>
            </div>
            <div className="max-h-80 overflow-y-auto">
              {msgSearching ? (
                <div className="flex items-center justify-center py-8">
                  <div className="w-6 h-6 border-3 border-lime border-t-transparent rounded-full animate-spin" />
                </div>
              ) : msgSearchResults.length === 0 ? (
                <div className="py-8 text-center text-slate text-sm">
                  {msgSearchQuery.length >= 2 ? "No messages found" : "Type to search across all conversations"}
                </div>
              ) : (
                msgSearchResults.map((r) => {
                  // Highlight matching text
                  const lowerContent = r.content.toLowerCase();
                  const lowerQuery = msgSearchQuery.toLowerCase();
                  const idx = lowerContent.indexOf(lowerQuery);
                  let before = r.content;
                  let match = "";
                  let after = "";
                  if (idx >= 0) {
                    before = r.content.slice(0, idx);
                    match = r.content.slice(idx, idx + msgSearchQuery.length);
                    after = r.content.slice(idx + msgSearchQuery.length);
                  }

                  return (
                    <button
                      key={r.id}
                      onClick={() => {
                        // Jump to conversation
                        const conv = conversations.find((c) => c.otherUserId === r.otherUserId);
                        if (conv) {
                          selectConversation(conv);
                        } else {
                          startConversation({ id: r.otherUserId, name: r.otherUserName, email: "" });
                        }
                        setMsgSearchOpen(false);
                        setMsgSearchQuery("");
                        setMsgSearchResults([]);
                      }}
                      className="w-full text-left px-4 py-3 border-b border-cloud hover:bg-ghost/60 transition-colors"
                    >
                      <div className="flex items-center gap-2 mb-1">
                        <span className="font-bold text-xs text-navy">{r.otherUserName}</span>
                        <span className="text-[9px] text-slate">{timeAgo(r.createdAt)}</span>
                      </div>
                      <p className="text-xs text-navy-muted line-clamp-2">
                        {idx >= 0 ? (
                          <>
                            {before}
                            <mark className="bg-sunny/40 text-navy font-bold rounded-sm px-0.5">{match}</mark>
                            {after}
                          </>
                        ) : (
                          r.content
                        )}
                      </p>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {/* Pinned Messages Drawer */}
      {pinnedOpen && (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center bg-navy/40 backdrop-blur-sm px-4 pt-20"
          onClick={() => setPinnedOpen(false)}
        >
          <div
            className="bg-snow border-[3px] border-navy rounded-2xl shadow-[8px_8px_0_0_#000] w-full max-w-md overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b-[2px] border-cloud flex items-center justify-between">
              <div className="flex items-center gap-2">
                <svg aria-hidden="true" className="w-5 h-5 text-sunny" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M16 4a1 1 0 00-1.4.2L12 8l-2.6-3.8A1 1 0 008 4a1 1 0 00-1 1v6.28l-2.6 3.12a1 1 0 00.2 1.4 1 1 0 00.6.2H11v5a1 1 0 002 0v-5h5.8a1 1 0 00.6-.2 1 1 0 00.2-1.4L17 11.28V5a1 1 0 00-1-1z" />
                </svg>
                <h3 className="font-display font-black text-base text-navy">Pinned Messages</h3>
              </div>
              <button
                onClick={() => setPinnedOpen(false)}
                className="p-1 rounded-lg hover:bg-ghost text-slate"
                title="Close pinned messages"
              >
                <svg aria-hidden="true" className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                  <path d="M18 6L6 18M6 6l12 12" />
                </svg>
              </button>
            </div>
            <div className="max-h-80 overflow-y-auto">
              {loadingPinned ? (
                <div className="flex items-center justify-center py-8">
                  <div className="w-6 h-6 border-3 border-lime border-t-transparent rounded-full animate-spin" />
                </div>
              ) : pinnedMessages.length === 0 ? (
                <div className="py-8 text-center text-slate text-sm">
                  No pinned messages in this conversation
                </div>
              ) : (
                pinnedMessages.map((pm) => {
                  const isMine = pm.senderId === currentUserId;
                  return (
                    <div key={pm.id} className="px-4 py-3 border-b border-cloud">
                      <div className="flex items-center gap-2 mb-1">
                        <span className="font-bold text-xs text-navy">
                          {isMine ? "You" : (otherUser?.name || "")}
                        </span>
                        <span className="text-[9px] text-slate">{timeAgo(pm.createdAt)}</span>
                      </div>
                      {pm.attachments && pm.attachments.length > 0 && (
                        <div className="mb-1">
                          {pm.attachments.map((att, i) => (
                            att.resourceType === "image" ? (
                              <button key={i} type="button" onClick={() => setAttachmentPreview(att)} className="block focus:outline-none">
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img src={att.url} alt={att.name} className="max-w-full max-h-32 rounded-lg object-cover hover:opacity-90 transition-opacity cursor-zoom-in" />
                              </button>
                            ) : (
                              <a key={i} href={att.url} target="_blank" rel="noopener noreferrer" className="text-xs text-lavender hover:underline">
                                {att.name}
                              </a>
                            )
                          ))}
                        </div>
                      )}
                      {pm.content && (
                        <p className="text-xs text-navy-muted line-clamp-3">{pm.content}</p>
                      )}
                      <button
                        onClick={() => handlePinMessage(pm.id, true)}
                        className="mt-1 text-[9px] text-coral hover:underline"
                      >
                        Unpin
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}
      {/* ── Attachment Preview Lightbox ── */}
      {attachmentPreview && (
        <div
          className="fixed inset-0 z-[200] flex items-center justify-center bg-navy/80 backdrop-blur-md"
          onClick={() => setAttachmentPreview(null)}
          onKeyDown={(e) => e.key === "Escape" && setAttachmentPreview(null)}
          role="dialog"
          aria-modal="true"
          aria-label="Attachment preview"
          tabIndex={-1}
        >
          <button
            type="button"
            className="absolute top-4 right-4 w-10 h-10 flex items-center justify-center rounded-full bg-snow/10 hover:bg-snow/20 text-snow border border-snow/20 transition-colors"
            onClick={() => setAttachmentPreview(null)}
            aria-label="Close preview"
          >
            <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" className="w-5 h-5">
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>

          <div
            className="flex flex-col items-center gap-3 max-w-[90vw] max-h-[90vh] p-2"
            onClick={(e) => e.stopPropagation()}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={attachmentPreview.url}
              alt={attachmentPreview.name}
              className="max-w-full max-h-[80vh] rounded-2xl border-[3px] border-snow/20 object-contain shadow-[0_8px_40px_rgba(0,0,0,0.5)]"
            />
            <div className="flex items-center gap-3">
              <p className="text-snow/80 text-sm font-medium">{attachmentPreview.name}</p>
              <a
                href={attachmentPreview.url}
                target="_blank"
                rel="noopener noreferrer"
                className="px-4 py-1.5 bg-lime border-[2px] border-navy rounded-xl text-navy text-xs font-bold press-2 press-navy"
                onClick={(e) => e.stopPropagation()}
              >
                Open original
              </a>
            </div>
          </div>
        </div>
      )}
      {/* Public Profile Modal */}
      {profileModalUserId && (
        <PublicProfileModal
          userId={profileModalUserId}
          isOpen={true}
          onClose={() => setProfileModalUserId(null)}
          onMessage={() => setProfileModalUserId(null)}
        />
      )}
    </main>
  );
}
