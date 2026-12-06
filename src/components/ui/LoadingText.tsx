"use client";

import React, { useEffect, useState } from "react";

interface LoadingTextProps {
  label?: string;
  className?: string;
}

/**
 * Text-only animated loading indicator cycling ".", "..", "..." without spinners or database labels.
 */
export function LoadingText({ label = "Loading", className = "" }: LoadingTextProps) {
  const [dotCount, setDotCount] = useState(1);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setDotCount((prev) => (prev >= 3 ? 1 : prev + 1));
    }, 380);
    return () => window.clearInterval(timer);
  }, []);

  const dots = ".".repeat(dotCount);

  return (
    <span className={`inline-block font-mono text-xs ${className}`} aria-live="polite">
      {label}
      <span className="inline-block w-4 text-left">{dots}</span>
    </span>
  );
}
