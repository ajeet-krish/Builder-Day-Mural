'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

import { get_supabase } from '@/lib/net/supabase';
import {
    insert_contribution,
    set_contribution_status,
    get_wall_state,
} from '@/lib/net/wall_persistence';
import { compress_strokes_to_budget, validate_strokes } from '@/lib/wall/strokes';
import { region_of } from '@/lib/wall/layout';
import { RATE_LIMIT_MS } from '@/lib/wall/constants';
import type { ContributionInsert, WallState } from '@/lib/wall/types';
import type { StrokeV1 } from '@/lib/wall/types';

export type AuthState = 'pending' | 'ready' | 'failed';

export interface SubmitProfile {
    name: string | null;
    linkedin_url: string | null;
    x_handle: string | null;
}

export interface SubmitInput extends SubmitProfile {
    strokes: StrokeV1[];
}

export type SubmitResult =
    | {
          ok: true;
          id: string;
          replaced: boolean;
          pending: boolean;
          zone: 'logo' | 'wall' | 'sky' | null;
      }
    | { ok: false; error: string };

export interface WallSubmitApi {
    auth_state: AuthState;
    auth_uid: string | null;
    retry_auth: () => void;
    frozen: boolean;
    lockdown: boolean;
    submitting: boolean;
    last_error: string | null;
    submit: (input: SubmitInput) => Promise<SubmitResult>;
    submit_selfie: (
        blob: Blob,
        profile: SubmitProfile,
    ) => Promise<SubmitResult>;
    remove_own: (id: string) => Promise<{ ok: boolean; error?: string }>;
}

const message_of = (err: unknown): string =>
    err instanceof Error ? err.message : String(err);

const selfie_extension = (mime: string): string => {
    if (mime === 'image/jpeg') return '.jpg';
    if (mime === 'image/png') return '.png';
    return '.webp';
};

const DRAFT_STORAGE_KEY = 'wall_draft';
const DRAFT_SUFFIX =
    ' (your drawing is saved and will retry automatically)';

interface WallDraft {
    kind: 'stroke' | 'selfie';
    strokes?: StrokeV1[];
    storage_path?: string | null;
    selfie_blob?: Blob;
    profile: SubmitProfile;
    saved_at: number;
}

let selfie_draft: WallDraft | null = null;
let retry_in_progress = false;

const save_stroke_draft = (
    strokes: StrokeV1[],
    profile: SubmitProfile,
): void => {
    const draft: WallDraft = {
        kind: 'stroke',
        strokes,
        profile,
        saved_at: Date.now(),
    };
    try {
        window.localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(draft));
    } catch {
        return;
    }
};

const load_stroke_draft = (): WallDraft | null => {
    try {
        const raw = window.localStorage.getItem(DRAFT_STORAGE_KEY);
        if (!raw) {
            return null;
        }
        const parsed = JSON.parse(raw) as WallDraft;
        if (parsed.kind !== 'stroke' || !Array.isArray(parsed.strokes)) {
            return null;
        }
        return parsed;
    } catch {
        return null;
    }
};

const clear_stroke_draft = (): void => {
    try {
        window.localStorage.removeItem(DRAFT_STORAGE_KEY);
    } catch {
        return;
    }
};

const stash_selfie_draft = (blob: Blob, profile: SubmitProfile): void => {
    selfie_draft = {
        kind: 'selfie',
        selfie_blob: blob,
        profile,
        saved_at: Date.now(),
    };
};

const persist_contribution = async (
    auth_uid: string | null,
    payload: ContributionInsert,
): Promise<{ id: string; replaced: boolean }> => {
    const row = await insert_contribution(payload);
    return { id: row.id, replaced: false };
};

export function useWallSubmit(): WallSubmitApi {
    const [auth_state, set_auth_state] = useState<AuthState>('pending');
    const [auth_uid, set_auth_uid] = useState<string | null>(null);
    const [auth_attempt, set_auth_attempt] = useState(0);
    const [frozen, set_frozen] = useState(false);
    const [lockdown, set_lockdown] = useState(false);
    const [submitting, set_submitting] = useState(false);
    const [last_error, set_last_error] = useState<string | null>(null);

    const submitting_ref = useRef(false);
    const last_submit_at_ref = useRef(0);
    const wall_state_error_ref = useRef<string | null>(null);

    useEffect(() => {
        let cancelled = false;

        const run_auth = async (): Promise<void> => {
            set_auth_state('pending');
            try {
                const session = (await get_supabase().auth.getSession()).data
                    .session;
                const active =
                    session ??
                    (await get_supabase().auth.signInAnonymously()).data
                        .session;
                if (!active) {
                    throw new Error('no session available after sign in');
                }
                if (cancelled) {
                    return;
                }
                set_auth_uid(active.user.id);
                set_auth_state('ready');
            } catch {
                if (cancelled) {
                    return;
                }
                set_auth_state('failed');
            }
        };

        void run_auth();

        return () => {
            cancelled = true;
        };
    }, [auth_attempt]);

    useEffect(() => {
        let cancelled = false;

        const run_wall_state = async (): Promise<void> => {
            try {
                const wall: WallState = await get_wall_state();
                if (cancelled) {
                    return;
                }
                set_frozen(wall.frozen);
                set_lockdown(wall.lockdown);
                wall_state_error_ref.current = null;
            } catch (err) {
                if (cancelled) {
                    return;
                }
                set_frozen(false);
                set_lockdown(false);
                wall_state_error_ref.current = message_of(err);
            }
        };

        void run_wall_state();

        return () => {
            cancelled = true;
        };
    }, []);

    const retry_auth = useCallback(() => {
        set_auth_attempt((attempt) => attempt + 1);
    }, []);

    useEffect(() => {
        let cancelled = false;

        const run_retry = (): void => {
            void retry_drafts({
                auth_uid,
                on_success: () => {
                    if (!cancelled) {
                        set_last_error(null);
                    }
                },
            });
        };

        window.addEventListener('online', run_retry);
        run_retry();

        return () => {
            cancelled = true;
            window.removeEventListener('online', run_retry);
        };
    }, [auth_uid]);

    const submit = useCallback(
        async (input: SubmitInput): Promise<SubmitResult> => {
            if (auth_state !== 'ready') {
                return {
                    ok: false,
                    error: 'still connecting, try again in a second',
                };
            }
            if (submitting_ref.current) {
                return {
                    ok: false,
                    error: 'submission already in progress',
                };
            }
            const now = Date.now();
            if (now - last_submit_at_ref.current < RATE_LIMIT_MS) {
                return {
                    ok: false,
                    error: 'slow down a moment before adding another piece',
                };
            }

            const prepared_strokes = compress_strokes_to_budget(input.strokes);
            const validation = validate_strokes(prepared_strokes);
            if (!validation.ok) {
                return { ok: false, error: validation.reason };
            }

            submitting_ref.current = true;
            set_submitting(true);
            set_last_error(null);
            try {
                let wall_lockdown = lockdown;
                let wall_frozen = frozen;
                try {
                    const wall: WallState = await get_wall_state();
                    wall_lockdown = wall.lockdown;
                    wall_frozen = wall.frozen;
                    set_frozen(wall.frozen);
                    set_lockdown(wall.lockdown);
                    wall_state_error_ref.current = null;
                } catch (err) {
                    wall_state_error_ref.current = message_of(err);
                }

                if (wall_frozen) {
                    return { ok: false, error: 'the wall is closed right now' };
                }

                const status = wall_lockdown ? 'pending' : 'visible';
                const payload: ContributionInsert = {
                    kind: 'stroke',
                    strokes: prepared_strokes,
                    name: input.name,
                    linkedin_url: input.linkedin_url,
                    x_handle: input.x_handle,
                    status,
                };

                const { id, replaced } = await persist_contribution(
                    auth_uid,
                    payload,
                );

                let zone: 'logo' | 'wall' | 'sky' | null = null;
                if (status === 'visible') {
                    try {
                        const counted = await get_supabase()
                            .from('contributions')
                            .select('id', { count: 'exact', head: true })
                            .eq('status', 'visible');
                        if (!counted.error) {
                            zone = region_of(
                                Math.max(0, (counted.count ?? 1) - 1),
                            );
                        }
                    } catch {
                        zone = null;
                    }
                }

                clear_stroke_draft();
                last_submit_at_ref.current = Date.now();
                return {
                    ok: true,
                    id,
                    replaced,
                    pending: status === 'pending',
                    zone,
                };
            } catch (err) {
                const message = message_of(err);
                save_stroke_draft(prepared_strokes, input);
                set_last_error(message);
                return {
                    ok: false,
                    error:
                        'could not save your piece: ' + message + DRAFT_SUFFIX,
                };
            } finally {
                submitting_ref.current = false;
                set_submitting(false);
            }
        },
        [auth_state, auth_uid, frozen, lockdown],
    );

    const submit_selfie = useCallback(
        async (blob: Blob, profile: SubmitProfile): Promise<SubmitResult> => {
            if (auth_state !== 'ready') {
                return {
                    ok: false,
                    error: 'still connecting, try again in a second',
                };
            }
            if (submitting_ref.current) {
                return {
                    ok: false,
                    error: 'submission already in progress',
                };
            }
            const now = Date.now();
            if (now - last_submit_at_ref.current < RATE_LIMIT_MS) {
                return {
                    ok: false,
                    error: 'slow down a moment before adding another piece',
                };
            }

            submitting_ref.current = true;
            set_submitting(true);
            set_last_error(null);
            let uploaded_path: string | null = null;
            try {
                let wall_lockdown = lockdown;
                let wall_frozen = frozen;
                try {
                    const wall: WallState = await get_wall_state();
                    wall_lockdown = wall.lockdown;
                    wall_frozen = wall.frozen;
                    set_frozen(wall.frozen);
                    set_lockdown(wall.lockdown);
                    wall_state_error_ref.current = null;
                } catch (err) {
                    wall_state_error_ref.current = message_of(err);
                }

                if (wall_frozen) {
                    stash_selfie_draft(blob, profile);
                    return {
                        ok: false,
                        error: 'the wall is closed right now' + DRAFT_SUFFIX,
                    };
                }

                const path =
                    'wall/' +
                    crypto.randomUUID() +
                    selfie_extension(blob.type);
                const { error } = await get_supabase()
                    .storage.from('wall')
                    .upload(path, blob, {
                        contentType: blob.type || 'image/jpeg',
                        upsert: false,
                    });
                if (error) {
                    const message = 'photo upload failed: ' + error.message;
                    stash_selfie_draft(blob, profile);
                    set_last_error(message);
                    return { ok: false, error: message + DRAFT_SUFFIX };
                }
                uploaded_path = path;

                const status = wall_lockdown ? 'pending' : 'visible';
                const payload: ContributionInsert = {
                    kind: 'selfie',
                    storage_path: path,
                    ...profile,
                    status,
                };

                const { id, replaced } = await persist_contribution(
                    auth_uid,
                    payload,
                );

                let zone: 'logo' | 'wall' | 'sky' | null = null;
                if (status === 'visible') {
                    try {
                        const counted = await get_supabase()
                            .from('contributions')
                            .select('id', { count: 'exact', head: true })
                            .eq('status', 'visible');
                        if (!counted.error) {
                            zone = region_of(
                                Math.max(0, (counted.count ?? 1) - 1),
                            );
                        }
                    } catch {
                        zone = null;
                    }
                }

                selfie_draft = null;
                last_submit_at_ref.current = Date.now();
                return {
                    ok: true,
                    id,
                    replaced,
                    pending: status === 'pending',
                    zone,
                };
            } catch (err) {
                if (uploaded_path !== null) {
                    await get_supabase()
                        .storage.from('wall')
                        .remove([uploaded_path])
                        .catch(() => {});
                }
                const message = message_of(err);
                stash_selfie_draft(blob, profile);
                set_last_error(message);
                return {
                    ok: false,
                    error:
                        'could not save your piece: ' + message + DRAFT_SUFFIX,
                };
            } finally {
                submitting_ref.current = false;
                set_submitting(false);
            }
        },
        [auth_state, auth_uid, frozen, lockdown],
    );

    const remove_own = useCallback(
        async (id: string): Promise<{ ok: boolean; error?: string }> => {
            try {
                await set_contribution_status([id], 'removed');
                set_last_error(null);
                return { ok: true };
            } catch (err) {
                const message = message_of(err);
                set_last_error(message);
                return { ok: false, error: message };
            }
        },
        [],
    );

    return {
        auth_state,
        auth_uid,
        retry_auth,
        frozen,
        lockdown,
        submitting,
        last_error,
        submit,
        submit_selfie,
        remove_own,
    };
}

const retry_stroke_draft = async (
    auth_uid: string,
    draft: WallDraft,
    on_success?: () => void,
): Promise<void> => {
    const strokes = draft.strokes;
    if (!strokes) {
        return;
    }
    let wall: WallState;
    try {
        wall = await get_wall_state();
    } catch {
        return;
    }
    if (wall.frozen) {
        return;
    }
    const status = wall.lockdown ? 'pending' : 'visible';
    const payload: ContributionInsert = {
        kind: 'stroke',
        strokes,
        name: draft.profile.name,
        linkedin_url: draft.profile.linkedin_url,
        x_handle: draft.profile.x_handle,
        status,
    };
    try {
        await persist_contribution(auth_uid, payload);
    } catch {
        return;
    }
    const current = load_stroke_draft();
    if (current && current.saved_at === draft.saved_at) {
        clear_stroke_draft();
    }
    on_success?.();
};

const retry_selfie_draft = async (
    auth_uid: string,
    draft: WallDraft,
    on_success?: () => void,
): Promise<void> => {
    const blob = draft.selfie_blob;
    if (!blob) {
        selfie_draft = null;
        return;
    }
    let wall: WallState;
    try {
        wall = await get_wall_state();
    } catch {
        return;
    }
    if (wall.frozen) {
        return;
    }
    const path =
        'wall/' +
        crypto.randomUUID() +
        selfie_extension(blob.type);
    let uploaded_path: string | null = null;
    try {
        const { error } = await get_supabase()
            .storage.from('wall')
            .upload(path, blob, {
                contentType: blob.type || 'image/jpeg',
                upsert: false,
            });
        if (error) {
            return;
        }
        uploaded_path = path;
        const status = wall.lockdown ? 'pending' : 'visible';
        const payload: ContributionInsert = {
            kind: 'selfie',
            storage_path: path,
            ...draft.profile,
            status,
        };
        await persist_contribution(auth_uid, payload);
    } catch {
        if (uploaded_path !== null) {
            await get_supabase()
                .storage.from('wall')
                .remove([uploaded_path])
                .catch(() => {});
        }
        return;
    }
    if (selfie_draft === draft) {
        selfie_draft = null;
    }
    on_success?.();
};

export async function retry_drafts(options: {
    auth_uid: string | null;
    on_success?: () => void;
}): Promise<void> {
    if (retry_in_progress) {
        return;
    }
    retry_in_progress = true;
    try {
        const { auth_uid, on_success } = options;
        if (!auth_uid) {
            return;
        }
        const stroke_draft = load_stroke_draft();
        if (stroke_draft) {
            await retry_stroke_draft(auth_uid, stroke_draft, on_success);
        }
        if (selfie_draft) {
            await retry_selfie_draft(auth_uid, selfie_draft, on_success);
        }
    } finally {
        retry_in_progress = false;
    }
}
