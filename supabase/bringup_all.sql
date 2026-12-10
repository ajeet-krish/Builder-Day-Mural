create table if not exists contributions (
    id uuid primary key default gen_random_uuid(),
    auth_uid uuid default auth.uid() references auth.users (id) on delete cascade,
    name text,
    linkedin_url text,
    x_handle text,
    kind text not null check (kind in ('stroke', 'selfie')),
    strokes jsonb,
    storage_path text,
    status text not null default 'visible' check (status in ('pending', 'visible', 'removed')),
    created_at timestamptz not null default now(),
    constraint contributions_payload_check check (
        (kind = 'stroke' and strokes is not null and storage_path is null)
        or (kind = 'selfie' and storage_path is not null and strokes is null)
    )
);

create index if not exists contributions_created_at_id_idx on contributions (created_at, id);
create index if not exists contributions_status_idx on contributions (status);

create table if not exists wall_state (
    id smallint primary key check (id = 1),
    lockdown boolean not null default false,
    frozen boolean not null default false,
    updated_at timestamptz not null default now()
);

insert into wall_state (id) values (1) on conflict (id) do nothing;

alter table contributions enable row level security;

do $$
begin
    if not exists (
        select 1
        from pg_policies
        where schemaname = 'public'
            and tablename = 'contributions'
            and policyname = 'contributions_select_anon'
    ) then
        create policy contributions_select_anon
            on contributions
            for select
            to anon
            using (true);
    end if;
end $$;

do $$
begin
    if not exists (
        select 1
        from pg_policies
        where schemaname = 'public'
            and tablename = 'contributions'
            and policyname = 'contributions_insert_anon'
    ) then
        create policy contributions_insert_anon
            on contributions
            for insert
            to anon
            with check (auth_uid = auth.uid());
    end if;
end $$;

do $$
begin
    if not exists (
        select 1
        from pg_policies
        where schemaname = 'public'
            and tablename = 'contributions'
            and policyname = 'contributions_update_anon'
    ) then
        create policy contributions_update_anon
            on contributions
            for update
            to anon
            using (true)
            with check (true);
    end if;
end $$;

alter table wall_state enable row level security;

do $$
begin
    if not exists (
        select 1
        from pg_policies
        where schemaname = 'public'
            and tablename = 'wall_state'
            and policyname = 'wall_state_select_anon'
    ) then
        create policy wall_state_select_anon
            on wall_state
            for select
            to anon
            using (true);
    end if;
end $$;

do $$
begin
    if not exists (
        select 1
        from pg_policies
        where schemaname = 'public'
            and tablename = 'wall_state'
            and policyname = 'wall_state_update_anon'
    ) then
        create policy wall_state_update_anon
            on wall_state
            for update
            to anon
            using (true);
    end if;
end $$;

do $$
begin
    if not exists (
        select 1
        from pg_publication_tables
        where pubname = 'supabase_realtime'
            and schemaname = 'public'
            and tablename = 'contributions'
    ) then
        alter publication supabase_realtime add table contributions;
    end if;
end $$;

insert into storage.buckets (id, name, public) values ('wall', 'wall', true)
on conflict (id) do nothing;

do $$
begin
    if not exists (
        select 1
        from pg_policies
        where schemaname = 'storage'
            and tablename = 'objects'
            and policyname = 'wall_objects_insert_anon'
    ) then
        create policy wall_objects_insert_anon
            on storage.objects
            for insert
            to anon
            with check (bucket_id = 'wall');
    end if;
end $$;

do $$
begin
    if not exists (
        select 1
        from pg_policies
        where schemaname = 'storage'
            and tablename = 'objects'
            and policyname = 'wall_objects_select_public'
    ) then
        create policy wall_objects_select_public
            on storage.objects
            for select
            to public
            using (bucket_id = 'wall');
    end if;
end $$;

alter table wall_state add column if not exists replay_started_at timestamptz;

do $$
begin
    if not exists (
        select 1
        from pg_publication_tables
        where pubname = 'supabase_realtime'
            and schemaname = 'public'
            and tablename = 'wall_state'
    ) then
        alter publication supabase_realtime add table wall_state;
    end if;
end $$;

grant usage on schema public to anon, authenticated;
grant select, insert, update on public.contributions to anon, authenticated;
grant select, update on public.wall_state to anon, authenticated;
grant select, insert, update, delete on storage.objects to anon, authenticated;

notify pgrst, 'reload schema';

drop policy if exists contributions_select_anon on contributions;
create policy contributions_select on contributions for select to anon, authenticated using (true);
drop policy if exists contributions_insert_anon on contributions;
create policy contributions_insert on contributions for insert to anon, authenticated with check (auth_uid is null or auth_uid = auth.uid());
drop policy if exists contributions_update_anon on contributions;
create policy contributions_update on contributions for update to anon, authenticated using (true) with check (true);
drop policy if exists wall_state_select_anon on wall_state;
create policy wall_state_select on wall_state for select to anon, authenticated using (true);
drop policy if exists wall_state_update_anon on wall_state;
create policy wall_state_update on wall_state for update to anon, authenticated using (true);
drop policy if exists wall_objects_insert_anon on storage.objects;
create policy wall_objects_insert on storage.objects for insert to anon, authenticated with check (bucket_id = 'wall');

notify pgrst, 'reload schema';
