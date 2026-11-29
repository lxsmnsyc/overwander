-- Dungeon runs: a player's climb through one entrance in one window,
-- what each window has already paid them, and which entrances they
-- have cleared at least once. No foreign keys: a run outlives nothing
-- it names, and the sweep is what ends it. Every table carries the
-- world's generation, since an entrance's key is read off the ground.

create table public.dungeon_runs (
    id text primary key,
    player uuid not null,
    key text not null,
    kind smallint not null,
    cell integer not null,
    window_at bigint not null,
    floor smallint not null default 0,
    status text not null default 'active',
    party jsonb not null,
    partner integer,
    beaten jsonb not null default '[]'::jsonb,
    started_at bigint not null,
    updated_at bigint not null,
    generation smallint not null,
    constraint dungeon_runs_status check (status in ('active', 'failed', 'cleared', 'left')),
    constraint dungeon_runs_floor check (floor >= 0),
    constraint dungeon_runs_party check (jsonb_array_length(party) between 1 and 6)
);

comment on table public.dungeon_runs is 'One climb through a dungeon entrance; the party stays locked while it is active';

-- One active run per player and entrance, whatever its window. A run
-- ends by an idle sweep, a fail, a clear or a leave, never when its
-- window turns.
create unique index dungeon_runs_active on public.dungeon_runs
  using btree (generation, player, key) where (status = 'active');

create index dungeon_runs_last on public.dungeon_runs
  using btree (generation, player, key, window_at, started_at);

create index dungeon_runs_swept on public.dungeon_runs
  using btree (updated_at) where (status = 'active');

-- Once per window: a stash claimed, a fight paid. The key embeds the
-- entrance, the window, the floor and the room, so a run restarted
-- after a loss finds what it was already given. The Endless Stair's
-- rows have window 0 and are kept: its prizes are once per account.
create table public.dungeon_paid (
    generation smallint not null,
    player uuid not null,
    pay_key text not null,
    window_at bigint not null,
    primary key (generation, player, pay_key)
);

comment on table public.dungeon_paid is 'What a dungeon window has already paid a player, by stash or fight';

create index dungeon_paid_swept on public.dungeon_paid using btree (window_at) where (window_at > 0);

-- The first clear of each entrance, for prizes paid once per account.
create table public.dungeon_clears (
    generation smallint not null,
    player uuid not null,
    key text not null,
    first_at bigint not null,
    primary key (generation, player, key)
);

comment on table public.dungeon_clears is 'When a player first cleared each dungeon entrance';

-- The run a catch is locked into. Set while the run is active and
-- cleared when it ends, so every write that refuses a fighting catch
-- refuses one in a dungeon too.
alter table public.caught
  add column dungeon_run text;

comment on column public.caught.dungeon_run is 'The active dungeon run holding it, or null';

create index caught_dungeon_run on public.caught using btree (dungeon_run) where (dungeon_run is not null);
