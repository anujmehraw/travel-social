import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, ImagePlus, LockKeyhole, MapPin, Plus, Settings, Shield, UserMinus, Users } from "lucide-react";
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
  const [editing, setEditing] = useState(false);
  const [managing, setManaging] = useState(false);
  const [savingCommunity, setSavingCommunity] = useState(false);
  const [communityError, setCommunityError] = useState("");
  const [coverFile, setCoverFile] = useState<File | null>(null);
  const [coverPreview, setCoverPreview] = useState("");
  const [members, setMembers] = useState<Array<{
    user_id: string;
    role: string;
    profile: { username: string; display_name: string; avatar_url: string | null } | null;
  }>>([]);

  useEffect(() => {
    return () => {
      if (coverPreview.startsWith("blob:")) URL.revokeObjectURL(coverPreview);
    };
  }, [coverPreview]);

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

  async function refreshMembership(targetSlug = slug) {
    const [record, records] = await Promise.all([
      apiRequest<CommunityRecord>(`/api/communities/${encodeURIComponent((targetSlug ?? "").toLowerCase())}`),
      apiRequest<CommunityRecord[]>("/api/communities"),
    ]);
    setResult({ slug: targetSlug, community: toCommunity(record), loading: false, error: "" });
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

  async function loadMembers() {
    if (!communityId) return;
    try {
      setMembers(await apiRequest(`/api/communities/${communityId}/members`));
      setCommunityError("");
    } catch (failure) {
      setCommunityError(failure instanceof Error ? failure.message : "Could not load community members.");
    }
  }

  async function saveCommunity(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!communityId || !community) return;
    const form = new FormData(event.currentTarget);
    setSavingCommunity(true);
    setCommunityError("");
    try {
      const imageUrl = coverFile instanceof File && coverFile.size > 0
        ? await uploadImage(coverFile, "communities")
        : community.image;
      const record = await apiRequest<CommunityRecord>(`/api/communities/${communityId}`, {
        method: "PUT",
        body: JSON.stringify({
          name: form.get("name"),
          slug: form.get("slug"),
          city: form.get("city"),
          description: form.get("description"),
          image_url: imageUrl || null,
          is_private: form.get("is_private") === "on",
          category: form.get("category"),
          tags: String(form.get("tags") ?? "").split(",").map((tag) => tag.trim()).filter(Boolean).slice(0, 12),
          rules: form.get("rules"),
          theme_color: form.get("theme_color"),
        }),
      });
      const updated = toCommunity(record);
      setResult({ slug: updated.slug, community: updated, loading: false, error: "" });
      setEditing(false);
      setCoverFile(null);
      setCoverPreview("");
      if (updated.slug !== slug) navigate(`/communities/${updated.slug}`, { replace: true });
      await refreshMembership(updated.slug);
    } catch (failure) {
      setCommunityError(failure instanceof Error ? failure.message : "Could not save community settings.");
    } finally {
      setSavingCommunity(false);
    }
  }

  async function updateMemberRole(memberId: string, role: "admin" | "moderator" | "member") {
    if (!communityId) return;
    setCommunityError("");
    try {
      await apiRequest(`/api/communities/${communityId}/members/${memberId}`, {
        method: "PUT",
        body: JSON.stringify({ role }),
      });
      await loadMembers();
    } catch (failure) {
      setCommunityError(failure instanceof Error ? failure.message : "Could not update member role.");
    }
  }

  async function removeMember(memberId: string) {
    if (!communityId) return;
    setCommunityError("");
    try {
      await apiRequest(`/api/communities/${communityId}/members/${memberId}`, { method: "DELETE" });
      await loadMembers();
      await refreshMembership();
    } catch (failure) {
      setCommunityError(failure instanceof Error ? failure.message : "Could not remove member.");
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
          {community.category && (
            <p className="mt-3 text-sm font-medium text-stone-700">Category: {community.category}</p>
          )}
          {!!community.tags?.length && (
            <div className="mt-3 flex flex-wrap gap-2">
              {community.tags.map((tag) => (
                <span key={tag} className="rounded-full bg-orange-50 px-3 py-1 text-xs font-medium text-orange-900">
                  {tag}
                </span>
              ))}
            </div>
          )}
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
            {canModerate && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setEditing((visible) => {
                      if (visible) {
                        setCoverFile(null);
                        setCoverPreview("");
                      }
                      return !visible;
                    });
                    setCommunityError("");
                  }}
                  className="inline-flex items-center gap-2 rounded-xl border border-stone-300 px-5 py-3 text-sm font-semibold text-stone-700 hover:bg-stone-50"
                >
                  <Settings size={17} /> Edit community
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setManaging((visible) => !visible);
                    if (!managing) void loadMembers();
                  }}
                  className="inline-flex items-center gap-2 rounded-xl border border-stone-300 px-5 py-3 text-sm font-semibold text-stone-700 hover:bg-stone-50"
                >
                  <Shield size={17} /> Manage members
                </button>
              </>
            )}
          </div>
          {!community.is_member && communityId && (
            <p className="mt-2 text-xs text-stone-500">Join to create a post in this community.</p>
          )}
          {membershipError && (
            <p role="alert" className="mt-3 text-sm text-red-700">{membershipError}</p>
          )}
        </div>
      </div>

      {editing && (
        <form onSubmit={saveCommunity} className="mt-5 rounded-2xl border border-stone-200 bg-white p-5 sm:p-6">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-semibold text-stone-900">Edit community</h2>
            <button type="button" onClick={() => setEditing(false)} className="text-sm text-stone-500 hover:text-stone-800">Cancel</button>
          </div>
          <div className="mt-5 grid gap-4 sm:grid-cols-2">
            <label className="text-sm font-medium text-stone-700">
              Community name
              <input name="name" required maxLength={80} defaultValue={community.name} className="mt-2 w-full rounded-xl border border-stone-200 px-3 py-2.5" />
            </label>
            <label className="text-sm font-medium text-stone-700">
              URL name
              <input name="slug" required pattern="[a-z0-9]+(-[a-z0-9]+)*" maxLength={60} defaultValue={community.slug} className="mt-2 w-full rounded-xl border border-stone-200 px-3 py-2.5" />
            </label>
            <label className="text-sm font-medium text-stone-700 sm:col-span-2">
              City or destination
              <input name="city" required maxLength={120} defaultValue={community.city} className="mt-2 w-full rounded-xl border border-stone-200 px-3 py-2.5" />
            </label>
            <label className="text-sm font-medium text-stone-700 sm:col-span-2">
              Description
              <textarea name="description" maxLength={500} rows={3} defaultValue={community.description} className="mt-2 w-full rounded-xl border border-stone-200 px-3 py-2.5" />
            </label>
            <label className="text-sm font-medium text-stone-700">
              Category
              <input name="category" maxLength={40} defaultValue={community.category ?? ""} className="mt-2 w-full rounded-xl border border-stone-200 px-3 py-2.5" />
            </label>
            <label className="text-sm font-medium text-stone-700">
              Tags
              <input name="tags" defaultValue={(community.tags ?? []).join(", ")} placeholder="weekends, budget, local" className="mt-2 w-full rounded-xl border border-stone-200 px-3 py-2.5" />
            </label>
            <label className="text-sm font-medium text-stone-700 sm:col-span-2">
              Community rules
              <textarea name="rules" maxLength={2000} rows={3} defaultValue={community.rules ?? ""} className="mt-2 w-full rounded-xl border border-stone-200 px-3 py-2.5" />
            </label>
            <label className="flex items-center gap-3 text-sm text-stone-700">
              <input name="is_private" type="checkbox" defaultChecked={community.is_private} />
              Private community
            </label>
            <label className="flex items-center gap-3 text-sm font-medium text-stone-700">
              Community color
              <input name="theme_color" type="color" defaultValue={community.theme_color ?? "#512c58"} className="h-10 w-14 rounded-lg border border-stone-200 p-1" />
            </label>
            <label className="text-sm font-medium text-stone-700 sm:col-span-2">
              Cover image <span className="font-normal text-stone-500">(JPEG, PNG, WebP or GIF · up to 5 MB)</span>
              <span className="mt-2 flex flex-col gap-3 rounded-xl border border-dashed border-stone-300 p-3 sm:flex-row sm:items-center">
                {(coverPreview || community.image) ? (
                  <img src={coverPreview || community.image} alt="Community cover preview" className="h-28 w-full rounded-lg object-cover sm:w-44" />
                ) : (
                  <span className="flex h-20 items-center justify-center gap-2 rounded-lg bg-stone-50 text-sm text-stone-500 sm:w-44">
                    <ImagePlus size={20} /> Choose a cover
                  </span>
                )}
                <span className="min-w-0 flex-1">
                  <input
                    name="cover_file"
                    type="file"
                    accept="image/jpeg,image/png,image/webp,image/gif,.jpg,.jpeg,.png,.webp,.gif"
                    aria-label="Choose a community cover image"
                    onChange={(event) => {
                      const file = event.target.files?.[0] ?? null;
                      setCoverFile(file);
                      setCoverPreview(file ? URL.createObjectURL(file) : "");
                    }}
                    className="block w-full text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-orange-50 file:px-3 file:py-2 file:font-semibold file:text-orange-900 hover:file:bg-orange-100"
                  />
                  <span className="mt-1 block text-xs font-normal text-stone-500">
                    {coverFile ? `${coverFile.name} · ${(coverFile.size / 1024 / 1024).toFixed(1)} MB` : "Select an image to replace the current cover"}
                  </span>
                </span>
              </span>
            </label>
          </div>
          {communityError && <p role="alert" className="mt-4 text-sm text-red-700">{communityError}</p>}
          <div className="mt-5 flex justify-end gap-2">
            <button type="button" onClick={() => setEditing(false)} className="rounded-lg px-4 py-2.5 text-sm text-stone-600 hover:bg-stone-100">Cancel</button>
            <button type="submit" disabled={savingCommunity} className="rounded-lg bg-orange-800 px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-60">
              {savingCommunity ? "Saving..." : "Save changes"}
            </button>
          </div>
        </form>
      )}

      {managing && canModerate && (
        <section className="mt-5 rounded-2xl border border-stone-200 bg-white p-5 sm:p-6" aria-label="Community member management">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-semibold text-stone-900">Community members</h2>
            <button type="button" onClick={() => setManaging(false)} className="text-sm text-stone-500 hover:text-stone-800">Close</button>
          </div>
          {community.rules && (
            <div className="mt-4 rounded-xl bg-stone-50 p-4">
              <p className="text-xs font-semibold uppercase tracking-wider text-stone-500">Community rules</p>
              <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-stone-700">{community.rules}</p>
            </div>
          )}
          {communityError && <p role="alert" className="mt-4 text-sm text-red-700">{communityError}</p>}
          <div className="mt-4 divide-y divide-stone-100">
            {members.map((member) => (
              <div key={member.user_id} className="flex flex-wrap items-center gap-3 py-3">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-stone-800">
                    {member.profile?.display_name || member.profile?.username || "Community member"}
                  </p>
                  <p className="text-xs capitalize text-stone-500">{member.role}</p>
                </div>
                {member.role !== "owner" && (
                  <>
                    {isOwner && (
                      <select
                        aria-label={`Change role for ${member.profile?.display_name || "member"}`}
                        value={member.role}
                        onChange={(event) => void updateMemberRole(member.user_id, event.target.value as "admin" | "moderator" | "member")}
                        className="rounded-lg border border-stone-200 px-2 py-2 text-sm"
                      >
                        <option value="member">Member</option>
                        <option value="moderator">Moderator</option>
                        <option value="admin">Admin</option>
                      </select>
                    )}
                    <button
                      type="button"
                      onClick={() => void removeMember(member.user_id)}
                      aria-label={`Remove ${member.profile?.display_name || "member"}`}
                      className="icon-tooltip inline-flex items-center gap-1 rounded-lg p-2 text-stone-500 hover:bg-rose-50 hover:text-rose-700"
                      data-tooltip="Remove member"
                    >
                      <UserMinus size={17} />
                    </button>
                  </>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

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
