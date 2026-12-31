begin;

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

commit;
