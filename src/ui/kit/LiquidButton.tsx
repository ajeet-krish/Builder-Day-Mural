"use client";

import Link from "next/link";
import { motion, useReducedMotion } from "motion/react";
import { useState, type ReactNode } from "react";
import { useCursorGlow } from "./use_cursor_glow";

type ButtonVariant = "primary" | "secondary" | "danger";
type ButtonSize = "sm" | "md" | "lg";

const BASE =
  "inline-flex items-center justify-center gap-2 rounded-full font-semibold tracking-[-0.01em] select-none transition-[border-color,box-shadow,background] duration-[280ms] ease-[cubic-bezier(0.22,1,0.36,1)] focus-visible:outline-2 focus-visible:outline-offset-2 liquid-press";

const SIZES: Record<ButtonSize, string> = {
  sm: "h-9 px-4 text-[13px]",
  md: "h-12 px-6 text-[15px]",
  lg: "h-[52px] px-7 text-base",
};

const VARIANTS: Record<ButtonVariant, string> = {
  primary:
    "bg-[#3ECF8E] text-[#0D0D0D] hover:bg-[#45D89B] active:bg-[#35B87C] shadow-[inset_0_1px_rgba(255,255,255,0.4),0_18px_38px_-14px_rgba(0,0,0,0.72)] focus-visible:outline-[#3ECF8E]",
  secondary:
    "liquid-glass text-white hover:border-white/30 focus-visible:outline-[#3ECF8E]",
  danger:
    "liquid-glass text-[#FF6B6B] border-[rgba(255,107,107,0.6)] hover:border-[rgba(255,107,107,0.85)] focus-visible:outline-[#FF6B6B]",
};

function useSupportsHover(): boolean {
  const [supported] = useState<boolean>(
    () =>
      typeof window !== "undefined" &&
      window.matchMedia("(hover: hover) and (pointer: fine)").matches
  );
  return supported;
}

export interface LiquidButtonProps {
  children: ReactNode;
  variant?: ButtonVariant;
  size?: ButtonSize;
  href?: string;
  glow?: boolean;
  className?: string;
  type?: "button" | "submit";
  disabled?: boolean;
  ariaLabel?: string;
  onClick?: () => void;
}

export function LiquidButton({
  children,
  variant = "secondary",
  size = "md",
  href,
  glow = true,
  className = "",
  type = "button",
  disabled = false,
  ariaLabel,
  onClick,
}: LiquidButtonProps) {
  const reduced = useReducedMotion();
  const supports_hover = useSupportsHover();
  const glow_ref = useCursorGlow();

  const classes = [
    BASE,
    SIZES[size],
    VARIANTS[variant],
    glow ? "liquid-glow" : "",
    className,
  ]
    .filter(Boolean)
    .join(" ");

  const press = reduced
    ? {}
    : { whileTap: { scale: 0.96 } as const };
  const hover =
    !reduced && supports_hover && !disabled
      ? { whileHover: { scale: 1.035 } as const }
      : {};
  const transition = {
    type: "spring" as const,
    stiffness: 700,
    damping: 40,
    mass: 0.6,
  };

  if (href !== undefined) {
    return (
      <Link
        href={href}
        className={classes}
        aria-label={ariaLabel}
        ref={glow ? (glow_ref as React.Ref<HTMLAnchorElement>) : undefined}
      >
        {children}
      </Link>
    );
  }

  return (
    <motion.button
      type={type}
      className={classes}
      aria-label={ariaLabel}
      disabled={disabled}
      onClick={onClick}
      ref={glow ? (glow_ref as React.Ref<HTMLButtonElement>) : undefined}
      {...press}
      {...hover}
      transition={transition}
    >
      {children}
    </motion.button>
  );
}

export default LiquidButton;

export interface LiquidCardProps {
  children: ReactNode;
  glow?: boolean;
  className?: string;
}

export function LiquidCard({ children, glow = false, className = "" }: LiquidCardProps) {
  const reduced = useReducedMotion();
  const glow_ref = useCursorGlow();

  const classes = ["liquid-glass", "rounded-3xl", glow ? "liquid-glow" : "", className]
    .filter(Boolean)
    .join(" ");

  if (reduced) {
    return (
      <div className={classes} ref={glow ? (glow_ref as React.Ref<HTMLDivElement>) : undefined}>
        {children}
      </div>
    );
  }

  return (
    <motion.div
      className={classes}
      ref={glow ? (glow_ref as React.Ref<HTMLDivElement>) : undefined}
      initial={{ opacity: 0, scale: 0.96 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ type: "spring", stiffness: 260, damping: 22 }}
    >
      {children}
    </motion.div>
  );
}
