begin;

alter table public.comments
  add column if not exists parent_comment_id uuid references public.comments (id) on delete cascade;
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

grant select on public.comment_feed to authenticated;

alter table public.notifications drop constraint if exists notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check
  check (kind in (
    'like',
    'comment',
    'reply',
    'follow',
    'room_invitation',
    'room_join_request',
    'room_join_approved',
    'direct_message',
    'friend_request',
    'friend_accepted',
    'room_member_joined'
  ));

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

drop trigger if exists notify_post_comment on public.comments;
create trigger notify_post_comment after insert on public.comments
for each row execute function public.notify_comment_activity();

commit;
