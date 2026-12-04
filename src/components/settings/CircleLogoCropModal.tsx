"use client";

import React, { useEffect, useRef, useState } from "react";
import { Loader2, Move, RotateCcw, X, ZoomIn, ZoomOut } from "lucide-react";

interface CircleLogoCropModalProps {
  file: File | null;
  onCancel: () => void;
  onConfirm: (croppedFile: File) => void | Promise<void>;
}

const STAGE_SIZE = 272;
const CIRCLE_SIZE = 224;
const OUTPUT_SIZE = 512;

export default function CircleLogoCropModal({
  file,
  onCancel,
  onConfirm,
}: CircleLogoCropModalProps) {
  const [imageUrl, setImageUrl] = useState<string>("");
  const [imgSize, setImgSize] = useState<{ w: number; h: number } | null>(null);
  const [zoom, setZoom] = useState<number>(1);
  const [offset, setOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [exporting, setExporting] = useState(false);

  const imgRef = useRef<HTMLImageElement | null>(null);
  const dragStateRef = useRef<{
    active: boolean;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
  }>({ active: false, startX: 0, startY: 0, origX: 0, origY: 0 });

  useEffect(() => {
    if (!file) {
      setImageUrl("");
      setImgSize(null);
      return;
    }
    const url = URL.createObjectURL(file);
    setImageUrl(url);
    setZoom(1);
    setOffset({ x: 0, y: 0 });
    return () => {
      try {
        URL.revokeObjectURL(url);
      } catch {}
    };
  }, [file]);

  if (!file) return null;

  const baseScale = imgSize
    ? Math.max(CIRCLE_SIZE / imgSize.w, CIRCLE_SIZE / imgSize.h)
    : 1;
  const displayScale = baseScale * zoom;
  const drawnW = (imgSize?.w || CIRCLE_SIZE) * displayScale;
  const drawnH = (imgSize?.h || CIRCLE_SIZE) * displayScale;

  const clampOffset = (nx: number, ny: number, z = zoom) => {
    if (!imgSize) return { x: 0, y: 0 };
    const s = Math.max(CIRCLE_SIZE / imgSize.w, CIRCLE_SIZE / imgSize.h) * z;
    const maxDx = Math.max(0, (imgSize.w * s - CIRCLE_SIZE) / 2);
    const maxDy = Math.max(0, (imgSize.h * s - CIRCLE_SIZE) / 2);
    return {
      x: Math.min(maxDx, Math.max(-maxDx, nx)),
      y: Math.min(maxDy, Math.max(-maxDy, ny)),
    };
  };

  const handleZoomChange = (nextZoom: number) => {
    const clampedZoom = Math.min(3, Math.max(1, Number(nextZoom.toFixed(2))));
    setZoom(clampedZoom);
    setOffset((prev) => clampOffset(prev.x, prev.y, clampedZoom));
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (exporting) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragStateRef.current = {
      active: true,
      startX: e.clientX,
      startY: e.clientY,
      origX: offset.x,
      origY: offset.y,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragStateRef.current.active) return;
    const dx = e.clientX - dragStateRef.current.startX;
    const dy = e.clientY - dragStateRef.current.startY;
    setOffset(clampOffset(dragStateRef.current.origX + dx, dragStateRef.current.origY + dy));
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragStateRef.current.active) {
      dragStateRef.current.active = false;
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {}
    }
  };

  const handleReset = () => {
    setZoom(1);
    setOffset({ x: 0, y: 0 });
  };

  const handleApplyCrop = async () => {
    const imgEl = imgRef.current;
    if (!imgEl || !imgSize || exporting) return;
    setExporting(true);
    try {
      const canvas = document.createElement("canvas");
      canvas.width = OUTPUT_SIZE;
      canvas.height = OUTPUT_SIZE;
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        await onConfirm(file);
        return;
      }

      // Clip output strictly into a circle with transparent corners
      ctx.clearRect(0, 0, OUTPUT_SIZE, OUTPUT_SIZE);
      ctx.save();
      ctx.beginPath();
      ctx.arc(OUTPUT_SIZE / 2, OUTPUT_SIZE / 2, OUTPUT_SIZE / 2, 0, Math.PI * 2);
      ctx.closePath();
      ctx.clip();

      const ratio = OUTPUT_SIZE / CIRCLE_SIZE;
      const outDrawW = drawnW * ratio;
      const outDrawH = drawnH * ratio;
      const outX = OUTPUT_SIZE / 2 + offset.x * ratio - outDrawW / 2;
      const outY = OUTPUT_SIZE / 2 + offset.y * ratio - outDrawH / 2;
      ctx.drawImage(imgEl, outX, outY, outDrawW, outDrawH);
      ctx.restore();

      const encode = (mime: string, q?: number) =>
        new Promise<Blob | null>((resolve) => {
          try {
            canvas.toBlob((b) => resolve(b), mime, q);
          } catch {
            resolve(null);
          }
        });

      const webpBlob = await encode("image/webp", 0.9);
      const blob = webpBlob || (await encode("image/png"));
      if (!blob) {
        await onConfirm(file);
        return;
      }

      const ext = blob.type === "image/png" ? "png" : "webp";
      const baseName = file.name.replace(/\.[^.]+$/, "") || "logo";
      const croppedFile = new File([blob], `${baseName}-circle.${ext}`, {
        type: blob.type || "image/webp",
      });
      await onConfirm(croppedFile);
    } finally {
      setExporting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="circle-crop-title"
    >
      <div className="w-full max-w-md rounded-2xl bg-white dark:bg-navy-900 border border-[#D5DDD7] dark:border-navy-700 shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-[#E8EDE9] dark:border-navy-800">
          <div>
            <h3
              id="circle-crop-title"
              className="font-display text-base font-bold text-[#202923] dark:text-white"
            >
              Adjust Circle Logo
            </h3>
            <p className="text-xs text-[#66736A] dark:text-slate-400">
              Drag to center and zoom to fit inside the circular frame.
            </p>
          </div>
          <button
            type="button"
            onClick={onCancel}
            disabled={exporting}
            aria-label="Close logo cropper"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 dark:hover:bg-navy-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Interactive Circular Crop Stage */}
        <div className="p-5 flex flex-col items-center gap-4 bg-[#F8FAF8] dark:bg-navy-950">
          <div
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            onWheel={(e) => {
              e.preventDefault();
              handleZoomChange(zoom + (e.deltaY < 0 ? 0.1 : -0.1));
            }}
            style={{ width: STAGE_SIZE, height: STAGE_SIZE }}
            className="relative rounded-xl overflow-hidden bg-white dark:bg-navy-900 border border-[#D5DDD7] dark:border-navy-700 select-none touch-none cursor-grab active:cursor-grabbing flex items-center justify-center"
          >
            {imageUrl && (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                ref={imgRef}
                src={imageUrl}
                alt="Logo crop preview"
                draggable={false}
                onLoad={(e) => {
                  const target = e.currentTarget;
                  if (target.naturalWidth && target.naturalHeight) {
                    setImgSize({ w: target.naturalWidth, h: target.naturalHeight });
                  }
                }}
                style={{
                  width: `${drawnW}px`,
                  height: `${drawnH}px`,
                  maxWidth: "none",
                  maxHeight: "none",
                  transform: `translate(${offset.x}px, ${offset.y}px)`,
                }}
                className="pointer-events-none select-none"
              />
            )}

            {/* Circular Cutout Overlay */}
            <div
              style={{
                width: CIRCLE_SIZE,
                height: CIRCLE_SIZE,
                boxShadow: "0 0 0 9999px rgba(16, 37, 29, 0.62)",
              }}
              className="pointer-events-none absolute rounded-full ring-2 ring-white"
            />
          </div>

          <div className="flex items-center gap-1.5 text-[11px] text-[#66736A] dark:text-slate-400">
            <Move className="w-3.5 h-3.5 text-[#046A38]" />
            <span>Drag image to reposition</span>
          </div>

          {/* Zoom Controls */}
          <div className="w-full max-w-[272px] flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => handleZoomChange(zoom - 0.15)}
              disabled={zoom <= 1 || exporting}
              aria-label="Zoom out"
              className="p-1.5 rounded-lg border border-[#D5DDD7] bg-white dark:bg-navy-900 text-[#202923] dark:text-white hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
            >
              <ZoomOut className="w-4 h-4" />
            </button>
            <input
              type="range"
              min={1}
              max={3}
              step={0.02}
              value={zoom}
              onChange={(e) => handleZoomChange(parseFloat(e.target.value))}
              aria-label="Zoom logo"
              className="flex-1 accent-[#046A38] cursor-pointer"
            />
            <button
              type="button"
              onClick={() => handleZoomChange(zoom + 0.15)}
              disabled={zoom >= 3 || exporting}
              aria-label="Zoom in"
              className="p-1.5 rounded-lg border border-[#D5DDD7] bg-white dark:bg-navy-900 text-[#202923] dark:text-white hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
            >
              <ZoomIn className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={handleReset}
              disabled={exporting}
              title="Reset crop"
              className="p-1.5 rounded-lg border border-[#D5DDD7] bg-white dark:bg-navy-900 text-[#66736A] hover:text-[#202923] hover:bg-slate-50 cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="px-5 py-3.5 border-t border-[#E8EDE9] dark:border-navy-800 flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onCancel}
            disabled={exporting}
            className="px-4 py-2 rounded-lg border border-[#D5DDD7] dark:border-navy-700 text-xs font-semibold text-[#202923] dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-navy-800 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleApplyCrop}
            disabled={!imgSize || exporting}
            className="px-4 py-2 rounded-lg bg-[#046A38] hover:bg-[#034D2B] text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-60 cursor-pointer"
          >
            {exporting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            <span>{exporting ? "Uploading..." : "Save Circle Logo"}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
