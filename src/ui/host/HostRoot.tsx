'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { JSX } from 'react';
import { Play, RefreshCw } from 'lucide-react';

import { LiquidButton } from '@/ui/kit/LiquidButton';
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
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3ECF8E]';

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
    <div className="flex min-h-dvh flex-col bg-[#0B0D14] font-body text-[#F2F5FF] antialiased">
      <header className="liquid-glass sticky top-0 z-20 border-x-0 border-t-0 px-4 py-3">
        <div className="mx-auto flex w-full max-w-4xl flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <h1 className="font-display-face text-lg font-semibold tracking-tight text-[#3ECF8E]">
              Host console
            </h1>
            <span
              className={`font-mono-tabular inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wider ${wall_label_classes}`}
            >
              <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-current" />
              {wall_label}
            </span>
          </div>

          <div className="flex items-center gap-4">
            <div className="flex items-center gap-2">
              <span className="font-mono-tabular text-[11px] font-medium uppercase tracking-wider text-white/55">
                lockdown
              </span>
              <button
                type="button"
                aria-label="lockdown"
                aria-pressed={lockdown}
                disabled={wall_busy}
                onClick={() => void toggle_lockdown()}
                className={`relative h-[26px] w-11 shrink-0 rounded-full border transition-colors before:absolute before:-inset-y-3 before:left-0 before:right-0 before:content-[''] disabled:opacity-50 ${FOCUS_RING} ${
                  lockdown
                    ? 'border-[#FFD166]/60 bg-[#FFD166]'
                    : 'liquid-glass border-white/20'
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`absolute left-[3px] top-[3px] h-[18px] w-[18px] rounded-full transition-transform duration-200 ${
                    lockdown
                      ? 'translate-x-[20px] bg-[#0D0D0D]'
                      : 'translate-x-0 bg-white/85'
                  }`}
                />
              </button>
            </div>

            <LiquidButton
              variant="secondary"
              size="sm"
              onClick={() => {
                setLoading(true);
                void load();
              }}
              disabled={loading}
              ariaBusy={loading}
            >
              <RefreshCw
                aria-hidden="true"
                size={14}
                strokeWidth={1.5}
                className={loading ? 'animate-spin' : ''}
              />
              {loading ? 'Refreshing...' : 'Refresh'}
            </LiquidButton>
          </div>
        </div>
      </header>

      {error !== null ? (
        <div
          role="status"
          aria-live="polite"
          className="liquid-glass mx-auto mt-3 w-full max-w-4xl rounded-2xl border-[rgba(255,107,107,0.45)] bg-[#FF6B6B]/10 px-4 py-3 font-body text-sm text-[#FF6B6B]"
        >
          {error}
        </div>
      ) : null}

      <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-6 px-4 py-5">
        {booting ? (
          <p className="font-body text-sm text-white/45">loading wall...</p>
        ) : null}

        <section aria-labelledby="entries-heading" className="flex flex-col gap-3">
          <h2
            id="entries-heading"
            className="font-mono-tabular text-[11px] font-semibold uppercase tracking-[0.18em] text-white/55"
          >
            ALL ENTRIES · {entries.length}
          </h2>

          {entries.length === 0 ? (
            <p className="liquid-glass rounded-3xl border-dashed px-4 py-8 text-center font-body text-sm text-white/45">
              no entries yet
            </p>
          ) : (
            <div className="liquid-glass overflow-x-auto rounded-3xl">
              <table className="w-full min-w-[620px] border-collapse text-left text-xs">
                <caption className="sr-only">
                  All contributions, newest first
                </caption>
                <thead>
                  <tr className="border-b border-white/12">
                    <th
                      scope="col"
                      className="sticky top-0 z-10 bg-[#121521]/95 px-4 py-3 font-mono-tabular text-[11px] font-semibold uppercase tracking-wider text-white/55"
                    >
                      Name
                    </th>
                    <th
                      scope="col"
                      className="sticky top-0 z-10 bg-[#121521]/95 px-4 py-3 font-mono-tabular text-[11px] font-semibold uppercase tracking-wider text-white/55"
                    >
                      Type
                    </th>
                    <th
                      scope="col"
                      className="sticky top-0 z-10 bg-[#121521]/95 px-4 py-3 font-mono-tabular text-[11px] font-semibold uppercase tracking-wider text-white/55"
                    >
                      LinkedIn
                    </th>
                    <th
                      scope="col"
                      className="sticky top-0 z-10 bg-[#121521]/95 px-4 py-3 font-mono-tabular text-[11px] font-semibold uppercase tracking-wider text-white/55"
                    >
                      X
                    </th>
                    <th
                      scope="col"
                      className="sticky top-0 z-10 bg-[#121521]/95 px-4 py-3 font-mono-tabular text-[11px] font-semibold uppercase tracking-wider text-white/55"
                    >
                      When
                    </th>
                    <th
                      scope="col"
                      className="sticky top-0 z-10 bg-[#121521]/95 px-4 py-3 text-right font-mono-tabular text-[11px] font-semibold uppercase tracking-wider text-white/55"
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
                        <td className="px-4 py-3 font-medium text-white">
                          {trimmed_name.length > 0 ? (
                            trimmed_name
                          ) : (
                            <span className="font-normal text-white/40">
                              anonymous
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`font-mono-tabular inline-flex items-center rounded-full px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider ${
                              row.kind === 'selfie'
                                ? 'bg-[#3ECF8E]/15 text-[#3ECF8E]'
                                : 'bg-white/10 text-white/75'
                            }`}
                          >
                            {row.kind === 'selfie' ? 'selfie' : 'drawing'}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          {row.linkedin_url !== null &&
                          row.linkedin_url.length > 0 ? (
                            <a
                              href={row.linkedin_url}
                              target="_blank"
                              rel="noreferrer noopener"
                              className="text-[#3ECF8E] underline underline-offset-2 hover:text-[#45D89B]"
                            >
                              LinkedIn
                            </a>
                          ) : (
                            <span className="text-white/35">-</span>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          {row.x_handle !== null && row.x_handle.length > 0 ? (
                            <a
                              href={`https://x.com/${row.x_handle}`}
                              target="_blank"
                              rel="noreferrer noopener"
                              className="text-[#3ECF8E] underline underline-offset-2 hover:text-[#45D89B]"
                            >
                              @{row.x_handle}
                            </a>
                          ) : (
                            <span className="text-white/35">-</span>
                          )}
                        </td>
                        <td className="font-mono-tabular whitespace-nowrap px-4 py-3 text-white/70">
                          {when_est(row.created_at)}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3">
                          <div className="flex items-center justify-end gap-2">
                            {row.status === 'pending' ? (
                              <LiquidButton
                                variant="primary"
                                size="sm"
                                disabled={in_flight}
                                ariaBusy={in_flight}
                                onClick={() =>
                                  void run_row_action(row.id, 'visible')
                                }
                              >
                                Approve
                              </LiquidButton>
                            ) : null}
                            <LiquidButton
                              variant="secondary"
                              size="sm"
                              disabled={in_flight}
                              ariaBusy={in_flight}
                              onClick={() =>
                                void run_row_action(row.id, 'removed')
                              }
                            >
                              Remove
                            </LiquidButton>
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

        <div className="liquid-glass sticky bottom-0 z-10 -mx-4 mt-auto rounded-t-3xl border-x-0 border-b-0 px-4 pb-5 pt-4">
          <div className="mx-auto flex w-full max-w-4xl flex-col gap-3">
            <LiquidButton
              variant="warning"
              size="md"
              disabled={wall_busy}
              onClick={() => void change_freeze(!frozen)}
              className="w-full"
            >
              {frozen ? 'Unfreeze wall' : 'Freeze wall'}
            </LiquidButton>

            <LiquidButton
              variant="primary"
              size="lg"
              disabled={replay_busy}
              ariaBusy={replay_busy}
              onClick={() => void send_replay()}
              className="w-full"
            >
              <Play aria-hidden="true" size={18} strokeWidth={1.5} className="fill-current" />
              <span aria-live="polite">
                {replay_sent ? 'replay sent to the wall' : 'REPLAY THE DAY'}
              </span>
            </LiquidButton>
          </div>
        </div>
      </main>
    </div>
  );
}
