import { get_supabase } from '@/lib/net/supabase';
import { list_contributions } from '@/lib/net/wall_persistence';
import { POLL_FALLBACK_MS } from '@/lib/wall/constants';
import type { ContributionV1, WallState } from '@/lib/wall/types';

export interface WallSync {
    start: () => void;
    stop: () => void;
    refresh: () => Promise<void>;
    is_connected: () => boolean;
}

interface WallSyncHandlers {
    on_contributions: (rows: ContributionV1[]) => void;
    on_connection: (connected: boolean) => void;
    on_wall_state?: (state: WallState) => void;
}

type ChannelStatus = 'SUBSCRIBED' | 'CHANNEL_ERROR' | 'TIMED_OUT' | 'CLOSED';

interface ChangesPayload {
    new?: Record<string, unknown> | null;
    old?: Record<string, unknown> | null;
}

function as_contribution(row: Record<string, unknown> | null | undefined): ContributionV1 | null {
    if (!row || typeof row !== 'object' || !('id' in row)) {
        return null;
    }
    return row as unknown as ContributionV1;
}

function is_newer(a: ContributionV1, b: ContributionV1): boolean {
    return a.created_at > b.created_at;
}

function upsert_row(rows: ContributionV1[], row: ContributionV1): ContributionV1[] {
    const existing = rows.find((candidate) => candidate.id === row.id);
    if (existing !== undefined && JSON.stringify(existing) === JSON.stringify(row)) {
        return rows;
    }
    const without = rows.filter((candidate) => candidate.id !== row.id);
    const index = without.findIndex((candidate) => is_newer(candidate, row));
    if (index === -1) {
        return [...without, row];
    }
    const next = [...without];
    next.splice(index, 0, row);
    return next;
}

function remove_row(rows: ContributionV1[], id: string): ContributionV1[] {
    if (!rows.some((existing) => existing.id === id)) {
        return rows;
    }
    return rows.filter((existing) => existing.id !== id);
}

export function create_wall_sync(handlers: WallSyncHandlers): WallSync {
    let rows: ContributionV1[] = [];
    let connected = false;
    let poll_timer: ReturnType<typeof setInterval> | null = null;
    let destroyed = false;
    let channel: ReturnType<ReturnType<typeof get_supabase>['channel']> | null = null;

    const emit_rows = (): void => {
        if (destroyed) {
            return;
        }
        handlers.on_contributions([...rows]);
    };

    const set_connected = (next: boolean): void => {
        if (destroyed || connected === next) {
            return;
        }
        connected = next;
        handlers.on_connection(next);
    };

    const ensure_poll = (): void => {
        if (destroyed || poll_timer !== null) {
            return;
        }
        poll_timer = setInterval(() => {
            void run_poll_tick();
        }, POLL_FALLBACK_MS);
    };

    const stop_poll = (): void => {
        if (poll_timer !== null) {
            clearInterval(poll_timer);
            poll_timer = null;
        }
    };

    const run_poll_tick = async (): Promise<void> => {
        if (destroyed) {
            return;
        }
        try {
            const all = await list_contributions();
            if (destroyed) {
                return;
            }
            const next = all.filter((row) => row.status === 'visible');
            if (JSON.stringify(next) === JSON.stringify(rows)) {
                return;
            }
            rows = next;
            emit_rows();
        } catch {
        }
    };

    const refresh = async (): Promise<void> => {
        const all = await list_contributions();
        if (destroyed) {
            return;
        }
        rows = all.filter((row) => row.status === 'visible');
        emit_rows();
    };

    const handle_insert = (payload: ChangesPayload): void => {
        if (destroyed) {
            return;
        }
        const row = as_contribution(payload?.new);
        if (!row || row.status !== 'visible') {
            return;
        }
        rows = upsert_row(rows, row);
        emit_rows();
    };

    const handle_update = (payload: ChangesPayload): void => {
        if (destroyed) {
            return;
        }
        const row = as_contribution(payload?.new);
        if (!row || typeof row.id !== 'string') {
            return;
        }
        if (row.status === 'visible') {
            const next = upsert_row(rows, row);
            if (next !== rows) {
                rows = next;
                emit_rows();
            }
            return;
        }
        const next = remove_row(rows, row.id);
        if (next !== rows) {
            rows = next;
            emit_rows();
        }
    };

    const handle_delete = (payload: ChangesPayload): void => {
        if (destroyed) {
            return;
        }
        const old_id = payload?.old?.id;
        if (typeof old_id !== 'string') {
            return;
        }
        const next = remove_row(rows, old_id);
        if (next !== rows) {
            rows = next;
            emit_rows();
        }
    };

    const handle_wall_state = (payload: ChangesPayload): void => {
        if (destroyed) {
            return;
        }
        const row = payload?.new;
        if (!row || typeof row !== 'object' || !('id' in row)) {
            return;
        }
        if (row.id !== 1) {
            return;
        }
        handlers.on_wall_state?.(row as unknown as WallState);
    };

    const handle_status = (status: ChannelStatus): void => {
        if (destroyed) {
            return;
        }
        if (status === 'SUBSCRIBED') {
            stop_poll();
            void refresh()
                .catch(() => {
                    ensure_poll();
                })
                .finally(() => {
                    set_connected(true);
                });
            return;
        }
        if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
            set_connected(false);
            ensure_poll();
        }
    };

    const start = (): void => {
        if (destroyed || channel !== null) {
            return;
        }
        void refresh()
            .catch(() => {
            })
            .finally(() => {
                if (destroyed || channel !== null) {
                    return;
                }
                channel = get_supabase()
                    .channel('wall-sync')
                    .on(
                        'postgres_changes',
                        { event: 'INSERT', schema: 'public', table: 'contributions' },
                        handle_insert,
                    )
                    .on(
                        'postgres_changes',
                        { event: 'UPDATE', schema: 'public', table: 'contributions' },
                        handle_update,
                    )
                    .on(
                        'postgres_changes',
                        { event: 'DELETE', schema: 'public', table: 'contributions' },
                        handle_delete,
                    )
                    .on(
                        'postgres_changes',
                        { event: 'UPDATE', schema: 'public', table: 'wall_state' },
                        handle_wall_state,
                    )
                    .subscribe(handle_status);
            });
    };

    const stop = (): void => {
        destroyed = true;
        stop_poll();
        if (channel !== null) {
            get_supabase().removeChannel(channel);
            channel = null;
        }
        connected = false;
    };

    return {
        start,
        stop,
        refresh,
        is_connected: () => connected,
    };
}
