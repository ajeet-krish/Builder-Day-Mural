import { get_supabase } from './supabase';
import type { ContributionInsert, ContributionV1, WallState } from '../wall/types';

export async function insert_contribution(row: ContributionInsert): Promise<ContributionV1> {
    const supabase = get_supabase();
    const { data, error } = await supabase
        .from('contributions')
        .insert(row)
        .select('*')
        .single();
    if (error) {
        throw new Error(`insert_contribution failed: ${error.message}`);
    }
    return data as unknown as ContributionV1;
}

export async function list_contributions(): Promise<ContributionV1[]> {
    const supabase = get_supabase();
    const { data, error } = await supabase
        .from('contributions')
        .select('*')
        .order('created_at', { ascending: true });
    if (error) {
        throw new Error(`list_contributions failed: ${error.message}`);
    }
    return (data ?? []) as unknown as ContributionV1[];
}

export async function list_contributions_since(iso_timestamp: string): Promise<ContributionV1[]> {
    const supabase = get_supabase();
    const { data, error } = await supabase
        .from('contributions')
        .select('*')
        .gt('created_at', iso_timestamp)
        .order('created_at', { ascending: true });
    if (error) {
        throw new Error(`list_contributions_since failed: ${error.message}`);
    }
    return (data ?? []) as unknown as ContributionV1[];
}

export async function set_contribution_status(
    ids: string[],
    status: 'pending' | 'visible' | 'removed',
): Promise<void> {
    if (ids.length === 0) {
        return;
    }
    const supabase = get_supabase();
    const { error } = await supabase
        .from('contributions')
        .update({ status })
        .in('id', ids);
    if (error) {
        throw new Error(`set_contribution_status failed: ${error.message}`);
    }
}

export async function get_wall_state(): Promise<WallState> {
    const supabase = get_supabase();
    const { data, error } = await supabase
        .from('wall_state')
        .select('*')
        .eq('id', 1)
        .maybeSingle();
    if (error) {
        throw new Error(`get_wall_state failed: ${error.message}`);
    }
    if (!data) {
        throw new Error('get_wall_state failed: wall_state row missing');
    }
    return data as unknown as WallState;
}

export async function set_wall_state(
    patch: Partial<Pick<WallState, 'lockdown' | 'frozen' | 'replay_started_at'>>,
): Promise<void> {
    const supabase = get_supabase();
    const { error } = await supabase
        .from('wall_state')
        .update(patch)
        .eq('id', 1);
    if (error) {
        throw new Error(`set_wall_state failed: ${error.message}`);
    }
}
