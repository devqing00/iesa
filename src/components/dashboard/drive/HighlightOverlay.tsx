"use client";

import React, { useEffect, useRef } from "react";
import type { StudyHighlight } from "@/lib/readerIntelligence";

interface HighlightOverlayProps {
  page: number;
  active: boolean;
  color: StudyHighlight["color"];
  highlights: StudyHighlight[];
  onAdd: (h: StudyHighlight) => void;
}

/**
 * Lightweight normalized SVG/Canvas-freehand highlighter overlay per PDF page.
 * Stores coordinates as 0..1 ratios so highlights align cleanly at any zoom level.
 */
export default function HighlightOverlay({
  page,
  active,
  color,
  highlights,
  onAdd,
}: HighlightOverlayProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawingRef = useRef<Array<{ x: number; y: number }> | null>(null);

  const drawAll = (livePoints?: Array<{ x: number; y: number }>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    const renderStroke = (
      pts: Array<{ x: number; y: number }>,
      strokeColor: string,
      widthRatio: number
    ) => {
      if (pts.length < 2) return;
      ctx.save();
      ctx.strokeStyle = strokeColor;
      ctx.globalAlpha = 0.34;
      ctx.lineWidth = Math.max(8, widthRatio * h);
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.beginPath();
      ctx.moveTo(pts[0].x * w, pts[0].y * h);
      for (let i = 1; i < pts.length; i += 1) {
        ctx.lineTo(pts[i].x * w, pts[i].y * h);
      }
      ctx.stroke();
      ctx.restore();
    };

    for (const item of highlights) {
      renderStroke(item.points, item.color, item.strokeWidth);
    }
    if (livePoints && livePoints.length >= 2) {
      renderStroke(livePoints, color, 0.022);
    }
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const sync = () => {
      const rect = canvas.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        canvas.width = Math.round(rect.width);
        canvas.height = Math.round(rect.height);
        drawAll();
      }
    };
    sync();
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(sync) : null;
    ro?.observe(canvas);
    return () => ro?.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [highlights, color]);

  const toNorm = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    return {
      x: Math.max(0, Math.min(1, (clientX - rect.left) / rect.width)),
      y: Math.max(0, Math.min(1, (clientY - rect.top) / rect.height)),
    };
  };

  const onPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!active) return;
    const pt = toNorm(e.clientX, e.clientY);
    if (!pt) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drawingRef.current = [pt];
  };

  const onPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!active || !drawingRef.current) return;
    const pt = toNorm(e.clientX, e.clientY);
    if (!pt) return;
    drawingRef.current.push(pt);
    drawAll(drawingRef.current);
  };

  const finishStroke = () => {
    if (!drawingRef.current) return;
    const pts = drawingRef.current;
    drawingRef.current = null;
    if (pts.length >= 2) {
      onAdd({
        id: `hl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        page,
        color,
        points: pts,
        strokeWidth: 0.022,
        createdAt: new Date().toISOString(),
      });
    } else {
      drawAll();
    }
  };

  return (
    <canvas
      ref={canvasRef}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={finishStroke}
      onPointerCancel={finishStroke}
      className={`absolute inset-0 w-full h-full z-20 ${
        active ? "pointer-events-auto cursor-crosshair touch-none" : "pointer-events-none"
      }`}
      aria-label={active ? `Highlighter active on page ${page}` : undefined}
    />
  );
}
