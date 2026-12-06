"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { Lock } from "lucide-react";

export type OtpVerificationStatus = "idle" | "verifying" | "verified" | "error";

interface AnimatedOtpVerificationProps {
  length?: number;
  value: string;
  onChange: (code: string) => void;
  status?: OtpVerificationStatus;
  title?: string;
  subtitle?: string;
  verifiedTitle?: string;
  verifiedSubtitle?: string;
  verifiedBadgeText?: string;
  onResend?: () => void;
  resendLabel?: string;
  resending?: boolean;
  disabled?: boolean;
  compact?: boolean;
  autoLoopDemo?: boolean;
  className?: string;
}

type AnimationPhase = "idle" | "diamond" | "spin" | "fold" | "confirmed";

function getDiamondOffset(index: number, length: number, compact: boolean): { x: number; y: number } {
  const s = compact ? 0.78 : 1;
  if (length === 4) {
    const map = [
      { x: 0, y: -32 * s },
      { x: 32 * s, y: 0 },
      { x: 0, y: 32 * s },
      { x: -32 * s, y: 0 },
    ];
    return map[index] || { x: 0, y: 0 };
  }

  // Symmetrical 6-node diamond constellation (top, upper pair, lower pair, bottom)
  const map6 = [
    { x: 0, y: -42 * s },
    { x: -32 * s, y: -15 * s },
    { x: 32 * s, y: -15 * s },
    { x: -32 * s, y: 15 * s },
    { x: 32 * s, y: 15 * s },
    { x: 0, y: 42 * s },
  ];
  if (length === 6) {
    return map6[index] || { x: 0, y: 0 };
  }

  const angle = (index / Math.max(1, length)) * Math.PI * 2 - Math.PI / 2;
  const radius = 36 * s;
  return {
    x: Math.round(Math.cos(angle) * radius),
    y: Math.round(Math.sin(angle) * radius),
  };
}

export function AnimatedOtpVerification({
  length = 6,
  value,
  onChange,
  status = "idle",
  title = "Check your inbox",
  subtitle = "Enter the verification code sent to you.",
  verifiedTitle = "All set",
  verifiedSubtitle = "Verification confirmed.",
  verifiedBadgeText = "Confirmed and locked",
  onResend,
  resendLabel = "Send again",
  resending = false,
  disabled = false,
  compact = false,
  autoLoopDemo = false,
  className = "",
}: AnimatedOtpVerificationProps) {
  const [focusedIdx, setFocusedIdx] = useState<number | null>(null);
  const [phase, setPhase] = useState<AnimationPhase>("idle");
  const [demoDigits, setDemoDigits] = useState<string>("");
  const inputRefs = useRef<Array<HTMLInputElement | null>>([]);
  const timersRef = useRef<number[]>([]);

  const clearAllTimers = () => {
    timersRef.current.forEach((id) => window.clearTimeout(id));
    timersRef.current = [];
  };

  // Optional showcase loop (used on /verify-email visual card)
  useEffect(() => {
    if (!autoLoopDemo) return;
    let cancelled = false;
    const sample = length === 4 ? "7316" : "731648";

    const runCycle = () => {
      if (cancelled) return;
      clearAllTimers();
      setPhase("idle");
      setDemoDigits("");
      setFocusedIdx(0);

      for (let i = 0; i < length; i++) {
        const t = window.setTimeout(() => {
          if (cancelled) return;
          setDemoDigits(sample.slice(0, i + 1));
          setFocusedIdx(Math.min(i + 1, length - 1));
        }, 450 + i * 160);
        timersRef.current.push(t);
      }

      const startAt = 450 + length * 160 + 260;
      timersRef.current.push(
        window.setTimeout(() => !cancelled && setPhase("diamond"), startAt),
        window.setTimeout(() => !cancelled && setPhase("spin"), startAt + 420),
        window.setTimeout(() => !cancelled && setPhase("fold"), startAt + 1100),
        window.setTimeout(() => !cancelled && setPhase("confirmed"), startAt + 1480),
        window.setTimeout(() => !cancelled && runCycle(), startAt + 3600)
      );
    };

    runCycle();
    return () => {
      cancelled = true;
      clearAllTimers();
    };
  }, [autoLoopDemo, length]);

  // Real verification status choreography
  useEffect(() => {
    if (autoLoopDemo) return;
    clearAllTimers();

    if (status === "idle" || status === "error") {
      setPhase("idle");
      return;
    }

    if (status === "verifying") {
      setPhase("diamond");
      timersRef.current.push(
        window.setTimeout(() => {
          setPhase("spin");
        }, 380)
      );
    }

    if (status === "verified") {
      setPhase((prev) => {
        if (prev === "confirmed") return "confirmed";
        if (prev === "spin" || prev === "fold") {
          timersRef.current.push(
            window.setTimeout(() => setPhase("fold"), 220),
            window.setTimeout(() => setPhase("confirmed"), 600)
          );
          return prev;
        }
        timersRef.current.push(
          window.setTimeout(() => setPhase("spin"), 380),
          window.setTimeout(() => setPhase("fold"), 960),
          window.setTimeout(() => setPhase("confirmed"), 1340)
        );
        return "diamond";
      });
    }

    return clearAllTimers;
  }, [status, autoLoopDemo]);

  const effectiveValue = autoLoopDemo ? demoDigits : value;
  const digits = useMemo(() => {
    const clean = (effectiveValue || "").replace(/\D/g, "").slice(0, length);
    return Array.from({ length }, (_, idx) => clean[idx] || "");
  }, [effectiveValue, length]);

  const isEmeraldPhase =
    phase === "fold" || phase === "confirmed" || (status === "verified" && phase === "spin");

  const handleDigitChange = (idx: number, raw: string) => {
    if (disabled || autoLoopDemo || phase !== "idle") return;
    const cleaned = raw.replace(/\D/g, "");
    if (!cleaned) {
      const next = [...digits];
      next[idx] = "";
      onChange(next.join(""));
      return;
    }

    // Handle multi-digit paste or OS autofill into one box
    if (cleaned.length > 1) {
      const next = [...digits];
      for (let offset = 0; offset < cleaned.length && idx + offset < length; offset++) {
        next[idx + offset] = cleaned[offset];
      }
      onChange(next.join(""));
      const nextFocus = Math.min(idx + cleaned.length, length - 1);
      inputRefs.current[nextFocus]?.focus();
      return;
    }

    const next = [...digits];
    next[idx] = cleaned[0];
    onChange(next.join(""));
    if (idx < length - 1) {
      inputRefs.current[idx + 1]?.focus();
    }
  };

  const handleKeyDown = (idx: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (disabled || autoLoopDemo || phase !== "idle") return;
    if (e.key === "Backspace") {
      if (digits[idx]) {
        const next = [...digits];
        next[idx] = "";
        onChange(next.join(""));
      } else if (idx > 0) {
        const next = [...digits];
        next[idx - 1] = "";
        onChange(next.join(""));
        inputRefs.current[idx - 1]?.focus();
      }
      e.preventDefault();
    } else if (e.key === "ArrowLeft" && idx > 0) {
      inputRefs.current[idx - 1]?.focus();
    } else if (e.key === "ArrowRight" && idx < length - 1) {
      inputRefs.current[idx + 1]?.focus();
    }
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    if (disabled || autoLoopDemo || phase !== "idle") return;
    const pasted = e.clipboardData.getData("text").replace(/\D/g, "").slice(0, length);
    if (!pasted) return;
    e.preventDefault();
    onChange(pasted);
    const targetIdx = Math.min(pasted.length - 1, length - 1);
    inputRefs.current[Math.max(0, targetIdx)]?.focus();
  };

  const isConfirmed = phase === "confirmed";
  const isAnimating = phase !== "idle";
  const boxSizeClass = compact
    ? length > 4
      ? "w-8 h-9 text-sm rounded-lg"
      : "w-10 h-11 text-base rounded-xl"
    : length > 4
      ? "w-10 h-12 sm:w-11 sm:h-12 text-base rounded-xl"
      : "w-12 h-14 text-lg rounded-xl";

  return (
    <div
      className={`relative overflow-hidden rounded-2xl border border-[#D8DED8] dark:border-[#243630] bg-[#141715] text-white ${
        compact ? "p-4 sm:p-5" : "p-6 sm:p-7"
      } transition-all duration-500 ${className}`}
    >
      {/* Top Notch Pill (subtle signature silhouette) */}
      <div className="mx-auto mb-4 h-1 w-9 rounded-full bg-white/15" />

      {/* Emerald Radial Glow on Confirmation */}
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute inset-0 transition-opacity duration-700 ${
          isEmeraldPhase ? "opacity-100" : "opacity-0"
        }`}
        style={{
          background:
            "radial-gradient(circle at 50% 56%, rgba(16, 185, 129, 0.24) 0%, rgba(4, 106, 56, 0.1) 38%, transparent 72%)",
        }}
      />

      {/* Crossfading Header */}
      <div className="relative z-10 text-center space-y-1 mb-5">
        <h3
          className={`font-display font-bold tracking-tight transition-colors duration-500 ${
            compact ? "text-base" : "text-lg sm:text-xl"
          } ${isConfirmed ? "text-[#E3EFE6]" : "text-white"}`}
        >
          {isConfirmed ? verifiedTitle : title}
        </h3>
        <p className="text-xs text-[#9AA69E] transition-opacity duration-300">
          {isConfirmed ? verifiedSubtitle : subtitle}
        </p>
      </div>

      {/* 3D Animated Stage */}
      <div
        className={`relative z-10 flex items-center justify-center ${
          compact ? "min-h-[84px]" : "min-h-[108px]"
        } ${status === "error" ? "animate-visro-otp-shake" : ""}`}
        style={{ perspective: "760px" }}
      >
        <div
          className="relative flex items-center justify-center transition-transform ease-[cubic-bezier(0.22,1,0.36,1)]"
          style={{
            transformStyle: "preserve-3d",
            transitionDuration: phase === "spin" ? "620ms" : "420ms",
            transform:
              phase === "spin"
                ? "rotateX(46deg) rotateZ(360deg) scale(0.95)"
                : phase === "fold"
                  ? "rotateX(0deg) rotateZ(360deg) scale(0.82)"
                  : "rotateX(0deg) rotateZ(0deg) scale(1)",
          }}
        >
          {/* Digit Tile Row -> Diamond Constellation -> Fold Inward */}
          <div
            className={`flex items-center justify-center ${
              compact ? "gap-1.5" : "gap-2"
            } transition-opacity duration-300 ${isConfirmed ? "opacity-0 pointer-events-none" : "opacity-100"}`}
          >
            {digits.map((digit, idx) => {
              const offset = getDiamondOffset(idx, length, compact);
              const boxWidthPx = compact ? (length > 4 ? 38 : 46) : length > 4 ? 48 : 56;
              const centerOffset = ((length - 1) / 2 - idx) * boxWidthPx;

              let tx = 0;
              let ty = 0;
              let rot = 0;
              let sc = 1;

              if (phase === "diamond" || phase === "spin") {
                tx = centerOffset + offset.x;
                ty = offset.y;
                rot = 45;
                sc = 0.92;
              } else if (phase === "fold") {
                tx = centerOffset;
                ty = 0;
                rot = 0;
                sc = 0.72;
              }

              const isFocused = focusedIdx === idx && phase === "idle";
              const isFilled = Boolean(digit);
              const borderColor = isEmeraldPhase
                ? "#10B981"
                : status === "error"
                  ? "#FB7185"
                  : isFocused || isFilled
                    ? "#F06449"
                    : "rgba(255,255,255,0.14)";
              const glowShadow = isEmeraldPhase
                ? "0 0 18px rgba(16, 185, 129, 0.35)"
                : isFocused || isFilled
                  ? "0 0 16px rgba(240, 100, 73, 0.28)"
                  : "none";

              return (
                <div
                  key={idx}
                  className="relative transition-all duration-400 ease-[cubic-bezier(0.22,1,0.36,1)]"
                  style={{
                    transform: `translate3d(${tx}px, ${ty}px, 0px) rotate(${rot}deg) scale(${sc})`,
                  }}
                >
                  <input
                    ref={(el) => {
                      inputRefs.current[idx] = el;
                    }}
                    type="text"
                    inputMode="numeric"
                    autoComplete={idx === 0 ? "one-time-code" : "off"}
                    maxLength={length}
                    aria-label={`OTP digit ${idx + 1} of ${length}`}
                    readOnly={autoLoopDemo || isAnimating}
                    disabled={disabled}
                    value={digit}
                    onFocus={() => setFocusedIdx(idx)}
                    onBlur={() => setFocusedIdx((prev) => (prev === idx ? null : prev))}
                    onChange={(e) => handleDigitChange(idx, e.target.value)}
                    onKeyDown={(e) => handleKeyDown(idx, e)}
                    onPaste={handlePaste}
                    style={{
                      borderColor,
                      boxShadow: glowShadow,
                    }}
                    className={`${boxSizeClass} bg-[#1C211E] border-2 text-center font-mono font-bold text-white caret-white focus:outline-none transition-all duration-300 selection:bg-[#046A38] ${
                      isAnimating ? "text-transparent" : ""
                    }`}
                  />
                  {/* Upright rotating digit glyph overlay during diamond / spin */}
                  {isAnimating && (
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-0 flex items-center justify-center font-mono font-bold text-white transition-transform duration-400"
                      style={{
                        transform: `rotate(${-rot}deg)`,
                      }}
                    >
                      {digit}
                    </span>
                  )}
                </div>
              );
            })}
          </div>

          {/* Folded Single Glowing Emerald Checkmark Box */}
          <div
            aria-hidden={!isConfirmed}
            className={`absolute flex items-center justify-center transition-all duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${
              isConfirmed ? "opacity-100 scale-100" : "opacity-0 scale-50 pointer-events-none"
            }`}
          >
            <div
              className={`${
                compact ? "w-12 h-12 rounded-xl" : "w-14 h-14 rounded-2xl"
              } bg-[#102E22] border-2 border-[#10B981] flex items-center justify-center`}
              style={{
                boxShadow: "0 0 28px rgba(16, 185, 129, 0.45), inset 0 0 12px rgba(16, 185, 129, 0.2)",
              }}
            >
              <svg
                viewBox="0 0 24 24"
                className={`${compact ? "w-6 h-6" : "w-7 h-7"} text-white`}
                fill="none"
                stroke="currentColor"
                strokeWidth="2.8"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path
                  d="M5 13l4 4L19 7"
                  className={isConfirmed ? "animate-visro-check-draw" : ""}
                />
              </svg>
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Prompt / Confirmed & Locked Footer */}
      <div className="relative z-10 mt-4 min-h-[24px] flex items-center justify-center text-xs">
        {isConfirmed ? (
          <div className="inline-flex items-center gap-1.5 text-[#6EE7B7] font-medium animate-in fade-in duration-300">
            <Lock className="w-3.5 h-3.5" />
            <span>{verifiedBadgeText}</span>
          </div>
        ) : (
          <div
            className={`transition-opacity duration-200 ${
              isAnimating ? "opacity-0" : "opacity-100"
            } text-[#9AA69E]`}
          >
            {onResend ? (
              <span>
                Nothing yet?{" "}
                <button
                  type="button"
                  disabled={resending || disabled}
                  onClick={onResend}
                  className="text-white font-semibold hover:underline cursor-pointer disabled:opacity-50"
                >
                  {resending ? "Sending..." : resendLabel}
                </button>
              </span>
            ) : (
              <span>{autoLoopDemo ? "Live animated verification preview" : "Enter 6-digit verification code"}</span>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
