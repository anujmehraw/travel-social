create extension if not exists pgcrypto;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'travel-social',
  'travel-social',
  true,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp', 'image/gif']
)
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'community-private-images',
  'community-private-images',
  false,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp', 'image/gif']
)
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Public travel social images are readable" on storage.objects;
create policy "Public travel social images are readable"
  on storage.objects for select to public
  using (bucket_id = 'travel-social');
drop policy if exists "Users can upload their own travel social images" on storage.objects;
create policy "Users can upload their own travel social images"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'travel-social'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );
drop policy if exists "Users can update their own travel social images" on storage.objects;
create policy "Users can update their own travel social images"
  on storage.objects for update to authenticated
  using (
    bucket_id = 'travel-social'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  )
  with check (
    bucket_id = 'travel-social'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );
drop policy if exists "Users can delete their own travel social images" on storage.objects;
create policy "Users can delete their own travel social images"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'travel-social'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create table if not exists public.profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  username text not null unique
    check (username ~ '^[a-z0-9_]{3,30}$'),
  display_name text not null
    check (char_length(display_name) between 1 and 80),
  bio text
    check (bio is null or char_length(bio) <= 300),
  location text
    check (location is null or char_length(location) <= 120),
  avatar_url text,
  cover_url text,
  interests text[] not null default '{}',
  favorite_destinations text[] not null default '{}',
  languages_spoken text[] not null default '{}',
  travel_experience text
    check (travel_experience is null or travel_experience in ('beginner', 'intermediate', 'experienced', 'expert')),
  travel_style text
    check (travel_style is null or char_length(travel_style) <= 120),
  social_links jsonb not null default '{}'::jsonb,
  website_url text,
  profile_visibility text not null default 'public'
    check (profile_visibility in ('public', 'friends', 'private')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.profiles add column if not exists cover_url text;
alter table public.profiles add column if not exists interests text[] not null default '{}';
alter table public.profiles add column if not exists favorite_destinations text[] not null default '{}';
alter table public.profiles add column if not exists languages_spoken text[] not null default '{}';
alter table public.profiles add column if not exists travel_experience text;
alter table public.profiles add column if not exists travel_style text;
alter table public.profiles add column if not exists social_links jsonb not null default '{}'::jsonb;
alter table public.profiles add column if not exists website_url text;
alter table public.profiles add column if not exists profile_visibility text not null default 'public';

alter table public.profiles
  drop constraint if exists profiles_travel_experience_check,
  add constraint profiles_travel_experience_check
    check (travel_experience is null or travel_experience in ('beginner', 'intermediate', 'experienced', 'expert')),
  drop constraint if exists profiles_profile_visibility_check,
  add constraint profiles_profile_visibility_check
    check (profile_visibility in ('public', 'friends', 'private')),
  drop constraint if exists profiles_travel_style_length_check,
  add constraint profiles_travel_style_length_check
    check (travel_style is null or char_length(travel_style) <= 120);

create table if not exists public.communities (
  id uuid primary key default gen_random_uuid(),
  creator_id uuid references auth.users (id) on delete cascade,
  slug text not null unique
    check (char_length(slug) between 1 and 60 and slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name text not null check (char_length(name) between 1 and 80),
  city text not null check (char_length(city) between 1 and 120),
  description text check (description is null or char_length(description) <= 500),
  image_url text,
  is_private boolean not null default false,
  category text check (category is null or char_length(category) <= 40),
  tags text[] not null default '{}',
  rules text check (rules is null or char_length(rules) <= 2000),
  theme_color text not null default '#512c58',
  created_at timestamptz not null default now()
);

alter table public.communities alter column creator_id drop not null;
alter table public.communities add column if not exists is_private boolean not null default false;
alter table public.communities add column if not exists category text;
alter table public.communities add column if not exists tags text[] not null default '{}';
alter table public.communities add column if not exists rules text;
alter table public.communities add column if not exists theme_color text not null default '#512c58';

create index if not exists communities_created_at_idx
  on public.communities (created_at desc);

create table if not exists public.community_members (
  community_id uuid not null references public.communities (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role text not null default 'member' check (role in ('owner', 'admin', 'moderator', 'member')),
  created_at timestamptz not null default now(),
  primary key (community_id, user_id)
);

create index if not exists community_members_user_id_idx
  on public.community_members (user_id, community_id);

insert into public.community_members (community_id, user_id, role)
select id, creator_id, 'owner'
from public.communities
where creator_id is not null
on conflict (community_id, user_id) do nothing;

create or replace function public.add_community_creator_as_owner()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.creator_id is not null then
    insert into public.community_members (community_id, user_id, role)
    values (new.id, new.creator_id, 'owner')
    on conflict (community_id, user_id) do nothing;
  end if;
  return new;
end;
$$;

drop trigger if exists add_community_creator_as_owner on public.communities;
create trigger add_community_creator_as_owner
  after insert on public.communities
  for each row execute function public.add_community_creator_as_owner();

insert into public.communities (creator_id, slug, name, city, description, image_url)
values
  (null, 'bhopal-community', 'Bhopal Community', 'Bhopal, Madhya Pradesh',
    'Discover local places, hidden cafés, lakes, and weekend plans.',
    'https://images.unsplash.com/photo-1519608487953-e999c86e7455?auto=format&fit=crop&w=900&q=85'),
  (null, 'delhi-travelers', 'Delhi Travelers', 'Delhi, India',
    'Explore the capital through local experiences and food.',
    'https://images.unsplash.com/photo-1587474260584-136574528ed5?auto=format&fit=crop&w=900&q=85'),
  (null, 'mountain-explorers', 'Mountain Explorers', 'Himachal Pradesh',
    'Trekking routes, mountain stays, and practical travel tips.',
    'https://images.unsplash.com/photo-1464822759023-fed622ff2c3b?auto=format&fit=crop&w=900&q=85'),
  (null, 'weekend-explorers', 'Weekend Explorers', 'Across India',
    'Find short trips, travel companions, and nearby escapes.',
    'https://images.unsplash.com/photo-1476514525535-07fb3b4ae5f1?auto=format&fit=crop&w=900&q=85')
on conflict (slug) do nothing;

create table if not exists public.posts (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null references auth.users (id) on delete cascade,
  community_id uuid references public.communities (id) on delete cascade,
  content text not null check (char_length(content) between 1 and 2000),
  location text check (location is null or char_length(location) <= 120),
  image_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.posts add column if not exists updated_at timestamptz not null default now();
alter table public.posts add column if not exists community_id uuid references public.communities (id) on delete cascade;
alter table public.posts drop constraint if exists posts_private_image_matches_community;
alter table public.posts add constraint posts_private_image_matches_community
  check (
    image_url is null
    or image_url not like 'private-community-images:%'
    or (
      community_id is not null
      and split_part(
        substring(image_url from length('private-community-images:') + 1),
        '/',
        2
      ) = community_id::text
    )
  );

create index if not exists posts_community_created_at_idx
  on public.posts (community_id, created_at desc)
  where community_id is not null;

create or replace function public.is_community_member(target_community_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.community_members cm
    where cm.community_id = target_community_id
      and cm.user_id = (select auth.uid())
  );
$$;

create or replace function public.is_community_moderator(target_community_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.community_members cm
    where cm.community_id = target_community_id
      and cm.user_id = (select auth.uid())
      and cm.role in ('owner', 'admin', 'moderator')
  );
$$;

create or replace function public.can_view_community_post(target_post_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.posts p
    left join public.communities c on c.id = p.community_id
    where p.id = target_post_id
      and (
        p.community_id is null
        or coalesce(c.is_private, false) = false
        or public.is_community_member(p.community_id)
      )
  );
$$;

create or replace function public.community_member_count(target_community_id uuid)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select count(*)::integer
  from public.community_members cm
  where cm.community_id = target_community_id;
$$;

drop policy if exists "Community members can read private post images" on storage.objects;
create policy "Community members can read private post images"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'community-private-images'
    and (storage.foldername(name))[2] ~ '^[0-9a-fA-F]{8}-([0-9a-fA-F]{4}-){3}[0-9a-fA-F]{12}$'
    and public.is_community_member(((storage.foldername(name))[2])::uuid)
  );
drop policy if exists "Community members can upload private post images" on storage.objects;
create policy "Community members can upload private post images"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'community-private-images'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and (storage.foldername(name))[2] ~ '^[0-9a-fA-F]{8}-([0-9a-fA-F]{4}-){3}[0-9a-fA-F]{12}$'
    and public.is_community_member(((storage.foldername(name))[2])::uuid)
  );
drop policy if exists "Users can delete their own private post images" on storage.objects;
create policy "Users can delete their own private post images"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'community-private-images'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create table if not exists public.comments (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.posts (id) on delete cascade,
  parent_comment_id uuid references public.comments (id) on delete cascade,
  author_id uuid not null references auth.users (id) on delete cascade,
  content text not null check (char_length(content) between 1 and 1000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.comments add column if not exists updated_at timestamptz not null default now();
alter table public.comments add column if not exists parent_comment_id uuid references public.comments (id) on delete cascade;

create table if not exists public.post_likes (
  post_id uuid not null references public.posts (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (post_id, user_id)
);

create table if not exists public.saved_posts (
  post_id uuid not null references public.posts (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (post_id, user_id)
);

create table if not exists public.stories (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null references auth.users (id) on delete cascade,
  content text check (content is null or char_length(content) <= 1000),
  media_url text,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '24 hours'),
  check (content is not null or media_url is not null),
  check (expires_at > created_at)
);

create table if not exists public.rooms (
  id uuid primary key default gen_random_uuid(),
  creator_id uuid not null references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  description text check (description is null or char_length(description) <= 500),
  destination text,
  start_location text,
  departure_date date,
  return_date date,
  budget numeric(10, 2) check (budget is null or budget >= 0),
  max_members integer not null default 8 check (max_members between 2 and 100),
  category text,
  cover_url text,
  is_public boolean not null default true,
  created_at timestamptz not null default now()
);

alter table public.rooms add column if not exists destination text;
alter table public.rooms add column if not exists start_location text;
alter table public.rooms add column if not exists departure_date date;
alter table public.rooms add column if not exists return_date date;
alter table public.rooms add column if not exists budget numeric(10, 2);
alter table public.rooms add column if not exists max_members integer not null default 8;
alter table public.rooms add column if not exists category text;
alter table public.rooms add column if not exists cover_url text;
alter table public.rooms add column if not exists is_public boolean not null default true;

create table if not exists public.room_members (
  room_id uuid not null references public.rooms (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (room_id, user_id)
);

create table if not exists public.room_invitations (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms (id) on delete cascade,
  inviter_id uuid not null references auth.users (id) on delete cascade,
  invitee_id uuid not null references auth.users (id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'accepted', 'rejected')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (room_id, invitee_id),
  check (inviter_id <> invitee_id)
);

create table if not exists public.room_join_requests (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (room_id, user_id)
);

create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  actor_id uuid references auth.users (id) on delete set null,
  kind text not null check (kind in ('like', 'comment', 'follow', 'room_invitation', 'room_join_request', 'room_join_approved')),
  entity_id uuid,
  message text not null check (char_length(message) between 1 and 240),
  read_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.room_messages (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms (id) on delete cascade,
  author_id uuid not null references auth.users (id) on delete cascade,
  content text not null check (char_length(content) between 1 and 2000),
  created_at timestamptz not null default now()
);

create table if not exists public.conversations (
  id uuid primary key default gen_random_uuid(),
  user_one uuid not null references auth.users (id) on delete cascade,
  user_two uuid not null references auth.users (id) on delete cascade,
  created_by uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_one, user_two),
  check (user_one < user_two),
  check (created_by = user_one or created_by = user_two)
);

create table if not exists public.direct_messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  sender_id uuid not null references auth.users (id) on delete cascade,
  content text not null check (char_length(content) between 1 and 2000),
  created_at timestamptz not null default now()
);

create table if not exists public.follows (
  follower_id uuid not null references auth.users (id) on delete cascade,
  following_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (follower_id, following_id),
  check (follower_id <> following_id)
);

create table if not exists public.friend_requests (
  id uuid primary key default gen_random_uuid(),
  requester_id uuid not null references auth.users (id) on delete cascade,
  recipient_id uuid not null references auth.users (id) on delete cascade,
  pair_low uuid generated always as (least(requester_id, recipient_id)) stored,
  pair_high uuid generated always as (greatest(requester_id, recipient_id)) stored,
  status text not null default 'pending'
    check (status in ('pending', 'accepted', 'rejected', 'cancelled')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (pair_low, pair_high),
  check (requester_id <> recipient_id)
);

create index if not exists posts_created_at_idx
  on public.posts (created_at desc);
create index if not exists posts_feed_created_id_idx
  on public.posts (created_at desc, id desc);
create index if not exists comments_post_created_at_idx
  on public.comments (post_id, created_at);
create index if not exists comments_parent_comment_idx
  on public.comments (parent_comment_id, created_at);

create or replace function public.validate_comment_parent()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.parent_comment_id is not null and not exists (
    select 1
    from public.comments parent
    where parent.id = new.parent_comment_id
      and parent.post_id = new.post_id
      and parent.parent_comment_id is null
  ) then
    raise exception 'Replies must target a top-level comment on the same post.';
  end if;
  return new;
end;
$$;

drop trigger if exists validate_comment_parent on public.comments;
create trigger validate_comment_parent
  before insert or update of parent_comment_id, post_id on public.comments
  for each row execute function public.validate_comment_parent();
create index if not exists stories_expires_at_idx
  on public.stories (expires_at desc);
create index if not exists room_messages_room_created_at_idx
  on public.room_messages (room_id, created_at);
create index if not exists follows_following_idx
  on public.follows (following_id);
create index if not exists friend_requests_requester_status_idx
  on public.friend_requests (requester_id, status);
create index if not exists friend_requests_recipient_status_idx
  on public.friend_requests (recipient_id, status);
create index if not exists saved_posts_user_created_idx
  on public.saved_posts (user_id, created_at desc);
create index if not exists room_members_user_idx
  on public.room_members (user_id, room_id);
create index if not exists room_invitations_invitee_status_idx
  on public.room_invitations (invitee_id, status);
create index if not exists direct_messages_conversation_created_idx
  on public.direct_messages (conversation_id, created_at desc);
create index if not exists rooms_destination_idx on public.rooms (destination);
create index if not exists room_join_requests_pending_idx
  on public.room_join_requests (room_id, status);
create index if not exists notifications_user_created_idx
  on public.notifications (user_id, created_at desc);

create or replace function public.create_profile_for_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  base_username text;
  profile_username text;
  profile_name text;
  metadata_interests text[];
begin
  base_username := lower(regexp_replace(
    coalesce(new.raw_user_meta_data ->> 'username', split_part(coalesce(new.email, ''), '@', 1)),
    '[^a-z0-9_]',
    '',
    'g'
  ));
  if char_length(base_username) < 3 then
    base_username := 'traveler' || left(replace(new.id::text, '-', ''), 8);
  end if;
  profile_username := left(base_username, 30);
  if exists (select 1 from public.profiles p where p.username = profile_username) then
    profile_username := left(base_username, 21) || '_' || left(replace(new.id::text, '-', ''), 8);
  end if;

  profile_name := left(coalesce(
    nullif(btrim(new.raw_user_meta_data ->> 'full_name'), ''),
    nullif(split_part(coalesce(new.email, ''), '@', 1), ''),
    'Traveler'
  ), 80);

  if jsonb_typeof(new.raw_user_meta_data -> 'interests') = 'array' then
    select coalesce(array_agg(left(value, 40)), '{}')
    into metadata_interests
    from (
      select jsonb_array_elements_text(new.raw_user_meta_data -> 'interests') as value
      limit 30
    ) interests;
  else
    metadata_interests := '{}';
  end if;

  insert into public.profiles (
    user_id, username, display_name, bio, location, interests
  )
  values (
    new.id,
    profile_username,
    profile_name,
    left(nullif(btrim(new.raw_user_meta_data ->> 'bio'), ''), 300),
    left(nullif(btrim(new.raw_user_meta_data ->> 'location'), ''), 120),
    metadata_interests
  )
  on conflict (user_id) do nothing;
  return new;
end;
$$;

drop trigger if exists create_profile_after_signup on auth.users;
create trigger create_profile_after_signup
  after insert on auth.users
  for each row execute function public.create_profile_for_new_user();

create or replace view public.post_feed
with (security_invoker = true)
as
select
  p.id,
  p.author_id,
  p.content,
  p.location,
  p.image_url,
  p.created_at,
  p.updated_at,
  pr.username,
  pr.display_name,
  pr.avatar_url,
  (select count(*)::integer from public.post_likes l where l.post_id = p.id) as like_count,
  (select count(*)::integer from public.comments c where c.post_id = p.id) as comment_count,
  exists (
    select 1 from public.post_likes l
    where l.post_id = p.id and l.user_id = (select auth.uid())
  ) as liked_by_me,
  exists (
    select 1 from public.saved_posts s
    where s.post_id = p.id and s.user_id = (select auth.uid())
  ) as saved_by_me,
  p.community_id,
  c.name as community_name,
  c.slug as community_slug
from public.posts p
left join public.profiles pr on pr.user_id = p.author_id
left join public.communities c on c.id = p.community_id;

create or replace view public.comment_feed
with (security_invoker = true)
as
select
  c.id,
  c.post_id,
  c.author_id,
  c.content,
  c.created_at,
  c.updated_at,
  pr.username,
  pr.display_name,
  pr.avatar_url,
  c.parent_comment_id
from public.comments c
left join public.profiles pr on pr.user_id = c.author_id;

grant select on public.post_feed, public.comment_feed to authenticated;

create or replace view public.conversation_feed
with (security_invoker = true)
as
select
  c.id,
  c.user_one,
  c.user_two,
  c.created_at,
  c.updated_at,
  p.username as peer_username,
  p.display_name as peer_display_name,
  p.avatar_url as peer_avatar_url,
  latest.content as last_message,
  latest.created_at as last_message_at
from public.conversations c
left join public.profiles p
  on p.user_id = case when c.user_one = (select auth.uid()) then c.user_two else c.user_one end
left join lateral (
  select m.content, m.created_at
  from public.direct_messages m
  where m.conversation_id = c.id
  order by m.created_at desc
  limit 1
) latest on true;

grant select on public.conversation_feed to authenticated;

drop function if exists public.can_view_room(uuid, uuid);
create or replace function public.can_view_room(target_room_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.rooms r
    where r.id = target_room_id
      and (
        r.is_public
        or r.creator_id = (select auth.uid())
        or exists (
          select 1 from public.room_members m
          where m.room_id = r.id and m.user_id = (select auth.uid())
        )
        or exists (
          select 1 from public.room_invitations i
          where i.room_id = r.id and i.invitee_id = (select auth.uid()) and i.status = 'pending'
        )
      )
  );
$$;

create or replace function public.join_room(target_room_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  target_room public.rooms%rowtype;
  member_count integer;
begin
  if auth.uid() is null then
    raise exception 'Authentication is required.';
  end if;

  select * into target_room
  from public.rooms
  where id = target_room_id
  for update;

  if not found then
    raise exception 'Room not found.';
  end if;
  if not target_room.is_public and not exists (
    select 1 from public.room_invitations
    where room_id = target_room_id
      and invitee_id = auth.uid()
      and status = 'accepted'
  ) then
    raise exception 'An accepted invitation is required to join this private room.';
  end if;

  select count(*) into member_count
  from public.room_members where room_id = target_room_id;
  if member_count >= target_room.max_members
    and not exists (
      select 1 from public.room_members
      where room_id = target_room_id and user_id = auth.uid()
    ) then
    raise exception 'This room is full.';
  end if;

  insert into public.room_members (room_id, user_id)
  values (target_room_id, auth.uid())
  on conflict (room_id, user_id) do nothing;
end;
$$;

create or replace function public.create_room(
  p_name text,
  p_description text,
  p_destination text,
  p_start_location text,
  p_departure_date date,
  p_return_date date,
  p_budget numeric,
  p_max_members integer,
  p_category text,
  p_cover_url text,
  p_is_public boolean
)
returns public.rooms
language plpgsql
security definer
set search_path = ''
as $$
declare
  created_room public.rooms%rowtype;
begin
  if auth.uid() is null then
    raise exception 'Authentication is required.';
  end if;
  if p_max_members is null or p_max_members < 2 or p_max_members > 100 then
    raise exception 'max_members must be between 2 and 100.';
  end if;
  if p_departure_date is not null and p_return_date is not null
    and p_return_date < p_departure_date then
    raise exception 'return_date must be on or after departure_date.';
  end if;

  insert into public.rooms (
    creator_id,
    name,
    description,
    destination,
    start_location,
    departure_date,
    return_date,
    budget,
    max_members,
    category,
    cover_url,
    is_public
  )
  values (
    auth.uid(),
    p_name,
    p_description,
    p_destination,
    p_start_location,
    p_departure_date,
    p_return_date,
    p_budget,
    p_max_members,
    p_category,
    p_cover_url,
    p_is_public
  )
  returning * into created_room;

  return created_room;
end;
$$;

create or replace function public.request_or_join_room(target_room_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  target_room public.rooms%rowtype;
  member_count integer;
begin
  if auth.uid() is null then
    raise exception 'Authentication is required.';
  end if;

  select * into target_room from public.rooms
  where id = target_room_id for update;
  if not found then
    raise exception 'Room not found.';
  end if;

  if exists (
    select 1 from public.room_members
    where room_id = target_room_id and user_id = auth.uid()
  ) then
    return 'joined';
  end if;

  if not target_room.is_public and not exists (
    select 1 from public.room_invitations
    where room_id = target_room_id
      and invitee_id = auth.uid()
      and status = 'accepted'
  ) then
    insert into public.room_join_requests (room_id, user_id, status, updated_at)
    values (target_room_id, auth.uid(), 'pending', now())
    on conflict (room_id, user_id) do update
      set status = 'pending', updated_at = now()
      where public.room_join_requests.status <> 'pending';
    return 'requested';
  end if;

  select count(*) into member_count
  from public.room_members where room_id = target_room_id;
  if member_count >= target_room.max_members then
    raise exception 'This room is full.';
  end if;
  insert into public.room_members (room_id, user_id)
  values (target_room_id, auth.uid())
  on conflict (room_id, user_id) do nothing;
  return 'joined';
end;
$$;

create or replace function public.respond_room_invitation(
  target_invitation_id uuid,
  accept_invitation boolean
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  target_room_id uuid;
begin
  update public.room_invitations
  set status = case when accept_invitation then 'accepted' else 'rejected' end,
      updated_at = now()
  where id = target_invitation_id
    and invitee_id = auth.uid()
    and status = 'pending'
  returning room_id into target_room_id;

  if target_room_id is null then
    raise exception 'Pending invitation not found.';
  end if;
  if accept_invitation then
    perform public.join_room(target_room_id);
  end if;
end;
$$;

create or replace function public.resolve_room_join_request(
  target_request_id uuid,
  target_room_id uuid,
  approve_request boolean
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  requesting_user_id uuid;
  target_room public.rooms%rowtype;
  member_count integer;
begin
  select * into target_room
  from public.rooms
  where id = target_room_id and creator_id = auth.uid()
  for update;
  if not found then
    raise exception 'Only the room creator can resolve requests.';
  end if;

  update public.room_join_requests
  set status = case when approve_request then 'approved' else 'rejected' end,
      updated_at = now()
  where id = target_request_id
    and room_id = target_room_id
    and status = 'pending'
  returning user_id into requesting_user_id;
  if requesting_user_id is null then
    raise exception 'Pending join request not found.';
  end if;

  if approve_request then
    select count(*) into member_count
    from public.room_members where room_id = target_room_id;
    if member_count >= target_room.max_members then
      raise exception 'This room is full.';
    end if;
    insert into public.room_members (room_id, user_id)
    values (target_room_id, requesting_user_id)
    on conflict (room_id, user_id) do nothing;
    insert into public.notifications (user_id, actor_id, kind, entity_id, message)
    values (
      requesting_user_id,
      auth.uid(),
      'room_join_approved',
      target_room_id,
      'Your request to join a travel room was approved.'
    );
  end if;
end;
$$;

create or replace function public.discover_rooms(
  destination_query text default null,
  category_filter text default null,
  min_budget numeric default null,
  max_budget numeric default null,
  earliest_departure date default null,
  latest_departure date default null
)
returns table (
  id uuid,
  creator_id uuid,
  name text,
  description text,
  destination text,
  start_location text,
  departure_date date,
  return_date date,
  budget numeric,
  max_members integer,
  category text,
  cover_url text,
  is_public boolean,
  created_at timestamptz,
  member_count integer,
  can_view boolean,
  is_member boolean,
  has_pending_invitation boolean,
  is_creator boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    r.id,
    r.creator_id,
    r.name,
    r.description,
    r.destination,
    r.start_location,
    r.departure_date,
    r.return_date,
    r.budget,
    r.max_members,
    r.category,
    r.cover_url,
    r.is_public,
    r.created_at,
    (select count(*)::integer from public.room_members m where m.room_id = r.id),
    public.can_view_room(r.id),
    exists (
      select 1 from public.room_members m
      where m.room_id = r.id and m.user_id = (select auth.uid())
    ),
    exists (
      select 1 from public.room_invitations i
      where i.room_id = r.id and i.invitee_id = (select auth.uid()) and i.status = 'pending'
    ),
    r.creator_id = (select auth.uid())
  from public.rooms r
  where (destination_query is null or r.destination ilike '%' || destination_query || '%')
    and (category_filter is null or r.category = category_filter)
    and (min_budget is null or r.budget >= min_budget)
    and (max_budget is null or r.budget <= max_budget)
    and (earliest_departure is null or r.departure_date >= earliest_departure)
    and (latest_departure is null or r.departure_date <= latest_departure)
  order by r.created_at desc
  limit 100;
$$;

create or replace function public.notify_social_activity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  target_user_id uuid;
  notification_kind text;
  notification_message text;
  target_entity_id uuid;
begin
  if tg_table_name = 'post_likes' then
    select author_id into target_user_id from public.posts where id = new.post_id;
    notification_kind := 'like';
    notification_message := 'Someone liked your travel story.';
    target_entity_id := new.post_id;
    if target_user_id = new.user_id then return new; end if;
    insert into public.notifications (user_id, actor_id, kind, entity_id, message)
    values (target_user_id, new.user_id, notification_kind, target_entity_id, notification_message);
  elsif tg_table_name = 'follows' then
    if new.follower_id = new.following_id then return new; end if;
    insert into public.notifications (user_id, actor_id, kind, entity_id, message)
    values (new.following_id, new.follower_id, 'follow', new.follower_id, 'Someone followed your profile.');
  elsif tg_table_name = 'room_invitations' then
    insert into public.notifications (user_id, actor_id, kind, entity_id, message)
    values (new.invitee_id, new.inviter_id, 'room_invitation', new.id, 'You have been invited to a travel room.');
  elsif tg_table_name = 'room_join_requests' then
    select creator_id into target_user_id from public.rooms where id = new.room_id;
    insert into public.notifications (user_id, actor_id, kind, entity_id, message)
    values (target_user_id, new.user_id, 'room_join_request', new.room_id, 'A traveler requested to join your room.');
  elsif tg_table_name = 'direct_messages' then
    update public.conversations
    set updated_at = now()
    where id = new.conversation_id;
    select case when c.user_one = new.sender_id then c.user_two else c.user_one end
    into target_user_id
    from public.conversations c
    where c.id = new.conversation_id;
    insert into public.notifications (user_id, actor_id, kind, entity_id, message)
    values (target_user_id, new.sender_id, 'direct_message', new.conversation_id, 'You received a new travel message.');
  end if;
  return new;
end;
$$;

create or replace function public.notify_comment_activity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  target_user_id uuid;
  notification_kind text;
  notification_message text;
begin
  if new.parent_comment_id is not null then
    select author_id into target_user_id
    from public.comments
    where id = new.parent_comment_id and post_id = new.post_id;
    notification_kind := 'reply';
    notification_message := 'Someone replied to your comment.';
  else
    select author_id into target_user_id from public.posts where id = new.post_id;
    notification_kind := 'comment';
    notification_message := 'Someone commented on your travel story.';
  end if;

  if target_user_id is null or target_user_id = new.author_id then return new; end if;

  insert into public.notifications (user_id, actor_id, kind, entity_id, message)
  values (target_user_id, new.author_id, notification_kind, new.post_id, notification_message);
  return new;
end;
$$;

create or replace function public.notify_friend_activity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' and new.status = 'pending' then
    insert into public.notifications (user_id, actor_id, kind, entity_id, message)
    values (new.recipient_id, new.requester_id, 'friend_request', new.id, 'You received a friend request.');
  elsif tg_op = 'UPDATE' and new.status = 'pending' and old.status <> 'pending' then
    insert into public.notifications (user_id, actor_id, kind, entity_id, message)
    values (new.recipient_id, new.requester_id, 'friend_request', new.id, 'You received a friend request.');
  elsif tg_op = 'UPDATE' and new.status = 'accepted' and old.status <> 'accepted' then
    insert into public.notifications (user_id, actor_id, kind, entity_id, message)
    values (new.requester_id, new.recipient_id, 'friend_accepted', new.id, 'Your friend request was accepted.');
  end if;
  return new;
end;
$$;

drop trigger if exists notify_friend_activity on public.friend_requests;
create trigger notify_friend_activity
  after insert or update of status on public.friend_requests
  for each row execute function public.notify_friend_activity();

drop trigger if exists notify_post_like on public.post_likes;
create trigger notify_post_like after insert on public.post_likes
for each row execute function public.notify_social_activity();
drop trigger if exists notify_post_comment on public.comments;
create trigger notify_post_comment after insert on public.comments
for each row execute function public.notify_comment_activity();
drop trigger if exists notify_new_follow on public.follows;
create trigger notify_new_follow after insert on public.follows
for each row execute function public.notify_social_activity();
drop trigger if exists notify_room_invitation on public.room_invitations;
create trigger notify_room_invitation after insert on public.room_invitations
for each row execute function public.notify_social_activity();
drop trigger if exists notify_room_join_request on public.room_join_requests;
create trigger notify_room_join_request after insert on public.room_join_requests
for each row execute function public.notify_social_activity();
drop trigger if exists notify_room_join_request_again on public.room_join_requests;
create trigger notify_room_join_request_again after update of status on public.room_join_requests
for each row when (new.status = 'pending')
execute function public.notify_social_activity();
drop trigger if exists notify_direct_message on public.direct_messages;
create trigger notify_direct_message after insert on public.direct_messages
for each row execute function public.notify_social_activity();

create or replace function public.notify_room_member_joined()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  room_name text;
begin
  select name into room_name
  from public.rooms
  where id = new.room_id;

  insert into public.notifications (user_id, actor_id, kind, entity_id, message)
  select
    rm.user_id,
    new.user_id,
    'room_member_joined',
    new.room_id,
    'A traveler joined "' || room_name || '".'
  from public.room_members rm
  where rm.room_id = new.room_id
    and rm.user_id <> new.user_id;

  return new;
end;
$$;

drop trigger if exists notify_room_member_joined on public.room_members;
create trigger notify_room_member_joined after insert on public.room_members
for each row execute function public.notify_room_member_joined();

create or replace function public.add_room_creator_as_member()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.room_members (room_id, user_id)
  values (new.id, new.creator_id);
  return new;
end;
$$;

drop trigger if exists add_room_creator_as_member on public.rooms;
create trigger add_room_creator_as_member
  after insert on public.rooms
  for each row execute function public.add_room_creator_as_member();

alter table public.profiles enable row level security;
alter table public.communities enable row level security;
alter table public.community_members enable row level security;
alter table public.posts enable row level security;
alter table public.comments enable row level security;
alter table public.post_likes enable row level security;
alter table public.saved_posts enable row level security;
alter table public.stories enable row level security;
alter table public.rooms enable row level security;
alter table public.room_members enable row level security;
alter table public.room_messages enable row level security;
alter table public.follows enable row level security;
alter table public.room_invitations enable row level security;
alter table public.room_join_requests enable row level security;
alter table public.notifications enable row level security;
alter table public.conversations enable row level security;
alter table public.direct_messages enable row level security;
alter table public.friend_requests enable row level security;

alter table public.notifications drop constraint if exists notifications_kind_check;
-- room_member_joined is emitted when an existing room gains a traveler.
alter table public.notifications add constraint notifications_kind_check
  check (kind in ('like', 'comment', 'reply', 'follow', 'room_invitation', 'room_join_request', 'room_join_approved', 'direct_message', 'friend_request', 'friend_accepted', 'room_member_joined'));

drop policy if exists "Authenticated users can read profiles" on public.profiles;
drop policy if exists "Authenticated users can read visible profiles" on public.profiles;
create policy "Authenticated users can read visible profiles"
  on public.profiles for select to authenticated
  using (
    user_id = (select auth.uid())
    or profile_visibility = 'public'
    or (
      profile_visibility = 'friends'
      and exists (
        select 1
        from public.friend_requests fr
        where fr.status = 'accepted'
          and (
            (fr.requester_id = (select auth.uid()) and fr.recipient_id = profiles.user_id)
            or (fr.recipient_id = (select auth.uid()) and fr.requester_id = profiles.user_id)
          )
      )
    )
  );
drop policy if exists "Users can create their own profile" on public.profiles;
create policy "Users can create their own profile"
  on public.profiles for insert to authenticated
  with check (user_id = (select auth.uid()));
drop policy if exists "Users can update their own profile" on public.profiles;
create policy "Users can update their own profile"
  on public.profiles for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

drop policy if exists "Authenticated users can read communities" on public.communities;
create policy "Authenticated users can read communities"
  on public.communities for select to authenticated using (true);
drop policy if exists "Users can create communities as themselves" on public.communities;
create policy "Users can create communities as themselves"
  on public.communities for insert to authenticated
  with check (creator_id = (select auth.uid()));

drop policy if exists "Users can read their community memberships" on public.community_members;
create policy "Users can read their community memberships"
  on public.community_members for select to authenticated
  using (
    user_id = (select auth.uid())
    or exists (
      select 1
      from public.communities c
      where c.id = community_members.community_id
        and (not c.is_private or public.is_community_member(c.id))
    )
  );
drop policy if exists "Users can join communities as members" on public.community_members;
create policy "Users can join communities as members"
  on public.community_members for insert to authenticated
  with check (user_id = (select auth.uid()) and role = 'member');
drop policy if exists "Users can leave communities" on public.community_members;
create policy "Users can leave communities"
  on public.community_members for delete to authenticated
  using (user_id = (select auth.uid()) and role <> 'owner');

drop policy if exists "Community managers can update communities" on public.communities;
create policy "Community managers can update communities"
  on public.communities for update to authenticated
  using (
    exists (
      select 1 from public.community_members
      where community_id = communities.id
        and user_id = (select auth.uid())
        and role in ('owner', 'admin', 'moderator')
    )
  )
  with check (
    exists (
      select 1 from public.community_members
      where community_id = communities.id
        and user_id = (select auth.uid())
        and role in ('owner', 'admin', 'moderator')
    )
  );

drop policy if exists "Community managers can manage memberships" on public.community_members;
create policy "Community managers can manage memberships"
  on public.community_members for update to authenticated
  using (
    exists (
      select 1 from public.community_members manager
      where manager.community_id = community_members.community_id
        and manager.user_id = (select auth.uid())
        and manager.role in ('owner', 'admin', 'moderator')
    )
  )
  with check (
    exists (
      select 1 from public.community_members manager
      where manager.community_id = community_members.community_id
        and manager.user_id = (select auth.uid())
        and manager.role in ('owner', 'admin', 'moderator')
    )
  );

drop policy if exists "Community managers can remove memberships" on public.community_members;
create policy "Community managers can remove memberships"
  on public.community_members for delete to authenticated
  using (
    exists (
      select 1 from public.community_members manager
      where manager.community_id = community_members.community_id
        and manager.user_id = (select auth.uid())
        and manager.role in ('owner', 'admin', 'moderator')
    )
  );

drop policy if exists "Authenticated users can read posts" on public.posts;
create policy "Authenticated users can read posts"
  on public.posts for select to authenticated
  using (public.can_view_community_post(id));
drop policy if exists "Users can create their own posts" on public.posts;
create policy "Users can create their own posts"
  on public.posts for insert to authenticated
  with check (
    author_id = (select auth.uid())
    and (community_id is null or public.is_community_member(community_id))
  );
drop policy if exists "Users can update their own posts" on public.posts;
create policy "Users can update their own posts"
  on public.posts for update to authenticated
  using (
    author_id = (select auth.uid())
    and (community_id is null or public.is_community_member(community_id))
  )
  with check (
    author_id = (select auth.uid())
    and (community_id is null or public.is_community_member(community_id))
  );
drop policy if exists "Users can delete their own posts" on public.posts;
create policy "Users can delete their own posts"
  on public.posts for delete to authenticated
  using (
    author_id = (select auth.uid())
    or (community_id is not null and public.is_community_moderator(community_id))
  );

drop policy if exists "Authenticated users can read comments" on public.comments;
create policy "Authenticated users can read comments"
  on public.comments for select to authenticated
  using (public.can_view_community_post(post_id));
drop policy if exists "Users can comment as themselves" on public.comments;
create policy "Users can comment as themselves"
  on public.comments for insert to authenticated
  with check (
    author_id = (select auth.uid())
    and public.can_view_community_post(post_id)
  );
drop policy if exists "Users can update their own comments" on public.comments;
create policy "Users can update their own comments"
  on public.comments for update to authenticated
  using (author_id = (select auth.uid()) and public.can_view_community_post(post_id))
  with check (author_id = (select auth.uid()) and public.can_view_community_post(post_id));
drop policy if exists "Users can delete their own comments" on public.comments;
drop policy if exists "Authors, post owners, and moderators can delete comments" on public.comments;
create policy "Authors, post owners, and moderators can delete comments"
  on public.comments for delete to authenticated
  using (
    (author_id = (select auth.uid()) and public.can_view_community_post(post_id))
    or exists (
      select 1
      from public.posts p
      where p.id = comments.post_id
        and p.author_id = (select auth.uid())
    )
    or exists (
      select 1
      from public.posts p
      where p.id = comments.post_id
        and p.community_id is not null
        and public.is_community_moderator(p.community_id)
    )
  );

drop policy if exists "Authenticated users can read post likes" on public.post_likes;
create policy "Authenticated users can read post likes"
  on public.post_likes for select to authenticated
  using (public.can_view_community_post(post_id));
drop policy if exists "Users can like posts as themselves" on public.post_likes;
create policy "Users can like posts as themselves"
  on public.post_likes for insert to authenticated
  with check (user_id = (select auth.uid()) and public.can_view_community_post(post_id));
drop policy if exists "Users can remove their own post likes" on public.post_likes;
create policy "Users can remove their own post likes"
  on public.post_likes for delete to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists "Users can read their saved posts" on public.saved_posts;
create policy "Users can read their saved posts"
  on public.saved_posts for select to authenticated
  using (user_id = (select auth.uid()) and public.can_view_community_post(post_id));
drop policy if exists "Users can save posts as themselves" on public.saved_posts;
create policy "Users can save posts as themselves"
  on public.saved_posts for insert to authenticated
  with check (user_id = (select auth.uid()) and public.can_view_community_post(post_id));
drop policy if exists "Users can unsave their posts" on public.saved_posts;
create policy "Users can unsave their posts"
  on public.saved_posts for delete to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists "Authenticated users can read active stories" on public.stories;
create policy "Authenticated users can read active stories"
  on public.stories for select to authenticated
  using (expires_at > now());
drop policy if exists "Users can create their own stories" on public.stories;
create policy "Users can create their own stories"
  on public.stories for insert to authenticated
  with check (
    author_id = (select auth.uid())
    and expires_at > now()
    and expires_at <= now() + interval '24 hours'
  );
drop policy if exists "Users can delete their own stories" on public.stories;
create policy "Users can delete their own stories"
  on public.stories for delete to authenticated
  using (author_id = (select auth.uid()));

drop policy if exists "Authenticated users can read rooms" on public.rooms;
create policy "Authenticated users can read rooms"
  on public.rooms for select to authenticated
  using (public.can_view_room(id));
drop policy if exists "Users can create rooms as themselves" on public.rooms;
create policy "Users can create rooms as themselves"
  on public.rooms for insert to authenticated
  with check (creator_id = (select auth.uid()));

drop policy if exists "Users can read their room memberships" on public.room_members;
create policy "Users can read their room memberships"
  on public.room_members for select to authenticated
  using (public.can_view_room(room_id));
drop policy if exists "Users can join rooms as themselves" on public.room_members;
drop policy if exists "Room creators can add members" on public.room_members;
create policy "Room creators can add members"
  on public.room_members for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and
    exists (
      select 1 from public.rooms
      where rooms.id = room_members.room_id
        and rooms.creator_id = (select auth.uid())
    )
  );
drop policy if exists "Users can leave rooms" on public.room_members;
create policy "Users can leave rooms"
  on public.room_members for delete to authenticated
  using (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.rooms
      where rooms.id = room_members.room_id
        and rooms.creator_id <> (select auth.uid())
    )
  );
drop policy if exists "Room creators can remove members" on public.room_members;
create policy "Room creators can remove members"
  on public.room_members for delete to authenticated
  using (
    user_id <> (select auth.uid())
    and exists (
      select 1 from public.rooms
      where rooms.id = room_members.room_id
        and rooms.creator_id = (select auth.uid())
    )
  );

drop policy if exists "Room participants can read invitations" on public.room_invitations;
create policy "Room participants can read invitations"
  on public.room_invitations for select to authenticated
  using (
    inviter_id = (select auth.uid())
    or invitee_id = (select auth.uid())
    or exists (
      select 1 from public.rooms
      where rooms.id = room_invitations.room_id
        and rooms.creator_id = (select auth.uid())
    )
  );
drop policy if exists "Members can invite users" on public.room_invitations;
create policy "Members can invite users"
  on public.room_invitations for insert to authenticated
  with check (
    inviter_id = (select auth.uid())
    and exists (
      select 1 from public.room_members
      where room_members.room_id = room_invitations.room_id
        and room_members.user_id = (select auth.uid())
    )
  );
drop policy if exists "Invitees can respond" on public.room_invitations;

drop policy if exists "Users can read own join requests or manage room requests" on public.room_join_requests;
create policy "Users can read own join requests or manage room requests"
  on public.room_join_requests for select to authenticated
  using (
    user_id = (select auth.uid())
    or exists (
      select 1 from public.rooms
      where rooms.id = room_join_requests.room_id
        and rooms.creator_id = (select auth.uid())
    )
  );
drop policy if exists "Users can request to join private rooms" on public.room_join_requests;
create policy "Users can request to join private rooms"
  on public.room_join_requests for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.rooms
      where rooms.id = room_join_requests.room_id
        and not rooms.is_public
    )
  );
drop policy if exists "Room creators can resolve join requests" on public.room_join_requests;

drop policy if exists "Users can read their notifications" on public.notifications;
create policy "Users can read their notifications"
  on public.notifications for select to authenticated
  using (user_id = (select auth.uid()));
drop policy if exists "Users can mark their notifications read" on public.notifications;
create policy "Users can mark their notifications read"
  on public.notifications for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
revoke update on public.notifications from authenticated;
grant update (read_at) on public.notifications to authenticated;

revoke all on function public.discover_rooms(text, text, numeric, numeric, date, date) from public;
grant execute on function public.discover_rooms(text, text, numeric, numeric, date, date) to authenticated;
revoke all on function public.can_view_room(uuid) from public;
grant execute on function public.can_view_room(uuid) to authenticated;
revoke all on function public.request_or_join_room(uuid) from public;
grant execute on function public.request_or_join_room(uuid) to authenticated;
revoke all on function public.respond_room_invitation(uuid, boolean) from public;
grant execute on function public.respond_room_invitation(uuid, boolean) to authenticated;
revoke all on function public.resolve_room_join_request(uuid, uuid, boolean) from public;
grant execute on function public.resolve_room_join_request(uuid, uuid, boolean) to authenticated;

drop policy if exists "Room members can read messages" on public.room_messages;
create policy "Room members can read messages"
  on public.room_messages for select to authenticated
  using (
    exists (
      select 1 from public.room_members
      where room_members.room_id = room_messages.room_id
        and room_members.user_id = (select auth.uid())
    )
  );
drop policy if exists "Room members can send messages as themselves" on public.room_messages;
create policy "Room members can send messages as themselves"
  on public.room_messages for insert to authenticated
  with check (
    author_id = (select auth.uid())
    and exists (
      select 1 from public.room_members
      where room_members.room_id = room_messages.room_id
        and room_members.user_id = (select auth.uid())
    )
  );

drop policy if exists "Conversation participants can read conversations" on public.conversations;
create policy "Conversation participants can read conversations"
  on public.conversations for select to authenticated
  using (user_one = (select auth.uid()) or user_two = (select auth.uid()));
drop policy if exists "Users can create conversations they participate in" on public.conversations;
create policy "Users can create conversations they participate in"
  on public.conversations for insert to authenticated
  with check (
    created_by = (select auth.uid())
    and (user_one = (select auth.uid()) or user_two = (select auth.uid()))
  );
drop policy if exists "Conversation participants can read direct messages" on public.direct_messages;
create policy "Conversation participants can read direct messages"
  on public.direct_messages for select to authenticated
  using (
    exists (
      select 1 from public.conversations c
      where c.id = direct_messages.conversation_id
        and (c.user_one = (select auth.uid()) or c.user_two = (select auth.uid()))
    )
  );
drop policy if exists "Participants can send messages as themselves" on public.direct_messages;
create policy "Participants can send messages as themselves"
  on public.direct_messages for insert to authenticated
  with check (
    sender_id = (select auth.uid())
    and exists (
      select 1 from public.conversations c
      where c.id = direct_messages.conversation_id
        and (c.user_one = (select auth.uid()) or c.user_two = (select auth.uid()))
    )
  );

drop policy if exists "Authenticated users can read follows" on public.follows;
create policy "Authenticated users can read follows"
  on public.follows for select to authenticated using (true);
drop policy if exists "Users can follow as themselves" on public.follows;
create policy "Users can follow as themselves"
  on public.follows for insert to authenticated
  with check (follower_id = (select auth.uid()));
drop policy if exists "Users can unfollow as themselves" on public.follows;
create policy "Users can unfollow as themselves"
  on public.follows for delete to authenticated
  using (follower_id = (select auth.uid()));

drop policy if exists "Users can read accepted friendships and their requests" on public.friend_requests;
create policy "Users can read accepted friendships and their requests"
  on public.friend_requests for select to authenticated
  using (
    status = 'accepted'
    or requester_id = (select auth.uid())
    or recipient_id = (select auth.uid())
  );

create or replace function public.discover_profiles(search_term text default '')
returns table (
  user_id uuid,
  username text,
  display_name text,
  bio text,
  location text,
  avatar_url text,
  cover_url text,
  interests text[],
  created_at timestamptz
)
language sql
stable
security invoker
set search_path = ''
as $$
  select
    p.user_id,
    p.username,
    p.display_name,
    p.bio,
    p.location,
    p.avatar_url,
    p.cover_url,
    p.interests,
    p.created_at
  from public.profiles p
  where p.user_id <> (select auth.uid())
    and p.profile_visibility = 'public'
    and (
      nullif(trim(search_term), '') is null
      or p.username ilike '%' || left(trim(search_term), 80) || '%'
      or p.display_name ilike '%' || left(trim(search_term), 80) || '%'
      or coalesce(p.location, '') ilike '%' || left(trim(search_term), 80) || '%'
    )
  order by p.created_at desc
  limit 50;
$$;

create or replace function public.send_friend_request(target_user_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor_id uuid := auth.uid();
  existing_request public.friend_requests%rowtype;
  request_id uuid;
begin
  if actor_id is null then
    raise exception 'Authentication is required.';
  end if;
  if actor_id = target_user_id then
    raise exception 'You cannot send a friend request to yourself.';
  end if;

  select * into existing_request
  from public.friend_requests fr
  where fr.pair_low = least(actor_id, target_user_id)
    and fr.pair_high = greatest(actor_id, target_user_id)
  for update;

  if found then
    if existing_request.status = 'accepted' then
      raise exception 'You are already friends.';
    elsif existing_request.status = 'pending' then
      if existing_request.requester_id = actor_id then
        raise exception 'A friend request is already pending.';
      end if;
      raise exception 'This user already sent you a friend request.';
    end if;

    update public.friend_requests
    set requester_id = actor_id,
        recipient_id = target_user_id,
        status = 'pending',
        created_at = now(),
        updated_at = now()
    where id = existing_request.id
    returning id into request_id;
    return request_id;
  end if;

  insert into public.friend_requests (requester_id, recipient_id)
  values (actor_id, target_user_id)
  returning id into request_id;
  return request_id;
end;
$$;

create or replace function public.respond_to_friend_request(
  target_request_id uuid,
  accept_request boolean
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'Authentication is required.';
  end if;

  update public.friend_requests
  set status = case when accept_request then 'accepted' else 'rejected' end,
      updated_at = now()
  where id = target_request_id
    and recipient_id = auth.uid()
    and status = 'pending';
  if not found then
    raise exception 'Pending friend request not found.';
  end if;
end;
$$;

create or replace function public.cancel_friend_request(target_request_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'Authentication is required.';
  end if;

  update public.friend_requests
  set status = 'cancelled',
      updated_at = now()
  where id = target_request_id
    and requester_id = auth.uid()
    and status = 'pending';
  if not found then
    raise exception 'Pending friend request not found.';
  end if;
end;
$$;

create or replace function public.remove_friend(target_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'Authentication is required.';
  end if;
  if auth.uid() = target_user_id then
    raise exception 'You cannot remove yourself as a friend.';
  end if;

  update public.friend_requests
  set status = 'cancelled',
      updated_at = now()
  where pair_low = least(auth.uid(), target_user_id)
    and pair_high = greatest(auth.uid(), target_user_id)
    and status = 'accepted';
  if not found then
    raise exception 'Friendship not found.';
  end if;
end;
$$;

revoke all on public.friend_requests from anon, authenticated;
grant select on public.friend_requests to authenticated;
grant select, insert, update, delete on public.community_members to authenticated;
grant select, insert, update on public.communities to authenticated;
grant select, insert, update, delete on public.posts to authenticated;
grant select, insert on public.rooms to authenticated;
grant select, insert, delete on public.room_members to authenticated;
grant select, insert on public.room_invitations to authenticated;
grant select, insert on public.room_messages to authenticated;
grant select on public.room_join_requests to authenticated;
revoke all on function public.discover_profiles(text) from public;
grant execute on function public.discover_profiles(text) to authenticated;
revoke all on function public.create_room(text, text, text, text, date, date, numeric, integer, text, text, boolean) from public;
grant execute on function public.create_room(text, text, text, text, date, date, numeric, integer, text, text, boolean) to authenticated;
revoke all on function public.send_friend_request(uuid) from public;
grant execute on function public.send_friend_request(uuid) to authenticated;
revoke all on function public.respond_to_friend_request(uuid, boolean) from public;
grant execute on function public.respond_to_friend_request(uuid, boolean) to authenticated;
revoke all on function public.cancel_friend_request(uuid) from public;
grant execute on function public.cancel_friend_request(uuid) to authenticated;
revoke all on function public.remove_friend(uuid) from public;
grant execute on function public.remove_friend(uuid) to authenticated;
revoke all on function public.add_community_creator_as_owner() from public;
revoke all on function public.add_room_creator_as_member() from public;
revoke all on function public.is_community_member(uuid) from public;
revoke all on function public.is_community_moderator(uuid) from public;
revoke all on function public.can_view_community_post(uuid) from public;
revoke all on function public.community_member_count(uuid) from public;
grant execute on function public.is_community_member(uuid) to authenticated;
grant execute on function public.is_community_moderator(uuid) to authenticated;
grant execute on function public.can_view_community_post(uuid) to authenticated;
grant execute on function public.community_member_count(uuid) to authenticated;
