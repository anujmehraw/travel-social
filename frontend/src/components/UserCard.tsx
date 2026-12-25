import { Link } from "react-router-dom";
import type { FriendshipState, UserSummary } from "../data";
import FriendActions from "./FriendActions";

type Props = {
  user: UserSummary;
  relationship: FriendshipState;
  onChanged: () => void | Promise<void>;
};

function initials(name: string) {
  return name
    .split(/\s+/)
    .map((part) => part[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
}

export default function UserCard({ user, relationship, onChanged }: Props) {
  return (
    <article className="flex flex-col gap-4 border-b border-stone-200 py-4 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex min-w-0 items-start gap-3">
        <Link
          to={`/profile/${user.user_id}`}
          aria-label={`View ${user.display_name}'s profile`}
          className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-full bg-orange-100 text-sm font-semibold text-orange-900"
        >
          {user.avatar_url
            ? <img src={user.avatar_url} alt="" className="h-full w-full object-cover" />
            : initials(user.display_name)}
        </Link>
        <div className="min-w-0">
          <Link
            to={`/profile/${user.user_id}`}
            className="font-semibold text-stone-900 hover:text-orange-800"
          >
            {user.display_name}
          </Link>
          <p className="text-sm text-stone-500">@{user.username}{user.location ? ` · ${user.location}` : ""}</p>
          {user.bio && <p className="mt-1 line-clamp-2 text-sm text-stone-600">{user.bio}</p>}
        </div>
      </div>
      <div className="sm:shrink-0">
        <FriendActions
          userId={user.user_id}
          relationship={relationship}
          onChanged={onChanged}
        />
      </div>
    </article>
  );
}
