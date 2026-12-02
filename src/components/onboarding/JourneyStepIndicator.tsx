"use client";

import React from "react";
import { Check } from "lucide-react";

interface JourneyStepIndicatorProps {
  activeStep: 1 | 2 | 3 | 4;
}

const JOURNEY_STEPS = [
  { num: 1, label: "Sign in" },
  { num: 2, label: "Choose plan" },
  { num: 3, label: "Confirm payment" },
  { num: 4, label: "Launch booking page" },
] as const;

export default function JourneyStepIndicator({
  activeStep,
}: JourneyStepIndicatorProps) {
  return (
    <div className="w-full bg-[#FFFFFF] dark:bg-[#141F1C] border-b border-[#E6EBE5] dark:border-[#22322D]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-3">
        <nav
          aria-label="Account setup progress"
          className="flex items-center justify-between sm:justify-start gap-2 sm:gap-6 overflow-x-auto no-scrollbar"
        >
          {JOURNEY_STEPS.map((step, index) => {
            const isCompleted = step.num < activeStep;
            const isActive = step.num === activeStep;

            return (
              <React.Fragment key={step.num}>
                <div className="flex items-center gap-2 shrink-0">
                  <span
                    className={`w-6 h-6 rounded-md text-xs font-semibold flex items-center justify-center tabular-nums transition-colors duration-150 ${
                      isCompleted
                        ? "bg-[#123C30] text-[#FFFFFF]"
                        : isActive
                        ? "bg-[#123C30] text-[#FFFFFF] ring-2 ring-[#C6A15B]/45"
                        : "bg-[#FAF9F6] dark:bg-[#0E1513] text-[#4B5751] dark:text-[#A6B5AD] border border-[#E6EBE5] dark:border-[#22322D]"
                    }`}
                  >
                    {isCompleted ? (
                      <Check className="w-3.5 h-3.5" />
                    ) : (
                      step.num
                    )}
                  </span>
                  <span
                    className={`text-xs sm:text-sm font-medium whitespace-nowrap ${
                      isActive
                        ? "text-[#161B18] dark:text-[#F2F4F2] font-semibold"
                        : isCompleted
                        ? "text-[#123C30] dark:text-[#C6A15B]"
                        : "text-[#4B5751] dark:text-[#A6B5AD]"
                    }`}
                  >
                    {step.label}
                  </span>
                </div>

                {index < JOURNEY_STEPS.length - 1 && (
                  <div
                    className={`hidden sm:block h-px flex-1 max-w-[40px] ${
                      isCompleted
                        ? "bg-[#123C30]"
                        : "bg-[#E6EBE5] dark:bg-[#22322D]"
                    }`}
                    aria-hidden="true"
                  />
                )}
              </React.Fragment>
            );
          })}
        </nav>
      </div>
    </div>
  );
}
