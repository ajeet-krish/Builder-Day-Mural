"use client";

import Image from "next/image";
import { MotionConfig, motion } from "motion/react";
import type { ReactNode } from "react";
import { LiquidButton } from "@/ui/kit/LiquidButton";

function Entrance({ index, children }: { index: number; children: ReactNode }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{
        delay: index * 0.06,
        type: "spring",
        stiffness: 260,
        damping: 24,
      }}
    >
      {children}
    </motion.div>
  );
}

export default function Home() {
  return (
    <MotionConfig reducedMotion="user">
      <section className="relative flex min-h-dvh flex-1 flex-col items-center justify-center overflow-hidden bg-canvas">
        <div className="absolute inset-0" aria-hidden="true">
          <Image
            src="/backdrop.jpg"
            alt=""
            fill
            priority
            sizes="100vw"
            className="object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-b from-black/70 via-black/50 to-black/80" />
        </div>

        <main className="relative z-10 flex w-full max-w-3xl flex-col items-center gap-6 px-6 text-center sm:gap-8">
          <Entrance index={0}>
            <span className="liquid-glass inline-block rounded-full px-4 py-1.5 text-xs font-medium uppercase tracking-[0.14em] text-white/80">
              Supabase Builder Day Toronto
            </span>
          </Entrance>

          <Entrance index={1}>
            <h1 className="font-display-face text-5xl font-bold leading-[1.05] text-white sm:text-7xl">
              Builder Day Mural
            </h1>
          </Entrance>

          <Entrance index={2}>
            <p className="max-w-md text-lg leading-7 text-white/75 sm:text-xl">
              Add your mark. The crowd builds the Supabase logo.
            </p>
          </Entrance>

          <Entrance index={3}>
            <nav
              aria-label="Mural views"
              className="flex flex-wrap items-center justify-center gap-3"
            >
              <LiquidButton
                variant="primary"
                size="lg"
                href="/play"
                className="min-w-[180px]"
              >
                Draw now
              </LiquidButton>
              <LiquidButton
                variant="secondary"
                size="lg"
                href="/screen"
                className="min-w-[180px]"
              >
                View the wall
              </LiquidButton>
            </nav>
          </Entrance>

          <Entrance index={4}>
            <p className="text-sm text-white/50">
              Scan the QR at the venue to contribute
            </p>
          </Entrance>
        </main>
      </section>
    </MotionConfig>
  );
}
