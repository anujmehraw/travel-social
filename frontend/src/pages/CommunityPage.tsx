import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, ImagePlus, LockKeyhole, MapPin, Plus, Users } from "lucide-react";
import type { Community, CommunityRecord, Post } from "../data";
import { communities as featuredCommunities, toCommunity } from "../data";
import PostCard from "../components/PostCard";
import { apiRequest } from "../lib/api";
import { uploadImage, uploadPrivateCommunityImage } from "../lib/uploads";

const uuidPattern = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i;

export default function CommunityPage() {
  const { slug } = useParams<{ slug: string }>();
  const navigate = useNavigate();
  const featuredCommunity = featuredCommunities.find(
    (item) => item.slug.toLowerCase() === slug?.toLowerCase()
  );
  const [result, setResult] = useState<{
    slug: string | undefined;
    community: Community | null;
    loading: boolean;
    error: string;
  }>({ slug: undefined, community: null, loading: true, error: "" });
  const [communities, setCommunities] = useState<Community[]>([]);
  const [posts, setPosts] = useState<Post[]>([]);
  const [postsLoading, setPostsLoading] = useState(true);
  const [feedError, setFeedError] = useState("");
  const [membershipError, setMembershipError] = useState("");
  const [postError, setPostError] = useState("");
  const [membershipBusy, setMembershipBusy] = useState(false);
  const [showComposer, setShowComposer] = useState(false);
  const [savingPost, setSavingPost] = useState(false);
  const [content, setContent] = useState("");
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [selectedCommunityId, setSelectedCommunityId] = useState("");

  const isCurrentSlug = result.slug === slug;
  const community = isCurrentSlug ? result.community : featuredCommunity ?? null;
  const loading = !isCurrentSlug || result.loading;
  const error = isCurrentSlug ? result.error : "";
  const communityId = typeof community?.id === "string" && uuidPattern.test(community.id)
    ? community.id
    : null;
  const canModerate = ["owner", "admin", "moderator"].includes(community?.membership_role ?? "");
  const isOwner = community?.membership_role === "owner";
  const joinedCommunities = communities.filter((item) => item.is_member);
  if (community?.is_member && !joinedCommunities.some((item) => String(item.id) === communityId)) {
    joinedCommunities.unshift(community);
  }

  async function loadPosts() {
    if (!communityId) return;
    try {
      setPosts(await apiRequest<Post[]>(`/api/communities/${communityId}/posts`));
      setFeedError("");
    } catch (failure) {
      setFeedError(failure instanceof Error ? failure.message : "Could not load community posts.");
    } finally {
      setPostsLoading(false);
    }
  }

  useEffect(() => {
    let active = true;
    if (!slug) {
      return () => {
        active = false;
      };
    }

    apiRequest<CommunityRecord>(`/api/communities/${encodeURIComponent(slug.toLowerCase())}`)
      .then((record) => {
        if (active) {
          setResult({ slug, community: toCommunity(record), loading: false, error: "" });
        }
      })
      .catch((failure: unknown) => {
        if (!active) return;
        const message = failure instanceof Error ? failure.message : "Could not load this community.";
        const isMissingFeatured = featuredCommunity && message.toLowerCase().includes("community not found");
        setResult({
          slug,
          community: featuredCommunity ?? null,
          loading: false,
          error: isMissingFeatured ? "" : message,
        });
      });

    return () => {
      active = false;
    };
  }, [featuredCommunity, slug]);

  useEffect(() => {
    let active = true;
    apiRequest<CommunityRecord[]>("/api/communities")
      .then((records) => {
        if (active) setCommunities(records.map(toCommunity));
      })
      .catch((failure: unknown) => {
        if (active) {
          setMembershipError(failure instanceof Error ? failure.message : "Could not load memberships.");
        }
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!communityId) return;
    let active = true;
    apiRequest<Post[]>(`/api/communities/${communityId}/posts`)
      .then((loaded) => {
        if (active) {
          setPosts(loaded);
          setFeedError("");
        }
      })
      .catch((failure: unknown) => {
        if (active) {
          setFeedError(failure instanceof Error ? failure.message : "Could not load community posts.");
        }
      })
      .finally(() => {
        if (active) setPostsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [communityId]);

  async function refreshMembership() {
    const [record, records] = await Promise.all([
      apiRequest<CommunityRecord>(`/api/communities/${encodeURIComponent(slug!.toLowerCase())}`),
      apiRequest<CommunityRecord[]>("/api/communities"),
    ]);
    setResult({ slug, community: toCommunity(record), loading: false, error: "" });
    setCommunities(records.map(toCommunity));
  }

  async function toggleMembership() {
    if (!communityId) return;
    setMembershipBusy(true);
    setMembershipError("");
    try {
      await apiRequest<void>(`/api/communities/${communityId}/membership`, {
        method: community?.is_member ? "DELETE" : "POST",
      });
      if (community?.is_member) setShowComposer(false);
      await refreshMembership();
      await loadPosts();
    } catch (failure) {
      setMembershipError(failure instanceof Error ? failure.message : "Could not update membership.");
    } finally {
      setMembershipBusy(false);
    }
  }

  async function publishPost(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (savingPost || !content.trim() || !selectedCommunityId) return;
    setSavingPost(true);
    setPostError("");
    try {
      const target = joinedCommunities.find((item) => String(item.id) === selectedCommunityId);
      if (!target) {
        throw new Error("Join the selected community before publishing.");
      }
      const imageUrl = imageFile
        ? target.is_private
          ? await uploadPrivateCommunityImage(imageFile, selectedCommunityId)
          : await uploadImage(imageFile, "posts")
        : null;
      await apiRequest<void>("/api/posts", {
        method: "POST",
        body: JSON.stringify({
          content: content.trim(),
          community_id: selectedCommunityId,
          image_url: imageUrl,
        }),
      });
      setContent("");
      setImageFile(null);
      setShowComposer(false);
      if (target && selectedCommunityId !== communityId) {
        navigate(`/communities/${target.slug}`);
      } else {
        await loadPosts();
      }
    } catch (failure) {
      setPostError(failure instanceof Error ? failure.message : "Could not publish your post.");
    } finally {
      setSavingPost(false);
    }
  }

  if (!community && error.toLowerCase().includes("community not found")) {
    return (
      <main className="mx-auto max-w-4xl px-6 py-20 text-center">
        <h1 className="text-2xl font-semibold">Community not found</h1>
        <Link to="/communities" className="mt-4 inline-block text-orange-800">
          Browse communities
        </Link>
      </main>
    );
  }

  if (!community && loading) {
    return (
      <main className="mx-auto max-w-4xl px-6 py-20 text-center">
        <p className="text-stone-500">Loading community...</p>
      </main>
    );
  }

  if (!community) {
    return (
      <main className="mx-auto max-w-4xl px-6 py-20 text-center">
        <h1 className="text-2xl font-semibold">Could not load community</h1>
        <p role="alert" className="mt-3 text-sm text-red-700">{error}</p>
        <Link to="/communities" className="mt-4 inline-block text-orange-800">
          Browse communities
        </Link>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
      <Link
        to="/communities"
        className="mb-5 inline-flex items-center gap-2 text-sm text-stone-600 hover:text-orange-800"
      >
        <ArrowLeft size={16} />
        All communities
      </Link>

      <div className="overflow-hidden rounded-2xl border border-stone-200 bg-white">
        {community.image ? (
          <img
            src={community.image}
            alt={community.name}
            className="h-56 w-full object-cover sm:h-72"
          />
        ) : (
          <div className="flex h-56 items-center justify-center bg-orange-50 text-orange-800 sm:h-72">
            <MapPin size={42} />
          </div>
        )}

        <div className="p-6">
          <h1 className="text-3xl font-bold text-stone-900">c/{community.slug}</h1>
          <p className="mt-2 text-lg text-stone-700">{community.name}</p>
          {community.description && <p className="mt-4 text-stone-600">{community.description}</p>}
          <div className="mt-5 flex flex-wrap items-center gap-5 text-sm text-stone-500">
            <span className="flex items-center gap-2">
              <MapPin size={17} />
              {community.city}
            </span>
            <span className="flex items-center gap-2">
              <Users size={17} />
              {community.member_count ?? 0} members
            </span>
            {community.is_private && (
              <span className="flex items-center gap-2">
                <LockKeyhole size={16} />
                Private
              </span>
            )}
          </div>
          {error && (
            <p role="status" className="mt-4 text-sm text-amber-800">
              Showing available community details. Could not refresh from the server: {error}
            </p>
          )}
          <div className="mt-6 flex flex-wrap gap-3">
            {communityId && (
              <button
                type="button"
                onClick={() => void toggleMembership()}
                disabled={membershipBusy || isOwner}
                className="rounded-xl border border-stone-300 px-5 py-3 text-sm font-semibold text-stone-700 transition hover:bg-stone-50 disabled:opacity-60"
              >
                {membershipBusy ? "Updating..." : isOwner ? "Community owner" : community.is_member ? "Leave community" : "Join community"}
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setSelectedCommunityId(communityId ?? "");
                setPostError("");
                setShowComposer((visible) => !visible);
              }}
              disabled={!community.is_member || joinedCommunities.length === 0}
              className="inline-flex items-center gap-2 rounded-xl bg-orange-800 px-5 py-3 text-sm font-semibold text-white transition hover:bg-orange-900 disabled:cursor-not-allowed disabled:opacity-60"
            >
              <Plus size={17} /> Create Post
            </button>
            <Link
              to={`/rooms?destination=${encodeURIComponent(community.city.split(",")[0])}`}
              className="rounded-xl border border-stone-200 px-5 py-3 text-sm font-semibold text-stone-700 hover:bg-stone-50"
            >
              Find trips in this area
            </Link>
          </div>
          {!community.is_member && communityId && (
            <p className="mt-2 text-xs text-stone-500">Join to create a post in this community.</p>
          )}
          {membershipError && (
            <p role="alert" className="mt-3 text-sm text-red-700">{membershipError}</p>
          )}
        </div>
      </div>

      {showComposer && (
        <form onSubmit={publishPost} className="mt-5 space-y-4 rounded-2xl border border-stone-200 bg-white p-5 sm:p-6">
          <h2 className="font-semibold text-stone-900">Create post</h2>
          {joinedCommunities.length > 1 && (
            <label className="block text-sm font-medium text-stone-700">
              Community
              <select
                value={selectedCommunityId}
                onChange={(event) => setSelectedCommunityId(event.target.value)}
                className="mt-2 w-full rounded-xl border border-stone-200 bg-white px-3 py-2.5 font-normal outline-none focus:border-orange-700"
              >
                {joinedCommunities.map((item) => (
                  <option key={item.id} value={item.id}>c/{item.slug}</option>
                ))}
              </select>
            </label>
          )}
          <textarea
            value={content}
            onChange={(event) => setContent(event.target.value)}
            placeholder="Write a post..."
            maxLength={2000}
            required
            rows={4}
            className="w-full resize-y rounded-xl border border-stone-200 px-4 py-3 text-sm leading-6 outline-none focus:border-orange-600"
          />
          <label className="block text-sm font-medium text-stone-600">
            <span className="mb-2 flex items-center gap-2"><ImagePlus size={17} /> Photo (optional)</span>
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp,image/gif"
              onChange={(event) => setImageFile(event.target.files?.[0] ?? null)}
              className="block w-full text-sm font-normal text-stone-600 file:mr-3 file:rounded-lg file:border-0 file:bg-orange-50 file:px-3 file:py-2 file:text-sm file:font-medium file:text-orange-900 hover:file:bg-orange-100"
            />
          </label>
          {postError && <p role="alert" className="text-sm text-red-700">{postError}</p>}
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowComposer(false)}
              className="rounded-lg px-4 py-2.5 text-sm text-stone-600 hover:bg-stone-100"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={savingPost || !content.trim() || !selectedCommunityId}
              className="rounded-lg bg-orange-800 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-orange-900 disabled:opacity-60"
            >
              {savingPost ? "Publishing..." : "Publish"}
            </button>
          </div>
        </form>
      )}

      <section className="mt-8" aria-label="Community posts">
        <h2 className="text-xl font-semibold text-stone-900">Community posts</h2>
        {feedError && (
          <p role="alert" className="mt-4 rounded-xl bg-rose-50 p-4 text-sm text-rose-800">
            {feedError}
            <button onClick={() => void loadPosts()} className="ml-3 font-semibold underline">Try again</button>
          </p>
        )}
        <div className="mt-4 space-y-4">
          {communityId && postsLoading ? (
            <p className="rounded-2xl border border-stone-200 bg-white p-8 text-center text-stone-500">
              Loading posts...
            </p>
          ) : posts.length ? (
            posts.map((post) => (
              <PostCard
                key={post.id}
                post={post}
                canModerate={canModerate}
                onChanged={() => void loadPosts()}
              />
            ))
          ) : (
            <div className="rounded-2xl border border-stone-200 bg-white p-8 text-center text-stone-600">
              No posts yet.
            </div>
          )}
        </div>
      </section>
    </main>
  );
}
