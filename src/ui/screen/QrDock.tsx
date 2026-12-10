'use client';

import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { QrCode, X } from 'lucide-react';
import { toCanvas } from 'qrcode';

interface QrDockProps {
  url: string;
  className?: string;
}

export function QrDock({ url, className = '' }: QrDockProps) {
  const [open, set_open] = useState(true);
  const [qr_failed, set_qr_failed] = useState(false);
  const reduced = useReducedMotion();
  const container_ref = useRef<HTMLDivElement>(null);
  const canvas_ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (!open) return;
    const on_key = (event: KeyboardEvent) => {
      if (event.key === 'Escape') set_open(false);
    };
    document.addEventListener('keydown', on_key);
    return () => document.removeEventListener('keydown', on_key);
  }, [open]);

  useEffect(() => {
    if (!open || !url) return;
    const canvas = canvas_ref.current;
    if (!canvas) return;
    toCanvas(canvas, url, {
      width: 150,
      margin: 1,
      color: { dark: '#0D0D0D', light: '#FFFFFF' },
    }).catch(() => set_qr_failed(true));
  }, [open, url]);

  const motion_variants = reduced
    ? {
        initial: { opacity: 0 },
        animate: { opacity: 1 },
        exit: { opacity: 0 },
      }
    : {
        initial: { opacity: 0, scale: 0.92, y: 8 },
        animate: { opacity: 1, scale: 1, y: 0 },
        exit: { opacity: 0, scale: 0.92, y: 8 },
      };

  return (
    <div
      ref={container_ref}
      data-interactive=""
      className={`pointer-events-auto ${className}`}
    >
      <AnimatePresence initial={false}>
        {!open ? (
          <motion.button
            key="toggle"
            type="button"
            aria-label="Show join QR code"
            aria-expanded={false}
            onClick={() => set_open(true)}
            whileHover={reduced ? undefined : { scale: 1.035 }}
            whileTap={reduced ? undefined : { scale: 0.94 }}
            className="liquid-glass-wall liquid-glow liquid-press flex h-14 w-14 items-center justify-center rounded-full text-white/85 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3ECF8E]"
            initial={reduced ? { opacity: 0 } : { opacity: 0, scale: 0.9 }}
            animate={reduced ? { opacity: 1 } : { opacity: 1, scale: 1 }}
            exit={reduced ? { opacity: 0 } : { opacity: 0, scale: 0.9 }}
            transition={{ type: 'spring', stiffness: 440, damping: 24 }}
          >
            <QrCode aria-hidden="true" size={24} strokeWidth={1.5} />
          </motion.button>
        ) : (
          <motion.div
            key="card"
            role="dialog"
            aria-label="Join QR code"
            className="liquid-glass-wall relative w-[210px] origin-bottom-right rounded-3xl p-4"
            initial={motion_variants.initial}
            animate={motion_variants.animate}
            exit={motion_variants.exit}
            transition={{ type: 'spring', stiffness: 440, damping: 24 }}
          >
            <p className="font-display-face pr-6 text-center text-[14px] font-medium leading-snug text-white/90">
              Scan to leave your mark on Toronto
            </p>
            <div className="mt-3 flex justify-center">
              {qr_failed ? (
                <p className="break-all font-mono-tabular text-[11px] text-white/60">{url}</p>
              ) : (
                <canvas
                  ref={canvas_ref}
                  role="img"
                  aria-label="QR code linking to the join page"
                  className="h-[150px] w-[150px] rounded-xl"
                />
              )}
            </div>
            <button
              type="button"
              aria-label="Close QR code"
              onClick={() => set_open(false)}
              className="absolute right-2 top-2 flex h-7 w-7 items-center justify-center rounded-full text-white/50 transition-colors hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3ECF8E]"
            >
              <X aria-hidden="true" size={14} strokeWidth={1.5} />
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
