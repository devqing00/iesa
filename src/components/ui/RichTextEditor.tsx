"use client";

import { useEditor, EditorContent } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Image from "@tiptap/extension-image";
import Link from "@tiptap/extension-link";
import Placeholder from "@tiptap/extension-placeholder";
import Underline from "@tiptap/extension-underline";
import TextAlign from "@tiptap/extension-text-align";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useAuth } from "@/context/AuthContext";
import { toast } from "sonner";
import { getApiUrl } from "@/lib/api";
import { countWords, estimateReadTime, extractPlainText } from "@/lib/pressUtils";
import { sanitizeRichHtml } from "@/lib/sanitizeHtml";
import { GearSpinner } from "@/components/ui/GearSpinner";

/* ─── Toolbar Button ─── */
function ToolbarButton({
  onClick,
  active,
  disabled,
  title,
  children,
}: {
  onClick: () => void;
  active?: boolean;
  disabled?: boolean;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={title}
      aria-label={title}
      className={`h-8 min-w-[32px] px-1.5 inline-flex items-center justify-center transition-colors ${
        active
          ? "bg-[#070707] text-white"
          : "text-[#070707]/65 hover:bg-[#070707]/[0.06] hover:text-[#070707]"
      } ${disabled ? "opacity-30 cursor-not-allowed" : "cursor-pointer"}`}
    >
      {children}
    </button>
  );
}

/* ─── Separator ─── */
function Sep() {
  return <div className="w-px h-4 bg-[#070707]/15 mx-1 shrink-0" />;
}

/* ─── HTML Paragraph Helper ─── */
function ensureHtmlParagraphs(raw: string): string {
  if (!raw) return "";
  if (/<(p|div|h[1-6]|ul|ol|li|blockquote|table|hr)\b/i.test(raw)) {
    return raw;
  }
  return raw
    .split(/\r?\n\r?\n/)
    .map((block) => `<p>${block.replace(/\r?\n/g, "<br>")}</p>`)
    .join("");
}

/* ─── Main Component ─── */
export interface PersonalizationTag {
  tag?: string;
  value?: string;
  label: string;
  desc?: string;
  description?: string;
}

interface RichTextEditorProps {
  content?: string;
  value?: string;
  onChange: (html: string) => void;
  placeholder?: string;
  minHeight?: string;
  availableVariables?: PersonalizationTag[];
  uploadEndpoint?: string;
  error?: string;
  /** "studio" removes heavy outer borders for distraction-free editorial writing */
  variant?: "default" | "studio";
  /** Show live word count, character count, and estimated reading time bar */
  showStatsBar?: boolean;
  /** Override sticky top offset for the toolbar */
  toolbarStickyClass?: string;
  /** Optional Super-Admin-only AI Polish callback (hidden unless provided) */
  onAiPolish?: (sourceText: string, hasSelection: boolean) => Promise<string | null>;
  aiPolishing?: boolean;
}

export default function RichTextEditor({
  content,
  value,
  onChange,
  placeholder = "Start writing...",
  minHeight = "min-h-[380px]",
  availableVariables,
  uploadEndpoint = "/api/v1/announcements/upload-media",
  error,
  variant = "default",
  showStatsBar = false,
  toolbarStickyClass,
  onAiPolish,
  aiPolishing = false,
}: RichTextEditorProps) {
  const { getAccessToken } = useAuth();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [showVarMenu, setShowVarMenu] = useState(false);

  // Inline popovers instead of window.prompt()
  const [popoverMode, setPopoverMode] = useState<"none" | "link" | "image">("none");
  const [linkUrlInput, setLinkUrlInput] = useState("");
  const [imageUrlInput, setImageUrlInput] = useState("");
  const [imageAltInput, setImageAltInput] = useState("");
  const [isDraggingImage, setIsDraggingImage] = useState(false);

  const initialContent = ensureHtmlParagraphs(content ?? value ?? "");
  const normalizedMinHeight = minHeight.startsWith("min-h-") ? minHeight : `min-h-[${minHeight}]`;

  const uploadImageFile = useCallback(
    async (file: File): Promise<string | null> => {
      if (!file.type.startsWith("image/")) {
        toast.error("Only image files can be embedded");
        return null;
      }
      if (file.size > 5 * 1024 * 1024) {
        toast.error("Image must be under 5MB");
        return null;
      }

      try {
        setIsUploading(true);
        let token = await getAccessToken();
        if (!token) token = await getAccessToken(true);

        const formData = new FormData();
        formData.append("file", file);

        let res = await fetch(getApiUrl(uploadEndpoint), {
          method: "POST",
          headers: token ? { Authorization: `Bearer ${token}` } : {},
          body: formData,
        });

        if (res.status === 401) {
          const freshToken = await getAccessToken(true);
          if (freshToken) {
            res = await fetch(getApiUrl(uploadEndpoint), {
              method: "POST",
              headers: { Authorization: `Bearer ${freshToken}` },
              body: formData,
            });
          }
        }

        if (!res.ok) {
          const err = await res.json().catch(() => ({}));
          throw new Error(err.detail || "Failed to upload image");
        }

        const data = await res.json();
        if (data.url) {
          toast.success("Image embedded");
          return data.url as string;
        }
        return null;
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Failed to upload image");
        return null;
      } finally {
        setIsUploading(false);
      }
    },
    [getAccessToken, uploadEndpoint],
  );

  const isStudio = variant === "studio";

  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        heading: { levels: [1, 2, 3] },
      }),
      Image.configure({ inline: false, allowBase64: true }),
      Link.configure({
        openOnClick: false,
        HTMLAttributes: {
          class: "text-[#F02B42] font-semibold underline underline-offset-2",
        },
      }),
      Placeholder.configure({ placeholder }),
      Underline,
      TextAlign.configure({ types: ["heading", "paragraph"] }),
    ],
    content: initialContent,
    onUpdate: ({ editor: e }) => {
      onChange(e.getHTML());
    },
    editorProps: {
      attributes: {
        class: isStudio
          ? `prose prose-base sm:prose-lg max-w-none ${normalizedMinHeight} px-1 sm:px-2 py-5 text-[#171717] leading-[1.8] focus:outline-none ` +
            "[&_h2]:font-display [&_h2]:font-bold [&_h2]:text-[#070707] [&_h2]:text-2xl [&_h2]:tracking-[-0.025em] [&_h2]:mt-8 [&_h2]:mb-3 " +
            "[&_h3]:font-display [&_h3]:font-bold [&_h3]:text-[#070707] [&_h3]:text-xl [&_h3]:tracking-[-0.015em] [&_h3]:mt-6 [&_h3]:mb-2 " +
            "[&_p]:mb-4 [&_p]:min-h-[1.5rem] [&_p:empty]:min-h-[1.5rem] [&_p]:leading-[1.8] " +
            "[&_a]:text-[#F02B42] [&_a]:underline [&_a]:underline-offset-2 " +
            "[&_blockquote]:border-l-[3px] [&_blockquote]:border-[#F02B42] [&_blockquote]:pl-5 [&_blockquote]:italic [&_blockquote]:text-[#070707]/70 [&_blockquote]:my-6 " +
            "[&_ul]:list-disc [&_ul]:pl-6 [&_ol]:list-decimal [&_ol]:pl-6 [&_li]:mb-1.5 " +
            "[&_img]:my-6 [&_img]:max-w-full [&_img]:border [&_img]:border-[#070707]/15 " +
            "[&_hr]:border-0 [&_hr]:border-t [&_hr]:border-[#070707]/15 [&_hr]:my-7 " +
            "[&_code]:bg-[#F3F3F1] [&_code]:px-1.5 [&_code]:py-0.5 [&_code]:text-[0.88em] [&_code]:font-mono " +
            "[&_p.is-editor-empty:first-child::before]:text-[#070707]/30 [&_p.is-editor-empty:first-child::before]:float-left [&_p.is-editor-empty:first-child::before]:pointer-events-none"
          : `prose max-w-none ${normalizedMinHeight} px-5 py-4 text-sm text-[#070707]/90 leading-relaxed focus:outline-none ` +
            "[&_h2]:font-display [&_h2]:font-bold [&_h2]:text-[#070707] [&_h2]:text-xl [&_h2]:mt-6 [&_h2]:mb-2 " +
            "[&_h3]:font-display [&_h3]:font-bold [&_h3]:text-[#070707] [&_h3]:text-lg " +
            "[&_p]:mb-4 [&_p]:min-h-[1.5rem] [&_p:empty]:min-h-[1.5rem] [&_p]:leading-relaxed " +
            "[&_a]:text-[#F02B42] [&_a]:underline " +
            "[&_blockquote]:border-l-[3px] [&_blockquote]:border-[#070707]/35 [&_blockquote]:pl-4 [&_blockquote]:italic [&_blockquote]:text-[#070707]/70 " +
            "[&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5 " +
            "[&_img]:my-4 [&_img]:max-w-full " +
            "[&_hr]:border-0 [&_hr]:border-t [&_hr]:border-[#070707]/15 [&_hr]:my-5 " +
            "[&_code]:bg-[#F3F3F1] [&_code]:px-1.5 [&_code]:py-0.5 [&_code]:text-xs [&_code]:font-mono " +
            "[&_p.is-editor-empty:first-child::before]:text-[#070707]/35 [&_p.is-editor-empty:first-child::before]:float-left [&_p.is-editor-empty:first-child::before]:pointer-events-none",
      },
      handlePaste: (view, event) => {
        const items = event.clipboardData?.items;
        if (!items) return false;
        for (const item of Array.from(items)) {
          if (item.type.startsWith("image/")) {
            const file = item.getAsFile();
            if (file) {
              event.preventDefault();
              void uploadImageFile(file).then((url) => {
                if (url) {
                  view.dispatch(
                    view.state.tr.replaceSelectionWith(
                      view.state.schema.nodes.image.create({ src: url, alt: file.name }),
                    ),
                  );
                }
              });
              return true;
            }
          }
        }
        return false;
      },
    },
    immediatelyRender: false,
  });

  // Sync external content changes (including clearing to empty string or inserting AI drafts)
  const activeContent = ensureHtmlParagraphs(content ?? value ?? "");
  useEffect(() => {
    if (!editor) return;
    if (!editor.isFocused && editor.getHTML() !== activeContent) {
      editor.commands.setContent(activeContent, { emitUpdate: false });
    }
  }, [activeContent, editor]);

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !editor) return;
    e.target.value = "";
    const url = await uploadImageFile(file);
    if (url) {
      editor.chain().focus().setImage({ src: url, alt: file.name }).run();
    }
  };

  const handleDrop = async (e: React.DragEvent<HTMLDivElement>) => {
    if (!e.dataTransfer?.files?.length) return;
    const file = Array.from(e.dataTransfer.files).find((f) => f.type.startsWith("image/"));
    if (!file || !editor) return;
    e.preventDefault();
    setIsDraggingImage(false);
    const url = await uploadImageFile(file);
    if (url) {
      editor.chain().focus().setImage({ src: url, alt: file.name }).run();
    }
  };

  const openLinkPopover = useCallback(() => {
    if (!editor) return;
    const prev = editor.getAttributes("link").href || "";
    setLinkUrlInput(prev);
    setPopoverMode((cur) => (cur === "link" ? "none" : "link"));
  }, [editor]);

  const applyLink = () => {
    if (!editor) return;
    const cleaned = linkUrlInput.trim();
    if (!cleaned) {
      editor.chain().focus().extendMarkRange("link").unsetLink().run();
    } else {
      const normalized = /^https?:\/\/|^mailto:|^\//i.test(cleaned)
        ? cleaned
        : `https://${cleaned}`;
      editor.chain().focus().extendMarkRange("link").setLink({ href: normalized }).run();
    }
    setPopoverMode("none");
  };

  const openImagePopover = useCallback(() => {
    setImageUrlInput("");
    setImageAltInput("");
    setPopoverMode((cur) => (cur === "image" ? "none" : "image"));
  }, []);

  const applyImageUrl = () => {
    if (!editor) return;
    const cleaned = imageUrlInput.trim();
    if (!cleaned) return;
    editor
      .chain()
      .focus()
      .setImage({ src: cleaned, alt: imageAltInput.trim() || "Article image" })
      .run();
    setPopoverMode("none");
    setImageUrlInput("");
    setImageAltInput("");
  };

  const insertVariable = (tag: string) => {
    if (!editor) return;
    editor.chain().focus().insertContent(tag).run();
    setShowVarMenu(false);
  };

  const stats = useMemo(() => {
    if (!showStatsBar) return { words: 0, chars: 0, readMin: 1 };
    const html = content ?? value ?? "";
    const plain = extractPlainText(html);
    return {
      words: countWords(html),
      chars: plain.length,
      readMin: estimateReadTime(html),
    };
  }, [content, value, showStatsBar]);

  const handleTriggerAiPolish = async () => {
    if (!editor || !onAiPolish || aiPolishing) return;
    const selectedText = editor.state.doc.textBetween(
      editor.state.selection.from,
      editor.state.selection.to,
      "\n",
    );
    const hasSelection = selectedText.trim().length > 0;
    const sourceText = hasSelection ? selectedText.trim() : editor.getText().trim();
    if (sourceText.length < 12) {
      toast.info("Write or highlight at least a sentence before running AI Polish.");
      return;
    }
    const improved = await onAiPolish(sourceText, hasSelection);
    if (!improved) return;
    const cleaned = sanitizeRichHtml(improved);
    if (hasSelection) {
      editor.chain().focus().insertContent(cleaned).run();
    } else {
      const wrapped =
        /<(p|h[1-6]|ul|ol|blockquote)\b/i.test(cleaned)
          ? cleaned
          : cleaned
              .split(/\n{2,}/)
              .map((p) => `<p>${p.trim()}</p>`)
              .join("");
      editor.commands.setContent(wrapped, { emitUpdate: true });
    }
  };

  if (!editor) return null;

  const stickyCls = toolbarStickyClass ?? (isStudio ? "sticky top-[120px]" : "sticky top-0");

  return (
    <div
      onDragOver={(e) => {
        if (Array.from(e.dataTransfer.types).includes("Files")) {
          e.preventDefault();
          setIsDraggingImage(true);
        }
      }}
      onDragLeave={() => setIsDraggingImage(false)}
      onDrop={handleDrop}
      className={`relative bg-white transition-colors ${
        isStudio
          ? "border-0"
          : `border-2 ${error ? "border-[#F02B42]" : "border-[#070707]"}`
      } ${isDraggingImage ? "ring-2 ring-[#3EA898]" : ""}`}
    >
      <input
        type="file"
        ref={fileInputRef}
        onChange={handleFileUpload}
        accept="image/*"
        className="hidden"
      />

      {/* ── Toolbar ── */}
      <div
        className={`${stickyCls} z-20 flex flex-wrap items-center gap-0.5 px-2.5 py-2 border-b ${
          isStudio
            ? "border-t border-[#070707]/12 bg-white/95 backdrop-blur-sm"
            : "border-[#070707]/15 bg-[#F8F8F6]"
        }`}
      >
        {/* Text type */}
        <ToolbarButton
          onClick={() => editor.chain().focus().setParagraph().run()}
          active={editor.isActive("paragraph")}
          title="Paragraph"
        >
          <svg aria-hidden="true" className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
            <path d="M13 4v16M17 4v16M13 4h4a4 4 0 0 1 0 8h-4" />
          </svg>
        </ToolbarButton>
        <ToolbarButton
          onClick={() => editor.chain().focus().toggleHeading({ level: 1 }).run()}
          active={editor.isActive("heading", { level: 1 })}
          title="Heading 1"
        >
          <span className="font-mono text-[11px] font-bold">H1</span>
        </ToolbarButton>
        <ToolbarButton
          onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}
          active={editor.isActive("heading", { level: 2 })}
          title="Heading 2"
        >
          <span className="font-mono text-[11px] font-bold">H2</span>
        </ToolbarButton>
        <ToolbarButton
          onClick={() => editor.chain().focus().toggleHeading({ level: 3 }).run()}
          active={editor.isActive("heading", { level: 3 })}
          title="Heading 3"
        >
          <span className="font-mono text-[11px] font-bold">H3</span>
        </ToolbarButton>

        <Sep />

        {/* Inline formatting */}
        <ToolbarButton
          onClick={() => editor.chain().focus().toggleBold().run()}
          active={editor.isActive("bold")}
          title="Bold (Ctrl+B)"
        >
          <svg aria-hidden="true" className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5}>
            <path d="M6 4h8a4 4 0 0 1 4 4 4 4 0 0 1-4 4H6z" />
            <path d="M6 12h9a4 4 0 0 1 4 4 4 4 0 0 1-4 4H6z" />
          </svg>
        </ToolbarButton>
        <ToolbarButton
          onClick={() => editor.chain().focus().toggleItalic().run()}
          active={editor.isActive("italic")}
          title="Italic (Ctrl+I)"
        >
          <svg aria-hidden="true" className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
            <line x1="19" y1="4" x2="10" y2="4" />
            <line x1="14" y1="20" x2="5" y2="20" />
            <line x1="15" y1="4" x2="9" y2="20" />
          </svg>
        </ToolbarButton>
        <ToolbarButton
          onClick={() => editor.chain().focus().toggleUnderline().run()}
          active={editor.isActive("underline")}
          title="Underline (Ctrl+U)"
        >
          <svg aria-hidden="true" className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
            <path d="M6 3v7a6 6 0 0 0 6 6 6 6 0 0 0 6-6V3" />
            <line x1="4" y1="21" x2="20" y2="21" />
          </svg>
        </ToolbarButton>
        <ToolbarButton
          onClick={() => editor.chain().focus().toggleStrike().run()}
          active={editor.isActive("strike")}
          title="Strikethrough"
        >
          <svg aria-hidden="true" className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
            <path d="M16 4H9a3 3 0 0 0 0 6h6a3 3 0 0 1 0 6H8" />
            <line x1="4" y1="12" x2="20" y2="12" />
          </svg>
        </ToolbarButton>
        <ToolbarButton
          onClick={() => editor.chain().focus().toggleCode().run()}
          active={editor.isActive("code")}
          title="Inline Code"
        >
          <svg aria-hidden="true" className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
            <polyline points="16 18 22 12 16 6" />
            <polyline points="8 6 2 12 8 18" />
          </svg>
        </ToolbarButton>

        <Sep />

        {/* Lists */}
        <ToolbarButton
          onClick={() => editor.chain().focus().toggleBulletList().run()}
          active={editor.isActive("bulletList")}
          title="Bullet List"
        >
          <svg aria-hidden="true" className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
            <line x1="8" y1="6" x2="21" y2="6" />
            <line x1="8" y1="12" x2="21" y2="12" />
            <line x1="8" y1="18" x2="21" y2="18" />
            <circle cx="3.5" cy="6" r="1.5" fill="currentColor" stroke="none" />
            <circle cx="3.5" cy="12" r="1.5" fill="currentColor" stroke="none" />
            <circle cx="3.5" cy="18" r="1.5" fill="currentColor" stroke="none" />
          </svg>
        </ToolbarButton>
        <ToolbarButton
          onClick={() => editor.chain().focus().toggleOrderedList().run()}
          active={editor.isActive("orderedList")}
          title="Numbered List"
        >
          <svg aria-hidden="true" className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
            <line x1="10" y1="6" x2="21" y2="6" />
            <line x1="10" y1="12" x2="21" y2="12" />
            <line x1="10" y1="18" x2="21" y2="18" />
            <text x="2" y="8" fontSize="8" fill="currentColor" stroke="none" fontWeight="bold">1</text>
            <text x="2" y="14" fontSize="8" fill="currentColor" stroke="none" fontWeight="bold">2</text>
            <text x="2" y="20" fontSize="8" fill="currentColor" stroke="none" fontWeight="bold">3</text>
          </svg>
        </ToolbarButton>

        <Sep />

        {/* Block elements */}
        <ToolbarButton
          onClick={() => editor.chain().focus().toggleBlockquote().run()}
          active={editor.isActive("blockquote")}
          title="Pull Quote"
        >
          <svg aria-hidden="true" className="w-4 h-4" viewBox="0 0 24 24" fill="currentColor">
            <path d="M4.583 17.321C3.553 16.227 3 15 3 13.011c0-3.5 2.457-6.637 6.03-8.188l.893 1.378c-3.335 1.804-3.987 4.145-4.247 5.621.537-.278 1.24-.375 1.929-.311 1.804.167 3.226 1.648 3.226 3.489a3.5 3.5 0 01-3.5 3.5c-1.073 0-2.099-.49-2.748-1.179zm10 0C13.553 16.227 13 15 13 13.011c0-3.5 2.457-6.637 6.03-8.188l.893 1.378c-3.335 1.804-3.987 4.145-4.247 5.621.537-.278 1.24-.375 1.929-.311 1.804.167 3.226 1.648 3.226 3.489a3.5 3.5 0 01-3.5 3.5c-1.073 0-2.099-.49-2.748-1.179z" />
          </svg>
        </ToolbarButton>
        <ToolbarButton
          onClick={() => editor.chain().focus().toggleCodeBlock().run()}
          active={editor.isActive("codeBlock")}
          title="Code Block"
        >
          <svg aria-hidden="true" className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
            <rect x="3" y="4" width="18" height="16" rx="1" />
            <polyline points="9 9 6 12 9 15" />
            <polyline points="15 9 18 12 15 15" />
          </svg>
        </ToolbarButton>
        <ToolbarButton
          onClick={() => editor.chain().focus().setHorizontalRule().run()}
          title="Section Divider"
        >
          <svg aria-hidden="true" className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
            <line x1="3" y1="12" x2="21" y2="12" />
          </svg>
        </ToolbarButton>

        <Sep />

        {/* Link & Image */}
        <ToolbarButton
          onClick={openLinkPopover}
          active={editor.isActive("link") || popoverMode === "link"}
          title="Insert or edit link"
        >
          <svg aria-hidden="true" className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
            <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
            <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
          </svg>
        </ToolbarButton>

        <ToolbarButton
          onClick={() => fileInputRef.current?.click()}
          disabled={isUploading}
          title="Upload image from device"
        >
          {isUploading ? (
            <GearSpinner size={15} accentColor="#070707" />
          ) : (
            <svg aria-hidden="true" className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M3 16.5v2.25A2.25 2.25 0 0 0 5.25 21h13.5A2.25 2.25 0 0 0 21 18.75V16.5m-13.5-9L12 3m0 0 4.5 4.5M12 3v13.5" />
            </svg>
          )}
        </ToolbarButton>

        <ToolbarButton
          onClick={openImagePopover}
          active={popoverMode === "image"}
          title="Embed image by URL"
        >
          <svg aria-hidden="true" className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
            <rect x="3" y="3" width="18" height="18" rx="1" />
            <circle cx="8.5" cy="8.5" r="1.5" />
            <polyline points="21 15 16 10 5 21" />
          </svg>
        </ToolbarButton>

        {/* Personalization Variables Inserter */}
        {availableVariables && availableVariables.length > 0 && (
          <>
            <Sep />
            <div className="relative">
              <button
                type="button"
                onClick={() => setShowVarMenu((prev) => !prev)}
                className="inline-flex items-center gap-1 px-2 h-8 font-mono text-[11px] font-bold text-[#070707] bg-[#EDF7E1] border border-[#070707]/25 hover:bg-[#84CC3D]/30 transition-colors cursor-pointer"
                title="Insert student personalization variable"
              >
                <span>{"{ Variable }"}</span>
                <svg aria-hidden="true" className="w-3 h-3 text-[#070707]/60" viewBox="0 0 20 20" fill="currentColor">
                  <path fillRule="evenodd" d="M5.23 7.21a.75.75 0 011.06.02L10 11.168l3.71-3.938a.75.75 0 111.08 1.04l-4.25 4.5a.75.75 0 01-1.08 0l-4.25-4.5a.75.75 0 01.02-1.06z" clipRule="evenodd" />
                </svg>
              </button>

              {showVarMenu && (
                <>
                  <div className="fixed inset-0 z-40" onClick={() => setShowVarMenu(false)} />
                  <div
                    data-lenis-prevent
                    className="absolute right-0 top-full mt-1.5 z-50 w-72 max-w-[calc(100vw-3rem)] bg-white border-2 border-[#070707] shadow-[4px_4px_0_0_#070707] py-1.5 overflow-hidden"
                  >
                    <div className="px-3 py-1.5 font-mono text-[10px] font-bold uppercase tracking-wider text-[#070707]/70 border-b border-[#070707]/10 bg-[#F8F8F6] flex items-center justify-between">
                      <span>Insert Student Detail</span>
                      <span>Tag</span>
                    </div>
                    <div className="max-h-64 overflow-y-auto p-1 space-y-0.5 minimal-scroll">
                      {availableVariables.map((v, idx) => {
                        const tagValue = v.tag || v.value || "";
                        const description = v.desc || v.description || "";
                        return (
                          <button
                            key={tagValue || idx}
                            type="button"
                            onClick={() => insertVariable(tagValue)}
                            className="w-full text-left px-2.5 py-1.5 hover:bg-[#EDF7E1] flex flex-col transition-colors cursor-pointer"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-bold text-[#070707]">{v.label}</span>
                              <code className="text-[10px] font-mono font-bold bg-[#F3F3F1] px-1.5 py-0.5 text-[#070707]/80 border border-[#070707]/15">
                                {tagValue}
                              </code>
                            </div>
                            {description && (
                              <span className="text-[10px] text-[#070707]/55 mt-0.5">{description}</span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </>
              )}
            </div>
          </>
        )}

        <Sep />

        {/* Alignment */}
        <ToolbarButton
          onClick={() => editor.chain().focus().setTextAlign("left").run()}
          active={editor.isActive({ textAlign: "left" })}
          title="Align Left"
        >
          <svg aria-hidden="true" className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
            <line x1="3" y1="6" x2="21" y2="6" />
            <line x1="3" y1="12" x2="15" y2="12" />
            <line x1="3" y1="18" x2="18" y2="18" />
          </svg>
        </ToolbarButton>
        <ToolbarButton
          onClick={() => editor.chain().focus().setTextAlign("center").run()}
          active={editor.isActive({ textAlign: "center" })}
          title="Align Center"
        >
          <svg aria-hidden="true" className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
            <line x1="3" y1="6" x2="21" y2="6" />
            <line x1="6" y1="12" x2="18" y2="12" />
            <line x1="4" y1="18" x2="20" y2="18" />
          </svg>
        </ToolbarButton>
        <ToolbarButton
          onClick={() => editor.chain().focus().setTextAlign("right").run()}
          active={editor.isActive({ textAlign: "right" })}
          title="Align Right"
        >
          <svg aria-hidden="true" className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
            <line x1="3" y1="6" x2="21" y2="6" />
            <line x1="9" y1="12" x2="21" y2="12" />
            <line x1="6" y1="18" x2="21" y2="18" />
          </svg>
        </ToolbarButton>

        <Sep />

        {/* Undo / Redo */}
        <ToolbarButton
          onClick={() => editor.chain().focus().undo().run()}
          disabled={!editor.can().undo()}
          title="Undo (Ctrl+Z)"
        >
          <svg aria-hidden="true" className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
            <polyline points="1 4 1 10 7 10" />
            <path d="M3.51 15a9 9 0 1 0 2.13-9.36L1 10" />
          </svg>
        </ToolbarButton>
        <ToolbarButton
          onClick={() => editor.chain().focus().redo().run()}
          disabled={!editor.can().redo()}
          title="Redo (Ctrl+Y)"
        >
          <svg aria-hidden="true" className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
            <polyline points="23 4 23 10 17 10" />
            <path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10" />
          </svg>
        </ToolbarButton>

        {/* Super-Admin-only AI Polish Button */}
        {onAiPolish && (
          <button
            type="button"
            disabled={aiPolishing}
            onClick={handleTriggerAiPolish}
            title="Polish selected text (or full draft) in your chosen voice"
            className="ml-auto inline-flex items-center gap-1.5 px-2.5 h-8 bg-[#070707] text-white border border-[#070707] hover:bg-[#F02B42] hover:border-[#F02B42] font-mono text-[10px] font-bold uppercase tracking-[0.09em] transition-colors cursor-pointer disabled:opacity-50"
          >
            {aiPolishing ? (
              <GearSpinner size={12} accentColor="#FFFFFF" />
            ) : (
              <svg aria-hidden="true" className="w-3.5 h-3.5 text-[#F02B42] group-hover:text-white" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M5 3v4M3 5h4M6 17v4m-2-2h4m5-16l2.286 6.857L21 12l-5.714 2.143L13 21l-2.286-6.857L5 12l5.714-2.143L13 3z" />
              </svg>
            )}
            <span>{aiPolishing ? "Polishing..." : "AI Polish"}</span>
          </button>
        )}
      </div>

      {/* ── Inline Popover for Link / Image URL (replaces window.prompt) ── */}
      {popoverMode === "link" && (
        <div className="px-3 py-2.5 bg-[#F8F8F6] border-b border-[#070707]/15 flex flex-wrap items-center gap-2">
          <span className="font-mono text-[10px] font-bold uppercase tracking-[0.1em] text-[#070707]/60">
            Link URL
          </span>
          <input
            type="url"
            autoFocus
            value={linkUrlInput}
            onChange={(e) => setLinkUrlInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                applyLink();
              } else if (e.key === "Escape") {
                setPopoverMode("none");
              }
            }}
            placeholder="https://example.com"
            className="flex-1 min-w-[180px] px-2.5 py-1.5 bg-white border border-[#070707] text-xs text-[#070707] focus:outline-none"
          />
          <button
            type="button"
            onClick={applyLink}
            className="px-3 py-1.5 bg-[#070707] text-white font-mono text-[10px] font-bold uppercase tracking-[0.08em] cursor-pointer hover:bg-[#F02B42] transition-colors"
          >
            Apply
          </button>
          {editor.isActive("link") && (
            <button
              type="button"
              onClick={() => {
                editor.chain().focus().extendMarkRange("link").unsetLink().run();
                setPopoverMode("none");
              }}
              className="px-2.5 py-1.5 border border-[#F02B42] text-[#F02B42] font-mono text-[10px] font-bold uppercase tracking-[0.08em] cursor-pointer hover:bg-[#FEE9EC]"
            >
              Unlink
            </button>
          )}
          <button
            type="button"
            onClick={() => setPopoverMode("none")}
            className="px-2 py-1.5 text-xs text-[#070707]/60 hover:text-[#070707] cursor-pointer"
          >
            Cancel
          </button>
        </div>
      )}

      {popoverMode === "image" && (
        <div className="px-3 py-2.5 bg-[#F8F8F6] border-b border-[#070707]/15 flex flex-wrap items-center gap-2">
          <span className="font-mono text-[10px] font-bold uppercase tracking-[0.1em] text-[#070707]/60">
            Image URL
          </span>
          <input
            type="url"
            autoFocus
            value={imageUrlInput}
            onChange={(e) => setImageUrlInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                applyImageUrl();
              } else if (e.key === "Escape") {
                setPopoverMode("none");
              }
            }}
            placeholder="https://..."
            className="flex-1 min-w-[180px] px-2.5 py-1.5 bg-white border border-[#070707] text-xs text-[#070707] focus:outline-none"
          />
          <input
            type="text"
            value={imageAltInput}
            onChange={(e) => setImageAltInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                applyImageUrl();
              } else if (e.key === "Escape") {
                setPopoverMode("none");
              }
            }}
            placeholder="Caption / alt text (optional)"
            className="w-44 px-2.5 py-1.5 bg-white border border-[#070707]/40 text-xs text-[#070707] focus:outline-none focus:border-[#070707]"
          />
          <button
            type="button"
            onClick={applyImageUrl}
            disabled={!imageUrlInput.trim()}
            className="px-3 py-1.5 bg-[#070707] text-white font-mono text-[10px] font-bold uppercase tracking-[0.08em] cursor-pointer disabled:opacity-40"
          >
            Insert
          </button>
          <button
            type="button"
            onClick={() => setPopoverMode("none")}
            className="px-2 py-1.5 text-xs text-[#070707]/60 hover:text-[#070707] cursor-pointer"
          >
            Cancel
          </button>
        </div>
      )}

      {/* ── Editor Content ── */}
      <div className="relative z-0">
        {isDraggingImage && (
          <div className="pointer-events-none absolute inset-0 z-10 bg-[#3EA898]/10 border-2 border-dashed border-[#3EA898] flex items-center justify-center">
            <span className="px-3 py-1.5 bg-[#070707] text-white font-mono text-xs uppercase tracking-[0.1em]">
              Drop image to embed
            </span>
          </div>
        )}
        <EditorContent editor={editor} />
      </div>

      {/* ── Optional Live Writing Stats Footer ── */}
      {showStatsBar && (
        <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 border-t border-[#070707]/10 bg-[#FAFAF8] font-mono text-[11px] text-[#070707]/55 tabular-nums">
          <div className="flex items-center gap-3.5">
            <span>
              <strong className="text-[#070707]">{stats.words}</strong> WORDS
            </span>
            <span>·</span>
            <span>
              <strong className="text-[#070707]">{stats.chars.toLocaleString()}</strong> CHARS
            </span>
            <span>·</span>
            <span className="text-[#F02B42] font-bold">{stats.readMin} MIN READ</span>
          </div>
          <span className="text-[10px] uppercase tracking-[0.08em] text-[#070707]/40">
            Drag &amp; drop or paste images inline
          </span>
        </div>
      )}
    </div>
  );
}
