import { describe, it, expect } from 'vitest';
import {
    normalize_points,
    denormalize_points,
    simplify_stroke,
    validate_strokes,
    serialize_strokes,
    stroke_width_px,
    apply_simplification,
    compress_strokes_to_budget,
} from '../strokes';
import type { StrokeV1 } from '../types';
import { MAX_PAYLOAD_BYTES, MAX_POINTS_PER_STROKE, MAX_STROKES } from '../constants';

function make_stroke(pts: number[], c = '#3ECF8E', w = 1): StrokeV1 {
    return { c, w, pts };
}

function expect_rejected(strokes: StrokeV1[], pattern: RegExp): void {
    const result = validate_strokes(strokes);
    expect(result.ok).toBe(false);
    if (!result.ok) {
        expect(result.reason).toMatch(pattern);
    }
}

describe('normalize_points / denormalize_points', () => {
    it('round-trips pixel coordinates within the 3-decimal rounding error', () => {
        const canvas_px = 400;
        const raw = [0, 0, 123.4, 56.7, 399.9, 200.05, 400, 400];
        const round_trip = denormalize_points(normalize_points(raw, canvas_px), canvas_px);
        expect(round_trip).toHaveLength(raw.length);
        for (let i = 0; i < raw.length; i++) {
            expect(Math.abs(round_trip[i] - raw[i])).toBeLessThanOrEqual(0.0005 * canvas_px + 1e-9);
        }
    });

    it('round-trips values that are exact at 3 decimals without any error', () => {
        const canvas_px = 400;
        const raw = [0, 100, 200, 300, 400];
        expect(denormalize_points(normalize_points(raw, canvas_px), canvas_px)).toEqual(raw);
    });

    it('denormalize multiplies normalized coords by the canvas size', () => {
        expect(denormalize_points([0.5, 0.25, 1], 400)).toEqual([200, 100, 400]);
    });

    it('throws when canvas_px is zero', () => {
        expect(() => normalize_points([1, 2], 0)).toThrow(/canvas_px must be positive/);
    });

    it('throws when canvas_px is negative', () => {
        expect(() => normalize_points([1, 2], -400)).toThrow(/canvas_px must be positive/);
    });
});

describe('simplify_stroke', () => {
    it('reduces a collinear point set down to its endpoints', () => {
        const diagonal = [0, 0, 1, 1, 2, 2, 3, 3, 4, 4];
        expect(simplify_stroke(diagonal)).toEqual([0, 0, 4, 4]);

        const horizontal = [0, 0, 1, 0, 2, 0, 3, 0, 4, 0];
        expect(simplify_stroke(horizontal)).toEqual([0, 0, 4, 0]);
    });

    it('drops a near-collinear point that sits inside the tolerance', () => {
        expect(simplify_stroke([0, 0, 4, 0.5, 8, 0])).toEqual([0, 0, 8, 0]);
    });

    it('preserves the bend of a V-shaped polyline', () => {
        const v_shape = [0, 0, 4, 6, 8, 0];
        expect(simplify_stroke(v_shape)).toEqual(v_shape);
    });

    it('keeps the corner of an L-shaped polyline and drops collinear interior points', () => {
        const l_shape = [0, 0, 5, 0, 10, 0, 10, 5, 10, 10];
        expect(simplify_stroke(l_shape)).toEqual([0, 0, 10, 0, 10, 10]);
    });

    it('returns a copy for inputs with fewer than 4 numbers', () => {
        const pts = [1, 2];
        const result = simplify_stroke(pts);
        expect(result).toEqual(pts);
        expect(result).not.toBe(pts);
    });

    it('returns a copy for odd-length input', () => {
        const pts = [0, 0, 1];
        const result = simplify_stroke(pts);
        expect(result).toEqual(pts);
        expect(result).not.toBe(pts);
    });
});

describe('validate_strokes', () => {
    it('accepts a valid small drawing', () => {
        const strokes = [
            make_stroke([0, 0, 0.5, 0.5, 1, 1]),
            make_stroke([0.2, 0.2, 0.8, 0.3], '#CE1141', 2),
        ];
        expect(validate_strokes(strokes)).toEqual({ ok: true });
    });

    it('rejects an empty stroke list', () => {
        expect_rejected([], /no strokes provided/);
    });

    it('rejects more than 120 strokes', () => {
        const strokes = Array.from({ length: MAX_STROKES + 1 }, () => make_stroke([0, 0, 1, 1]));
        expect(MAX_STROKES).toBe(120);
        expect_rejected(strokes, /too many strokes/);
    });

    it('rejects a stroke with an odd number of point values', () => {
        expect_rejected([make_stroke([0, 0, 1])], /odd point data/);
    });

    it('rejects a stroke with fewer than 2 points', () => {
        expect_rejected([make_stroke([0, 0])], /at least 2 points/);
    });

    it('rejects a stroke with more than 500 points', () => {
        const pts = Array.from({ length: (MAX_POINTS_PER_STROKE + 1) * 2 }, (_, i) => (i % 100) / 100);
        expect(MAX_POINTS_PER_STROKE).toBe(500);
        expect_rejected([make_stroke(pts)], /too many points/);
    });

    it('rejects a malformed hex color', () => {
        expect_rejected([make_stroke([0, 0, 1, 1], '#GGGGGG')], /invalid color/);
        expect_rejected([make_stroke([0, 0, 1, 1], 'red')], /invalid color/);
        expect_rejected([make_stroke([0, 0, 1, 1], '#fff')], /invalid color/);
    });

    it('rejects width tiers outside 0..2', () => {
        expect_rejected([make_stroke([0, 0, 1, 1], '#3ECF8E', 3)], /invalid width tier/);
        expect_rejected([make_stroke([0, 0, 1, 1], '#3ECF8E', -1)], /invalid width tier/);
        expect_rejected([make_stroke([0, 0, 1, 1], '#3ECF8E', 1.5)], /invalid width tier/);
    });

    it('rejects coordinates above 1', () => {
        expect_rejected([make_stroke([0, 0, 1.5, 0.5])], /stroke 1 has out-of-range coordinates/);
    });

    it('rejects negative coordinates', () => {
        expect_rejected([make_stroke([-0.1, 0, 1, 1])], /stroke 1 has out-of-range coordinates/);
    });

    it('rejects non-finite coordinates', () => {
        expect_rejected([make_stroke([0, 0, Number.NaN, 1])], /stroke 1 has out-of-range coordinates/);
        expect_rejected([make_stroke([0, 0, Number.POSITIVE_INFINITY, 1])], /stroke 1 has out-of-range coordinates/);
    });

    it('accepts boundary coordinates 0 and 1', () => {
        expect(validate_strokes([make_stroke([0, 0, 1, 1, 0, 1, 1, 0])])).toEqual({ ok: true });
    });

    it('numbers the out-of-range reason by stroke position', () => {
        expect_rejected(
            [make_stroke([0, 0, 1, 1]), make_stroke([0, 0, 2, 2])],
            /stroke 2 has out-of-range coordinates/
        );
    });

    it('rejects a payload larger than the 65536 byte budget', () => {
        const pts = Array.from({ length: 1000 }, () => 0.123456);
        const strokes = Array.from({ length: 10 }, () => make_stroke(pts));
        const bytes = new TextEncoder().encode(serialize_strokes(strokes)).length;
        expect(bytes).toBeGreaterThan(MAX_PAYLOAD_BYTES);
        expect_rejected(strokes, /payload too large/);
    });

    it('serialize_strokes produces JSON that parses back to the same drawing', () => {
        const strokes = [make_stroke([0, 0, 1, 1])];
        expect(JSON.parse(serialize_strokes(strokes))).toEqual(strokes);
    });
});

describe('stroke_width_px', () => {
    it('maps tiers 0..2 to 4, 9, and 16 px', () => {
        expect([stroke_width_px(0), stroke_width_px(1), stroke_width_px(2)]).toEqual([4, 9, 16]);
    });

    it('throws for tiers below 0 or above 2', () => {
        expect(() => stroke_width_px(-1)).toThrow(/invalid stroke width tier/);
        expect(() => stroke_width_px(3)).toThrow(/invalid stroke width tier/);
    });

    it('throws for non-integer tiers', () => {
        expect(() => stroke_width_px(0.5)).toThrow(/invalid stroke width tier/);
        expect(() => stroke_width_px(Number.NaN)).toThrow(/invalid stroke width tier/);
    });
});

describe('apply_simplification', () => {
    const CANVAS = 400;
    const capture = [12.3, 45.6, 120, 80.4, 200, 300.5, 399.9, 0.1, 0, 400];

    it('keeps every output coordinate inside 0..1', () => {
        const out = apply_simplification(capture, CANVAS);
        expect(out.length).toBeGreaterThan(0);
        for (const value of out) {
            expect(value).toBeGreaterThanOrEqual(0);
            expect(value).toBeLessThanOrEqual(1);
        }
    });

    it('rounds every output coordinate to at most 3 decimals', () => {
        const out = apply_simplification(capture, CANVAS);
        for (const value of out) {
            expect(Math.abs(value * 1000 - Math.round(value * 1000))).toBeLessThan(1e-6);
        }
    });

    it('never returns more numbers than it was given, and keeps both endpoints', () => {
        const out = apply_simplification(capture, CANVAS);
        expect(out.length).toBeLessThanOrEqual(capture.length);
        expect(out.length).toBeGreaterThanOrEqual(4);
        expect(out[0]).toBeCloseTo(12.3 / CANVAS, 3);
        expect(out[1]).toBeCloseTo(45.6 / CANVAS, 3);
        expect(out[out.length - 2]).toBe(0);
        expect(out[out.length - 1]).toBe(1);
    });

    it('is deterministic for the same input', () => {
        expect(apply_simplification(capture, CANVAS)).toEqual(apply_simplification(capture, CANVAS));
    });

    it('throws when canvas_px is not positive', () => {
        expect(() => apply_simplification(capture, 0)).toThrow(/canvas_px must be positive/);
    });
});

describe('compress_strokes_to_budget', () => {
    it('compresses an oversized multi-stroke drawing to pass validate_strokes', () => {
        const dense_pts: number[] = [];
        for (let i = 0; i <= 700; i += 1) {
            const t = i / 700;
            dense_pts.push(t, 0.5 + 0.3 * Math.sin(t * Math.PI * 12));
        }
        const oversized = Array.from({ length: 15 }, () => make_stroke(dense_pts));
        expect(validate_strokes(oversized).ok).toBe(false);
        const compressed = compress_strokes_to_budget(oversized);
        expect(validate_strokes(compressed)).toEqual({ ok: true });
    });

    it('caps drawings exceeding MAX_STROKES', () => {
        const many = Array.from({ length: MAX_STROKES + 25 }, () => make_stroke([0, 0, 1, 1]));
        const compressed = compress_strokes_to_budget(many);
        expect(compressed.length).toBe(MAX_STROKES);
        expect(validate_strokes(compressed)).toEqual({ ok: true });
    });
});
