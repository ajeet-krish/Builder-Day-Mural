import {
    BOLT_VERTICES,
    LOGO_BOX,
    REGION_CAPACITIES,
    REGION_CYCLE,
    SKY_ANCHORS,
    TOTAL_SLOTS,
    WALL_ANCHORS,
} from './constants';
import type { RegionId } from './constants';

export type { RegionId } from './constants';

export interface Slot {
    x: number;
    y: number;
    rot: number;
    scale: number;
    zone: RegionId;
}

interface Point {
    x: number;
    y: number;
}

const FNV_OFFSET_BASIS = 0x811c9dc5;
const FNV_PRIME = 0x01000193;
const GOLDEN_ANGLE = 2.399963;
const REDRAW_SEED = 0x9e3779b9;
const REDRAW_ATTEMPTS = 64;
const REDRAW_JITTER = 0.1;
const FALLBACK_OFFSET = 0.001;
const WALL_SCATTER_SEED = 0x1a2b3c4d;
const SKY_SCATTER_SEED = 0x2b3c4d5e;
const SCATTER_ATTEMPT_FACTOR = 64;
const LATTICE_SIZE = 0.012;
const BORDER_INSET = 0.012;
const BORDER_SPACING = 0.028;
const BORDER_RING_STEP = 0.014;
const BORDER_MAX_DISTANCE = 0.05;
const EDGE_EPSILON = 1e-9;
const JITTER_RANGE = 0.012;
const ROT_RANGE_DEG = 6;
const SCALE_MIN = 0.9;
const SCALE_RANGE = 0.2;

const BOLT_POINTS: ReadonlyArray<Point> = BOLT_VERTICES.map((vertex) => ({
    x: vertex[0],
    y: vertex[1],
}));
const BOLT_BBOX = compute_bbox(BOLT_POINTS);
const BOLT_CENTROID = polygon_centroid(BOLT_POINTS);

let logo_points_cache: ReadonlyArray<Point> | null = null;
let wall_points_cache: ReadonlyArray<Point> | null = null;
let sky_points_cache: ReadonlyArray<Point> | null = null;
let border_points_cache: ReadonlyArray<Point> | null = null;

function clamp(value: number, low: number, high: number): number {
    return Math.min(Math.max(value, low), high);
}

function compute_bbox(vertices: ReadonlyArray<Point>): {
    min_x: number;
    min_y: number;
    width: number;
    height: number;
} {
    let min_x = vertices[0].x;
    let max_x = vertices[0].x;
    let min_y = vertices[0].y;
    let max_y = vertices[0].y;
    for (const vertex of vertices) {
        min_x = Math.min(min_x, vertex.x);
        max_x = Math.max(max_x, vertex.x);
        min_y = Math.min(min_y, vertex.y);
        max_y = Math.max(max_y, vertex.y);
    }
    return { min_x, min_y, width: max_x - min_x, height: max_y - min_y };
}

function polygon_centroid(vertices: ReadonlyArray<Point>): Point {
    let area_twice = 0;
    let sum_x = 0;
    let sum_y = 0;
    const vertex_count = vertices.length;
    for (let i = 0, j = vertex_count - 1; i < vertex_count; j = i++) {
        const cross = vertices[j].x * vertices[i].y - vertices[i].x * vertices[j].y;
        area_twice += cross;
        sum_x += (vertices[j].x + vertices[i].x) * cross;
        sum_y += (vertices[j].y + vertices[i].y) * cross;
    }
    if (Math.abs(area_twice) < 1e-12) {
        return { x: 0.5, y: 0.5 };
    }
    return { x: sum_x / (3 * area_twice), y: sum_y / (3 * area_twice) };
}

function point_in_polygon(px: number, py: number, vertices: ReadonlyArray<Point>): boolean {
    let inside = false;
    const vertex_count = vertices.length;
    for (let i = 0, j = vertex_count - 1; i < vertex_count; j = i++) {
        const xi = vertices[i].x;
        const yi = vertices[i].y;
        const xj = vertices[j].x;
        const yj = vertices[j].y;
        const spans_y = (yi > py) !== (yj > py);
        if (spans_y && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) {
            inside = !inside;
        }
    }
    return inside;
}

function mulberry32(seed: number): () => number {
    let state = seed >>> 0;
    return () => {
        state = (state + 0x6d2b79f5) >>> 0;
        let t = state;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

function redraw_toward_centroid(
    x: number,
    y: number,
    index: number,
    vertices: ReadonlyArray<Point>,
    centroid: Point,
): Point {
    const random = mulberry32((REDRAW_SEED + index) >>> 0);
    let candidate_x = x;
    let candidate_y = y;
    for (let attempt = 1; attempt <= REDRAW_ATTEMPTS; attempt++) {
        const pull = attempt / REDRAW_ATTEMPTS;
        const jitter_scale = REDRAW_JITTER * (1 - pull);
        candidate_x = x + (centroid.x - x) * pull + (random() - 0.5) * jitter_scale;
        candidate_y = y + (centroid.y - y) * pull + (random() - 0.5) * jitter_scale;
        if (point_in_polygon(candidate_x, candidate_y, vertices)) {
            return { x: candidate_x, y: candidate_y };
        }
    }
    return { x: centroid.x + FALLBACK_OFFSET, y: centroid.y + FALLBACK_OFFSET };
}

function bolt_to_frame(local: Point): Point {
    return {
        x: LOGO_BOX.x + local.x * LOGO_BOX.w,
        y: LOGO_BOX.y + local.y * LOGO_BOX.h,
    };
}

export function id_hash(id: string): number {
    let hash = FNV_OFFSET_BASIS;
    for (let i = 0; i < id.length; i++) {
        hash ^= id.charCodeAt(i);
        hash = Math.imul(hash, FNV_PRIME);
    }
    return hash >>> 0;
}

export function region_of(index: number): RegionId {
    const cycle_length = REGION_CYCLE.length;
    const cycle_index = ((index % cycle_length) + cycle_length) % cycle_length;
    return REGION_CYCLE[cycle_index];
}

function logo_points(): ReadonlyArray<Point> {
    if (logo_points_cache !== null) {
        return logo_points_cache;
    }
    const capacity = REGION_CAPACITIES.logo;
    const points: Array<Point> = [];
    for (let i = 0; i < capacity; i++) {
        const angle = i * GOLDEN_ANGLE;
        const radius = Math.sqrt((i + 0.5) / capacity);
        const unit_x = 0.5 + 0.5 * radius * Math.cos(angle);
        const unit_y = 0.5 + 0.5 * radius * Math.sin(angle);
        const candidate_x = BOLT_BBOX.min_x + unit_x * BOLT_BBOX.width;
        const candidate_y = BOLT_BBOX.min_y + unit_y * BOLT_BBOX.height;
        let chosen: Point;
        if (point_in_polygon(candidate_x, candidate_y, BOLT_POINTS)) {
            chosen = { x: candidate_x, y: candidate_y };
        } else {
            chosen = redraw_toward_centroid(candidate_x, candidate_y, i, BOLT_POINTS, BOLT_CENTROID);
        }
        points.push(bolt_to_frame(chosen));
    }
    logo_points_cache = points;
    return points;
}

function scatter_points(
    anchors: readonly (readonly number[])[],
    capacity: number,
    seed: number,
): ReadonlyArray<Point> {
    const random = mulberry32(seed >>> 0);
    const taken = new Set<string>();
    const points: Array<Point> = [];
    const max_attempts = capacity * SCATTER_ATTEMPT_FACTOR;
    for (let attempt = 0; attempt < max_attempts && points.length < capacity; attempt++) {
        const rect = anchors[Math.floor(random() * anchors.length)];
        const x = rect[0] + random() * rect[2];
        const y = rect[1] + random() * rect[3];
        const key = `${Math.round(x / LATTICE_SIZE)}:${Math.round(y / LATTICE_SIZE)}`;
        if (taken.has(key)) {
            continue;
        }
        taken.add(key);
        points.push({ x, y });
    }
    while (points.length < capacity) {
        const rect = anchors[Math.floor(random() * anchors.length)];
        points.push({ x: rect[0] + random() * rect[2], y: rect[1] + random() * rect[3] });
    }
    return points;
}

function wall_points(): ReadonlyArray<Point> {
    if (wall_points_cache === null) {
        wall_points_cache = scatter_points(WALL_ANCHORS, REGION_CAPACITIES.wall, WALL_SCATTER_SEED);
    }
    return wall_points_cache;
}

function sky_points(): ReadonlyArray<Point> {
    if (sky_points_cache === null) {
        sky_points_cache = scatter_points(SKY_ANCHORS, REGION_CAPACITIES.sky, SKY_SCATTER_SEED);
    }
    return sky_points_cache;
}

function zone_points(zone: RegionId): ReadonlyArray<Point> {
    switch (zone) {
        case 'logo':
            return logo_points();
        case 'wall':
            return wall_points();
        case 'sky':
            return sky_points();
    }
}

function border_points(): ReadonlyArray<Point> {
    if (border_points_cache !== null) {
        return border_points_cache;
    }
    const left = BORDER_INSET;
    const right = 1 - BORDER_INSET;
    const top = BORDER_INSET;
    const bottom = 1 - BORDER_INSET;
    const width = right - left;
    const height = bottom - top;
    const perimeter = 2 * (width + height);
    const point_count = Math.max(1, Math.round(perimeter / BORDER_SPACING));
    const spacing = perimeter / point_count;
    const at = (distance: number): Point => {
        if (distance < width) {
            return { x: left + distance, y: top };
        }
        if (distance < width + height) {
            return { x: right, y: top + (distance - width) };
        }
        if (distance < 2 * width + height) {
            return { x: right - (distance - width - height), y: bottom };
        }
        return { x: left, y: bottom - (distance - 2 * width - height) };
    };
    const points: Array<Point> = [];
    for (let i = 0; i < point_count; i++) {
        points.push(at(i * spacing));
    }
    border_points_cache = points;
    return points;
}

function border_point(overflow_index: number): Point {
    const points = border_points();
    const base = points[((overflow_index % points.length) + points.length) % points.length];
    const ring = Math.floor(overflow_index / points.length);
    const distance = clamp(BORDER_INSET - ring * BORDER_RING_STEP, 0, BORDER_MAX_DISTANCE);
    if (Math.abs(base.y - BORDER_INSET) < EDGE_EPSILON) {
        return { x: base.x, y: distance };
    }
    if (Math.abs(base.x - (1 - BORDER_INSET)) < EDGE_EPSILON) {
        return { x: 1 - distance, y: base.y };
    }
    if (Math.abs(base.y - (1 - BORDER_INSET)) < EDGE_EPSILON) {
        return { x: base.x, y: 1 - distance };
    }
    return { x: distance, y: base.y };
}

function zone_index_of(index: number, zone: RegionId): number {
    let count = 0;
    for (let i = 0; i < index; i++) {
        if (region_of(i) === zone) {
            count++;
        }
    }
    return count;
}

export function layout_slot(index: number, id_hash_value: number): Slot {
    let base: Point;
    let zone: RegionId;
    if (index < TOTAL_SLOTS) {
        zone = region_of(index);
        const points = zone_points(zone);
        const zone_index = zone_index_of(index, zone);
        base = points[zone_index % points.length];
    } else {
        zone = 'wall';
        base = border_point(index - TOTAL_SLOTS);
    }
    const jx = ((id_hash_value & 0xff) / 255 - 0.5) * (2 * JITTER_RANGE);
    const jy = (((id_hash_value >>> 8) & 0xff) / 255 - 0.5) * (2 * JITTER_RANGE);
    const rot = (((id_hash_value >>> 16) & 0xff) / 255 - 0.5) * (2 * ROT_RANGE_DEG);
    const scale = SCALE_MIN + (((id_hash_value >>> 24) & 0xff) / 255) * SCALE_RANGE;
    return {
        x: clamp(base.x + jx, 0, 1),
        y: clamp(base.y + jy, 0, 1),
        rot,
        scale,
        zone,
    };
}
