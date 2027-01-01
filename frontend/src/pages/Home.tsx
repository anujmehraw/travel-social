import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ArrowRight, Plus, Search } from "lucide-react";
import { useAuth } from "../auth";
import type { Post } from "../data";
import PostCard from "../components/PostCard";
import ImageUploadField from "../components/ImageUploadField";
import { apiRequest } from "../lib/api";
import { uploadImage } from "../lib/uploads";

const feedPageSize = 20;

export default function Home() {
  const [searchParams] = useSearchParams();
  const { user } = useAuth();
  const [query, setQuery] = useState("");
  const [showComposer, setShowComposer] = useState(false);
  const [posts, setPosts] = useState<Post[]>([]);
  const [content, setContent] = useState("");
  const [location, setLocation] = useState("");
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMorePosts, setHasMorePosts] = useState(false);
  const [nextCursor, setNextCursor] = useState<Pick<Post, "created_at" | "id"> | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const postSubmitting = useRef(false);
  const loadingMoreRef = useRef(false);

  const loadPosts = useCallback(async () => {
    try {
      const loaded = await apiRequest<Post[]>(`/api/posts?limit=${feedPageSize}`);
      setPosts(loaded);
      const lastPost = loaded.at(-1);
      setNextCursor(lastPost ? { created_at: lastPost.created_at, id: lastPost.id } : null);
      setHasMorePosts(loaded.length === feedPageSize);
      setError("");
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not load travel stories.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    apiRequest<Post[]>(`/api/posts?limit=${feedPageSize}`)
      .then((loaded) => {
        if (active) {
          setPosts(loaded);
          const lastPost = loaded.at(-1);
          setNextCursor(lastPost ? { created_at: lastPost.created_at, id: lastPost.id } : null);
          setHasMorePosts(loaded.length === feedPageSize);
          setError("");
        }
      })
      .catch((failure: unknown) => {
        if (active) setError(failure instanceof Error ? failure.message : "Could not load travel stories.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const targetPost = searchParams.get("post");
    if (targetPost && posts.length > 0) {
      document.getElementById(`post-${targetPost}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }, [posts, searchParams]);

  async function loadMorePosts() {
    if (loadingMoreRef.current || !hasMorePosts || !nextCursor) return;
    loadingMoreRef.current = true;
    setLoadingMore(true);
    try {
      const params = new URLSearchParams({
        limit: String(feedPageSize),
        before_created_at: nextCursor.created_at,
        before_id: nextCursor.id,
      });
      const loaded = await apiRequest<Post[]>(`/api/posts?${params}`);
      setPosts((current) => {
        const existingIds = new Set(current.map((post) => post.id));
        return [...current, ...loaded.filter((post) => !existingIds.has(post.id))];
      });
      const lastPost = loaded.at(-1);
      if (lastPost) setNextCursor({ created_at: lastPost.created_at, id: lastPost.id });
      setHasMorePosts(loaded.length === feedPageSize);
      setError("");
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not load more travel stories.");
    } finally {
      loadingMoreRef.current = false;
      setLoadingMore(false);
    }
  }

  const filteredPosts = useMemo(
    () =>
      posts.filter((post) =>
        `${post.content} ${post.location ?? ""} ${post.display_name ?? ""} ${post.username ?? ""}`
          .toLowerCase()
          .includes(query.toLowerCase())
      ),
    [posts, query]
  );

  async function createPost(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmedContent = content.trim();
    if (!trimmedContent || saving || postSubmitting.current) return;
    postSubmitting.current = true;
    setSaving(true);
    setError("");
    try {
      await apiRequest<void>("/api/posts", {
        method: "POST",
        body: JSON.stringify({
          content: trimmedContent,
          location: location.trim() || null,
          image_url: imageFile
            ? await uploadImage(imageFile, "posts")
            : null,
        }),
      });
      setContent("");
      setLocation("");
      setImageFile(null);
      setShowComposer(false);
      await loadPosts();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not publish your story.");
    } finally {
      postSubmitting.current = false;
      setSaving(false);
    }
  }

  return (
    <main className="mx-auto grid max-w-7xl gap-6 px-4 py-6 sm:px-6 xl:grid-cols-[minmax(0,1fr)_300px]">
      <section className="min-w-0">
        <div className="flex flex-col gap-4 rounded-2xl border border-stone-200 bg-white p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-stone-900">Feed</h1>
          </div>
          <button
            type="button"
            onClick={() => setShowComposer((visible) => !visible)}
            className="flex items-center justify-center gap-2 rounded-xl bg-orange-800 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-orange-900"
          >
            <Plus size={18} /> Create post
          </button>
        </div>

        {showComposer && (
          <form onSubmit={createPost} className="mt-4 space-y-3 rounded-2xl border border-stone-200 bg-white p-5">
            <div className="flex items-center gap-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-full bg-orange-100 font-semibold text-orange-900">
                {typeof user?.user_metadata?.full_name === "string"
                  ? user.user_metadata.full_name.charAt(0).toUpperCase()
                  : "T"}
              </span>
              <div>
                <h3 className="font-semibold text-stone-900">Create post</h3>
              </div>
            </div>
            <textarea
              value={content}
              onChange={(event) => setContent(event.target.value)}
              placeholder="Write a post..."
              maxLength={2000}
              required
              rows={4}
              className="w-full resize-y rounded-xl border border-stone-200 px-4 py-3 text-sm leading-6 outline-none focus:border-orange-600"
            />
            <div className="grid gap-3">
              <label className="text-xs font-medium text-stone-600">
                Place (optional)
                <input
                  value={location}
                  onChange={(event) => setLocation(event.target.value)}
                  maxLength={120}
                  placeholder="City, country"
                  className="mt-1.5 w-full rounded-xl border border-stone-200 px-3 py-2.5 text-sm font-normal outline-none focus:border-orange-600"
                />
              </label>
            </div>
            <ImageUploadField label="Photo (optional)" onImageReady={setImageFile} />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowComposer(false)} className="rounded-lg px-4 py-2.5 text-sm text-stone-600 hover:bg-stone-100">
                Cancel
              </button>
              <button disabled={saving} className="rounded-lg bg-orange-800 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-orange-900 disabled:opacity-60">
                {saving ? "Publishing..." : "Publish post"}
              </button>
            </div>
          </form>
        )}

        <form
          onSubmit={(event) => event.preventDefault()}
          className="mt-4 flex items-center gap-3 rounded-xl border border-stone-200 bg-white px-4 py-3"
        >
          <Search size={19} className="shrink-0 text-stone-400" />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search posts, people, or places..."
            aria-label="Search posts"
            className="w-full bg-transparent text-sm outline-none placeholder:text-stone-400"
          />
        </form>

        {error && (
          <div role="alert" className="mt-4 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
            {error}
            <button onClick={() => void loadPosts()} className="ml-3 font-semibold underline">Try again</button>
          </div>
        )}

        <div className="mt-4 space-y-3">
          {loading ? (
            <div className="animate-pulse rounded-2xl border border-stone-200 bg-white p-5" aria-label="Loading travel stories">
              <div className="h-4 w-36 rounded bg-stone-200" />
              <div className="mt-4 h-4 w-full rounded bg-stone-100" />
              <div className="mt-2 h-4 w-2/3 rounded bg-stone-100" />
              <div className="mt-4 h-44 rounded-xl bg-stone-100" />
            </div>
          ) : filteredPosts.length ? (
            filteredPosts.map((post) => <PostCard key={post.id} post={post} onChanged={() => void loadPosts()} />)
          ) : (
            <div className="rounded-2xl border border-stone-200 bg-white p-8 text-center">
              <p className="font-medium text-stone-800">{query ? "No posts match your search." : "No posts yet."}</p>
              {!query && (
                <button onClick={() => setShowComposer(true)} className="mt-3 text-sm font-semibold text-orange-800 hover:text-orange-900">
                  Create the first post
                </button>
              )}
            </div>
          )}
        </div>
        {!loading && hasMorePosts && (
          <button
            type="button"
            onClick={() => void loadMorePosts()}
            disabled={loadingMore}
            className="mt-5 min-h-11 w-full rounded-xl border border-stone-300 bg-white px-4 text-sm font-semibold text-stone-700 transition hover:border-[#75477d] hover:text-[#512c58] disabled:opacity-60"
          >
            {loadingMore ? "Loading stories..." : "Load more stories"}
          </button>
        )}
      </section>

      <aside className="hidden space-y-5 xl:block">
        <div className="rounded-2xl border border-stone-200 bg-white p-5">
          <h2 className="font-semibold text-stone-900">Explore</h2>
          <div className="mt-4 space-y-3">
            <Link to="/discover" className="flex items-center justify-between text-sm text-stone-700 hover:text-orange-800">
              Destinations <ArrowRight size={16} />
            </Link>
            <Link to="/rooms" className="flex items-center justify-between text-sm text-stone-700 hover:text-orange-800">
              Rooms <ArrowRight size={16} />
            </Link>
            <Link to="/communities" className="flex items-center justify-between text-sm text-stone-700 hover:text-orange-800">
              Communities <ArrowRight size={16} />
            </Link>
          </div>
        </div>
      </aside>
    </main>
  );
}
