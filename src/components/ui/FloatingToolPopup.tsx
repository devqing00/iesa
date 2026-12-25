"use client";

import Link from "next/link";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
  type TouchEvent as ReactTouchEvent,
} from "react";
import { useFloatingTool } from "@/context/FloatingToolContext";
import MiniStudyTimer, { type MiniTimerStatus } from "@/components/dashboard/MiniStudyTimer";

const MODE_COLORS: Record<MiniTimerStatus["mode"], string> = {
  focus: "#F02B42",
  shortBreak: "#3EA898",
  longBreak: "#E0B434",
};

function formatTime(secs: number): string {
  const m = Math.floor(Math.max(0, secs) / 60);
  const s = Math.max(0, secs) % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export default function FloatingToolPopup() {
  const { state, closeTool, toggleMinimize } = useFloatingTool();
  const { toolId, minimized } = state;

  const [timerStatus, setTimerStatus] = useState<MiniTimerStatus>({
    mode: "focus",
    timeLeft: 25 * 60,
    isRunning: false,
    label: "",
  });

  const [dockSide, setDockSide] = useState<"left" | "right">("right");
  const [yPos, setYPos] = useState<number>(() => {
    if (typeof window === "undefined") return 120;
    return Math.max(64, window.innerHeight - 470 - 64);
  });
  const [dragX, setDragX] = useState<number | null>(null);
  const [dragging, setDragging] = useState(false);
  const [dragOffset, setDragOffset] = useState({ x: 0, y: 0 });
  const dragStartPointRef = useRef({ x: 0, y: 0 });
  const dragMovedRef = useRef(false);

  const getSize = useCallback(
    (isMinimized: boolean) => (isMinimized ? { width: 108, height: 42 } : { width: 324, height: 460 }),
    [],
  );

  const clampY = useCallback(
    (y: number, isMinimized: boolean) => {
      if (typeof window === "undefined") return y;
      const { height } = getSize(isMinimized);
      return Math.max(56, Math.min(y, Math.max(56, window.innerHeight - height - 56)));
    },
    [getSize],
  );

  useEffect(() => {
    const handleResize = () => {
      setYPos((prev) => clampY(prev, minimized));
    };
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, [minimized, clampY]);

  useEffect(() => {
    if (!dragging) return;

    const handleMouseMove = (e: MouseEvent) => {
      if (
        Math.abs(e.clientX - dragStartPointRef.current.x) > 3 ||
        Math.abs(e.clientY - dragStartPointRef.current.y) > 3
      ) {
        dragMovedRef.current = true;
      }
      setDragX(e.clientX - dragOffset.x);
      setYPos(clampY(e.clientY - dragOffset.y, minimized));
    };

    const handleTouchMove = (e: TouchEvent) => {
      const touch = e.touches[0];
      if (!touch) return;
      if (
        Math.abs(touch.clientX - dragStartPointRef.current.x) > 3 ||
        Math.abs(touch.clientY - dragStartPointRef.current.y) > 3
      ) {
        dragMovedRef.current = true;
      }
      setDragX(touch.clientX - dragOffset.x);
      setYPos(clampY(touch.clientY - dragOffset.y, minimized));
    };

    const stopDrag = () => {
      setDragging(false);
      setDragX((currentX) => {
        if (currentX !== null && typeof window !== "undefined") {
          const { width } = getSize(minimized);
          const centerX = currentX + width / 2;
          setDockSide(centerX < window.innerWidth / 2 ? "left" : "right");
        }
        return null;
      });
    };

    window.addEventListener("mousemove", handleMouseMove);
    window.addEventListener("mouseup", stopDrag);
    window.addEventListener("touchmove", handleTouchMove, { passive: true });
    window.addEventListener("touchend", stopDrag);

    return () => {
      window.removeEventListener("mousemove", handleMouseMove);
      window.removeEventListener("mouseup", stopDrag);
      window.removeEventListener("touchmove", handleTouchMove);
      window.removeEventListener("touchend", stopDrag);
    };
  }, [dragging, dragOffset, minimized, clampY, getSize]);

  const startDrag = (clientX: number, clientY: number) => {
    const { width } = getSize(minimized);
    const currentLeft =
      typeof window === "undefined"
        ? 0
        : dockSide === "left"
          ? 0
          : Math.max(0, window.innerWidth - width);
    const clampedY = clampY(yPos, minimized);
    dragStartPointRef.current = { x: clientX, y: clientY };
    dragMovedRef.current = false;
    setDragOffset({ x: clientX - currentLeft, y: clientY - clampedY });
    setDragX(currentLeft);
    setDragging(true);
  };

  const handleMouseDragStart = (e: ReactMouseEvent) => {
    e.preventDefault();
    startDrag(e.clientX, e.clientY);
  };

  const handleTouchDragStart = (e: ReactTouchEvent) => {
    const touch = e.touches[0];
    if (!touch) return;
    startDrag(touch.clientX, touch.clientY);
  };

  const handleMinimizedClick = () => {
    if (dragMovedRef.current) {
      dragMovedRef.current = false;
      return;
    }
    toggleMinimize();
  };

  const handleStatusChange = useCallback((status: MiniTimerStatus) => {
    setTimerStatus(status);
  }, []);

  if (toolId !== "timer") return null;
  const dotColor = MODE_COLORS[timerStatus.mode];
  const clampedY = clampY(yPos, minimized);
  const edgeStyle =
    dragging && dragX !== null
      ? { left: `${dragX}px`, top: `${clampedY}px` }
      : dockSide === "left"
        ? { left: 0, top: `${clampedY}px` }
        : { right: 0, top: `${clampedY}px` };

  return (
    <>
      {/* Minimized live countdown pill docked flush to screen edge */}
      <button
        type="button"
        onClick={handleMinimizedClick}
        onMouseDown={handleMouseDragStart}
        onTouchStart={handleTouchDragStart}
        className={`fixed z-[75] h-10 px-3 bg-[#0B0B0B] text-white border-2 border-[#070707] ${
          !dragging && dockSide === "right" ? "border-r-0" : !dragging && dockSide === "left" ? "border-l-0" : ""
        } items-center gap-2.5 cursor-move touch-none transition-colors hover:bg-[#1A1A1A] ${
          minimized ? "flex" : "hidden"
        }`}
        style={{
          ...edgeStyle,
          borderTopColor: dotColor,
          borderTopWidth: "3px",
        }}
        aria-label="Expand Study Timer"
      >
        <span
          className={`w-2 h-2 shrink-0 ${timerStatus.isRunning ? "animate-pulse" : ""}`}
          style={{ backgroundColor: dotColor }}
        />
        <span className="font-mono text-xs font-bold tabular-nums tracking-wider">
          {formatTime(timerStatus.timeLeft)}
        </span>
      </button>

      {/* Expanded sharp 0px timer docked flush to screen edge */}
      <div
        className={`fixed z-[75] w-[324px] max-w-[calc(100vw-16px)] bg-white border-2 border-[#070707] ${
          !dragging && dockSide === "right" ? "border-r-0" : !dragging && dockSide === "left" ? "border-l-0" : ""
        } ${minimized ? "hidden" : "block"}`}
        style={{
          ...edgeStyle,
          borderTopColor: dotColor,
          borderTopWidth: "4px",
        }}
      >
        {/* Header bar */}
        <div
          className="flex items-center justify-between px-3.5 py-2.5 bg-[#0B0B0B] text-white cursor-move touch-none"
          onMouseDown={handleMouseDragStart}
          onTouchStart={handleTouchDragStart}
        >
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-2 h-2 shrink-0" style={{ backgroundColor: dotColor }} />
            <span className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] truncate">
              Quick Timer
            </span>
          </div>
          <div className="flex items-center gap-1 shrink-0" onMouseDown={(e) => e.stopPropagation()}>
            <Link
              href="/dashboard/growth/timer"
              className="px-2 py-1 font-mono text-[9px] font-bold uppercase tracking-wider text-white/75 hover:text-white hover:bg-white/10 transition-colors"
              title="Open full Study Timer"
            >
              Full ↗
            </Link>
            <button
              type="button"
              onClick={toggleMinimize}
              className="p-1.5 text-white/75 hover:text-white hover:bg-white/10 transition-colors"
              aria-label="Minimize timer"
            >
              <svg aria-hidden="true" className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth={2.5} viewBox="0 0 24 24">
                <path strokeLinecap="square" d="M5 12h14" />
              </svg>
            </button>
            <button
              type="button"
              onClick={closeTool}
              className="p-1.5 text-white/75 hover:text-[#F02B42] hover:bg-white/10 transition-colors"
              aria-label="Close timer"
            >
              <svg aria-hidden="true" className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth={2.5} viewBox="0 0 24 24">
                <path strokeLinecap="square" d="M6 6l12 12M18 6L6 18" />
              </svg>
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="p-4 max-h-[calc(100svh-120px)] overflow-y-auto overscroll-contain">
          <MiniStudyTimer onStatusChange={handleStatusChange} />
        </div>
      </div>
    </>
  );
}
