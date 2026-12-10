import { MAX_LINKEDIN_CHARS, MAX_NAME_CHARS, MAX_X_HANDLE_CHARS } from './constants';

export const NAME_BLOCKLIST: readonly string[] = [
    'fuck',
    'shit',
    'asshole',
    'bitch',
    'nigger',
    'faggot',
    'retard',
    'nazi',
    'hitler',
    'rape',
    'kill',
    'terrorist',
];

export type FieldResult =
    | { ok: true; value: string | null }
    | { ok: false; reason: string };

const SCHEME_PATTERN = /^https?:\/\//i;
const HANDLE_PATTERN = /^[A-Za-z0-9_]{1,32}$/;
const LINKEDIN_HOSTS: readonly string[] = ['linkedin.com', 'www.linkedin.com'];
const LINKEDIN_PATH_PREFIXES: readonly string[] = ['/in/', '/pub/'];

const INVALID_LINKEDIN_REASON = 'enter a linkedin.com/in/ profile link';
const INVALID_HANDLE_REASON = 'handles use letters, numbers, and underscores only';

function linkedin_too_long_reason(length: number): string {
    return `linkedin link too long (${length} of ${MAX_LINKEDIN_CHARS} max)`;
}

export function validate_name(raw: string): FieldResult {
    const trimmed = raw.trim();

    if (trimmed.length === 0) {
        return { ok: true, value: null };
    }

    if (trimmed.length > MAX_NAME_CHARS) {
        return {
            ok: false,
            reason: `name too long (${trimmed.length} of ${MAX_NAME_CHARS} max)`,
        };
    }

    const lowered = trimmed.toLowerCase();
    const tokens = lowered.split(/[^a-z]+/);
    const blocked = NAME_BLOCKLIST.some((entry) => tokens.includes(entry));

    if (blocked) {
        return { ok: false, reason: 'that name is not allowed' };
    }

    return { ok: true, value: trimmed };
}

export function validate_linkedin(raw: string): FieldResult {
    const trimmed = raw.trim();

    if (trimmed.length === 0) {
        return { ok: true, value: null };
    }

    if (trimmed.length > MAX_LINKEDIN_CHARS) {
        return { ok: false, reason: linkedin_too_long_reason(trimmed.length) };
    }

    const with_scheme = SCHEME_PATTERN.test(trimmed) ? trimmed : `https://${trimmed}`;

    let parsed: URL;

    try {
        parsed = new URL(with_scheme);
    } catch {
        return { ok: false, reason: INVALID_LINKEDIN_REASON };
    }

    const hostname = parsed.hostname.toLowerCase();
    const path = parsed.pathname;

    const host_ok = LINKEDIN_HOSTS.includes(hostname);
    const path_ok = LINKEDIN_PATH_PREFIXES.some((prefix) => path.startsWith(prefix));

    if (!host_ok || !path_ok) {
        return { ok: false, reason: INVALID_LINKEDIN_REASON };
    }

    return { ok: true, value: parsed.toString() };
}

export function validate_x_handle(raw: string): FieldResult {
    const trimmed = raw.trim();

    if (trimmed.length === 0) {
        return { ok: true, value: null };
    }

    const bare = trimmed.startsWith('@') ? trimmed.slice(1) : trimmed;

    if (bare.length > MAX_X_HANDLE_CHARS) {
        return { ok: false, reason: INVALID_HANDLE_REASON };
    }

    if (!HANDLE_PATTERN.test(bare)) {
        return { ok: false, reason: INVALID_HANDLE_REASON };
    }

    return { ok: true, value: bare };
}
