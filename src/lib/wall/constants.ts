export const PALETTE: Readonly<Record<string, string>> = {
    supabase_green: '#3ECF8E',
    deep_green: '#006233',
    raptors_red: '#CE1141',
    light_red: '#FF6B8A',
    off_white: '#F5F5F5',
    ink: '#1A1A1A',
};
export const PALETTE_IDS: readonly string[] = Object.keys(PALETTE);

export const DEFAULT_INK = '#F5F5F5';

export const STROKE_WIDTHS: readonly number[] = [4, 9, 16];

export const MAX_STROKES = 20;
export const MAX_POINTS_PER_STROKE = 200;
export const MAX_PAYLOAD_BYTES = 8192;
export const MAX_NAME_CHARS = 16;
export const MAX_LINKEDIN_CHARS = 120;
export const MAX_X_HANDLE_CHARS = 32;
export const SIMPLIFY_TOLERANCE_PX = 2;
export const RATE_LIMIT_MS = 5000;

export type RegionId = 'logo' | 'wall' | 'sky';
export const REGION_CAPACITIES = { logo: 112, wall: 112, sky: 56 } as const;
export const TOTAL_SLOTS = 280;
export const REGION_CYCLE: readonly RegionId[] = ['logo','wall','logo','sky','wall','logo','wall','logo','sky','wall'];

export const WALL_SLOT_CAPACITY = TOTAL_SLOTS;

export const LOGO_BOX = { x: 0.39, y: 0.15, w: 0.22, h: 0.42 };
export const WALL_ANCHORS: readonly (readonly number[])[] = [
    [0.02, 0.04, 0.34, 0.30], [0.60, 0.04, 0.38, 0.34],
    [0.02, 0.42, 0.24, 0.50], [0.74, 0.44, 0.24, 0.48],
    [0.28, 0.62, 0.44, 0.34],
];
export const SKY_ANCHORS: readonly (readonly number[])[] = [
    [0.02, 0.02, 0.96, 0.14], [0.02, 0.16, 0.16, 0.24], [0.82, 0.16, 0.16, 0.24],
];
export const BOLT_VERTICES: readonly (readonly number[])[] = [
    [0.55,0.00],[0.20,0.50],[0.44,0.50],[0.38,1.00],[0.84,0.46],[0.56,0.46],[0.68,0.00],
];

export const SPOTLIGHT_DECAY_MS = 5000;
export const DRAW_IN_ANIM_MS = 1200;
export const ATTRACT_IDLE_MS = 15000;
export const POLL_FALLBACK_MS = 10000;
