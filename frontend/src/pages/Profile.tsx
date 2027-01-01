import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link, useParams } from "react-router-dom";
import { CalendarDays, Camera, MapPin, Pencil, Plus, Users } from "lucide-react";
import { useAuth } from "../auth";
import type { FriendshipState, Post, TravelRoom, UserSummary } from "../data";
import ImageUploadField from "../components/ImageUploadField";
import PostCard from "../components/PostCard";
import FriendActions from "../components/FriendActions";
import { apiRequest } from "../lib/api";
import { uploadImage } from "../lib/uploads";

type ProfileData = {
  user_id: string;
  username: string;
  display_name: string;
  bio: string | null;
  location: string | null;
  avatar_url: string | null;
  cover_url: string | null;
  interests: string[];
  favorite_destinations: string[];
  languages_spoken: string[];
  travel_experience: string | null;
  travel_style: string | null;
  social_links: Record<string, string>;
  website_url: string | null;
  profile_visibility: "public" | "friends" | "private";
  created_at: string;
};

type ProfileResponse = {
  profile: ProfileData;
  posts: Post[];
  posts_count: number;
  followers_count: number;
  following_count: number;
  is_following: boolean;
  joined_rooms: TravelRoom[];
  friends: Pick<UserSummary, "user_id" | "username" | "display_name" | "avatar_url" | "location">[];
  friends_count: number;
  comments: { id: string; post_id: string; content: string; created_at: string }[];
  saved_posts: Post[];
  joined_communities: { id: string | number; slug: string; name: string; city: string }[];
  relationship: FriendshipState;
};

const socialPlatforms = ["instagram", "youtube", "tiktok", "x", "facebook", "linkedin"] as const;

function splitList(value: string) {
  return [...new Set(value.split(",").map((item) => item.trim()).filter(Boolean))];
}

export default function Profile() {
  const { user } = useAuth();
  const { userId: routeUserId } = useParams<{ userId: string }>();
  const userId = routeUserId ?? user?.id;
  const isOwnProfile = userId === user?.id;
  const [profileData, setProfileData] = useState<ProfileResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(false);
  const [showPostComposer, setShowPostComposer] = useState(false);
  const [creatingPost, setCreatingPost] = useState(false);
  const [postContent, setPostContent] = useState("");
  const [postLocation, setPostLocation] = useState("");
  const [postImage, setPostImage] = useState<File | null>(null);
  const postSubmitting = useRef(false);
  const [saving, setSaving] = useState(false);
  const [imageUploading, setImageUploading] = useState(false);
  const [error, setError] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [username, setUsername] = useState("");
  const [location, setLocation] = useState("");
  const [bio, setBio] = useState("");
  const [avatarUrl, setAvatarUrl] = useState("");
  const [coverUrl, setCoverUrl] = useState("");
  const [interests, setInterests] = useState("");
  const [favoriteDestinations, setFavoriteDestinations] = useState("");
  const [languagesSpoken, setLanguagesSpoken] = useState("");
  const [travelExperience, setTravelExperience] = useState("");
  const [travelStyle, setTravelStyle] = useState("");
  const [socialLinks, setSocialLinks] = useState<Record<string, string>>({});
  const [websiteUrl, setWebsiteUrl] = useState("");
  const [profileVisibility, setProfileVisibility] = useState<"public" | "friends" | "private">("public");

  function applyProfile(response: ProfileResponse) {
    setProfileData(response);
    setDisplayName(response.profile.display_name);
    setUsername(response.profile.username);
    setLocation(response.profile.location ?? "");
    setBio(response.profile.bio ?? "");
    setAvatarUrl(response.profile.avatar_url ?? "");
    setCoverUrl(response.profile.cover_url ?? "");
    setInterests(response.profile.interests.join(", "));
    setFavoriteDestinations((response.profile.favorite_destinations ?? []).join(", "));
    setLanguagesSpoken((response.profile.languages_spoken ?? []).join(", "));
    setTravelExperience(response.profile.travel_experience ?? "");
    setTravelStyle(response.profile.travel_style ?? "");
    setSocialLinks(response.profile.social_links ?? {});
    setWebsiteUrl(response.profile.website_url ?? "");
    setProfileVisibility(response.profile.profile_visibility ?? "public");
  }

  async function loadProfile() {
    if (!userId) return;
    try {
      const response = await apiRequest<ProfileResponse>(`/api/profiles/${userId}`);
      setError("");
      applyProfile(response);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not load this profile.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (!userId) return;
    let active = true;
    apiRequest<ProfileResponse>(`/api/profiles/${userId}`)
      .then((response) => {
        if (active) {
          setError("");
          applyProfile(response);
        }
      })
      .catch((failure: unknown) => {
        if (active) setError(failure instanceof Error ? failure.message : "Could not load this profile.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [userId]);

  async function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      await apiRequest<ProfileData>("/api/profile", {
        method: "PUT",
        body: JSON.stringify({
          display_name: displayName.trim(),
          username: username.trim(),
          location: location.trim() || null,
          bio: bio.trim() || null,
          avatar_url: avatarUrl.trim() || null,
          cover_url: coverUrl.trim() || null,
          interests: splitList(interests),
          favorite_destinations: splitList(favoriteDestinations),
          languages_spoken: splitList(languagesSpoken),
          travel_experience: travelExperience || null,
          travel_style: travelStyle.trim() || null,
          social_links: socialLinks,
          website_url: websiteUrl.trim() || null,
          profile_visibility: profileVisibility,
        }),
      });
      setEditing(false);
      await loadProfile();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not save your profile.");
    } finally {
      setSaving(false);
    }
  }

  async function toggleFollow() {
    if (!userId || !profileData) return;
    setSaving(true);
    setError("");
    try {
      await apiRequest<void>(`/api/profiles/${userId}/follow`, {
        method: profileData.is_following ? "DELETE" : "POST",
      });
      await loadProfile();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not update your follow.");
    } finally {
      setSaving(false);
    }
  }

  async function uploadProfileImage(file: File, setter: (url: string) => void) {
    setImageUploading(true);
    setError("");
    try {
      setter(await uploadImage(file, "profiles"));
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not upload profile image.");
      throw failure;
    } finally {
      setImageUploading(false);
    }
  }

  async function createPost(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmedContent = postContent.trim();
    if (!trimmedContent || creatingPost || postSubmitting.current) return;
    postSubmitting.current = true;
    setCreatingPost(true);
    setError("");
    try {
      await apiRequest<void>("/api/posts", {
        method: "POST",
        body: JSON.stringify({
          content: trimmedContent,
          location: postLocation.trim() || null,
          image_url: postImage ? await uploadImage(postImage, "posts") : null,
        }),
      });
      setPostContent("");
      setPostLocation("");
      setPostImage(null);
      setShowPostComposer(false);
      await loadProfile();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not publish your post.");
    } finally {
      postSubmitting.current = false;
      setCreatingPost(false);
    }
  }

  if (loading || profileData?.profile.user_id !== userId) {
    return <main className="mx-auto max-w-5xl px-4 py-12 text-center text-stone-500">Loading profile...</main>;
  }

  if (!profileData) {
    return (
      <main className="mx-auto max-w-3xl px-4 py-16 text-center">
        <h1 className="text-2xl font-semibold text-stone-900">Profile unavailable</h1>
        <p role="alert" className="mt-3 text-sm text-stone-600">{error || "This profile could not be found."}</p>
        <button onClick={() => void loadProfile()} className="mt-5 rounded-lg bg-orange-800 px-4 py-2 text-sm font-medium text-white">Try again</button>
      </main>
    );
  }

  const {
    profile,
    posts,
    posts_count,
    followers_count,
    following_count,
    joined_rooms,
    is_following,
    friends,
    friends_count,
    comments,
    saved_posts,
    joined_communities,
    relationship,
  } = profileData;
  const today = new Date().toISOString().slice(0, 10);
  const upcomingTrips = joined_rooms.filter((room) => room.departure_date && room.departure_date >= today);
  const otherRooms = joined_rooms.filter((room) => !room.departure_date || room.departure_date < today);

  return (
    <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
      {error && <p role="alert" className="mb-4 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">{error}</p>}

      <section className="overflow-hidden border-y border-stone-200 bg-white sm:rounded-2xl sm:border">
        <div className="relative aspect-[16/7] min-h-36 overflow-hidden bg-stone-100 sm:aspect-[16/5] sm:min-h-48">
          {profile.cover_url && <img src={profile.cover_url} alt="" className="h-full w-full object-contain object-center" />}
          {!profile.cover_url && <div className="h-full w-full bg-gradient-to-br from-orange-100 via-stone-100 to-emerald-100" />}
        </div>
        <div className="px-5 pb-6 sm:px-8">
          <div className="mt-5 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <div className="flex h-28 w-28 shrink-0 items-center justify-center overflow-hidden rounded-full border-4 border-white bg-orange-100 text-2xl font-semibold text-orange-900 shadow-sm">
              {profile.avatar_url
                ? <img src={profile.avatar_url} alt={`${profile.display_name}'s profile`} className="h-full w-full object-cover" />
                : profile.display_name.split(/\s+/).map((part) => part[0]).join("").slice(0, 2).toUpperCase()}
            </div>
            {isOwnProfile ? (
              <button onClick={() => setEditing((value) => !value)} className="inline-flex items-center justify-center gap-2 rounded-xl border border-stone-300 bg-white px-4 py-2.5 text-sm font-semibold text-stone-800 transition hover:bg-stone-50">
                <Pencil size={16} /> {editing ? "Close editor" : "Edit profile"}
              </button>
            ) : (
              <div className="flex flex-wrap items-center gap-2">
                <Link to={`/chats?username=${encodeURIComponent(profile.username)}`} className="rounded-xl border border-stone-300 px-4 py-2.5 text-sm font-semibold text-stone-800 transition hover:bg-stone-50">Message</Link>
                <FriendActions
                  userId={profile.user_id}
                  relationship={relationship}
                  onChanged={loadProfile}
                />
                <button onClick={toggleFollow} disabled={saving} className={`rounded-xl px-5 py-2.5 text-sm font-semibold transition disabled:opacity-60 ${is_following ? "border border-stone-300 text-stone-800 hover:bg-stone-50" : "bg-orange-800 text-white hover:bg-orange-900"}`}>
                  {is_following ? "Following" : "Follow"}
                </button>
              </div>
            )}
          </div>
          <h1 className="mt-4 text-2xl font-semibold text-stone-900">{profile.display_name}</h1>
          <p className="mt-1 text-sm text-stone-500">@{profile.username}</p>
          {profile.bio && <p className="mt-4 max-w-2xl whitespace-pre-wrap leading-7 text-stone-600">{profile.bio}</p>}

          <div className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-sm text-stone-500">
            {profile.location && <span className="flex items-center gap-1.5"><MapPin size={16} />{profile.location}</span>}
            <span className="flex items-center gap-1.5"><CalendarDays size={16} />Joined {new Date(profile.created_at).toLocaleDateString(undefined, { month: "long", year: "numeric" })}</span>
          </div>

          {profile.interests.length > 0 && (
            <div className="mt-5 flex flex-wrap gap-2">
              {profile.interests.map((interest) => <span key={interest} className="rounded-full bg-orange-50 px-3 py-1 text-sm text-orange-900">{interest}</span>)}
            </div>
          )}
          {(profile.favorite_destinations?.length > 0 ||
            profile.languages_spoken?.length > 0 ||
            profile.travel_experience ||
            profile.travel_style ||
            profile.website_url ||
            Object.keys(profile.social_links ?? {}).length > 0) && (
            <div className="mt-5 grid gap-4 border-t border-stone-100 pt-5 sm:grid-cols-2">
              {profile.favorite_destinations?.length > 0 && (
                <div><h2 className="text-xs font-semibold uppercase tracking-wide text-stone-500">Favorite destinations</h2><p className="mt-1 text-sm text-stone-700">{profile.favorite_destinations.join(" · ")}</p></div>
              )}
              {profile.languages_spoken?.length > 0 && (
                <div><h2 className="text-xs font-semibold uppercase tracking-wide text-stone-500">Languages</h2><p className="mt-1 text-sm text-stone-700">{profile.languages_spoken.join(" · ")}</p></div>
              )}
              {profile.travel_experience && (
                <div><h2 className="text-xs font-semibold uppercase tracking-wide text-stone-500">Travel experience</h2><p className="mt-1 text-sm capitalize text-stone-700">{profile.travel_experience}</p></div>
              )}
              {profile.travel_style && (
                <div><h2 className="text-xs font-semibold uppercase tracking-wide text-stone-500">Travel style</h2><p className="mt-1 text-sm text-stone-700">{profile.travel_style}</p></div>
              )}
              {profile.website_url && <a href={profile.website_url} target="_blank" rel="noreferrer" className="text-sm font-medium text-[#512c58] hover:underline">Personal website</a>}
              {Object.entries(profile.social_links ?? {}).map(([platform, url]) => (
                <a key={platform} href={url} target="_blank" rel="noreferrer" className="text-sm font-medium capitalize text-[#512c58] hover:underline">{platform}</a>
              ))}
            </div>
          )}

          <div className="mt-6 grid grid-cols-3 border-t border-stone-100 pt-5 text-center">
            <div><p className="text-xl font-semibold text-stone-900">{posts_count}</p><p className="mt-1 text-xs text-stone-500">Posts</p></div>
            <div><p className="text-xl font-semibold text-stone-900">{followers_count}</p><p className="mt-1 text-xs text-stone-500">Followers</p></div>
            <div><p className="text-xl font-semibold text-stone-900">{following_count}</p><p className="mt-1 text-xs text-stone-500">Following</p></div>
          </div>
        </div>
      </section>

      {editing && isOwnProfile && (
        <form onSubmit={saveProfile} className="mt-5 grid gap-4 rounded-2xl border border-stone-200 bg-white p-5 sm:grid-cols-2 sm:p-6">
          <section aria-label="Profile preview" className="overflow-hidden rounded-xl border border-stone-200 sm:col-span-2">
            <div className="relative h-24 bg-gradient-to-r from-[#f6edff] to-emerald-50 sm:h-32">
              {coverUrl && <img src={coverUrl} alt="" className="h-full w-full object-cover" />}
            </div>
            <div className="flex items-center gap-3 p-4">
              <div className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-full bg-[#eee3f4] font-semibold text-[#421b4a]">
                {avatarUrl ? <img src={avatarUrl} alt="" className="h-full w-full object-cover" /> : displayName.trim().charAt(0).toUpperCase()}
              </div>
              <div className="min-w-0">
                <p className="truncate font-semibold text-stone-900">{displayName || "Your name"}</p>
                <p className="truncate text-sm text-stone-500">@{username || "username"}</p>
                {bio && <p className="mt-1 line-clamp-2 text-sm text-stone-600">{bio}</p>}
              </div>
            </div>
          </section>
          <label className="text-sm font-medium text-stone-700">Display name
            <input value={displayName} onChange={(event) => setDisplayName(event.target.value)} maxLength={80} required className="mt-1.5 w-full rounded-xl border border-stone-300 px-3 py-2.5 font-normal outline-none focus:border-orange-600" />
          </label>
          <label className="text-sm font-medium text-stone-700">Username
            <input value={username} onChange={(event) => setUsername(event.target.value)} minLength={3} maxLength={30} pattern="[A-Za-z0-9_]+" required className="mt-1.5 w-full rounded-xl border border-stone-300 px-3 py-2.5 font-normal outline-none focus:border-orange-600" />
          </label>
          <label className="text-sm font-medium text-stone-700">Location
            <input value={location} onChange={(event) => setLocation(event.target.value)} maxLength={120} className="mt-1.5 w-full rounded-xl border border-stone-300 px-3 py-2.5 font-normal outline-none focus:border-orange-600" />
          </label>
          <label className="text-sm font-medium text-stone-700">Travel interests
            <input value={interests} onChange={(event) => setInterests(event.target.value)} placeholder="Nature, Food, Hiking" className="mt-1.5 w-full rounded-xl border border-stone-300 px-3 py-2.5 font-normal outline-none focus:border-orange-600" />
          </label>
          <label className="text-sm font-medium text-stone-700">Favorite destinations
            <input value={favoriteDestinations} onChange={(event) => setFavoriteDestinations(event.target.value)} maxLength={2400} placeholder="Kyoto, Patagonia, Lisbon" className="mt-1.5 w-full rounded-xl border border-stone-300 px-3 py-2.5 font-normal outline-none focus:border-orange-600" />
          </label>
          <label className="text-sm font-medium text-stone-700">Languages spoken
            <input value={languagesSpoken} onChange={(event) => setLanguagesSpoken(event.target.value)} maxLength={1200} placeholder="English, Hindi, Spanish" className="mt-1.5 w-full rounded-xl border border-stone-300 px-3 py-2.5 font-normal outline-none focus:border-orange-600" />
          </label>
          <label className="text-sm font-medium text-stone-700">Travel experience
            <select value={travelExperience} onChange={(event) => setTravelExperience(event.target.value)} className="mt-1.5 w-full rounded-xl border border-stone-300 px-3 py-2.5 font-normal outline-none focus:border-orange-600">
              <option value="">Choose an experience level</option>
              <option value="beginner">Just getting started</option>
              <option value="intermediate">Some experience</option>
              <option value="experienced">Well-traveled</option>
              <option value="expert">Seasoned traveler</option>
            </select>
          </label>
          <label className="text-sm font-medium text-stone-700">Preferred travel style
            <input value={travelStyle} onChange={(event) => setTravelStyle(event.target.value)} maxLength={120} placeholder="Slow travel, backpacking, cultural trips..." className="mt-1.5 w-full rounded-xl border border-stone-300 px-3 py-2.5 font-normal outline-none focus:border-orange-600" />
          </label>
          <label className="text-sm font-medium text-stone-700">Personal website
            <input type="url" value={websiteUrl} onChange={(event) => setWebsiteUrl(event.target.value)} maxLength={2048} placeholder="https://example.com" className="mt-1.5 w-full rounded-xl border border-stone-300 px-3 py-2.5 font-normal outline-none focus:border-orange-600" />
          </label>
          <label className="text-sm font-medium text-stone-700">Profile visibility
            <select value={profileVisibility} onChange={(event) => setProfileVisibility(event.target.value as typeof profileVisibility)} className="mt-1.5 w-full rounded-xl border border-stone-300 px-3 py-2.5 font-normal outline-none focus:border-orange-600">
              <option value="public">Public</option>
              <option value="friends">Friends only</option>
              <option value="private">Private</option>
            </select>
          </label>
          <label className="text-sm font-medium text-stone-700 sm:col-span-2">Bio
            <textarea value={bio} onChange={(event) => setBio(event.target.value)} maxLength={300} rows={3} className="mt-1.5 w-full rounded-xl border border-stone-300 px-3 py-2.5 font-normal outline-none focus:border-orange-600" />
          </label>
          <div className="sm:col-span-2">
            <h2 className="mb-3 text-sm font-semibold text-stone-800">Social profiles (optional)</h2>
            <div className="grid gap-3 sm:grid-cols-2">
              {socialPlatforms.map((platform) => (
                <label key={platform} className="text-sm font-medium capitalize text-stone-700">{platform}
                  <input type="url" value={socialLinks[platform] ?? ""} onChange={(event) => setSocialLinks((links) => ({ ...links, [platform]: event.target.value }))} maxLength={2048} placeholder={`https://${platform}.com/yourname`} className="mt-1.5 w-full rounded-xl border border-stone-300 px-3 py-2.5 font-normal outline-none focus:border-orange-600" />
                </label>
              ))}
            </div>
          </div>
          <ImageUploadField label="Profile photo" previewUrl={avatarUrl} onImageReady={(file) => uploadProfileImage(file, setAvatarUrl)} />
          <ImageUploadField label="Cover photo" previewUrl={coverUrl} onImageReady={(file) => uploadProfileImage(file, setCoverUrl)} />
          {imageUploading && (
            <div role="status" className="sm:col-span-2">
              <p className="text-sm text-stone-600">Uploading image securely...</p>
              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-stone-100"><div className="h-full w-2/3 animate-pulse rounded-full bg-[#75477d]" /></div>
            </div>
          )}
          <div className="flex justify-end sm:col-span-2">
            <button disabled={saving || imageUploading} className="rounded-xl bg-orange-800 px-5 py-2.5 text-sm font-semibold text-white hover:bg-orange-900 disabled:opacity-60">{imageUploading ? "Uploading image..." : saving ? "Saving..." : "Save profile"}</button>
          </div>
        </form>
      )}

      <section className="mt-8" aria-label="Friends">
        <h2 className="text-xl font-semibold text-stone-900">
          Friends <span className="ml-1 text-base font-normal text-stone-500">{friends_count}</span>
        </h2>
        {friends.length ? (
          <div className="mt-3 grid gap-x-6 sm:grid-cols-2">
            {friends.map((friend) => (
              <Link
                key={friend.user_id}
                to={`/profile/${friend.user_id}`}
                className="flex items-center gap-3 border-b border-stone-200 py-3 hover:text-orange-800"
              >
                <span className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-full bg-orange-100 text-xs font-semibold text-orange-900">
                  {friend.avatar_url
                    ? <img src={friend.avatar_url} alt="" className="h-full w-full object-cover" />
                    : friend.display_name.split(/\s+/).map((part) => part[0]).join("").slice(0, 2).toUpperCase()}
                </span>
                <span className="min-w-0">
                  <span className="block truncate text-sm font-semibold text-stone-900">{friend.display_name}</span>
                  <span className="block truncate text-xs text-stone-500">@{friend.username}</span>
                </span>
              </Link>
            ))}
          </div>
        ) : (
          <p className="mt-2 border-b border-stone-200 py-4 text-sm text-stone-500">
            No friends yet.
          </p>
        )}
      </section>

      {joined_communities.length > 0 && (
        <section className="mt-8">
          <h2 className="text-xl font-semibold text-stone-900">Communities</h2>
          <div className="mt-3 flex flex-wrap gap-2">
            {joined_communities.map((community) => (
              <Link key={community.id} to={`/communities/${community.slug}`} className="rounded-full border border-stone-200 bg-white px-4 py-2 text-sm text-stone-700 hover:border-[#75477d] hover:text-[#512c58]">
                {community.name} <span className="text-stone-400">· {community.city}</span>
              </Link>
            ))}
          </div>
        </section>
      )}

      {otherRooms.length > 0 && (
        <section className="mt-8">
          <h2 className="flex items-center gap-2 text-xl font-semibold text-stone-900"><Users size={20} />Travel rooms</h2>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            {otherRooms.map((room) => (
              <Link key={room.id} to={`/rooms/${room.id}`} className="flex items-center justify-between rounded-xl border border-stone-200 bg-white p-4 transition hover:border-orange-300 hover:shadow-sm">
                <span><span className="block font-medium text-stone-900">{room.name}</span><span className="mt-1 block text-sm text-stone-500">{room.destination} · {room.departure_date ?? "Dates to be planned"}</span></span>
                <span className="text-orange-800">→</span>
              </Link>
            ))}
          </div>
        </section>
      )}
      {upcomingTrips.length > 0 && (
        <section className="mt-8 rounded-2xl border border-orange-200 bg-orange-50/60 p-5">
          <h2 className="flex items-center gap-2 text-lg font-semibold text-stone-900"><CalendarDays size={19} />Upcoming trips</h2>
          <div className="mt-3 flex flex-wrap gap-2">
            {upcomingTrips.map((room) => (
              <Link key={room.id} to={`/rooms/${room.id}`} className="rounded-full border border-orange-200 bg-white px-3 py-1.5 text-sm text-orange-900 hover:border-orange-400">
                {room.destination ?? room.name} · {room.departure_date}
              </Link>
            ))}
          </div>
        </section>
      )}

      <section className="mt-9">
        <div className="flex items-center justify-between gap-3">
          <h2 className="flex items-center gap-2 text-xl font-semibold text-stone-900"><Camera size={20} />Posts</h2>
          {isOwnProfile && (
            <button
              type="button"
              onClick={() => setShowPostComposer((visible) => !visible)}
              className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-orange-800 px-4 py-2 text-sm font-semibold text-white hover:bg-orange-900"
            >
              <Plus size={17} /> Create post
            </button>
          )}
        </div>
        {showPostComposer && isOwnProfile && (
          <form onSubmit={createPost} className="mt-4 space-y-3 rounded-2xl border border-stone-200 bg-white p-4 sm:p-5">
            <textarea
              value={postContent}
              onChange={(event) => setPostContent(event.target.value)}
              placeholder="Share a travel moment..."
              maxLength={2000}
              required
              rows={4}
              className="w-full resize-y rounded-xl border border-stone-200 px-4 py-3 text-sm leading-6 outline-none focus:border-orange-600"
            />
            <input
              value={postLocation}
              onChange={(event) => setPostLocation(event.target.value)}
              maxLength={120}
              placeholder="Place (optional)"
              aria-label="Post location"
              className="w-full rounded-xl border border-stone-200 px-3 py-2.5 text-sm outline-none focus:border-orange-600"
            />
            <ImageUploadField label="Photo (optional)" onImageReady={setPostImage} />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowPostComposer(false)} className="min-h-11 rounded-lg px-4 text-sm text-stone-600 hover:bg-stone-100">
                Cancel
              </button>
              <button disabled={creatingPost || !postContent.trim()} className="min-h-11 rounded-lg bg-orange-800 px-5 text-sm font-semibold text-white hover:bg-orange-900 disabled:opacity-60">
                {creatingPost ? "Publishing..." : "Publish"}
              </button>
            </div>
          </form>
        )}
        <div className="mt-5 space-y-6">
          {posts.length ? posts.map((post) => <PostCard key={post.id} post={post} onChanged={() => void loadProfile()} />) : (
            <p className="rounded-2xl border border-stone-200 bg-white p-8 text-center text-sm text-stone-500">
              {isOwnProfile ? "No posts yet." : "No posts."}
            </p>
          )}
        </div>
      </section>

      {comments.length > 0 && (
        <section className="mt-9">
          <h2 className="text-xl font-semibold text-stone-900">Recent comments</h2>
          <div className="mt-4 space-y-3">
            {comments.map((comment) => (
              <article key={comment.id} className="rounded-xl border border-stone-200 bg-white p-4">
                <p className="whitespace-pre-wrap text-sm leading-6 text-stone-700">{comment.content}</p>
                <p className="mt-2 text-xs text-stone-500">{new Date(comment.created_at).toLocaleDateString()}</p>
              </article>
            ))}
          </div>
        </section>
      )}

      {isOwnProfile && saved_posts.length > 0 && (
        <section className="mt-9">
          <h2 className="text-xl font-semibold text-stone-900">Saved posts</h2>
          <div className="mt-4 space-y-6">
            {saved_posts.map((post) => <PostCard key={post.id} post={post} onChanged={() => void loadProfile()} />)}
          </div>
        </section>
      )}
    </main>
  );
}
