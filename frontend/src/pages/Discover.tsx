import { useEffect, useState } from "react";
import { Search } from "lucide-react";
import UserCard from "../components/UserCard";
import type { DiscoveredUser } from "../data";
import { apiRequest } from "../lib/api";

export default function Discover() {
  const [query, setQuery] = useState("");
  const [users, setUsers] = useState<DiscoveredUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    const timer = window.setTimeout(() => {
      setLoading(true);
      apiRequest<DiscoveredUser[]>(`/api/users?search=${encodeURIComponent(query.trim())}`)
        .then((results) => {
          if (active) {
            setUsers(results);
            setError("");
          }
        })
        .catch((failure: unknown) => {
          if (active) {
            setError(failure instanceof Error ? failure.message : "Could not discover users.");
          }
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    }, 200);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [query]);

  async function reload() {
    const results = await apiRequest<DiscoveredUser[]>(
      `/api/users?search=${encodeURIComponent(query.trim())}`
    );
    setUsers(results);
    setError("");
  }

  return (
    <main className="mx-auto max-w-4xl px-4 py-8 sm:px-6">
      <header>
        <h1 className="text-3xl font-semibold tracking-tight text-stone-900">
          Discover
        </h1>
      </header>

      <label className="mt-6 flex items-center gap-3 rounded-xl border border-stone-200 bg-white px-4 py-3">
        <Search size={19} className="shrink-0 text-stone-400" />
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search by name, username, or location"
          aria-label="Search travelers"
          maxLength={80}
          className="w-full bg-transparent text-sm outline-none"
        />
      </label>

      {error && (
        <div role="alert" className="mt-5 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
          {error}
          <button onClick={() => void reload()} className="ml-3 font-semibold underline">
            Try again
          </button>
        </div>
      )}

      <section className="mt-7" aria-label="Registered travelers">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold text-stone-900">
            {query.trim() ? "Search results" : "People"}
          </h2>
          {!loading && <span className="text-sm text-stone-500">{users.length}</span>}
        </div>
        {loading ? (
          <p className="py-8 text-center text-sm text-stone-500">Loading...</p>
        ) : users.length ? (
          <div className="mt-2">
            {users.map((user) => (
              <UserCard
                key={user.user_id}
                user={user}
                relationship={user.relationship}
                onChanged={reload}
              />
            ))}
          </div>
        ) : (
          <p className="mt-2 border-y border-stone-200 py-8 text-center text-sm text-stone-500">
            {query.trim()
              ? "No matching travelers."
              : "No travelers yet."}
          </p>
        )}
      </section>
    </main>
  );
}
