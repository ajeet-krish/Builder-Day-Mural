import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

import { create_wall_sync } from '../wall_sync';
import { POLL_FALLBACK_MS } from '@/lib/wall/constants';
import type { ContributionV1, ContributionStatus, WallState } from '@/lib/wall/types';

const m = vi.hoisted(() => ({
    handlers: new Map<string, (payload: unknown) => void>(),
    statusCallback: null as ((status: string) => void) | null,
    removeChannelCalls: [] as unknown[],
    channelNames: [] as string[],
    listCalls: 0,
    sinceCalls: 0,
    listImpl: null as (() => Promise<ContributionV1[]>) | null,
}));

vi.mock('@/lib/net/wall_persistence', () => ({
    list_contributions: (): Promise<ContributionV1[]> => {
        m.listCalls += 1;
        if (!m.listImpl) {
            throw new Error('listImpl fixture not configured before list_contributions call');
        }
        return m.listImpl();
    },
    list_contributions_since: (): Promise<ContributionV1[]> => {
        m.sinceCalls += 1;
        return Promise.resolve([]);
    },
}));

vi.mock('@/lib/net/supabase', () => ({
    get_supabase: () => ({
        channel: (name: string) => {
            m.channelNames.push(name);
            const ch = {
                on: (
                    _type: string,
                    filter: { event: string; table?: string },
                    handler: (payload: unknown) => void,
                ) => {
                    m.handlers.set(`${filter.table ?? '?'}:${filter.event}`, handler);
                    return ch;
                },
                subscribe: (cb: (status: string) => void) => {
                    m.statusCallback = cb;
                    return ch;
                },
            };
            return ch;
        },
        removeChannel: (channel: unknown) => {
            m.removeChannelCalls.push(channel);
        },
    }),
}));

function ts(n: number): string {
    return `2026-12-01T00:00:${String(n).padStart(2, '0')}.000Z`;
}

function registered(table: string, event: string): (payload: unknown) => void {
    const handler = m.handlers.get(`${table}:${event}`);
    if (!handler) {
        throw new Error(`no ${event} handler registered for table ${table}`);
    }
    return handler;
}

const insert_c = (): ((payload: unknown) => void) => registered('contributions', 'INSERT');
const update_c = (): ((payload: unknown) => void) => registered('contributions', 'UPDATE');
const delete_c = (): ((payload: unknown) => void) => registered('contributions', 'DELETE');
const update_wall_state = (): ((payload: unknown) => void) => registered('wall_state', 'UPDATE');

function row(
    id: string,
    created_at: string,
    status: ContributionStatus = 'visible',
    name: string | null = null,
): ContributionV1 {
    return {
        id,
        auth_uid: null,
        name,
        linkedin_url: null,
        x_handle: null,
        kind: 'stroke',
        strokes: null,
        storage_path: null,
        status,
        created_at,
    };
}

async function flush(): Promise<void> {
    for (let i = 0; i < 12; i++) {
        await Promise.resolve();
    }
}

function start_sync(): {
    sync: ReturnType<typeof create_wall_sync>;
    emits: ContributionV1[][];
    conns: boolean[];
    wall_states: WallState[];
} {
    const emits: ContributionV1[][] = [];
    const conns: boolean[] = [];
    const wall_states: WallState[] = [];
    const sync = create_wall_sync({
        on_contributions: (rows) => {
            emits.push(rows);
        },
        on_connection: (connected) => {
            conns.push(connected);
        },
        on_wall_state: (state) => {
            wall_states.push(state);
        },
    });
    return { sync, emits, conns, wall_states };
}

function ids(rows: ContributionV1[]): string[] {
    return rows.map((r) => r.id);
}

beforeEach(() => {
    vi.useFakeTimers();
    m.handlers.clear();
    m.statusCallback = null;
    m.removeChannelCalls = [];
    m.channelNames = [];
    m.listCalls = 0;
    m.sinceCalls = 0;
    m.listImpl = null;
});

afterEach(() => {
    vi.useRealTimers();
});

describe('1. start()', () => {
    it('fetches once, emits only visible rows in ascending order, and connects only after SUBSCRIBED', async () => {
        m.listImpl = async () => [
            row('a', ts(1)),
            row('b', ts(2), 'pending'),
            row('c', ts(3)),
        ];
        const { sync, emits, conns } = start_sync();

        sync.start();
        await flush();

        expect(m.listCalls).toBe(1);
        expect(m.channelNames).toEqual(['wall-sync']);
        expect(emits).toHaveLength(1);
        expect(ids(emits[0])).toEqual(['a', 'c']);
        expect(emits[0].map((r) => r.created_at)).toEqual([ts(1), ts(3)]);
        expect(conns).toEqual([]);
        expect(sync.is_connected()).toBe(false);

        m.statusCallback!('SUBSCRIBED');
        await flush();

        expect(conns).toEqual([true]);
        expect(sync.is_connected()).toBe(true);
        expect(m.listCalls).toBe(2);
        expect(ids(emits[emits.length - 1])).toEqual(['a', 'c']);
        expect(m.channelNames).toEqual(['wall-sync']);
    });

    it('is idempotent: a second start() does not fetch or register another channel', async () => {
        m.listImpl = async () => [];
        const { sync, emits } = start_sync();

        sync.start();
        await flush();
        sync.start();
        await flush();

        expect(m.listCalls).toBe(1);
        expect(m.channelNames).toEqual(['wall-sync']);
        expect(emits).toHaveLength(1);
    });
});

describe('2. INSERT handler', () => {
    async function start_empty(): Promise<ReturnType<typeof start_sync>> {
        m.listImpl = async () => [];
        const state = start_sync();
        state.sync.start();
        await flush();
        m.statusCallback!('SUBSCRIBED');
        await flush();
        return state;
    }

    it('upserts a visible row into the emitted array with a fresh array reference each emit', async () => {
        const { emits } = await start_empty();
        const baseline = emits.length;

        insert_c()({ new: row('x', ts(5)) });

        expect(emits).toHaveLength(baseline + 1);
        expect(ids(emits[emits.length - 1])).toEqual(['x']);
        expect(emits[emits.length - 1]).not.toBe(emits[emits.length - 2]);

        insert_c()({ new: row('y', ts(6)) });

        expect([...ids(emits[emits.length - 1])].sort()).toEqual(['x', 'y']);
        expect(emits[emits.length - 1]).not.toBe(emits[emits.length - 2]);
    });

    it('ignores a non-visible row without emitting', async () => {
        const { emits } = await start_empty();
        const baseline = emits.length;

        insert_c()({ new: row('p', ts(5), 'pending') });
        insert_c()({ new: row('r', ts(6), 'removed') });

        expect(emits).toHaveLength(baseline);
    });

    it('ignores a payload with no id without emitting', async () => {
        const { emits } = await start_empty();
        const baseline = emits.length;

        insert_c()({ new: { status: 'visible', created_at: ts(5) } });
        insert_c()({ new: null });

        expect(emits).toHaveLength(baseline);
    });
});

describe('3. UPDATE handler', () => {
    async function start_abc(): Promise<ReturnType<typeof start_sync>> {
        m.listImpl = async () => [row('a', ts(1)), row('b', ts(2)), row('c', ts(3))];
        const state = start_sync();
        state.sync.start();
        await flush();
        m.statusCallback!('SUBSCRIBED');
        await flush();
        return state;
    }

    it('drops a row whose status became removed', async () => {
        const { emits } = await start_abc();

        update_c()({ new: row('b', ts(2), 'removed') });

        expect(ids(emits[emits.length - 1])).toEqual(['a', 'c']);
    });

    it('ignores payloads without a string id', async () => {
        const { emits } = await start_abc();
        const baseline = emits.length;

        update_c()({ new: { status: 'visible', created_at: ts(4) } });
        update_c()({ new: { id: 42, status: 'removed' } });
        update_c()({});

        expect(emits).toHaveLength(baseline);
        expect(ids(emits[emits.length - 1])).toEqual(['a', 'b', 'c']);
    });
});

describe('4. DELETE handler', () => {
    async function start_ab(): Promise<ReturnType<typeof start_sync>> {
        m.listImpl = async () => [row('a', ts(1)), row('b', ts(2))];
        const state = start_sync();
        state.sync.start();
        await flush();
        m.statusCallback!('SUBSCRIBED');
        await flush();
        return state;
    }

    it('removes the row identified by payload.old.id', async () => {
        const { emits } = await start_ab();

        delete_c()({ old: { id: 'a' } });

        expect(ids(emits[emits.length - 1])).toEqual(['b']);
        expect(emits[emits.length - 1]).not.toBe(emits[emits.length - 2]);
    });

    it('ignores a delete for an id that is not on the wall', async () => {
        const { emits } = await start_ab();
        const baseline = emits.length;

        delete_c()({ old: { id: 'missing' } });

        expect(emits).toHaveLength(baseline);
    });

    it('ignores payloads without a string old id', async () => {
        const { emits } = await start_ab();
        const baseline = emits.length;

        delete_c()({ old: {} });
        delete_c()({ old: null });
        delete_c()({});
        delete_c()({ old: { id: 7 } });

        expect(emits).toHaveLength(baseline);
        expect(ids(emits[emits.length - 1])).toEqual(['a', 'b']);
    });
});

describe('5. CHANNEL_ERROR arms the fallback poll', () => {
    it('clears connected, polls with a full reconciliation, and surfaces status flips', async () => {
        let fetch: ContributionV1[] = [row('a', ts(1)), row('b', ts(2))];
        m.listImpl = async () => fetch;
        const { sync, emits, conns } = start_sync();

        sync.start();
        await flush();
        m.statusCallback!('SUBSCRIBED');
        await flush();
        expect(conns).toEqual([true]);
        expect(ids(emits[emits.length - 1])).toEqual(['a', 'b']);
        expect(m.listCalls).toBe(2);

        m.statusCallback!('CHANNEL_ERROR');
        await flush();

        expect(sync.is_connected()).toBe(false);
        expect(conns).toEqual([true, false]);

        fetch = [row('a', ts(1)), row('b', ts(2), 'removed')];
        await vi.advanceTimersByTimeAsync(POLL_FALLBACK_MS);
        await flush();

        expect(m.listCalls).toBe(3);
        expect(m.sinceCalls).toBe(0);
        expect(ids(emits[emits.length - 1])).toEqual(['a']);
    });

    it('does not double-arm the poll on repeated channel failures', async () => {
        m.listImpl = async () => [row('a', ts(1))];
        const { sync } = start_sync();
        sync.start();
        await flush();
        m.statusCallback!('SUBSCRIBED');
        await flush();

        m.statusCallback!('CHANNEL_ERROR');
        m.statusCallback!('TIMED_OUT');
        m.statusCallback!('CLOSED');
        await flush();
        expect(m.listCalls).toBe(2);

        await vi.advanceTimersByTimeAsync(POLL_FALLBACK_MS);
        await flush();

        expect(m.listCalls).toBe(3);
        expect(sync.is_connected()).toBe(false);
    });
});

describe('6. Recovery after CHANNEL_ERROR', () => {
    it('clears the poll timer, refetches, and reconnects on SUBSCRIBED', async () => {
        m.listImpl = async () => [row('a', ts(1)), row('b', ts(2))];
        const { sync, emits, conns } = start_sync();

        sync.start();
        await flush();
        m.statusCallback!('SUBSCRIBED');
        await flush();
        expect(conns).toEqual([true]);

        m.statusCallback!('CHANNEL_ERROR');
        await flush();
        expect(conns).toEqual([true, false]);

        m.statusCallback!('SUBSCRIBED');
        await flush();

        expect(sync.is_connected()).toBe(true);
        expect(conns).toEqual([true, false, true]);
        expect(m.listCalls).toBe(3);
        expect(ids(emits[emits.length - 1])).toEqual(['a', 'b']);

        await vi.advanceTimersByTimeAsync(POLL_FALLBACK_MS * 3);
        await flush();
        expect(m.listCalls).toBe(3);
    });
});

describe('7. stop()', () => {
    it('removes the channel, stops the poll, and ignores late handler calls', async () => {
        m.listImpl = async () => [row('a', ts(1)), row('b', ts(2))];
        const { sync, emits, conns } = start_sync();

        sync.start();
        await flush();
        m.statusCallback!('SUBSCRIBED');
        await flush();
        m.statusCallback!('CHANNEL_ERROR');
        await flush();
        expect(conns).toEqual([true, false]);
        expect(m.removeChannelCalls).toHaveLength(0);

        sync.stop();

        expect(m.removeChannelCalls).toHaveLength(1);
        expect(sync.is_connected()).toBe(false);

        await vi.advanceTimersByTimeAsync(POLL_FALLBACK_MS * 2);
        expect(m.listCalls).toBe(2);

        const baseline = emits.length;
        const conn_baseline = conns.length;
        insert_c()({ new: row('late', ts(9)) });
        update_c()({ new: row('a', ts(1), 'removed') });
        delete_c()({ old: { id: 'b' } });
        m.statusCallback!('SUBSCRIBED');
        m.statusCallback!('CHANNEL_ERROR');
        await flush();

        expect(emits).toHaveLength(baseline);
        expect(conns).toHaveLength(conn_baseline);
        expect(m.listCalls).toBe(2);
    });

    it('refresh() after stop does not emit', async () => {
        m.listImpl = async () => [row('a', ts(1))];
        const { sync, emits } = start_sync();
        sync.start();
        await flush();

        sync.stop();
        const baseline = emits.length;
        await sync.refresh();

        expect(emits).toHaveLength(baseline);
    });
});

describe('8. upsert_row ordering and emit guard', () => {
    async function start_abc(): Promise<ReturnType<typeof start_sync>> {
        m.listImpl = async () => [row('a', ts(1)), row('b', ts(2)), row('c', ts(3))];
        const state = start_sync();
        state.sync.start();
        await flush();
        m.statusCallback!('SUBSCRIBED');
        await flush();
        return state;
    }

    it('INSERT: a newer row is appended after older rows, keeping ascending order', async () => {
        m.listImpl = async () => [];
        const { sync, emits } = start_sync();
        sync.start();
        await flush();
        m.statusCallback!('SUBSCRIBED');
        await flush();

        insert_c()({ new: row('x', ts(5)) });
        insert_c()({ new: row('y', ts(6)) });

        expect(ids(emits[emits.length - 1])).toEqual(['x', 'y']);
    });

    it('INSERT: a duplicate id replaces the row in place, keeping ascending order', async () => {
        const { emits } = await start_abc();

        insert_c()({ new: row('b', ts(2), 'visible', 'updated name') });

        const latest = emits[emits.length - 1];
        expect(ids(latest)).toEqual(['a', 'b', 'c']);
        expect(latest[1].name).toBe('updated name');
    });

    it('UPDATE: a visible row upserts in place, keeping ascending order', async () => {
        const { emits } = await start_abc();

        update_c()({ new: row('b', ts(2), 'visible', 'renamed') });

        const latest = emits[emits.length - 1];
        expect(ids(latest)).toEqual(['a', 'b', 'c']);
        expect(latest[1].name).toBe('renamed');
    });

    it('UPDATE: an identical-content update does not emit', async () => {
        const { emits } = await start_abc();
        const baseline = emits.length;

        update_c()({ new: row('b', ts(2), 'visible') });
        expect(emits).toHaveLength(baseline);

        update_c()({ new: row('zz', ts(9), 'removed') });
        expect(emits).toHaveLength(baseline);
    });
});

describe('9. wall_state UPDATE handler', () => {
    it('delivers the id 1 state to on_wall_state and ignores other or invalid payloads without throwing', async () => {
        m.listImpl = async () => [];
        const { sync, wall_states } = start_sync();
        sync.start();
        await flush();
        m.statusCallback!('SUBSCRIBED');
        await flush();

        expect(m.handlers.has('contributions:UPDATE')).toBe(true);
        expect(m.handlers.has('wall_state:UPDATE')).toBe(true);

        const state: WallState = {
            lockdown: true,
            frozen: false,
            replay_started_at: null,
            updated_at: ts(7),
        };

        update_wall_state()({ new: { id: 1, ...state } });
        expect(wall_states).toHaveLength(1);
        expect(wall_states[0]).toEqual({ id: 1, ...state });

        update_wall_state()({ new: { id: 2, ...state } });
        expect(wall_states).toHaveLength(1);

        update_wall_state()({});
        update_wall_state()({ new: null });
        update_wall_state()({ new: { lockdown: true } });
        expect(wall_states).toHaveLength(1);
    });
});
