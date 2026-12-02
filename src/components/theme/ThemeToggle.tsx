"use client";

import React, { useEffect, useState } from "react";
import { Sun, Moon, Laptop } from "lucide-react";
import { useTheme, Theme } from "./ThemeProvider";

interface ThemeToggleProps {
  className?: string;
  variant?: "compact" | "segmented";
  size?: "sm" | "md";
}

export function ThemeToggle({
  className = "",
  variant = "compact",
  size = "md",
}: ThemeToggleProps) {
  const { theme, setTheme, resolvedTheme } = useTheme();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const isSmall = size === "sm";

  if (!mounted) {
    return (
      <div
        className={`${
          isSmall ? "w-8 h-8" : "w-9 h-9"
        } rounded-lg bg-[#FFFFFF] dark:bg-[#141F1C] border border-[#E6EBE5] dark:border-[#22322D] ${className}`}
      />
    );
  }

  if (variant === "segmented") {
    const options: { value: Theme; label: string; icon: typeof Sun }[] = [
      { value: "light", label: "Light", icon: Sun },
      { value: "dark", label: "Dark", icon: Moon },
      { value: "system", label: "Auto", icon: Laptop },
    ];

    return (
      <div
        className={`inline-flex items-center p-0.5 rounded-lg bg-[#FAF9F6] dark:bg-[#141F1C] border border-[#E6EBE5] dark:border-[#22322D] ${
          isSmall ? "text-xs" : "text-xs"
        } font-sans font-medium ${className}`}
        role="group"
        aria-label="Theme selector"
      >
        {options.map((opt) => {
          const Icon = opt.icon;
          const isActive = theme === opt.value;
          return (
            <button
              key={opt.value}
              type="button"
              onClick={() => setTheme(opt.value)}
              className={`flex items-center justify-center ${
                isSmall ? "gap-1 px-2 py-1" : "gap-1.5 px-2.5 py-1.5"
              } rounded-md transition-colors duration-150 cursor-pointer ${
                isActive
                  ? "bg-[#FFFFFF] dark:bg-[#123C30] text-[#161B18] dark:text-[#FFFFFF] font-semibold border border-[#E6EBE5] dark:border-[#22322D]"
                  : "text-[#4B5751] dark:text-[#A6B5AD] hover:text-[#161B18] dark:hover:text-[#FFFFFF]"
              }`}
              title={`Switch to ${opt.label} theme`}
              aria-label={`${opt.label} theme`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span className={isSmall ? "hidden sm:inline" : ""}>
                {opt.label}
              </span>
            </button>
          );
        })}
      </div>
    );
  }

  const cycleTheme = () => {
    if (theme === "light") setTheme("dark");
    else if (theme === "dark") setTheme("system");
    else setTheme("light");
  };

  const getIcon = () => {
    if (theme === "system") {
      return <Laptop className="w-3.5 h-3.5 text-[#4B5751] dark:text-[#A6B5AD]" />;
    }
    if (resolvedTheme === "dark") {
      return <Moon className="w-3.5 h-3.5 text-[#C6A15B]" />;
    }
    return <Sun className="w-3.5 h-3.5 text-[#C6A15B]" />;
  };

  const getLabel = () => {
    if (theme === "system") return "Auto";
    if (theme === "dark") return "Dark";
    return "Light";
  };

  return (
    <button
      type="button"
      onClick={cycleTheme}
      className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#FFFFFF] dark:bg-[#141F1C] border border-[#E6EBE5] dark:border-[#22322D] text-xs font-sans font-medium text-[#161B18] dark:text-[#F2F4F2] hover:border-[#123C30]/40 dark:hover:border-[#C6A15B]/50 transition-colors duration-150 cursor-pointer ${className}`}
      title={`Theme: ${getLabel()} (Click to cycle)`}
      aria-label={`Current theme ${getLabel()}. Switch theme.`}
    >
      {getIcon()}
      <span className="hidden sm:inline">{getLabel()}</span>
    </button>
  );
}
