'use client';

import type { JSX } from 'react';
import { useEffect, useRef } from 'react';
import type { ContributionV1 } from '@/lib/wall/types';
import { layout_slot, id_hash } from '@/lib/wall/layout';
import type { RegionId, Slot } from '@/lib/wall/layout';
import { STROKE_WIDTHS, DRAW_IN_ANIM_MS, SPOTLIGHT_DECAY_MS } from '@/lib/wall/constants';
import { selfie_public_url } from '@/lib/net/supabase';

interface WallCanvasProps {
    contributions: ContributionV1[];
    all_contributions: ContributionV1[];
    backdrop_url: string | null;
    spotlight_id: string | null;
    on_hover: (c: ContributionV1 | null, x: number, y: number) => void;
}

const BACKDROP_FILL = '#0D0D0D';
const PLACEHOLDER_FILL = '#1A1A1A';
const PLACEHOLDER_BORDER = 'rgba(255, 255, 255, 0.1)';
const GREEN = '#3ECF8E';
const GREEN_RGB = '62, 207, 142';
const TILE_BASE_PX = 124;
const TILE_MIN_PX = 84;
const TILE_MAX_PX = 160;
const SPRAY_WHITE = '#F5F5F5';
const HOVER_REACH_PX = 4;
const SPOTLIGHT_HALO_MAX = 0.35;

const BOLT_SLOTS: ReadonlyArray<readonly [number, number]> = [
    [0.495, 0.185],
    [0.468, 0.245],
    [0.492, 0.265],
    [0.440, 0.305],
    [0.475, 0.320],
    [0.412, 0.375],
    [0.452, 0.382],
    [0.492, 0.382],
    [0.508, 0.328],
    [0.548, 0.328],
    [0.588, 0.335],
    [0.525, 0.390],
    [0.562, 0.405],
    [0.508, 0.445],
    [0.535, 0.465],
    [0.505, 0.525],
];

const SKY_WHITE_SLOTS: ReadonlyArray<readonly [number, number]> = [
    [0.34, 0.13],
    [0.21, 0.16],
    [0.35, 0.27],
    [0.62, 0.14],
    [0.76, 0.11],
    [0.66, 0.25],
    [0.43, 0.10],
    [0.56, 0.09],
    [0.28, 0.11],
    [0.69, 0.09],
];

const SELFIE_SLOTS: ReadonlyArray<readonly [number, number]> = [
    [0.26, 0.27],
    [0.64, 0.42],
    [0.22, 0.34],
    [0.64, 0.19],
    [0.33, 0.19],
    [0.59, 0.11],
];

interface PlacedTile {
    cx: number;
    cy: number;
    rot: number;
    size: number;
    color: string;
    in_bolt: boolean;
}

interface ImageRecord {
    img: HTMLImageElement;
    loaded: boolean;
    tinted?: HTMLCanvasElement;
}

function zone_spray(zone: RegionId, hv: number): string {
    const green_share = zone === 'logo' ? 80 : 70;
    return hv % 100 < green_share ? GREEN : SPRAY_WHITE;
}

function tile_of(slot: Slot, w: number, h: number): { cx: number; cy: number; rot: number; size: number } {
    const nominal = TILE_BASE_PX * slot.scale;
    const size = Math.min(TILE_MAX_PX, Math.max(TILE_MIN_PX, nominal));
    return {
        cx: slot.x * w,
        cy: slot.y * h,
        rot: slot.rot,
        size,
    };
}

function compute_placements(
    list: ContributionV1[],
    w: number,
    h: number,
): Map<string, PlacedTile> {
    const map = new Map<string, PlacedTile>();
    let bolt_idx = 0;
    let sky_idx = 0;
    let selfie_idx = 0;

    for (let i = 0; i < list.length; i += 1) {
        const c = list[i];
        if (!c) continue;
        const hv = id_hash(c.id);
        const slot = layout_slot(i, hv);

        if (c.kind === 'selfie') {
            if (selfie_idx < SELFIE_SLOTS.length) {
                const [nx, ny] = SELFIE_SLOTS[selfie_idx];
                selfie_idx += 1;
                map.set(c.id, {
                    cx: nx * w,
                    cy: ny * h,
                    rot: slot.rot * 0.4,
                    size: 112 * slot.scale,
                    color: GREEN,
                    in_bolt: false,
                });
                continue;
            }
            const fallback = tile_of(slot, w, h);
            map.set(c.id, { ...fallback, color: GREEN, in_bolt: false });
            continue;
        }

        if (bolt_idx < BOLT_SLOTS.length) {
            const [nx, ny] = BOLT_SLOTS[bolt_idx];
            bolt_idx += 1;
            map.set(c.id, {
                cx: nx * w,
                cy: ny * h,
                rot: slot.rot * 0.35,
                size: 92 * slot.scale,
                color: GREEN,
                in_bolt: true,
            });
            continue;
        }

        if (sky_idx < SKY_WHITE_SLOTS.length) {
            const [nx, ny] = SKY_WHITE_SLOTS[sky_idx];
            sky_idx += 1;
            map.set(c.id, {
                cx: nx * w,
                cy: ny * h,
                rot: slot.rot * 0.6,
                size: 96 * slot.scale,
                color: SPRAY_WHITE,
                in_bolt: false,
            });
            continue;
        }

        const fallback = tile_of(slot, w, h);
        map.set(c.id, {
            ...fallback,
            color: zone_spray(slot.zone, hv),
            in_bolt: false,
        });
    }

    return map;
}

function round_path(
    target: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    radius: number,
): void {
    const r = Math.max(0, Math.min(radius, w / 2, h / 2));
    target.beginPath();
    target.moveTo(x + r, y);
    target.arcTo(x + w, y, x + w, y + h, r);
    target.arcTo(x + w, y + h, x, y + h, r);
    target.arcTo(x, y + h, x, y, r);
    target.arcTo(x, y, x + w, y, r);
    target.closePath();
}

function context_2d(target: OffscreenCanvas | HTMLCanvasElement): CanvasRenderingContext2D | null {
    if (target instanceof HTMLCanvasElement) {
        return target.getContext('2d');
    }
    return target.getContext('2d') as unknown as CanvasRenderingContext2D | null;
}

const TINT_RAMP: ReadonlyArray<readonly [number, number, number]> = [
    [13, 13, 13],
    [0, 98, 51],
    [62, 207, 142],
    [245, 245, 245],
];

function build_tinted(img: HTMLImageElement): HTMLCanvasElement {
    const width = img.naturalWidth;
    const height = img.naturalHeight;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
        throw new Error('tint pass unavailable');
    }
    ctx.drawImage(img, 0, 0);
    const image_data = ctx.getImageData(0, 0, width, height);
    const data = image_data.data;
    for (let i = 0; i < data.length; i += 4) {
        if (data[i + 3] === 0) continue;
        const luminance =
            0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
        const level =
            luminance < 64 ? 0 : luminance < 128 ? 1 : luminance < 192 ? 2 : 3;
        const color = TINT_RAMP[level];
        data[i] = color[0];
        data[i + 1] = color[1];
        data[i + 2] = color[2];
    }
    ctx.putImageData(image_data, 0, 0);
    return canvas;
}

function ease_out_cubic(t: number): number {
    const clamped = t < 0 ? 0 : t > 1 ? 1 : t;
    return 1 - Math.pow(1 - clamped, 3);
}

export function WallCanvas(props: WallCanvasProps): JSX.Element {
    const canvas_ref = useRef<HTMLCanvasElement | null>(null);
    const props_ref = useRef(props);

    const size_ref = useRef({ w: 0, h: 0, dpr: 1 });
    const bake_ref = useRef(true);
    const pending_ref = useRef(new Map<string, number>());
    const known_ids_ref = useRef(new Set<string>());
    const images_ref = useRef(new Map<string, ImageRecord>());
    const backdrop_ref = useRef<ImageRecord | null>(null);
    const index_ref = useRef(new Map<string, number>());
    const placements_ref = useRef(new Map<string, PlacedTile>());
    const spotlight_change_ref = useRef(0);
    const hover_pending_ref = useRef<{ x: number; y: number } | 'leave' | null>(null);
    const hover_last_ref = useRef<{ id: string | null; x: number; y: number } | null>(null);
    const reduced_ref = useRef(false);

    useEffect(() => {
        props_ref.current = props;
    });

    useEffect(() => {
        const canvas = canvas_ref.current;
        if (!canvas) return;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        let off: OffscreenCanvas | HTMLCanvasElement;
        if (typeof OffscreenCanvas !== 'undefined') {
            off = new OffscreenCanvas(1, 1);
        } else {
            off = document.createElement('canvas');
        }
        const off_ctx = context_2d(off);
        if (!off_ctx) return;

        const draw_content = (
            target: CanvasRenderingContext2D,
            c: ContributionV1,
            size: number,
            color: string,
        ) => {
            const half = size / 2;
            if (c.kind === 'stroke') {
                if (!c.strokes || c.strokes.length === 0) return;
                target.lineCap = 'round';
                target.lineJoin = 'round';
                for (const stroke of c.strokes) {
                    const pts = stroke.pts;
                    if (!pts || pts.length < 2) continue;
                    const width = (STROKE_WIDTHS[stroke.w] ?? 9) * (size / 179);
                    target.lineWidth = width;
                    target.strokeStyle = color;
                    if (pts.length === 2) {
                        const x = (pts[0] - 0.5) * size;
                        const y = (pts[1] - 0.5) * size;
                        if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
                        target.fillStyle = color;
                        target.beginPath();
                        target.arc(x, y, width / 2, 0, Math.PI * 2);
                        target.fill();
                        continue;
                    }
                    target.beginPath();
                    let started = false;
                    for (let k = 0; k + 1 < pts.length; k += 2) {
                        const x = (pts[k] - 0.5) * size;
                        const y = (pts[k + 1] - 0.5) * size;
                        if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
                        if (started) {
                            target.lineTo(x, y);
                        } else {
                            target.moveTo(x, y);
                            started = true;
                        }
                    }
                    if (started) target.stroke();
                }
                return;
            }

            const radius = Math.max(4, size * 0.14);
            const record = c.storage_path ? images_ref.current.get(c.id) : undefined;
            if (!record || !record.loaded) {
                if (c.storage_path && !record) {
                    const img = new Image();
                    img.crossOrigin = 'anonymous';
                    const created: ImageRecord = { img, loaded: false };
                    images_ref.current.set(c.id, created);
                    img.onload = () => {
                        created.loaded = true;
                        try {
                            created.tinted = build_tinted(img);
                        } catch {
                            created.tinted = undefined;
                        }
                        bake_ref.current = true;
                    };
                    img.src = selfie_public_url(c.storage_path);
                }
                round_path(target, -half, -half, size, size, radius);
                target.fillStyle = PLACEHOLDER_FILL;
                target.fill();
                target.strokeStyle = PLACEHOLDER_BORDER;
                target.lineWidth = 1;
                target.stroke();
                return;
            }

            round_path(target, -half, -half, size, size, radius);
            target.save();
            target.clip();
            const source: CanvasImageSource = record.tinted ?? record.img;
            const iw = record.tinted ? record.tinted.width : record.img.naturalWidth;
            const ih = record.tinted ? record.tinted.height : record.img.naturalHeight;
            if (iw > 0 && ih > 0) {
                const cover = Math.max(size / iw, size / ih);
                const dw = iw * cover;
                const dh = ih * cover;
                target.drawImage(source, -dw / 2, -dh / 2, dw, dh);
            } else {
                target.fillStyle = PLACEHOLDER_FILL;
                target.fillRect(-half, -half, size, size);
            }
            target.restore();
        };

        const bake = () => {
            const { w, h, dpr } = size_ref.current;
            if (w <= 0 || h <= 0) return;
            const list = props_ref.current.contributions;
            const pw = Math.round(w * dpr);
            const ph = Math.round(h * dpr);
            if (off.width !== pw) off.width = pw;
            if (off.height !== ph) off.height = ph;
            off_ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
            off_ctx.clearRect(0, 0, w, h);
            const backdrop = backdrop_ref.current;
            if (backdrop && backdrop.loaded) {
                off_ctx.drawImage(backdrop.img, 0, 0, w, h);
            } else {
                off_ctx.fillStyle = BACKDROP_FILL;
                off_ctx.fillRect(0, 0, w, h);
            }
            const index = new Map<string, number>();
            const placements = compute_placements(list, w, h);
            placements_ref.current = placements;

            for (let i = 0; i < list.length; i++) {
                const c = list[i];
                if (!c) continue;
                index.set(c.id, i);
                if (pending_ref.current.has(c.id)) continue;
                const tile = placements.get(c.id);
                if (!tile) continue;
                off_ctx.save();
                off_ctx.translate(tile.cx, tile.cy);
                off_ctx.rotate((tile.rot * Math.PI) / 180);
                if (tile.in_bolt) {
                    off_ctx.shadowColor = `rgba(${GREEN_RGB}, 0.55)`;
                    off_ctx.shadowBlur = 14;
                }
                draw_content(off_ctx, c, tile.size, tile.color);
                off_ctx.shadowBlur = 0;
                off_ctx.shadowColor = 'transparent';
                off_ctx.restore();
            }
            index_ref.current = index;
        };

        const flush_hover = () => {
            const pending = hover_pending_ref.current;
            if (pending === null) return;
            hover_pending_ref.current = null;
            const list = props_ref.current.contributions;
            const last = hover_last_ref.current;
            if (pending === 'leave') {
                if (last && last.id === null) return;
                hover_last_ref.current = { id: null, x: 0, y: 0 };
                props_ref.current.on_hover(null, 0, 0);
                return;
            }
            let hit: ContributionV1 | null = null;
            for (let i = list.length - 1; i >= 0; i--) {
                const c = list[i];
                if (!c) continue;
                const tile = placements_ref.current.get(c.id);
                if (!tile) continue;
                const dx = pending.x - tile.cx;
                const dy = pending.y - tile.cy;
                const angle = (-tile.rot * Math.PI) / 180;
                const local_x = dx * Math.cos(angle) - dy * Math.sin(angle);
                const local_y = dx * Math.sin(angle) + dy * Math.cos(angle);
                const reach = tile.size / 2 + HOVER_REACH_PX;
                if (Math.abs(local_x) <= reach && Math.abs(local_y) <= reach) {
                    hit = c;
                    break;
                }
            }
            if (!hit) {
                if (last && last.id === null) return;
                hover_last_ref.current = { id: null, x: 0, y: 0 };
                props_ref.current.on_hover(null, 0, 0);
                return;
            }
            if (last && last.id === hit.id && last.x === pending.x && last.y === pending.y) return;
            hover_last_ref.current = { id: hit.id, x: pending.x, y: pending.y };
            props_ref.current.on_hover(hit, pending.x, pending.y);
        };

        const resize = () => {
            const w = Math.max(1, canvas.clientWidth);
            const h = Math.max(1, canvas.clientHeight);
            const dpr = window.devicePixelRatio || 1;
            const prev = size_ref.current;
            if (prev.w === w && prev.h === h && prev.dpr === dpr) return;
            size_ref.current = { w, h, dpr };
            canvas.width = Math.round(w * dpr);
            canvas.height = Math.round(h * dpr);
            bake_ref.current = true;
        };

        let raf_id = 0;
        const frame = (now: number) => {
            raf_id = requestAnimationFrame(frame);
            const { w, h, dpr } = size_ref.current;
            if (w <= 0 || h <= 0) return;

            let completed = false;
            for (const [id, start] of pending_ref.current) {
                if (now - start >= DRAW_IN_ANIM_MS) {
                    pending_ref.current.delete(id);
                    completed = true;
                }
            }
            if (completed) bake_ref.current = true;
            if (bake_ref.current) {
                bake();
                bake_ref.current = false;
            }

            ctx.setTransform(1, 0, 0, 1, 0, 0);
            ctx.clearRect(0, 0, canvas.width, canvas.height);
            ctx.drawImage(off, 0, 0, canvas.width, canvas.height);
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

            const list = props_ref.current.contributions;

            for (const [id, start] of pending_ref.current) {
                const i = index_ref.current.get(id);
                if (i === undefined) continue;
                const c = list[i];
                if (!c) continue;
                const tile = placements_ref.current.get(c.id);
                if (!tile) continue;
                const ratio = (now - start) / DRAW_IN_ANIM_MS;
                if (ratio >= 1) continue;
                const progress = ease_out_cubic(ratio);
                ctx.save();
                ctx.translate(tile.cx, tile.cy);
                ctx.rotate((tile.rot * Math.PI) / 180);
                ctx.scale(0.8 + 0.2 * progress, 0.8 + 0.2 * progress);
                ctx.globalAlpha = progress;
                ctx.shadowColor = GREEN;
                ctx.shadowBlur = 24 * (1 - progress);
                const radius = Math.max(4, tile.size * 0.14);
                round_path(
                    ctx,
                    -tile.size / 2 - 1,
                    -tile.size / 2 - 1,
                    tile.size + 2,
                    tile.size + 2,
                    radius,
                );
                ctx.fillStyle = `rgba(${GREEN_RGB}, 0.16)`;
                ctx.fill();
                ctx.shadowBlur = 0;
                ctx.shadowColor = 'transparent';
                draw_content(ctx, c, tile.size, tile.color);
                ctx.restore();
            }

            const spotlight_id = props_ref.current.spotlight_id;
            if (spotlight_id) {
                const i = index_ref.current.get(spotlight_id);
                if (i !== undefined) {
                    const c = list[i];
                    if (c) {
                        const tile = placements_ref.current.get(c.id);
                        if (tile) {
                            if (!reduced_ref.current) {
                                const remaining =
                                    1 - (now - spotlight_change_ref.current) / SPOTLIGHT_DECAY_MS;
                                if (remaining > 0) {
                                    const radius = tile.size * 1.9;
                                    const halo = ctx.createRadialGradient(
                                        tile.cx,
                                        tile.cy,
                                        tile.size * 0.35,
                                        tile.cx,
                                        tile.cy,
                                        radius,
                                    );
                                    const alpha = (SPOTLIGHT_HALO_MAX * remaining).toFixed(3);
                                    halo.addColorStop(0, `rgba(${GREEN_RGB}, ${alpha})`);
                                    halo.addColorStop(1, `rgba(${GREEN_RGB}, 0)`);
                                    ctx.fillStyle = halo;
                                    ctx.beginPath();
                                    ctx.arc(tile.cx, tile.cy, radius, 0, Math.PI * 2);
                                    ctx.fill();
                                }
                            }
                            ctx.save();
                            ctx.translate(tile.cx, tile.cy);
                            ctx.rotate((tile.rot * Math.PI) / 180);
                            const pad = 3;
                            round_path(
                                ctx,
                                -tile.size / 2 - pad,
                                -tile.size / 2 - pad,
                                tile.size + pad * 2,
                                tile.size + pad * 2,
                                Math.max(6, tile.size * 0.16),
                            );
                            ctx.strokeStyle = GREEN;
                            ctx.lineWidth = 2;
                            ctx.stroke();
                            ctx.restore();
                        }
                    }
                }
            }

            flush_hover();
        };

        const observer = new ResizeObserver(() => {
            resize();
        });
        const on_move = (event: PointerEvent) => {
            const rect = canvas.getBoundingClientRect();
            hover_pending_ref.current = {
                x: event.clientX - rect.left,
                y: event.clientY - rect.top,
            };
        };
        const on_leave = () => {
            hover_pending_ref.current = 'leave';
        };
        const motion_query = window.matchMedia('(prefers-reduced-motion: reduce)');
        const on_motion_change = () => {
            reduced_ref.current = motion_query.matches;
            if (motion_query.matches) {
                pending_ref.current.clear();
                bake_ref.current = true;
            }
        };
        reduced_ref.current = motion_query.matches;
        if (reduced_ref.current) pending_ref.current.clear();

        resize();
        observer.observe(canvas);
        canvas.addEventListener('pointermove', on_move);
        canvas.addEventListener('pointerleave', on_leave);
        motion_query.addEventListener('change', on_motion_change);
        raf_id = requestAnimationFrame(frame);

        return () => {
            cancelAnimationFrame(raf_id);
            observer.disconnect();
            canvas.removeEventListener('pointermove', on_move);
            canvas.removeEventListener('pointerleave', on_leave);
            motion_query.removeEventListener('change', on_motion_change);
        };
    }, []);

    useEffect(() => {
        const list = props.contributions;
        const visible = new Set(list.map((c) => c.id));
        for (const id of Array.from(pending_ref.current.keys())) {
            if (!visible.has(id)) pending_ref.current.delete(id);
        }
        for (const id of Array.from(known_ids_ref.current)) {
            if (!visible.has(id)) known_ids_ref.current.delete(id);
        }
        const present = new Set(props.all_contributions.map((c) => c.id));
        for (const id of Array.from(images_ref.current.keys())) {
            if (!present.has(id)) images_ref.current.delete(id);
        }
        if (reduced_ref.current) {
            pending_ref.current.clear();
            for (const c of list) known_ids_ref.current.add(c.id);
        } else {
            const now = performance.now();
            for (const c of list) {
                if (known_ids_ref.current.has(c.id)) continue;
                known_ids_ref.current.add(c.id);
                pending_ref.current.set(c.id, now);
            }
        }
        bake_ref.current = true;
    }, [props.contributions, props.all_contributions]);

    useEffect(() => {
        spotlight_change_ref.current = performance.now();
    }, [props.spotlight_id]);

    useEffect(() => {
        const url = props.backdrop_url;
        if (!url) {
            backdrop_ref.current = null;
            bake_ref.current = true;
            return;
        }
        const img = new Image();
        const record: ImageRecord = { img, loaded: false };
        backdrop_ref.current = record;
        img.onload = () => {
            if (backdrop_ref.current !== record) return;
            record.loaded = true;
            bake_ref.current = true;
        };
        img.onerror = () => {
            if (backdrop_ref.current !== record) return;
            backdrop_ref.current = null;
            bake_ref.current = true;
        };
        img.src = url;
        bake_ref.current = true;
    }, [props.backdrop_url]);

    return (
        <canvas
            ref={canvas_ref}
            className="block h-full w-full"
            role="img"
            aria-label="Collaborative art wall"
        />
    );
}
