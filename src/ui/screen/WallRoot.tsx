'use client';

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { JSX, MouseEvent } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { X } from 'lucide-react';

import { WallCanvas } from '@/ui/screen/WallCanvas';
import { QrDock } from '@/ui/screen/QrDock';
import { create_wall_sync } from '@/lib/host/wall_sync';
import { get_wall_state } from '@/lib/net/wall_persistence';
import type { ContributionV1 } from '@/lib/wall/types';
import { ATTRACT_IDLE_MS } from '@/lib/wall/constants';

const GLASS =
  'bg-white/8 backdrop-blur-2xl border border-white/12 rounded-[22px] shadow-[0_8px_32px_rgba(0,0,0,0.35)]';

const PILL =
  'bg-white/8 backdrop-blur-2xl border border-white/12 rounded-full shadow-[0_8px_32px_rgba(0,0,0,0.35)]';

const HOVER_CARD_WIDTH = 240;
const HOVER_EDGE_MARGIN = 16;
const HOVER_CARD_HEIGHT = 140;
const EXPANDED_CARD_WIDTH = 320;
const EXPANDED_CARD_HEIGHT = 460;
const WALL_STATE_POLL_MS = 30000;
const ATTRACT_TICK_MS = 6000;

function empty_subscribe(): () => void {
  return () => {};
}

function createNodeFromSvg(left: string, height: number): JSX.Element {
  const streak = height - 8;
  return (
    <svg
      aria-hidden="true"
      className="pointer-events-none absolute top-0 -translate-x-1/2"
      style={{ left }}
      width="10"
      height={height + 6}
      viewBox={`0 0 10 ${height + 6}`}
      fill="none"
    >
      <path d={`M1 0 h8 v${streak} a4 4 0 0 1 -8 0 z`} fill="#3ECF8E" />
      <circle cx="5" cy={height} r="2" fill="#3ECF8E" />
    </svg>
  );
}

export function WallRoot(): JSX.Element {
  const [contributions, set_contributions] = useState<ContributionV1[]>([]);
  const [connected, set_connected] = useState(false);
  const [frozen, set_frozen] = useState(false);
  const [spotlight_id, set_spotlight_id] = useState<string | null>(null);
  const [hover, set_hover] = useState<{ c: ContributionV1; x: number; y: number } | null>(null);
  const [selected, set_selected] = useState<ContributionV1 | null>(null);
  const [selected_anchor, set_selected_anchor] = useState<{ x: number; y: number } | null>(null);
  const reduced = useReducedMotion();
  const [replay_visible, set_replay_visible] = useState<ContributionV1[] | null>(null);
  const [backdrop_url, set_backdrop_url] = useState<string | null>(null);

  const join_url = useSyncExternalStore(
    empty_subscribe,
    () => window.location.origin + '/play',
    () => '',
  );

  const last_arrived_id = useRef<string | null>(null);
  const last_arrival_at = useRef<number>(0);
  const attract_counter = useRef(0);
  const replay_timer = useRef<number | null>(null);
  const replay_snap_timer = useRef<number | null>(null);
  const seen_replay_ref = useRef<string | null>(null);
  const start_replay_ref = useRef<() => void>(() => {});
  const hover_ref = useRef<{ c: ContributionV1; x: number; y: number } | null>(null);

  const start_replay = useCallback(() => {
    if (contributions.length === 0) return;
    if (replay_timer.current !== null) return;
    const sorted = contributions;
    const total = sorted.length;
    const step_ms = Math.min(400, Math.max(24, Math.floor(18000 / total)));
    if (replay_snap_timer.current !== null) {
      window.clearTimeout(replay_snap_timer.current);
      replay_snap_timer.current = null;
    }
    set_replay_visible([]);
    let step = 0;
    replay_timer.current = window.setInterval(() => {
      step += 1;
      set_replay_visible(sorted.slice(0, step));
      if (step >= total) {
        if (replay_timer.current !== null) {
          window.clearInterval(replay_timer.current);
          replay_timer.current = null;
        }
        replay_snap_timer.current = window.setTimeout(() => {
          replay_snap_timer.current = null;
          set_replay_visible(null);
        }, 400);
      }
    }, step_ms);
  }, [contributions]);

  useEffect(() => {
    start_replay_ref.current = start_replay;
  }, [start_replay]);

  useEffect(() => {
    last_arrival_at.current = Date.now();
    const sync = create_wall_sync({
      on_contributions: set_contributions,
      on_connection: set_connected,
      on_wall_state: (state) => {
        if (state.replay_started_at && state.replay_started_at !== seen_replay_ref.current) {
          seen_replay_ref.current = state.replay_started_at;
          start_replay_ref.current();
        }
      },
    });
    sync.start();
    return () => sync.stop();
  }, []);

  useEffect(() => {
    const on_keydown = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (event.repeat) return;
      if (event.key !== 'r' && event.key !== 'R') return;
      start_replay();
    };
    window.addEventListener('keydown', on_keydown);
    return () => window.removeEventListener('keydown', on_keydown);
  }, [start_replay]);

  useEffect(() => {
    if (selected === null) return;
    const on_keydown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      set_selected(null);
    };
    window.addEventListener('keydown', on_keydown);
    return () => window.removeEventListener('keydown', on_keydown);
  }, [selected]);

  useEffect(() => {
    return () => {
      if (replay_timer.current !== null) window.clearInterval(replay_timer.current);
      if (replay_snap_timer.current !== null) window.clearTimeout(replay_snap_timer.current);
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    let baseline_settled = false;
    const load_wall_state = async () => {
      try {
        const state = await get_wall_state();
        if (cancelled) return;
        set_frozen(state.frozen);
        if (!baseline_settled) {
          baseline_settled = true;
          seen_replay_ref.current = state.replay_started_at;
        } else if (
          state.replay_started_at &&
          state.replay_started_at !== seen_replay_ref.current
        ) {
          seen_replay_ref.current = state.replay_started_at;
          start_replay_ref.current();
        }
      } catch {
      }
    };
    void load_wall_state();
    const poll = window.setInterval(() => void load_wall_state(), WALL_STATE_POLL_MS);
    return () => {
      cancelled = true;
      window.clearInterval(poll);
    };
  }, []);

  useEffect(() => {
    const img = new Image();
    img.onload = () => set_backdrop_url('/mural-base.jpg');
    img.src = '/mural-base.jpg';
  }, []);

  useEffect(() => {
    if (contributions.length === 0) return;
    const newest = contributions[contributions.length - 1];
    if (newest.id !== last_arrived_id.current) {
      last_arrived_id.current = newest.id;
      last_arrival_at.current = Date.now();
      set_spotlight_id(newest.id);
    }
  }, [contributions]);

  useEffect(() => {
    const attract = window.setInterval(() => {
      if (contributions.length === 0) return;
      if (Date.now() - last_arrival_at.current <= ATTRACT_IDLE_MS) return;
      const strokes = contributions.filter((c) => c.kind === 'stroke');
      const pool = strokes.length > 0 ? strokes : contributions;
      const pick = pool[attract_counter.current % pool.length];
      attract_counter.current += 1;
      set_spotlight_id(pick.id);
    }, ATTRACT_TICK_MS);
    return () => window.clearInterval(attract);
  }, [contributions]);

  const count = contributions.length;

  const builders = useMemo(() => {
    const identities = new Set<string>();
    for (const c of contributions) {
      if (c.auth_uid) identities.add(c.auth_uid);
      else if (c.name) identities.add(`name:${c.name}`);
      else identities.add(`piece:${c.id}`);
    }
    return identities.size;
  }, [contributions]);

  const ticker = useMemo(
    () =>
      contributions
        .slice(-3)
        .reverse()
        .map((c) => c.name)
        .filter((n): n is string => Boolean(n)),
    [contributions],
  );

  const newest = count > 0 ? contributions[count - 1] : null;

  const card_c = selected ?? hover?.c ?? null;
  const card_anchor = selected !== null ? selected_anchor : hover;
  const card_width = selected !== null ? EXPANDED_CARD_WIDTH : HOVER_CARD_WIDTH;
  const card_height = selected !== null ? EXPANDED_CARD_HEIGHT : HOVER_CARD_HEIGHT;
  const card_left = card_anchor
    ? Math.min(
        Math.max(card_anchor.x + 20, HOVER_EDGE_MARGIN),
        Math.max(HOVER_EDGE_MARGIN, window.innerWidth - card_width - HOVER_EDGE_MARGIN),
      )
    : HOVER_EDGE_MARGIN;
  const card_top = card_anchor
    ? Math.min(
        Math.max(card_anchor.y + 20, HOVER_EDGE_MARGIN),
        Math.max(HOVER_EDGE_MARGIN, window.innerHeight - card_height - HOVER_EDGE_MARGIN),
      )
    : HOVER_EDGE_MARGIN;

  useEffect(() => {
    if (selected === null) return;
    const on_key = (event: KeyboardEvent) => {
      if (event.key === 'Escape') set_selected(null);
    };
    document.addEventListener('keydown', on_key);
    return () => document.removeEventListener('keydown', on_key);
  }, [selected]);

  const connection_label = frozen ? 'wall frozen' : connected ? 'live' : 'reconnecting';
  const dot_class = frozen
    ? 'bg-[#FFD166]'
    : connected
      ? 'bg-[#3ECF8E]'
      : 'bg-[#FFD166] animate-pulse motion-reduce:animate-none';

  const handle_wall_click = (event: MouseEvent<HTMLDivElement>) => {
    const target = event.target as HTMLElement;
    if (target.closest('[data-interactive]')) return;
    const current = hover_ref.current;
    if (selected !== null) {
      if (current !== null && current.c.id !== selected.id) {
        set_selected_anchor({ x: current.x, y: current.y });
        set_selected(current.c);
      } else {
        set_selected(null);
      }
      return;
    }
    if (current === null) return;
    set_selected_anchor({ x: current.x, y: current.y });
    set_selected(current.c);
  };

  return (
    <div
      className="relative h-dvh w-screen overflow-hidden bg-[#0D0D0D] text-[#F5F5F5]"
      onClick={handle_wall_click}
    >
      <WallCanvas
        contributions={replay_visible ?? contributions}
        all_contributions={contributions}
        backdrop_url={backdrop_url}
        spotlight_id={spotlight_id}
        on_hover={(c, x, y) => {
          const next = c ? { c, x, y } : null;
          hover_ref.current = next;
          set_hover(next);
        }}
      />

      {frozen && <div aria-hidden="true" className="absolute inset-0 bg-black/40 pointer-events-none" />}

      <div className="pointer-events-none absolute inset-0">
        {frozen && (
          <>
            {createNodeFromSvg('42%', 30)}
            {createNodeFromSvg('50%', 44)}
            {createNodeFromSvg('58%', 26)}
          </>
        )}

        <section aria-label="Wall title" aria-hidden="true" className="absolute left-12 top-12">
          <div className={`${PILL} px-6 py-3`}>
            <h1 className="text-[28px] font-semibold leading-tight text-[#6CCC93]">Builder Day Mural</h1>
          </div>
        </section>

        <section
          aria-label="Wall statistics"
          aria-hidden="true"
          className={`absolute right-12 top-12 ${PILL} px-7 py-3`}
        >
          <span className="text-[30px] font-semibold leading-none tabular-nums text-white">
            {count} pieces
          </span>
        </section>

        {ticker.length > 0 && (
          <section
            aria-label={`Recent builders, latest from ${newest?.name ?? 'anonymous'}`}
            aria-hidden="true"
            className={`absolute right-12 top-40 ${GLASS} px-6 py-4`}
          >
            <div className="text-[12px] font-semibold tracking-[0.14em] text-[#3ECF8E]">JUST ADDED</div>
            <ul className="mt-2 space-y-1">
              {ticker.map((name, index) => (
                <li key={`${name}-${index}`} className="text-[16px] text-white/85">
                  {name}
                </li>
              ))}
            </ul>
          </section>
        )}

        <div className="absolute bottom-12 left-12 flex items-center gap-2 rounded-full border border-white/12 bg-black/40 px-4 py-2 backdrop-blur-2xl">
          <span aria-hidden="true" className={`h-2 w-2 rounded-full ${dot_class}`} />
          <span
            aria-live="polite"
            className="text-[13px]"
            style={{ color: frozen ? '#FFD166' : connected ? '#3ECF8E' : '#A3A3A6' }}
          >
            {connection_label}
          </span>
        </div>

        <QrDock url={join_url} className="absolute bottom-12 right-12" />

        {replay_visible !== null && (
          <div
            aria-hidden="true"
            className={`absolute left-1/2 top-12 -translate-x-1/2 ${PILL} px-6 py-3`}
          >
            <span className="text-[15px] font-semibold tracking-[0.16em] text-[#6CCC93]">
              REPLAYING THE DAY
            </span>
          </div>
        )}

        {count === 0 && (
          <div aria-hidden="true" className="absolute inset-0 flex items-center justify-center">
            <div className={`${GLASS} px-10 py-8 text-center`}>
              <p className="text-[24px] font-semibold">Waiting for the first builder</p>
              <p className="mt-2 text-[14px] text-[#A3A3A6]">
                Scan the QR code to place the opening stroke
              </p>
            </div>
          </div>
        )}

        {frozen && (
          <div aria-hidden="true" className="absolute inset-0 flex items-center justify-center">
            <div className={`${GLASS} px-10 py-8 text-center`}>
              <p className="text-[34px] font-bold tracking-[0.08em]">BUILT BY {builders} BUILDERS</p>
              <p className="mt-2 text-[18px] text-white/85">{count} pieces · one wall</p>
            </div>
          </div>
        )}

        {card_c && card_anchor && (
          <motion.aside
            key={card_c.id}
            layout={!reduced}
            data-interactive=""
            role={selected !== null ? 'dialog' : undefined}
            aria-label={
              selected !== null
                ? `Profile of ${card_c.name ?? 'anonymous contributor'}`
                : `Contribution by ${card_c.name ?? 'anonymous'}`
            }
            className={`pointer-events-auto absolute z-10 ${GLASS} ${
              selected !== null ? 'p-6' : 'p-4'
            }`}
            style={{ left: card_left, top: card_top, width: card_width }}
            transition={
              reduced
                ? { duration: 0 }
                : { type: 'spring', stiffness: 400, damping: 34, mass: 0.8 }
            }
            onClick={() => {
              if (selected === null && hover !== null) {
                set_selected_anchor({ x: hover.x, y: hover.y });
                set_selected(hover.c);
              }
            }}
          >
            <p className="text-[16px] font-semibold">{card_c.name ?? 'anonymous'}</p>

            <AnimatePresence initial={false}>
              {selected !== null && (
                <motion.div
                  key="detail"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: reduced ? 0 : 0.18 }}
                >
                  <button
                    type="button"
                    aria-label="Close"
                    onClick={() => set_selected(null)}
                    className="liquid-glass liquid-press absolute right-3 top-3 flex h-9 w-9 items-center justify-center rounded-full text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3ECF8E]"
                  >
                    <X aria-hidden="true" size={16} />
                  </button>

                  {selected.kind === 'selfie' && selected.storage_path && (
                    <img
                      src={`${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/wall/${selected.storage_path}`}
                      alt={selected.name ?? 'selfie'}
                      className="mt-3 w-full max-h-56 rounded-2xl object-cover"
                    />
                  )}

                  {(selected.linkedin_url || selected.x_handle) && (
                    <div className="mt-4 grid grid-cols-2 gap-3">
                      {selected.linkedin_url && (
                        <a
                          href={selected.linkedin_url}
                          target="_blank"
                          rel="noreferrer noopener"
                          className="liquid-glass min-h-11 rounded-full px-4 py-3 text-center font-semibold text-[#6CCC93] hover:border-white/30 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3ECF8E]"
                        >
                          LinkedIn
                        </a>
                      )}
                      {selected.x_handle && (
                        <a
                          href={`https://x.com/${selected.x_handle}`}
                          target="_blank"
                          rel="noreferrer noopener"
                          className="liquid-glass min-h-11 rounded-full px-4 py-3 text-center font-semibold text-[#6CCC93] hover:border-white/30 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3ECF8E]"
                        >
                          X
                        </a>
                      )}
                    </div>
                  )}
                </motion.div>
              )}
            </AnimatePresence>
          </motion.aside>
        )}
      </div>
    </div>
  );
}
