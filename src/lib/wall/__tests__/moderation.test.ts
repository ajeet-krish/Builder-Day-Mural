import { describe, it, expect } from 'vitest';
import {
    validate_name,
    validate_linkedin,
    validate_x_handle,
    NAME_BLOCKLIST,
} from '../moderation';
import { MAX_LINKEDIN_CHARS, MAX_NAME_CHARS, MAX_X_HANDLE_CHARS } from '../constants';

describe('NAME_BLOCKLIST', () => {
    it('is a non-empty list of lowercase entries', () => {
        expect(NAME_BLOCKLIST.length).toBeGreaterThan(0);
        for (const entry of NAME_BLOCKLIST) {
            expect(entry).toBe(entry.toLowerCase());
            expect(entry.length).toBeGreaterThan(0);
        }
    });

    it('covers the families the gate is expected to catch', () => {
        expect(NAME_BLOCKLIST).toContain('fuck');
        expect(NAME_BLOCKLIST).toContain('shit');
        expect(NAME_BLOCKLIST).toContain('nazi');
    });
});

describe('validate_name', () => {
    it('treats an empty string as optional and returns null', () => {
        expect(validate_name('')).toEqual({ ok: true, value: null });
    });

    it('treats a whitespace-only string as optional', () => {
        expect(validate_name('   ')).toEqual({ ok: true, value: null });
    });

    it('accepts a name within the length limit', () => {
        expect(validate_name('Ajeet')).toEqual({ ok: true, value: 'Ajeet' });
    });

    it('trims surrounding whitespace from accepted names', () => {
        expect(validate_name('  Ajeet  ')).toEqual({ ok: true, value: 'Ajeet' });
    });

    it('accepts a name at exactly the 16 character limit', () => {
        expect(MAX_NAME_CHARS).toBe(16);
        const name = 'A'.repeat(MAX_NAME_CHARS);
        expect(validate_name(name)).toEqual({ ok: true, value: name });
    });

    it('rejects a name over the 16 character limit', () => {
        const result = validate_name('A'.repeat(MAX_NAME_CHARS + 1));
        expect(result.ok).toBe(false);
        if (!result.ok) {
            expect(result.reason).toMatch(/too long/);
        }
    });

    it('rejects blocklisted substrings regardless of case', () => {
        for (const attempt of ['FuCk', 'nAzI', 'HiTlEr', 'Little ShIt']) {
            const result = validate_name(attempt);
            expect(result.ok).toBe(false);
            if (!result.ok) {
                expect(result.reason).toMatch(/not allowed/);
            }
        }
    });

    it('matches blocklist entries as whole words only', () => {
        expect(validate_name('Skilled')).toEqual({ ok: true, value: 'Skilled' });
        for (const attempt of ['fuck', 'Kill Bill']) {
            const result = validate_name(attempt);
            expect(result.ok).toBe(false);
            if (!result.ok) {
                expect(result.reason).toMatch(/not allowed/);
            }
        }
    });

    it('accepts clean names', () => {
        for (const name of ['Jordan', 'Sam', 'Chris P.']) {
            expect(validate_name(name)).toEqual({ ok: true, value: name });
        }
    });
});

describe('validate_linkedin', () => {
    it('treats an empty string as optional and returns null', () => {
        expect(validate_linkedin('')).toEqual({ ok: true, value: null });
    });

    it('accepts a scheme-less profile link and normalizes to https', () => {
        expect(validate_linkedin('linkedin.com/in/x')).toEqual({
            ok: true,
            value: 'https://linkedin.com/in/x',
        });
    });

    it('accepts a link that already carries the https scheme', () => {
        expect(validate_linkedin('https://linkedin.com/in/x')).toEqual({
            ok: true,
            value: 'https://linkedin.com/in/x',
        });
    });

    it('accepts the www host variant', () => {
        expect(validate_linkedin('www.linkedin.com/in/someone')).toEqual({
            ok: true,
            value: 'https://www.linkedin.com/in/someone',
        });
    });

    it('accepts the /pub/ profile path', () => {
        const result = validate_linkedin('linkedin.com/pub/someone');
        expect(result.ok).toBe(true);
        if (result.ok) {
            expect(result.value).toBe('https://linkedin.com/pub/someone');
        }
    });

    it('rejects a facebook profile link', () => {
        const result = validate_linkedin('facebook.com/in/x');
        expect(result.ok).toBe(false);
        if (!result.ok) {
            expect(result.reason).toMatch(/linkedin\.com\/in/);
        }
    });

    it('rejects a linkedin company page', () => {
        const result = validate_linkedin('linkedin.com/company/x');
        expect(result.ok).toBe(false);
        if (!result.ok) {
            expect(result.reason).toMatch(/linkedin\.com\/in/);
        }
    });

    it('rejects unparseable input', () => {
        const result = validate_linkedin('not a url');
        expect(result.ok).toBe(false);
        if (!result.ok) {
            expect(result.reason).toMatch(/linkedin\.com\/in/);
        }
    });

    it('rejects links over the 120 character limit', () => {
        expect(MAX_LINKEDIN_CHARS).toBe(120);
        const long = 'linkedin.com/in/'.repeat(9);
        expect(long.length).toBeGreaterThan(MAX_LINKEDIN_CHARS);
        const result = validate_linkedin(long);
        expect(result.ok).toBe(false);
        if (!result.ok) {
            expect(result.reason).toMatch(/too long/);
        }
    });
});

describe('validate_x_handle', () => {
    it('treats an empty string as optional and returns null', () => {
        expect(validate_x_handle('')).toEqual({ ok: true, value: null });
    });

    it('strips a leading @ and returns the bare handle', () => {
        expect(validate_x_handle('@ajeet')).toEqual({ ok: true, value: 'ajeet' });
    });

    it('returns a valid bare handle unchanged', () => {
        expect(validate_x_handle('cool_dude123')).toEqual({ ok: true, value: 'cool_dude123' });
    });

    it('trims surrounding whitespace before validating', () => {
        expect(validate_x_handle('  @ajeet  ')).toEqual({ ok: true, value: 'ajeet' });
    });

    it('rejects handles containing spaces', () => {
        const result = validate_x_handle('two words');
        expect(result.ok).toBe(false);
        if (!result.ok) {
            expect(result.reason).toMatch(/letters, numbers, and underscores/);
        }
    });

    it('rejects handles with invalid characters', () => {
        for (const bad of ['user-name', 'user.name', 'user!name']) {
            const result = validate_x_handle(bad);
            expect(result.ok).toBe(false);
            if (!result.ok) {
                expect(result.reason).toMatch(/letters, numbers, and underscores/);
            }
        }
    });

    it('rejects a handle longer than 32 characters', () => {
        expect(MAX_X_HANDLE_CHARS).toBe(32);
        const result = validate_x_handle('a'.repeat(MAX_X_HANDLE_CHARS + 1));
        expect(result.ok).toBe(false);
        if (!result.ok) {
            expect(result.reason).toMatch(/letters, numbers, and underscores/);
        }
    });

    it('accepts a handle at exactly the 32 character limit', () => {
        const handle = 'a'.repeat(MAX_X_HANDLE_CHARS);
        expect(validate_x_handle(handle)).toEqual({ ok: true, value: handle });
    });

    it('rejects a lone @ with no handle after it', () => {
        expect(validate_x_handle('@').ok).toBe(false);
    });
});
