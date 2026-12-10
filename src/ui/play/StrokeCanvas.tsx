'use client';

import { useEffect, useRef, useState } from 'react';
import type { JSX } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';

import type { StrokeV1 } from '@/lib/wall/types';
import { STROKE_WIDTHS } from '@/lib/wall/constants';
import { apply_simplification, denormalize_points } from '@/lib/wall/strokes';

interface StrokeCanvasProps {
    strokes: StrokeV1[];
    active_color: string;
    active_width: number;
    width_tier: number;
    on_commit: (stroke: StrokeV1) => void;
    disabled?: boolean;
}

function to_local(
    client_x: number,
    client_y: number,
    rect: DOMRect,
    size: number
): [number, number] {
    const scale = rect.width > 0 ? size / rect.width : 1;
    return [(client_x - rect.left) * scale, (client_y - rect.top) * scale];
}

function count_distinct_points(pts: number[]): number {
    const seen = new Set<string>();
    for (let i = 0; i + 1 < pts.length; i += 2) {
        seen.add(`${pts[i]}:${pts[i + 1]}`);
    }
    return seen.size;
}

function draw_path(
    ctx: CanvasRenderingContext2D,
    pts: number[],
    color: string,
    width: number
): void {
    if (pts.length < 4) return;
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(pts[0], pts[1]);
    for (let i = 2; i + 1 < pts.length; i += 2) {
        ctx.lineTo(pts[i], pts[i + 1]);
    }
    ctx.stroke();
}

function draw_dot(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    color: string,
    width: number
): void {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x, y, width / 2, 0, Math.PI * 2);
    ctx.fill();
}

export function StrokeCanvas(props: StrokeCanvasProps): JSX.Element {
    const { strokes, active_color, active_width, width_tier, on_commit, disabled = false } =
        props;

    const container_ref = useRef<HTMLDivElement | null>(null);
    const canvas_ref = useRef<HTMLCanvasElement | null>(null);
    const live_ref = useRef<number[] | null>(null);
    const pointer_ref = useRef<number | null>(null);
    const rect_ref = useRef<DOMRect | null>(null);

    const [size, set_size] = useState(0);
    const [dpr, set_dpr] = useState(1);
    const [live, set_live] = useState<number[] | null>(null);

    useEffect(() => {
        const container = container_ref.current;
        if (!container) return;
        const observer = new ResizeObserver((entries) => {
            const width = entries[0]?.contentRect.width ?? container.clientWidth;
            set_size(Math.max(0, Math.round(width)));
            set_dpr(window.devicePixelRatio || 1);
        });
        observer.observe(container);
        return () => observer.disconnect();
    }, []);

    useEffect(() => {
        if (!disabled) return;
        live_ref.current = null;
        pointer_ref.current = null;
        rect_ref.current = null;
    }, [disabled]);

    useEffect(() => {
        const canvas = canvas_ref.current;
        if (!canvas || size <= 0) return;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        const buffer = Math.max(1, Math.round(size * dpr));
        if (canvas.width !== buffer || canvas.height !== buffer) {
            canvas.width = buffer;
            canvas.height = buffer;
        }

        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, size, size);

        for (const stroke of strokes) {
            const pts = denormalize_points(stroke.pts, size);
            draw_path(ctx, pts, stroke.c, STROKE_WIDTHS[stroke.w]);
        }

        const live_pts = live_ref.current;
        if (!disabled && live_pts) {
            if (live_pts.length >= 4) {
                draw_path(ctx, live_pts, active_color, active_width);
            } else if (live_pts.length === 2) {
                draw_dot(ctx, live_pts[0], live_pts[1], active_color, active_width);
            }
        }
    }, [strokes, size, dpr, disabled, live, active_color, active_width]);

    const collect_points = (event: ReactPointerEvent<HTMLCanvasElement>): number[] => {
        const rect = rect_ref.current;
        if (!rect) return [];
        const native = event.nativeEvent;
        const coalesced =
            typeof native.getCoalescedEvents === 'function' ? native.getCoalescedEvents() : [];
        const batch = coalesced.length > 0 ? coalesced : [native];
        const points: number[] = [];
        for (const item of batch) {
            const [x, y] = to_local(item.clientX, item.clientY, rect, size);
            points.push(x, y);
        }
        return points;
    };

    const handle_pointer_down = (event: ReactPointerEvent<HTMLCanvasElement>): void => {
        if (disabled || pointer_ref.current !== null) return;
        const canvas = canvas_ref.current;
        if (!canvas) return;
        event.preventDefault();
        const rect = canvas.getBoundingClientRect();
        rect_ref.current = rect;
        pointer_ref.current = event.pointerId;
        canvas.setPointerCapture(event.pointerId);
        const [x, y] = to_local(event.clientX, event.clientY, rect, size);
        const points = [x, y];
        live_ref.current = points;
        set_live(points);
    };

    const handle_pointer_move = (event: ReactPointerEvent<HTMLCanvasElement>): void => {
        if (disabled || pointer_ref.current !== event.pointerId) return;
        const incoming = collect_points(event);
        if (incoming.length === 0) return;
        const next = (live_ref.current ?? []).concat(incoming);
        live_ref.current = next;
        set_live(next);
    };

    const handle_pointer_finish = (event: ReactPointerEvent<HTMLCanvasElement>): void => {
        if (pointer_ref.current !== event.pointerId) return;
        const canvas = canvas_ref.current;
        if (canvas && canvas.hasPointerCapture(event.pointerId)) {
            canvas.releasePointerCapture(event.pointerId);
        }
        pointer_ref.current = null;

        const rect = rect_ref.current;
        let raw = live_ref.current ?? [];
        if (rect && !disabled) {
            const [x, y] = to_local(event.clientX, event.clientY, rect, size);
            raw = raw.concat([x, y]);
        }
        live_ref.current = null;
        rect_ref.current = null;
        set_live(null);

        if (disabled || raw.length < 4) return;
        const pts = apply_simplification(raw, size);
        if (count_distinct_points(pts) < 2) return;
        on_commit({ c: active_color, w: width_tier, pts });
    };

    return (
        <div
            ref={container_ref}
            className="relative aspect-square w-full overflow-hidden rounded-xl border border-white/10 bg-black/40"
        >
            <canvas
                ref={canvas_ref}
                aria-label="Drawing area"
                className="absolute inset-0 block h-full w-full touch-none select-none"
                onPointerDown={handle_pointer_down}
                onPointerMove={handle_pointer_move}
                onPointerUp={handle_pointer_finish}
                onPointerCancel={handle_pointer_finish}
            />
        </div>
    );
}
