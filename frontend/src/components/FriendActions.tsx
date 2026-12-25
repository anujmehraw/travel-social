import { useState } from "react";
import type { FriendshipState } from "../data";
import { apiRequest } from "../lib/api";

type Props = {
  userId: string;
  relationship: FriendshipState;
  onChanged: () => void | Promise<void>;
};

export default function FriendActions({ userId, relationship, onChanged }: Props) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function run(action: "send" | "cancel" | "accept" | "reject" | "remove") {
    if (busy) return;
    if (action === "remove" && !window.confirm("Remove this person from your friends?")) {
      return;
    }

    setBusy(true);
    setError("");
    try {
      if (action === "send") {
        await apiRequest("/api/friend-requests", {
          method: "POST",
          body: JSON.stringify({ recipient_id: userId }),
        });
      } else if (action === "remove") {
        await apiRequest(`/api/friends/${userId}`, { method: "DELETE" });
      } else if (relationship.request_id) {
        if (action === "cancel") {
          await apiRequest(`/api/friend-requests/${relationship.request_id}`, {
            method: "DELETE",
          });
        } else {
          await apiRequest(`/api/friend-requests/${relationship.request_id}/respond`, {
            method: "POST",
            body: JSON.stringify({ accept: action === "accept" }),
          });
        }
      }
      await onChanged();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not update this friendship.");
    } finally {
      setBusy(false);
    }
  }

  if (relationship.status === "self") return null;

  return (
    <div>
      {relationship.status === "incoming_pending" ? (
        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => void run("accept")}
            disabled={busy}
            className="rounded-lg bg-orange-800 px-3 py-2 text-sm font-semibold text-white hover:bg-orange-900 disabled:opacity-60"
          >
            Accept
          </button>
          <button
            onClick={() => void run("reject")}
            disabled={busy}
            className="rounded-lg border border-stone-300 px-3 py-2 text-sm font-medium text-stone-700 hover:bg-stone-50 disabled:opacity-60"
          >
            Decline
          </button>
        </div>
      ) : relationship.status === "outgoing_pending" ? (
        <button
          onClick={() => void run("cancel")}
          disabled={busy}
          className="rounded-lg border border-stone-300 px-3 py-2 text-sm font-medium text-stone-700 hover:bg-stone-50 disabled:opacity-60"
        >
          Cancel request
        </button>
      ) : relationship.status === "friends" ? (
        <button
          onClick={() => void run("remove")}
          disabled={busy}
          className="rounded-lg border border-stone-300 px-3 py-2 text-sm font-medium text-stone-700 hover:bg-stone-50 disabled:opacity-60"
        >
          Remove friend
        </button>
      ) : (
        <button
          onClick={() => void run("send")}
          disabled={busy}
          className="rounded-lg bg-orange-800 px-3 py-2 text-sm font-semibold text-white hover:bg-orange-900 disabled:opacity-60"
        >
          Add friend
        </button>
      )}
      {error && <p role="alert" className="mt-2 max-w-xs text-xs text-rose-700">{error}</p>}
    </div>
  );
}
