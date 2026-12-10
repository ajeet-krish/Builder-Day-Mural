export type ContributionKind = 'stroke' | 'selfie';
export type ContributionStatus = 'pending' | 'visible' | 'removed';

export interface StrokeV1 {
    c: string;
    w: number;
    pts: number[];
}

export interface ContributionV1 {
    id: string;
    auth_uid: string | null;
    name: string | null;
    linkedin_url: string | null;
    x_handle: string | null;
    kind: ContributionKind;
    strokes: StrokeV1[] | null;
    storage_path: string | null;
    status: ContributionStatus;
    created_at: string;
}

export interface ContributionInsert {
    kind: ContributionKind;
    strokes?: StrokeV1[] | null;
    storage_path?: string | null;
    name?: string | null;
    linkedin_url?: string | null;
    x_handle?: string | null;
    status?: ContributionStatus;
}

export interface WallState {
    lockdown: boolean;
    frozen: boolean;
    replay_started_at: string | null;
    updated_at: string;
}
