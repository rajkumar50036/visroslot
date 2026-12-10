import React from "react";
import Image from "next/image";
import Link from "next/link";
import { Phone } from "lucide-react";
import { PlatformLogo, PlatformLogoProps, PLATFORM_LOGO_ASSETS } from "./PlatformLogo";

export interface VisroSlotLogoProps {
  className?: string;
  size?: "xs" | "sm" | "md" | "lg" | "xl";
  showTagline?: boolean;
  href?: string | null;
  variant?: "full" | "compact" | "emblem" | "icon" | "dark" | "light" | string;
  priority?: boolean;
}

export function VisroSlotLogo({
  className = "",
  size = "md",
  showTagline = true,
  href = "/",
  variant = "compact",
  priority = false,
}: VisroSlotLogoProps) {
  // If variant is explicit "full", render the full circular logo
  if (variant === "full") {
    return (
      <PlatformLogo
        variant="full"
        size={size}
        href={href}
        className={className}
        priority={priority}
      />
    );
  }

  // If variant is "emblem" or "icon", render icon only
  if (variant === "emblem" || variant === "icon") {
    return (
      <PlatformLogo
        variant="emblem"
        size={size}
        href={href}
        className={className}
        priority={priority}
      />
    );
  }

  // Handle "dark" or "light" theme variants passed from older pages
  const theme = variant === "dark" ? "dark" : variant === "light" ? "light" : "auto";

  return (
    <PlatformLogo
      variant="compact"
      size={size}
      theme={theme}
      showTagline={showTagline}
      href={href}
      className={className}
      priority={priority}
    />
  );
}

export const VISRO_PHONE = "";
export const VISRO_PHONE_TEL = "";
export const VISRO_INSTAGRAM_URL = "https://www.instagram.com/visroslot?rpxt=dGNmc2E4eGR5c3J0";

export function VisroContactPhone(_props: {
  className?: string;
  showIcon?: boolean;
  variant?: "dark" | "light" | string;
}) {
  return null;
}

export { VisroContactPhone as VisroSupportLink };
export { PlatformLogo, PLATFORM_LOGO_ASSETS };
export default VisroSlotLogo;
