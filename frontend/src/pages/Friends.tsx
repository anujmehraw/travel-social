import { useCallback, useEffect, useState } from "react";
import UserCard from "../components/UserCard";
import type { FriendsResponse, FriendshipState } from "../data";
import { apiRequest } from "../lib/api";

const emptyFriends: FriendsResponse = {
  friends: [],
  incoming: [],
  outgoing: [],
};

export default function Friends() {
  const [data, setData] = useState<FriendsResponse>(emptyFriends);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadFriends = useCallback(async () => {
    try {
      setData(await apiRequest<FriendsResponse>("/api/friends"));
      setError("");
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not load your friends.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    apiRequest<FriendsResponse>("/api/friends")
      .then((result) => {
        if (active) {
          setData(result);
          setError("");
        }
      })
      .catch((failure: unknown) => {
        if (active) {
          setError(failure instanceof Error ? failure.message : "Could not load your friends.");
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  function list(
    title: string,
    entries: FriendsResponse["friends"],
    relationship: FriendshipState["status"]
  ) {
    return (
      <section className="mt-8" aria-label={title}>
        <h2 className="text-lg font-semibold text-stone-900">{title}</h2>
        {entries.length ? (
          <div className="mt-2">
            {entries.map((entry) => (
              <UserCard
                key={entry.request_id}
                user={entry.profile}
                relationship={{ status: relationship, request_id: relationship === "incoming_pending" || relationship === "outgoing_pending" ? entry.request_id : null }}
                onChanged={loadFriends}
              />
            ))}
          </div>
        ) : (
          <p className="mt-2 border-b border-stone-200 py-4 text-sm text-stone-500">
          {relationship === "friends" ? "No friends yet." : "No requests."}
          </p>
        )}
      </section>
    );
  }

  return (
    <main className="mx-auto max-w-3xl px-4 py-8 sm:px-6">
      <header>
        <h1 className="text-3xl font-semibold text-stone-900">Friends</h1>
      </header>

      {error && (
        <p role="alert" className="mt-5 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
          {error}
        </p>
      )}
      {loading ? (
        <p className="mt-8 py-8 text-center text-sm text-stone-500">Loading friends...</p>
      ) : (
        <>
          {list("Friend requests", data.incoming, "incoming_pending")}
          {list("Sent requests", data.outgoing, "outgoing_pending")}
          {list("Your friends", data.friends, "friends")}
        </>
      )}
    </main>
  );
}
