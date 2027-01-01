alter table public.profiles
  add column if not exists favorite_destinations text[] not null default '{}',
  add column if not exists languages_spoken text[] not null default '{}',
  add column if not exists travel_experience text,
  add column if not exists travel_style text,
  add column if not exists social_links jsonb not null default '{}'::jsonb,
  add column if not exists website_url text,
  add column if not exists profile_visibility text not null default 'public';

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

create index if not exists posts_feed_created_id_idx
  on public.posts (created_at desc, id desc);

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
