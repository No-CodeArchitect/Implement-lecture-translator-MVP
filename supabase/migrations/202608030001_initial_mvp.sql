create extension if not exists pgcrypto;

create type public.room_status as enum ('DRAFT','READY','STARTING','LIVE','PAUSED','RECONNECTING','ENDING','ENDED','ERROR','CANCELLED');
create type public.session_status as enum ('STARTING','LIVE','PAUSED','RECONNECTING','ENDING','ENDED','ERROR');
create type public.summary_status as enum ('PENDING','PROCESSING','COMPLETED','FAILED');

create table public.rooms (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  title text not null check (char_length(trim(title)) between 1 and 100),
  description text not null default '' check (char_length(description) <= 500),
  source_language text not null default 'en' check (source_language = 'en'),
  target_language text not null default 'ko' check (target_language = 'ko'),
  public_token text not null unique check (char_length(public_token) >= 32),
  status public.room_status not null default 'READY',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.lecture_sessions (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms(id) on delete cascade,
  public_ref text not null unique check (char_length(public_ref) >= 32),
  idempotency_key text not null,
  status public.session_status not null default 'STARTING',
  model_id text not null,
  app_version text not null,
  started_at timestamptz,
  paused_at timestamptz,
  ended_at timestamptz,
  last_heartbeat_at timestamptz not null default now(),
  next_sequence_no integer not null default 1 check (next_sequence_no > 0),
  reconnect_count integer not null default 0,
  final_segment_count integer not null default 0,
  estimated_latency_ms integer,
  error_code text,
  drain_ms integer,
  created_at timestamptz not null default now(),
  unique(room_id, idempotency_key)
);

create unique index one_active_session_per_room on public.lecture_sessions(room_id)
where status in ('STARTING','LIVE','PAUSED','RECONNECTING','ENDING');

create table public.caption_segments (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.lecture_sessions(id) on delete cascade,
  sequence_no integer not null check (sequence_no > 0),
  idempotency_key text not null,
  utterance_id text not null,
  source_text text,
  translated_text text not null check (char_length(trim(translated_text)) > 0),
  source_started_at_ms bigint,
  source_ended_at_ms bigint,
  finalized_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique(session_id, sequence_no),
  unique(session_id, idempotency_key)
);

create index caption_segments_session_sequence on public.caption_segments(session_id, sequence_no);

create table public.lecture_summaries (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null unique references public.lecture_sessions(id) on delete cascade,
  status public.summary_status not null default 'PENDING',
  content jsonb,
  attempt_count integer not null default 0,
  last_error_code text,
  next_attempt_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.participant_connections (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.lecture_sessions(id) on delete cascade,
  client_id_hash text not null,
  connected_at timestamptz not null default now(),
  disconnected_at timestamptz,
  last_seen_at timestamptz not null default now(),
  unique(session_id, client_id_hash)
);

create index participant_presence on public.participant_connections(session_id, last_seen_at desc);

create table public.public_api_rate_limits (
  key_hash text primary key,
  window_started_at timestamptz not null default now(),
  request_count integer not null default 1
);

create or replace function public.touch_updated_at()
returns trigger language plpgsql set search_path = '' as $$
begin new.updated_at = now(); return new; end;
$$;

create trigger rooms_touch before update on public.rooms for each row execute function public.touch_updated_at();
create trigger summaries_touch before update on public.lecture_summaries for each row execute function public.touch_updated_at();

create or replace function public.finalize_caption_segment(
  p_session_id uuid,
  p_idempotency_key text,
  p_utterance_id text,
  p_source_text text,
  p_translated_text text,
  p_source_started_at_ms bigint default null,
  p_source_ended_at_ms bigint default null
) returns public.caption_segments
language plpgsql security definer set search_path = public as $$
declare v_existing public.caption_segments; v_sequence integer; v_row public.caption_segments;
begin
  select * into v_existing from public.caption_segments
    where session_id = p_session_id and idempotency_key = p_idempotency_key;
  if found then return v_existing; end if;

  update public.lecture_sessions
     set next_sequence_no = next_sequence_no + 1,
         final_segment_count = final_segment_count + 1,
         last_heartbeat_at = now(),
         estimated_latency_ms = case when p_source_ended_at_ms is null then estimated_latency_ms else greatest(0, (extract(epoch from clock_timestamp()) * 1000)::bigint - p_source_ended_at_ms)::integer end
   where id = p_session_id and status in ('LIVE','PAUSED','ENDING')
   returning next_sequence_no - 1 into v_sequence;
  if v_sequence is null then raise exception 'SESSION_NOT_ACTIVE'; end if;

  insert into public.caption_segments(
    session_id, sequence_no, idempotency_key, utterance_id, source_text, translated_text,
    source_started_at_ms, source_ended_at_ms
  ) values (
    p_session_id, v_sequence, p_idempotency_key, p_utterance_id,
    nullif(trim(p_source_text), ''), trim(p_translated_text), p_source_started_at_ms, p_source_ended_at_ms
  ) returning * into v_row;
  return v_row;
exception when unique_violation then
  select * into v_existing from public.caption_segments
    where session_id = p_session_id and idempotency_key = p_idempotency_key;
  return v_existing;
end;
$$;

alter table public.rooms enable row level security;
alter table public.lecture_sessions enable row level security;
alter table public.caption_segments enable row level security;
alter table public.lecture_summaries enable row level security;
alter table public.participant_connections enable row level security;

create policy rooms_owner_select on public.rooms for select to authenticated
using (coalesce((auth.jwt()->>'is_anonymous')::boolean, false) is false and owner_id = auth.uid());
create policy rooms_owner_insert on public.rooms for insert to authenticated
with check (coalesce((auth.jwt()->>'is_anonymous')::boolean, false) is false and owner_id = auth.uid());
create policy rooms_owner_update on public.rooms for update to authenticated
using (coalesce((auth.jwt()->>'is_anonymous')::boolean, false) is false and owner_id = auth.uid())
with check (coalesce((auth.jwt()->>'is_anonymous')::boolean, false) is false and owner_id = auth.uid());
create policy rooms_owner_delete on public.rooms for delete to authenticated
using (coalesce((auth.jwt()->>'is_anonymous')::boolean, false) is false and owner_id = auth.uid());

create policy sessions_owner_select on public.lecture_sessions for select to authenticated
using (exists(select 1 from public.rooms r where r.id = room_id and r.owner_id = auth.uid()));
create policy segments_owner_select on public.caption_segments for select to authenticated
using (exists(select 1 from public.lecture_sessions s join public.rooms r on r.id=s.room_id where s.id=session_id and r.owner_id=auth.uid()));
create policy summaries_owner_select on public.lecture_summaries for select to authenticated
using (exists(select 1 from public.lecture_sessions s join public.rooms r on r.id=s.room_id where s.id=session_id and r.owner_id=auth.uid()));

create or replace function public.can_receive_caption_topic(p_topic text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists(
    select 1 from public.lecture_sessions s
    where 'session:' || s.public_ref = p_topic
  );
$$;

revoke all on function public.can_receive_caption_topic(text) from public, anon;
grant execute on function public.can_receive_caption_topic(text) to authenticated;

create policy caption_broadcast_receive on realtime.messages
for select to authenticated
using (
  realtime.messages.extension = 'broadcast'
  and public.can_receive_caption_topic((select realtime.topic()))
);

revoke all on function public.finalize_caption_segment(uuid,text,text,text,text,bigint,bigint) from public, anon, authenticated;
grant execute on function public.finalize_caption_segment(uuid,text,text,text,text,bigint,bigint) to service_role;

create or replace function public.consume_public_rate_limit(p_key_hash text, p_limit integer, p_window_seconds integer)
returns boolean language plpgsql security definer set search_path = public as $$
declare v_count integer;
begin
  insert into public.public_api_rate_limits(key_hash, window_started_at, request_count)
  values (p_key_hash, now(), 1)
  on conflict (key_hash) do update set
    window_started_at = case when public.public_api_rate_limits.window_started_at < now() - make_interval(secs => p_window_seconds) then now() else public.public_api_rate_limits.window_started_at end,
    request_count = case when public.public_api_rate_limits.window_started_at < now() - make_interval(secs => p_window_seconds) then 1 else public.public_api_rate_limits.request_count + 1 end
  returning request_count into v_count;
  return v_count <= p_limit;
end;
$$;

create or replace function public.cleanup_expired_lecture_data(p_retention_days integer default 90)
returns integer language plpgsql security definer set search_path = public as $$
declare v_deleted integer;
begin
  delete from public.rooms where status in ('ENDED','CANCELLED') and updated_at < now() - make_interval(days => p_retention_days);
  get diagnostics v_deleted = row_count;
  delete from public.public_api_rate_limits where window_started_at < now() - interval '1 day';
  return v_deleted;
end;
$$;

create or replace function public.cleanup_orphan_sessions(p_stale_minutes integer default 5)
returns integer language plpgsql security definer set search_path = public as $$
declare v_updated integer;
begin
  update public.lecture_sessions set status='ERROR', error_code='HEARTBEAT_EXPIRED'
   where status in ('STARTING','LIVE','PAUSED','RECONNECTING') and last_heartbeat_at < now() - make_interval(mins => p_stale_minutes);
  get diagnostics v_updated = row_count;
  update public.rooms r set status='ERROR'
   where exists(select 1 from public.lecture_sessions s where s.room_id=r.id and s.status='ERROR' and s.error_code='HEARTBEAT_EXPIRED');
  return v_updated;
end;
$$;

revoke all on table public.public_api_rate_limits from public, anon, authenticated;
revoke all on function public.consume_public_rate_limit(text,integer,integer) from public, anon, authenticated;
revoke all on function public.cleanup_expired_lecture_data(integer) from public, anon, authenticated;
revoke all on function public.cleanup_orphan_sessions(integer) from public, anon, authenticated;
grant execute on function public.consume_public_rate_limit(text,integer,integer) to service_role;
grant execute on function public.cleanup_expired_lecture_data(integer) to service_role;
grant execute on function public.cleanup_orphan_sessions(integer) to service_role;
