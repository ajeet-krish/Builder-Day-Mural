import { createClient } from "@supabase/supabase-js";
import type { SupabaseClient } from "@supabase/supabase-js";

import type { StrokeV1 } from '../wall/types';

export type { SupabaseClient, Database };

const MISSING_ENV_MESSAGE =
    "Missing NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY in .env.local";

export function get_supabase_url(): string {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    if (!url) {
        throw new Error(MISSING_ENV_MESSAGE);
    }
    return url;
}

export function get_supabase_key(): string {
    const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
    if (!key) {
        throw new Error(MISSING_ENV_MESSAGE);
    }
    return key;
}

export function selfie_public_url(storage_path: string): string {
    const base = process.env.NEXT_PUBLIC_SUPABASE_URL ?? '';
    return `${base}/storage/v1/object/public/wall/${storage_path}`;
}

interface Database {
    public: {
        Tables: {
            contributions: {
                Row: {
                    id: string;
                    auth_uid: string | null;
                    name: string | null;
                    linkedin_url: string | null;
                    x_handle: string | null;
                    kind: 'stroke' | 'selfie';
                    strokes: StrokeV1[] | null;
                    storage_path: string | null;
                    status: 'pending' | 'visible' | 'removed';
                    created_at: string;
                };
                Insert: {
                    id?: string;
                    auth_uid?: string | null;
                    name?: string | null;
                    linkedin_url?: string | null;
                    x_handle?: string | null;
                    kind: 'stroke' | 'selfie';
                    strokes?: StrokeV1[] | null;
                    storage_path?: string | null;
                    status?: 'pending' | 'visible' | 'removed';
                    created_at?: string;
                };
                Update: Partial<{
                    id: string;
                    auth_uid: string | null;
                    name: string | null;
                    linkedin_url: string | null;
                    x_handle: string | null;
                    kind: 'stroke' | 'selfie';
                    strokes: StrokeV1[] | null;
                    storage_path: string | null;
                    status: 'pending' | 'visible' | 'removed';
                    created_at: string;
                }>;
                Relationships: [];
            };
            wall_state: {
                Row: {
                    id: number;
                    lockdown: boolean;
                    frozen: boolean;
                    replay_started_at: string | null;
                    updated_at: string;
                };
                Insert: {
                    id?: number;
                    lockdown?: boolean;
                    frozen?: boolean;
                    replay_started_at?: string | null;
                    updated_at?: string;
                };
                Update: Partial<{
                    id: number;
                    lockdown: boolean;
                    frozen: boolean;
                    replay_started_at: string | null;
                    updated_at: string;
                }>;
                Relationships: [];
            };
        };
        Views: Record<string, never>;
        Functions: Record<string, never>;
        Enums: Record<string, never>;
        CompositeTypes: Record<string, never>;
    };
}

let g_client: SupabaseClient<Database> | null = null;

export function get_supabase(): SupabaseClient<Database> {
    if (!g_client) {
        g_client = createClient<Database>(get_supabase_url(), get_supabase_key(), {
            auth: {
                persistSession: true,
                autoRefreshToken: true,
                detectSessionInUrl: false,
            },
        });
    }
    return g_client;
}
