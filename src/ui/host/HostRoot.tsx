'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { JSX } from 'react';

import {
  set_contribution_status,
  get_wall_state,
  set_wall_state,
} from '@/lib/net/wall_persistence';
import { get_supabase } from '@/lib/net/supabase';
import type { ContributionV1, WallState } from '@/lib/wall/types';

const POLL_MS = 5000;

type RowStatus = 'pending' | 'visible' | 'removed';

function error_message(err: unknown): string {
  if (err instanceof Error && err.message.trim().length > 0) {
    return err.message;
  }
  return 'something went wrong, try again';
}

const est_formatter = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/Toronto',
  month: 'short',
  day: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
});

function when_est(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? 'unknown time' : est_formatter.format(date);
}

async function load_console_rows(): Promise<ContributionV1[]> {
  const supabase = get_supabase();
  const { data, error } = await supabase
    .from('contributions')
    .select('id, kind, name, linkedin_url, x_handle, status, created_at')
    .in('status', ['pending', 'visible'])
    .order('created_at', { ascending: false });
  if (error) {
    throw new Error(`load_console_rows failed: ${error.message}`);
  }
  return (data ?? []) as unknown as ContributionV1[];
}

const FOCUS_RING =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-[#0D0D0D]';

export function HostRoot(): JSX.Element {
  const [rows, setRows] = useState<ContributionV1[]>([]);
  const [lockdown, setLockdown] = useState(false);
  const [frozen, setFrozen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<Record<string, boolean>>({});
  const [wall_busy, setWallBusy] = useState(false);
  const [replay_busy, setReplayBusy] = useState(false);
  const [replay_sent, setReplaySent] = useState(false);
  const replay_timer = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (replay_timer.current !== null) {
        window.clearTimeout(replay_timer.current);
      }
    };
  }, []);

  const load = useCallback(async (): Promise<void> => {
    try {
      const [contribs, wall]: [ContributionV1[], WallState] = await Promise.all([
        load_console_rows(),
        get_wall_state(),
      ]);
      setRows(contribs);
      setLockdown(wall.lockdown);
      setFrozen(wall.frozen);
      setError(null);
    } catch (err) {
      setError(error_message(err));
    } finally {
      setLoading(false);
    }
  }, []);

  const load_ref = useRef(load);
  useEffect(() => {
    load_ref.current = load;
  });

  useEffect(() => {
    void load_ref.current();
    const timer = window.setInterval(() => {
      void load_ref.current();
    }, POLL_MS);
    return () => window.clearInterval(timer);
  }, [load]);

  const entries = [...rows].sort(
    (a, b) =>
      new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
  );

  const run_row_action = useCallback(
    async (id: string, status: RowStatus): Promise<void> => {
      setBusy((prev) => ({ ...prev, [id]: true }));
      setError(null);
      try {
        await set_contribution_status([id], status);
        await load();
      } catch (err) {
        setError(error_message(err));
      } finally {
        setBusy((prev) => ({ ...prev, [id]: false }));
      }
    },
    [load],
  );

  const toggle_lockdown = useCallback(async (): Promise<void> => {
    const next = !lockdown;
    setWallBusy(true);
    try {
      await set_wall_state({ lockdown: next });
      await load();
    } catch (err) {
      setError(error_message(err));
    } finally {
      setWallBusy(false);
    }
  }, [lockdown, load]);

  const change_freeze = useCallback(
    async (next: boolean): Promise<void> => {
      if (next) {
        const ok = window.confirm(
          'Freeze the wall? New submissions will be blocked and the wall will show the final state.',
        );
        if (!ok) return;
      }
      setWallBusy(true);
      try {
        await set_wall_state({ frozen: next });
        await load();
      } catch (err) {
        setError(error_message(err));
      } finally {
        setWallBusy(false);
      }
    },
    [load],
  );

  const send_replay = useCallback(async (): Promise<void> => {
    setReplayBusy(true);
    try {
      await set_wall_state({ replay_started_at: new Date().toISOString() });
      setReplaySent(true);
      if (replay_timer.current !== null) {
        window.clearTimeout(replay_timer.current);
      }
      replay_timer.current = window.setTimeout(() => {
        setReplaySent(false);
        replay_timer.current = null;
      }, 2000);
    } catch (err) {
      setError(error_message(err));
    } finally {
      setReplayBusy(false);
    }
  }, []);

  const wall_label = frozen ? 'frozen' : lockdown ? 'lockdown' : 'live';
  const wall_label_classes = frozen
    ? 'border-[#FF6B6B]/40 bg-[#FF6B6B]/10 text-[#FF6B6B]'
    : lockdown
      ? 'border-[#FFD166]/40 bg-[#FFD166]/10 text-[#FFD166]'
      : 'border-[#3ECF8E]/40 bg-[#3ECF8E]/10 text-[#3ECF8E]';

  const booting = loading && rows.length === 0 && error === null;

  return (
    <div className="flex min-h-dvh flex-col bg-[#0D0D0D] font-sans text-white antialiased">
      <header className="sticky top-0 z-20 border-b border-white/10 bg-[#0D0D0D]/90 px-4 py-3 backdrop-blur">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <h1 className="text-lg font-semibold tracking-tight text-[#6CCC93]">Host console</h1>
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wider ${wall_label_classes}`}
            >
              <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-current" />
              {wall_label}
            </span>
          </div>

          <div className="flex items-center gap-4">
            <div className="flex items-center gap-2">
              <span className="text-[11px] font-medium uppercase tracking-wider text-white/50">
                lockdown
              </span>
              <button
                type="button"
                aria-label="lockdown"
                aria-pressed={lockdown}
                disabled={wall_busy}
                onClick={() => void toggle_lockdown()}
                className={`relative h-[26px] w-11 shrink-0 rounded-full border transition-colors before:absolute before:-inset-y-3 before:left-0 before:right-0 before:content-[''] disabled:opacity-50 ${FOCUS_RING} focus-visible:ring-[#FFD166] ${
                  lockdown
                    ? 'border-[#FFD166]/60 bg-[#FFD166]'
                    : 'border-white/20 bg-white/10'
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`absolute left-[3px] top-[3px] h-[18px] w-[18px] rounded-full transition-transform duration-200 ${
                    lockdown
                      ? 'translate-x-[20px] bg-[#0D0D0D]'
                      : 'translate-x-0 bg-white/80'
                  }`}
                />
              </button>
            </div>

            <button
              type="button"
              onClick={() => {
                setLoading(true);
                void load();
              }}
              disabled={loading}
              className={`min-h-[44px] rounded-full border border-white/16 bg-white/8 px-4 text-sm font-medium text-white/80 transition-colors hover:bg-white/14 disabled:opacity-50 ${FOCUS_RING} focus-visible:ring-white/60`}
            >
              {loading ? 'Refreshing…' : 'Refresh'}
            </button>
          </div>
        </div>
      </header>

      {error !== null ? (
        <div
          role="status"
          aria-live="polite"
          className="mx-4 mt-3 rounded-[14px] border border-[#FF6B6B]/40 bg-[#FF6B6B]/10 px-4 py-3 text-sm text-[#FF6B6B]"
        >
          {error}
        </div>
      ) : null}

      <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-6 px-4 py-5">
        {booting ? (
          <p className="text-sm text-white/40">loading wall…</p>
        ) : null}

        <section aria-labelledby="entries-heading" className="flex flex-col gap-3">
          <h2
            id="entries-heading"
            className="text-[11px] font-semibold uppercase tracking-[0.18em] text-white/50"
          >
            ALL ENTRIES · {entries.length}
          </h2>

          {entries.length === 0 ? (
            <p className="rounded-[20px] border border-dashed border-white/12 bg-white/4 px-4 py-6 text-center text-sm text-white/40">
              no entries yet
            </p>
          ) : (
            <div className="overflow-x-auto rounded-[20px] border border-white/12 bg-white/8 backdrop-blur">
              <table className="w-full min-w-[620px] border-collapse text-left text-xs">
                <caption className="sr-only">
                  All contributions, newest first
                </caption>
                <thead>
                  <tr className="border-b border-white/12">
                    <th
                      scope="col"
                      className="sticky top-0 z-10 bg-[#1A1A1A] px-3 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-white/50"
                    >
                      Name
                    </th>
                    <th
                      scope="col"
                      className="sticky top-0 z-10 bg-[#1A1A1A] px-3 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-white/50"
                    >
                      Type
                    </th>
                    <th
                      scope="col"
                      className="sticky top-0 z-10 bg-[#1A1A1A] px-3 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-white/50"
                    >
                      LinkedIn
                    </th>
                    <th
                      scope="col"
                      className="sticky top-0 z-10 bg-[#1A1A1A] px-3 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-white/50"
                    >
                      X
                    </th>
                    <th
                      scope="col"
                      className="sticky top-0 z-10 bg-[#1A1A1A] px-3 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-white/50"
                    >
                      When
                    </th>
                    <th
                      scope="col"
                      className="sticky top-0 z-10 bg-[#1A1A1A] px-3 py-2.5 text-right text-[11px] font-semibold uppercase tracking-wider text-white/50"
                    >
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {entries.map((row) => {
                    const in_flight = busy[row.id] === true;
                    const trimmed_name =
                      typeof row.name === 'string' ? row.name.trim() : '';
                    return (
                      <tr
                        key={row.id}
                        className="border-b border-white/8 transition-colors last:border-b-0 hover:bg-white/4"
                      >
                        <td className="px-3 py-2.5 font-medium text-white">
                          {trimmed_name.length > 0 ? (
                            trimmed_name
                          ) : (
                            <span className="font-normal text-white/40">
                              anonymous
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-2.5">
                          <span
                            className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider ${
                              row.kind === 'selfie'
                                ? 'bg-[#3ECF8E]/15 text-[#3ECF8E]'
                                : 'bg-white/10 text-white/70'
                            }`}
                          >
                            {row.kind === 'selfie' ? 'selfie' : 'drawing'}
                          </span>
                        </td>
                        <td className="px-3 py-2.5">
                          {row.linkedin_url !== null &&
                          row.linkedin_url.length > 0 ? (
                            <a
                              href={row.linkedin_url}
                              target="_blank"
                              rel="noreferrer noopener"
                              className="text-[#6CCC93] underline"
                            >
                              LinkedIn
                            </a>
                          ) : (
                            <span className="text-white/40">-</span>
                          )}
                        </td>
                        <td className="px-3 py-2.5">
                          {row.x_handle !== null && row.x_handle.length > 0 ? (
                            <a
                              href={`https://x.com/${row.x_handle}`}
                              target="_blank"
                              rel="noreferrer noopener"
                              className="text-[#6CCC93] underline"
                            >
                              @{row.x_handle}
                            </a>
                          ) : (
                            <span className="text-white/40">-</span>
                          )}
                        </td>
                        <td className="whitespace-nowrap px-3 py-2.5 text-white/70">
                          {when_est(row.created_at)}
                        </td>
                        <td className="whitespace-nowrap px-3 py-2.5">
                          <div className="flex items-center justify-end gap-2">
                            {row.status === 'pending' ? (
                              <button
                                type="button"
                                disabled={in_flight}
                                aria-busy={in_flight}
                                onClick={() =>
                                  void run_row_action(row.id, 'visible')
                                }
                                className={`rounded-lg bg-[#3ECF8E] px-3 py-1.5 text-xs font-semibold text-[#0D0D0D] transition-colors hover:bg-[#3ECF8E]/88 disabled:opacity-50 ${FOCUS_RING} focus-visible:ring-[#3ECF8E]`}
                              >
                                Approve
                              </button>
                            ) : null}
                            <button
                              type="button"
                              disabled={in_flight}
                              aria-busy={in_flight}
                              onClick={() =>
                                void run_row_action(row.id, 'removed')
                              }
                              className={`rounded-lg border border-white/10 px-3 py-1.5 text-xs font-medium text-white/80 transition-colors hover:bg-white/10 disabled:opacity-50 ${FOCUS_RING} focus-visible:ring-white/60`}
                            >
                              Remove
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <div className="sticky bottom-0 z-10 -mx-4 border-t border-white/10 bg-[#0D0D0D]/95 px-4 pb-5 pt-4 backdrop-blur">
          <button
            type="button"
            disabled={wall_busy}
            onClick={() => void change_freeze(!frozen)}
            className={`min-h-[44px] w-full rounded-full border border-[#FFD166]/60 bg-[#FFD166]/10 px-5 text-sm font-semibold text-[#FFD166] transition-colors hover:bg-[#FFD166]/20 disabled:opacity-50 ${FOCUS_RING} focus-visible:ring-[#FFD166]`}
          >
            {frozen ? 'Unfreeze wall' : 'Freeze wall'}
          </button>

          <button
            type="button"
            disabled={replay_busy}
            aria-busy={replay_busy}
            onClick={() => void send_replay()}
            className={`mt-[14px] flex h-[56px] w-full items-center justify-center gap-2.5 rounded-2xl bg-[#3ECF8E] text-[17px] font-bold text-[#0D0D0D] shadow-[0_4px_18px_rgba(62,207,142,0.4)] transition-colors hover:bg-[#3ECF8E]/90 disabled:opacity-50 ${FOCUS_RING} focus-visible:ring-[#3ECF8E]`}
          >
            <svg
              width="18"
              height="18"
              viewBox="0 0 18 18"
              aria-hidden="true"
              focusable="false"
              className="shrink-0"
            >
              <path d="M5.5 3.6 L14.2 9 L5.5 14.4 Z" fill="#0D0D0D" />
            </svg>
            <span aria-live="polite">
              {replay_sent ? 'replay sent to the wall' : 'REPLAY THE DAY'}
            </span>
          </button>
        </div>
      </main>
    </div>
  );
}
