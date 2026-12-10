import type { StrokeV1 } from './types';
import {
    MAX_PAYLOAD_BYTES,
    MAX_POINTS_PER_STROKE,
    MAX_STROKES,
    SIMPLIFY_TOLERANCE_PX,
    STROKE_WIDTHS,
} from './constants';

const COORD_DECIMALS = 3;
const HEX_COLOR_PATTERN = /^#[0-9A-Fa-f]{6}$/;
const MIN_WIDTH_TIER = 0;
const MAX_WIDTH_TIER = 2;

function round_to(value: number, decimals: number): number {
    const scale = 10 ** decimals;
    return Math.round(value * scale) / scale;
}

function perpendicular_distance(
    point_x: number,
    point_y: number,
    start_x: number,
    start_y: number,
    end_x: number,
    end_y: number
): number {
    const delta_x = end_x - start_x;
    const delta_y = end_y - start_y;
    const segment_length_sq = delta_x * delta_x + delta_y * delta_y;
    if (segment_length_sq === 0) {
        const diff_x = point_x - start_x;
        const diff_y = point_y - start_y;
        return Math.sqrt(diff_x * diff_x + diff_y * diff_y);
    }
    const cross = delta_x * (start_y - point_y) - (start_x - point_x) * delta_y;
    return Math.abs(cross) / Math.sqrt(segment_length_sq);
}

export function normalize_points(raw: number[], canvas_px: number): number[] {
    if (canvas_px <= 0) {
        throw new Error(`canvas_px must be positive, got ${canvas_px}`);
    }
    const out: number[] = [];
    for (const value of raw) {
        out.push(round_to(value / canvas_px, COORD_DECIMALS));
    }
    return out;
}

export function denormalize_points(pts: number[], canvas_px: number): number[] {
    const out: number[] = [];
    for (const value of pts) {
        out.push(value * canvas_px);
    }
    return out;
}

export function simplify_stroke(pts: number[], tolerance: number = SIMPLIFY_TOLERANCE_PX): number[] {
    if (pts.length < 4 || pts.length % 2 !== 0) {
        return pts.slice();
    }

    const point_count = pts.length / 2;
    const keep: boolean[] = new Array<boolean>(point_count).fill(false);
    keep[0] = true;
    keep[point_count - 1] = true;

    const stack: Array<{ first: number; last: number }> = [{ first: 0, last: point_count - 1 }];
    let guard = 0;
    const guard_limit = point_count * point_count + 1;

    while (stack.length > 0) {
        guard += 1;
        if (guard > guard_limit) {
            break;
        }
        const segment = stack.pop();
        if (!segment) {
            break;
        }
        const { first, last } = segment;
        if (last - first < 2) {
            continue;
        }

        const start_x = pts[first * 2];
        const start_y = pts[first * 2 + 1];
        const end_x = pts[last * 2];
        const end_y = pts[last * 2 + 1];

        let max_distance = -1;
        let max_index = -1;
        for (let i = first + 1; i < last; i += 1) {
            const distance = perpendicular_distance(pts[i * 2], pts[i * 2 + 1], start_x, start_y, end_x, end_y);
            if (distance > max_distance) {
                max_distance = distance;
                max_index = i;
            }
        }

        if (max_index !== -1 && max_distance > tolerance) {
            keep[max_index] = true;
            stack.push({ first, last: max_index });
            stack.push({ first: max_index, last });
        }
    }

    const out: number[] = [];
    for (let i = 0; i < point_count; i += 1) {
        if (keep[i]) {
            out.push(pts[i * 2], pts[i * 2 + 1]);
        }
    }
    return out;
}

export function serialize_strokes(strokes: StrokeV1[]): string {
    return JSON.stringify(strokes);
}

export function validate_strokes(strokes: StrokeV1[]): { ok: true } | { ok: false; reason: string } {
    if (strokes.length < 1) {
        return { ok: false, reason: 'no strokes provided (1 minimum)' };
    }
    if (strokes.length > MAX_STROKES) {
        return { ok: false, reason: `too many strokes (${strokes.length} of ${MAX_STROKES} max)` };
    }

    for (let i = 0; i < strokes.length; i += 1) {
        const stroke = strokes[i];
        const label = `stroke ${i + 1}`;

        if (stroke.pts.length % 2 !== 0) {
            return { ok: false, reason: `${label} has odd point data (${stroke.pts.length} numbers)` };
        }
        if (stroke.pts.length < 4) {
            return { ok: false, reason: `${label} needs at least 2 points (${stroke.pts.length / 2} given)` };
        }

        const point_count = stroke.pts.length / 2;
        if (point_count > MAX_POINTS_PER_STROKE) {
            return {
                ok: false,
                reason: `${label} has too many points (${point_count} of ${MAX_POINTS_PER_STROKE} max)`,
            };
        }

        if (!HEX_COLOR_PATTERN.test(stroke.c)) {
            return { ok: false, reason: `${label} has invalid color '${stroke.c}' (expected #RRGGBB)` };
        }

        if (stroke.w !== 0 && stroke.w !== 1 && stroke.w !== 2) {
            return { ok: false, reason: `${label} has invalid width tier ${stroke.w} (expected 0, 1, or 2)` };
        }

        for (const value of stroke.pts) {
            if (!Number.isFinite(value) || value < 0 || value > 1) {
                return { ok: false, reason: `${label} has out-of-range coordinates` };
            }
        }
    }

    const payload = serialize_strokes(strokes);
    const byte_length = new TextEncoder().encode(payload).length;
    if (byte_length > MAX_PAYLOAD_BYTES) {
        return {
            ok: false,
            reason: `payload too large (${byte_length} of ${MAX_PAYLOAD_BYTES} bytes max)`,
        };
    }

    return { ok: true };
}

export function stroke_width_px(tier: number): number {
    if (!Number.isInteger(tier) || tier < MIN_WIDTH_TIER || tier > MAX_WIDTH_TIER) {
        throw new Error(`invalid stroke width tier ${tier} (expected 0, 1, or 2)`);
    }
    return STROKE_WIDTHS[tier];
}

export function apply_simplification(raw_pts: number[], canvas_px: number): number[] {
    const normalized = normalize_points(raw_pts, canvas_px);
    const simplified = simplify_stroke(normalized, SIMPLIFY_TOLERANCE_PX / canvas_px);
    return simplified.map((value) => round_to(value, COORD_DECIMALS));
}

function clamp01(value: number): number {
    return Math.min(1, Math.max(0, round_to(value, COORD_DECIMALS)));
}

function resample_pts(pts: number[], max_points: number): number[] {
    const total_points = Math.floor(pts.length / 2);
    if (total_points <= max_points || max_points < 2) {
        return pts.slice();
    }
    const out: number[] = [];
    for (let i = 0; i < max_points; i += 1) {
        const idx =
            i === max_points - 1
                ? total_points - 1
                : Math.round((i * (total_points - 1)) / (max_points - 1));
        out.push(clamp01(pts[idx * 2]), clamp01(pts[idx * 2 + 1]));
    }
    return out;
}

function payload_bytes(strokes: StrokeV1[]): number {
    return new TextEncoder().encode(serialize_strokes(strokes)).length;
}

export function compress_strokes_to_budget(strokes: StrokeV1[]): StrokeV1[] {
    let current = strokes.slice(0, MAX_STROKES).map((stroke) => {
        let pts = stroke.pts.map(clamp01);
        for (const tol of [0.004, 0.008, 0.014, 0.022, 0.035]) {
            if (pts.length / 2 <= MAX_POINTS_PER_STROKE) break;
            pts = simplify_stroke(pts, tol).map(clamp01);
        }
        if (pts.length / 2 > MAX_POINTS_PER_STROKE) {
            pts = resample_pts(pts, MAX_POINTS_PER_STROKE);
        }
        return { ...stroke, pts };
    });

    for (const tol of [0.006, 0.01, 0.016, 0.025, 0.04, 0.06]) {
        if (payload_bytes(current) <= MAX_PAYLOAD_BYTES) {
            return current;
        }
        current = current.map((stroke) => ({
            ...stroke,
            pts: simplify_stroke(stroke.pts, tol).map(clamp01),
        }));
    }

    return current;
}
