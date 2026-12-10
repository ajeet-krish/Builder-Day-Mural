import { describe, it, expect } from 'vitest';
import { id_hash, region_of, layout_slot } from '../layout';
import type { Slot } from '../layout';
import type { RegionId } from '../constants';
import {
    BOLT_VERTICES,
    LOGO_BOX,
    REGION_CAPACITIES,
    REGION_CYCLE,
    SKY_ANCHORS,
    TOTAL_SLOTS,
    WALL_ANCHORS,
    WALL_SLOT_CAPACITY,
} from '../constants';

interface Pt {
    x: number;
    y: number;
}

const FRAME_BOLT: readonly Pt[] = BOLT_VERTICES.map(([vx, vy]) => ({
    x: LOGO_BOX.x + vx * LOGO_BOX.w,
    y: LOGO_BOX.y + vy * LOGO_BOX.h,
}));

function point_on_segment(px: number, py: number, ax: number, ay: number, bx: number, by: number): boolean {
    const eps = 1e-9;
    const cross = (bx - ax) * (py - ay) - (by - ay) * (px - ax);
    if (Math.abs(cross) > eps) {
        return false;
    }
    const dot = (px - ax) * (bx - ax) + (py - ay) * (by - ay);
    if (dot < -eps) {
        return false;
    }
    const length_sq = (bx - ax) * (bx - ax) + (by - ay) * (by - ay);
    return dot <= length_sq + eps;
}

function point_in_polygon(px: number, py: number, verts: readonly Pt[]): boolean {
    let inside = false;
    const n = verts.length;
    for (let i = 0, j = n - 1; i < n; j = i++) {
        const xi = verts[i].x;
        const yi = verts[i].y;
        const xj = verts[j].x;
        const yj = verts[j].y;
        const spans_y = (yi > py) !== (yj > py);
        if (spans_y && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) {
            inside = !inside;
        }
    }
    return inside;
}

function inside_or_on(p: Pt, verts: readonly Pt[]): boolean {
    if (point_in_polygon(p.x, p.y, verts)) {
        return true;
    }
    const n = verts.length;
    for (let i = 0, j = n - 1; i < n; j = i++) {
        const a = verts[i];
        const b = verts[j];
        if (point_on_segment(p.x, p.y, a.x, a.y, b.x, b.y)) {
            return true;
        }
    }
    return false;
}

function point_segment_distance(p: Pt, a: Pt, b: Pt): number {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const length_sq = dx * dx + dy * dy;
    if (length_sq === 0) {
        return Math.hypot(p.x - a.x, p.y - a.y);
    }
    const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / length_sq));
    return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

function distance_to_polygon(p: Pt, verts: readonly Pt[]): number {
    if (point_in_polygon(p.x, p.y, verts)) {
        return 0;
    }
    let best = Infinity;
    const n = verts.length;
    for (let i = 0, j = n - 1; i < n; j = i++) {
        best = Math.min(best, point_segment_distance(p, verts[i], verts[j]));
    }
    return best;
}

function in_expanded_rect(p: Pt, rect: readonly number[], tol: number): boolean {
    const [x, y, w, h] = rect;
    return p.x >= x - tol && p.x <= x + w + tol && p.y >= y - tol && p.y <= y + h + tol;
}

function edge_distance(p: Pt): number {
    return Math.min(p.x, 1 - p.x, p.y, 1 - p.y);
}

function tally_zones(count: number): Record<RegionId, number> {
    const counts: Record<RegionId, number> = { logo: 0, wall: 0, sky: 0 };
    for (let i = 0; i < count; i++) {
        counts[region_of(i)] += 1;
    }
    return counts;
}

function reference_fnv1a(id: string): number {
    let hash = 0x811c9dc5;
    for (let i = 0; i < id.length; i++) {
        hash ^= id.charCodeAt(i);
        hash = Math.imul(hash, 0x01000193);
    }
    return hash >>> 0;
}

const HASHES: readonly number[] = [
    0,
    0xffffffff,
    id_hash('contributor-one'),
    id_hash('contributor-two'),
];

const NEAR_ZERO_JITTER_HASH = 0x7f7f7f7f;

const JITTER_LIMIT = 0.012;
const POLYGON_JITTER_TOL = Math.SQRT2 * JITTER_LIMIT + 1e-9;
const RECT_JITTER_TOL = 0.013;

describe('id_hash', () => {
    const sample_ids = ['', 'a', 'contrib-42', 'supabase-bolt', 'éè', '中文-id'];

    it('is deterministic: the same id always hashes to the same value', () => {
        for (const id of sample_ids) {
            expect(id_hash(id)).toBe(id_hash(id));
        }
    });

    it('returns an unsigned 32-bit integer for every sample id', () => {
        for (const id of sample_ids) {
            const hash = id_hash(id);
            expect(Number.isInteger(hash)).toBe(true);
            expect(hash).toBeGreaterThanOrEqual(0);
            expect(hash).toBeLessThan(2 ** 32);
        }
    });

    it('hashes different ids to different values', () => {
        const ids = ['alice', 'bob', 'carol', 'dave', 'erin'];
        const hashes = new Set(ids.map((id) => id_hash(id)));
        expect(hashes.size).toBe(ids.length);
    });

    it('matches an independent FNV-1a 32-bit implementation', () => {
        expect(id_hash('')).toBe(2166136261);
        for (const id of sample_ids) {
            expect(id_hash(id)).toBe(reference_fnv1a(id));
        }
    });
});

describe('layout constants', () => {
    it('pins TOTAL_SLOTS at 280 with WALL_SLOT_CAPACITY as the legacy alias', () => {
        expect(TOTAL_SLOTS).toBe(280);
        expect(WALL_SLOT_CAPACITY).toBe(TOTAL_SLOTS);
    });

    it('has zone capacities that sum to TOTAL_SLOTS', () => {
        const sum = REGION_CAPACITIES.logo + REGION_CAPACITIES.wall + REGION_CAPACITIES.sky;
        expect(sum).toBe(TOTAL_SLOTS);
    });
});

describe('region_of', () => {
    it('maps the first 10 indexes onto REGION_CYCLE exactly', () => {
        expect(REGION_CYCLE).toHaveLength(10);
        for (let i = 0; i < REGION_CYCLE.length; i++) {
            expect(region_of(i)).toBe(REGION_CYCLE[i]);
        }
    });

    it('pins the literal edge indexes 0, 9, and the wrap at 10', () => {
        expect(region_of(0)).toBe('logo');
        expect(region_of(9)).toBe('wall');
        expect(region_of(10)).toBe('logo');
        expect(region_of(10)).toBe(region_of(0));
    });

    it('keeps the 4 logo / 4 wall / 2 sky balance in every decade of the mural', () => {
        for (let start = 0; start < TOTAL_SLOTS; start += 10) {
            const counts: Record<RegionId, number> = { logo: 0, wall: 0, sky: 0 };
            for (let i = start; i < start + 10; i++) {
                counts[region_of(i)] += 1;
            }
            expect(counts).toEqual({ logo: 4, wall: 4, sky: 2 });
        }
    });

    it('wraps a large index modulo the cycle length (1003 lands on sky)', () => {
        expect(1003 % 10).toBe(3);
        expect(region_of(1003)).toBe(REGION_CYCLE[3]);
        expect(region_of(1003)).toBe('sky');
        expect(region_of(1000)).toBe(region_of(0));
    });

    it('normalizes negative indexes with a positive modulo', () => {
        expect(region_of(-1)).toBe(REGION_CYCLE[9]);
        expect(region_of(-1)).toBe('wall');
        expect(region_of(-10)).toBe(REGION_CYCLE[0]);
        expect(region_of(-10)).toBe('logo');
    });

    it('projects to 112/112/56 over a full 280-slot mural (cycle arithmetic)', () => {
        expect(tally_zones(TOTAL_SLOTS)).toEqual({ logo: 112, wall: 112, sky: 56 });
    });
});

describe('region capacity consistency', () => {
    it('assigns exactly REGION_CAPACITIES slots per zone over 0..279', () => {
        expect(tally_zones(TOTAL_SLOTS)).toEqual({
            logo: REGION_CAPACITIES.logo,
            wall: REGION_CAPACITIES.wall,
            sky: REGION_CAPACITIES.sky,
        });
    });

    it('never double-stacks two in-capacity indexes on one base point', () => {
        const h = id_hash('stack-check');
        expect(layout_slot(275, h)).not.toEqual(layout_slot(0, h));
        expect(layout_slot(276, h)).not.toEqual(layout_slot(1, h));
    });
});

describe('layout_slot zone membership', () => {
    it('keeps x and y inside 0..1 for every in-capacity index and hash', () => {
        const violations: string[] = [];
        for (const h of HASHES) {
            for (let index = 0; index < TOTAL_SLOTS; index++) {
                const slot = layout_slot(index, h);
                if (slot.x < 0 || slot.x > 1 || slot.y < 0 || slot.y > 1) {
                    violations.push(`index ${index} hash ${h}: (${slot.x}, ${slot.y})`);
                }
            }
        }
        expect(violations).toEqual([]);
    });

    it('labels every in-capacity index with its REGION_CYCLE zone', () => {
        const violations: string[] = [];
        for (let index = 0; index < TOTAL_SLOTS; index++) {
            const zone = layout_slot(index, 0).zone;
            if (zone !== region_of(index)) {
                violations.push(`index ${index}: zone ${zone}, region_of ${region_of(index)}`);
            }
        }
        expect(violations).toEqual([]);
    });

    it('keeps logo slots inside the bolt polygon in frame coords (near-zero jitter)', () => {
        const tolerance = 1e-3;
        const outside: string[] = [];
        for (let index = 0; index < TOTAL_SLOTS; index++) {
            const slot = layout_slot(index, NEAR_ZERO_JITTER_HASH);
            if (slot.zone !== 'logo') {
                continue;
            }
            const p = { x: slot.x, y: slot.y };
            if (!inside_or_on(p, FRAME_BOLT) && distance_to_polygon(p, FRAME_BOLT) > tolerance) {
                outside.push(`index ${index}: (${slot.x}, ${slot.y})`);
            }
        }
        expect(outside).toEqual([]);
    });

    it('keeps logo slots within jitter range of the bolt polygon for arbitrary hashes', () => {
        const outside: string[] = [];
        for (const h of HASHES) {
            for (let index = 0; index < TOTAL_SLOTS; index++) {
                const slot = layout_slot(index, h);
                if (slot.zone !== 'logo') {
                    continue;
                }
                const distance = distance_to_polygon({ x: slot.x, y: slot.y }, FRAME_BOLT);
                if (distance > POLYGON_JITTER_TOL) {
                    outside.push(`index ${index} hash ${h}: distance ${distance}`);
                }
            }
        }
        expect(outside).toEqual([]);
    });

    it('keeps wall slots inside the wall anchor rects expanded by 0.013', () => {
        const outside: string[] = [];
        for (const h of HASHES) {
            for (let index = 0; index < TOTAL_SLOTS; index++) {
                const slot = layout_slot(index, h);
                if (slot.zone !== 'wall') {
                    continue;
                }
                const p = { x: slot.x, y: slot.y };
                if (!WALL_ANCHORS.some((rect) => in_expanded_rect(p, rect, RECT_JITTER_TOL))) {
                    outside.push(`index ${index} hash ${h}: (${slot.x}, ${slot.y})`);
                }
            }
        }
        expect(outside).toEqual([]);
    });

    it('keeps sky slots inside the sky anchor rects expanded by 0.013', () => {
        const outside: string[] = [];
        for (const h of HASHES) {
            for (let index = 0; index < TOTAL_SLOTS; index++) {
                const slot = layout_slot(index, h);
                if (slot.zone !== 'sky') {
                    continue;
                }
                const p = { x: slot.x, y: slot.y };
                if (!SKY_ANCHORS.some((rect) => in_expanded_rect(p, rect, RECT_JITTER_TOL))) {
                    outside.push(`index ${index} hash ${h}: (${slot.x}, ${slot.y})`);
                }
            }
        }
        expect(outside).toEqual([]);
    });
});

describe('layout_slot overflow ring', () => {
    it('places indexes 280..419 on the wall zone inside the frame', () => {
        const violations: string[] = [];
        for (const h of HASHES) {
            for (let index = TOTAL_SLOTS; index <= 419; index++) {
                const slot = layout_slot(index, h);
                if (slot.zone !== 'wall') {
                    violations.push(`index ${index} hash ${h}: zone ${slot.zone}`);
                }
                if (slot.x < 0 || slot.x > 1 || slot.y < 0 || slot.y > 1) {
                    violations.push(`index ${index} hash ${h}: (${slot.x}, ${slot.y})`);
                }
            }
        }
        expect(violations).toEqual([]);
    });

    it('keeps indexes 280..419 within 0.05 of the frame edge (ring 0)', () => {
        const violations: string[] = [];
        for (const h of HASHES) {
            for (let index = TOTAL_SLOTS; index <= 419; index++) {
                const slot = layout_slot(index, h);
                const distance = edge_distance({ x: slot.x, y: slot.y });
                if (distance > 0.05) {
                    violations.push(`index ${index} hash ${h}: edge distance ${distance}`);
                }
            }
        }
        expect(violations).toEqual([]);
    });

    it('keeps indexes 420 and beyond inside 0..1 (ring clamp)', () => {
        const indexes: number[] = [];
        for (let index = 420; index <= 700; index++) {
            indexes.push(index);
        }
        indexes.push(100_000, 1_000_000);
        const violations: string[] = [];
        for (const h of HASHES) {
            for (const index of indexes) {
                const slot = layout_slot(index, h);
                if (slot.zone !== 'wall') {
                    violations.push(`index ${index} hash ${h}: zone ${slot.zone}`);
                }
                if (slot.x < 0 || slot.x > 1 || slot.y < 0 || slot.y > 1) {
                    violations.push(`index ${index} hash ${h}: (${slot.x}, ${slot.y})`);
                }
            }
        }
        expect(violations).toEqual([]);
    });
});

describe('layout_slot determinism', () => {
    const sweep = (h: number): Slot[] => {
        const slots: Slot[] = [];
        for (let index = 0; index <= 419; index++) {
            slots.push(layout_slot(index, h));
        }
        return slots;
    };

    it('returns deep-equal slots for the same (index, hash) across calls', () => {
        expect(layout_slot(17, 123456789)).toEqual(layout_slot(17, 123456789));
        expect(layout_slot(0, 0)).toEqual(layout_slot(0, 0));
        expect(layout_slot(419, 0xffffffff)).toEqual(layout_slot(419, 0xffffffff));
    });

    it('allocates a fresh slot object per call (point lists memoized internally)', () => {
        const a = layout_slot(17, 123456789);
        const b = layout_slot(17, 123456789);
        expect(a).toEqual(b);
        expect(a).not.toBe(b);
    });

    it('produces identical output for two full sweeps of 0..419', () => {
        const h = id_hash('sweep-test');
        expect(sweep(h)).toEqual(sweep(h));
        expect(sweep(0)).toEqual(sweep(0));
    });

    it('shifts the position when only the id hash changes', () => {
        const a = layout_slot(17, 123456789);
        const b = layout_slot(17, 987654321);
        expect(a.x).not.toBe(b.x);
    });
});

describe('layout_slot rotation and scale', () => {
    it('keeps rot within -6..6 degrees across a sweep of 0..419', () => {
        const violations: string[] = [];
        for (const h of HASHES) {
            for (let index = 0; index <= 419; index++) {
                const rot = layout_slot(index, h).rot;
                if (rot < -6 || rot > 6) {
                    violations.push(`index ${index} hash ${h}: rot ${rot}`);
                }
            }
        }
        expect(violations).toEqual([]);
    });

    it('keeps scale within 0.9..1.1 across a sweep of 0..419', () => {
        const violations: string[] = [];
        for (const h of HASHES) {
            for (let index = 0; index <= 419; index++) {
                const scale = layout_slot(index, h).scale;
                if (scale < 0.9 - 1e-12 || scale > 1.1 + 1e-12) {
                    violations.push(`index ${index} hash ${h}: scale ${scale}`);
                }
            }
        }
        expect(violations).toEqual([]);
    });
});
