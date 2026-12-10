'use client';

import { useCallback, useState, type RefCallback } from 'react';

export function useCursorGlow(): RefCallback<HTMLElement> {
    const [glow_enabled] = useState<boolean>(() => {
        if (typeof window === 'undefined') return false;
        const hover_capable = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
        const reduced_motion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        return hover_capable && !reduced_motion;
    });

    return useCallback<RefCallback<HTMLElement>>(
        (element) => {
            if (!glow_enabled || element === null) return;

            const on_pointer_move = (event: PointerEvent) => {
                const rect = element.getBoundingClientRect();
                if (rect.width <= 0 || rect.height <= 0) return;
                const x = clamp_percent(((event.clientX - rect.left) / rect.width) * 100);
                const y = clamp_percent(((event.clientY - rect.top) / rect.height) * 100);
                element.style.setProperty('--mx', x + '%');
                element.style.setProperty('--my', y + '%');
            };

            element.addEventListener('pointermove', on_pointer_move, { passive: true });
            return () => {
                element.removeEventListener('pointermove', on_pointer_move);
            };
        },
        [glow_enabled],
    );
}

function clamp_percent(value: number): number {
    return Math.min(100, Math.max(0, value));
}
