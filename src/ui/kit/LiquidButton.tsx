"use client";

import Link from "next/link";
import { motion, useReducedMotion } from "motion/react";
import { useState, type ReactNode } from "react";
import { useCursorGlow } from "./use_cursor_glow";

type ButtonVariant = "primary" | "secondary" | "danger" | "warning";
type ButtonSize = "sm" | "md" | "lg" | "orb";

const BASE =
  "inline-flex items-center justify-center gap-2 rounded-full font-display-face font-semibold tracking-[-0.01em] select-none transition-[border-color,box-shadow,background] duration-[280ms] ease-[cubic-bezier(0.22,1,0.36,1)] focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-50 disabled:cursor-not-allowed liquid-press";

const SIZES: Record<ButtonSize, string> = {
  sm: "h-9 px-4 text-[13px]",
  md: "h-12 px-6 text-[15px]",
  lg: "h-[52px] px-7 text-base",
  orb: "h-11 w-11 p-0",
};

const VARIANTS: Record<ButtonVariant, string> = {
  primary:
    "bg-[#3ECF8E] text-[#0D0D0D] hover:bg-[#45D89B] active:bg-[#35B87C] shadow-[inset_0_1px_rgba(255,255,255,0.42),0_18px_38px_-14px_rgba(0,0,0,0.72)] focus-visible:outline-[#3ECF8E]",
  secondary:
    "liquid-glass text-white hover:border-[rgba(62,207,142,0.42)] focus-visible:outline-[#3ECF8E]",
  danger:
    "liquid-glass text-[#FF6B6B] border-[rgba(255,107,107,0.55)] hover:border-[rgba(255,107,107,0.85)] focus-visible:outline-[#FF6B6B]",
  warning:
    "liquid-glass text-[#FFD166] border-[rgba(255,209,102,0.55)] hover:border-[rgba(255,209,102,0.85)] focus-visible:outline-[#FFD166]",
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
  target?: string;
  rel?: string;
  glow?: boolean;
  className?: string;
  type?: "button" | "submit";
  disabled?: boolean;
  ariaLabel?: string;
  ariaPressed?: boolean;
  ariaBusy?: boolean;
  onClick?: () => void;
}

export function LiquidButton({
  children,
  variant = "secondary",
  size = "md",
  href,
  target,
  rel,
  glow = true,
  className = "",
  type = "button",
  disabled = false,
  ariaLabel,
  ariaPressed,
  ariaBusy,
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

  const press = reduced || disabled
    ? {}
    : { whileTap: { scale: 0.94 } as const };
  const hover =
    !reduced && supports_hover && !disabled
      ? { whileHover: { scale: 1.035 } as const }
      : {};
  const transition = {
    type: "spring" as const,
    stiffness: 440,
    damping: 24,
  };

  if (href !== undefined) {
    if (target === "_blank") {
      return (
        <a
          href={href}
          target={target}
          rel={rel ?? "noreferrer noopener"}
          className={classes}
          aria-label={ariaLabel}
          ref={glow ? (glow_ref as React.Ref<HTMLAnchorElement>) : undefined}
        >
          {children}
        </a>
      );
    }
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
      aria-pressed={ariaPressed}
      aria-busy={ariaBusy}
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
