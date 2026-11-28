-- The Endless Stair: each player's best floor, which is the score on its
-- leaderboard, and the milestone floors (every 8th) each account has
-- been paid for. Both are the account's, whichever Stair gate it
-- climbed, and both are kept per world generation. No foreign keys, as
-- with the dungeon runs.

create table public.stair_best (
    generation smallint not null,
    player uuid not null,
    best smallint not null,
    reached_at bigint not null,
    primary key (generation, player),
    constraint stair_best_floor check (best >= 1)
);

comment on table public.stair_best is 'The highest Endless Stair floor each player has reached, and when';

-- The leaderboard: highest floor first, and of two equal floors the one
-- reached first.
create index stair_best_board on public.stair_best
  using btree (generation, best desc, reached_at);

create table public.stair_milestones (
    generation smallint not null,
    player uuid not null,
    floor smallint not null,
    reached_at bigint not null,
    primary key (generation, player, floor),
    constraint stair_milestones_floor check (floor >= 1 and floor % 8 = 0)
);

comment on table public.stair_milestones is 'Each Endless Stair milestone floor a player has been paid for, once per account';
