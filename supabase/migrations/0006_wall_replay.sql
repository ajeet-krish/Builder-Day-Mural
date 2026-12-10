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
