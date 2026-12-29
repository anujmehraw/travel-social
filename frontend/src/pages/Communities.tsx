import { useEffect, useMemo, useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { ImagePlus, Plus, Search, X } from "lucide-react";
import type { Community, CommunityRecord } from "../data";
import { communities as featuredCommunities, toCommunity } from "../data";
import CommunityCard from "../components/CommunityCard";
import { apiRequest } from "../lib/api";
import { uploadImage } from "../lib/uploads";

function makeSlug(value: string) {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 60)
    .replace(/-+$/g, "");
}

export default function Communities() {
  const navigate = useNavigate();
  const [query, setQuery] = useState("");
  const [items, setItems] = useState<Community[]>(featuredCommunities);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [formError, setFormError] = useState("");
  const [creating, setCreating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [slugEdited, setSlugEdited] = useState(false);
  const [coverFile, setCoverFile] = useState<File | null>(null);
  const [coverPreview, setCoverPreview] = useState("");

  useEffect(() => {
    return () => {
      if (coverPreview.startsWith("blob:")) URL.revokeObjectURL(coverPreview);
    };
  }, [coverPreview]);

  useEffect(() => {
    let active = true;
    apiRequest<CommunityRecord[]>("/api/communities")
      .then((records) => {
        if (!active) return;
        const custom = records.map(toCommunity);
        const customSlugs = new Set(custom.map((community) => community.slug));
        setItems([
          ...custom,
          ...featuredCommunities.filter((community) => !customSlugs.has(community.slug)),
        ]);
        setLoadError("");
      })
      .catch((failure: unknown) => {
        if (active) {
          setLoadError(failure instanceof Error ? failure.message : "Could not load communities.");
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const results = useMemo(
    () => items.filter((community) =>
      `${community.name} ${community.city} ${community.description}`
        .toLowerCase()
        .includes(query.toLowerCase())
    ),
    [items, query]
  );

  async function createCommunity(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    setSaving(true);
    setFormError("");
    try {
      const imageUrl = coverFile
        ? await uploadImage(coverFile, "communities")
        : null;
      const tags = String(form.get("tags") ?? "")
        .split(",")
        .map((tag) => tag.trim())
        .filter(Boolean)
        .slice(0, 12);
      const record = await apiRequest<CommunityRecord>("/api/communities", {
        method: "POST",
        body: JSON.stringify({
          name: form.get("name"),
          slug: form.get("slug"),
          city: form.get("city"),
          description: form.get("description"),
          image_url: imageUrl,
          is_private: form.get("is_private") === "on",
          category: form.get("category"),
          tags,
          rules: form.get("rules"),
          theme_color: form.get("theme_color"),
        }),
      });
      const created = toCommunity(record);
      setItems((current) => [
        created,
        ...current.filter((community) => community.slug !== created.slug),
      ]);
      navigate(`/communities/${created.slug}`);
    } catch (failure) {
      setFormError(failure instanceof Error ? failure.message : "Could not create the community.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <main className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
      <div className="flex flex-col gap-5 md:flex-row md:items-end md:justify-between">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight text-stone-900">
            Communities
          </h1>
        </div>
        <button
          type="button"
          onClick={() => {
            setCreating((current) => !current);
            setFormError("");
          }}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-orange-800 px-5 py-3 text-sm font-semibold text-white transition hover:bg-orange-900"
        >
          {creating ? <X size={17} /> : <Plus size={17} />}
          {creating ? "Cancel" : "Create community"}
        </button>
      </div>

      {creating && (
        <form
          onSubmit={createCommunity}
          className="mt-7 rounded-2xl border border-stone-200 bg-white p-5 sm:p-7"
        >
          <h2 className="text-xl font-semibold text-stone-900">New community</h2>
          <div className="mt-5 grid gap-4 sm:grid-cols-2">
            <label className="text-sm font-medium text-stone-700">
              Community name
              <input
                name="name"
                required
                maxLength={80}
                value={name}
                onChange={(event) => {
                  setName(event.target.value);
                  if (!slugEdited) setSlug(makeSlug(event.target.value));
                }}
                placeholder="e.g. Jaipur Food Explorers"
                className="mt-2 w-full rounded-xl border border-stone-200 px-3 py-2.5 font-normal outline-none focus:border-orange-700"
              />
            </label>
            <label className="text-sm font-medium text-stone-700">
              URL name
              <input
                name="slug"
                required
                maxLength={60}
                pattern="[a-z0-9]+(-[a-z0-9]+)*"
                value={slug}
                onChange={(event) => {
                  setSlug(makeSlug(event.target.value));
                  setSlugEdited(true);
                }}
                placeholder="jaipur-food-explorers"
                className="mt-2 w-full rounded-xl border border-stone-200 px-3 py-2.5 font-normal outline-none focus:border-orange-700"
              />
            </label>
            <label className="text-sm font-medium text-stone-700 sm:col-span-2">
              City or destination
              <input
                name="city"
                required
                maxLength={120}
                placeholder="Jaipur, Rajasthan"
                className="mt-2 w-full rounded-xl border border-stone-200 px-3 py-2.5 font-normal outline-none focus:border-orange-700"
              />
            </label>
            <label className="text-sm font-medium text-stone-700 sm:col-span-2">
              Description
              <textarea
                name="description"
                maxLength={500}
                rows={3}
                className="mt-2 w-full resize-y rounded-xl border border-stone-200 px-3 py-2.5 font-normal outline-none focus:border-orange-700"
              />
            </label>
            <label className="text-sm font-medium text-stone-700">
              Category
              <input
                name="category"
                maxLength={40}
                placeholder="Food, trekking, photography..."
                className="mt-2 w-full rounded-xl border border-stone-200 px-3 py-2.5 font-normal outline-none focus:border-orange-700"
              />
            </label>
            <label className="text-sm font-medium text-stone-700">
              Tags
              <input
                name="tags"
                placeholder="weekends, budget, local"
                className="mt-2 w-full rounded-xl border border-stone-200 px-3 py-2.5 font-normal outline-none focus:border-orange-700"
              />
            </label>
            <label className="text-sm font-medium text-stone-700 sm:col-span-2">
              Community rules
              <textarea
                name="rules"
                maxLength={2000}
                rows={3}
                placeholder="Set clear expectations for members..."
                className="mt-2 w-full resize-y rounded-xl border border-stone-200 px-3 py-2.5 font-normal outline-none focus:border-orange-700"
              />
            </label>
            <label className="flex items-center gap-3 text-sm font-medium text-stone-700">
              Community color
              <input
                name="theme_color"
                type="color"
                defaultValue="#512c58"
                className="h-10 w-14 rounded-lg border border-stone-200 bg-white p-1"
              />
            </label>
            <label className="flex items-start gap-3 text-sm text-stone-700 sm:col-span-2">
              <input name="is_private" type="checkbox" className="mt-1 accent-orange-800" />
              <span>
                Private community
                <span className="block text-xs font-normal text-stone-500">
                  Only members can view its posts.
                </span>
              </span>
            </label>
            <label className="text-sm font-medium text-stone-700 sm:col-span-2">
              Cover image <span className="font-normal text-stone-500">(optional, up to 5 MB)</span>
              <span className="mt-2 flex flex-col gap-3 rounded-xl border border-dashed border-stone-300 p-3 font-normal text-stone-500 sm:flex-row sm:items-center">
                {coverPreview ? (
                  <img src={coverPreview} alt="Selected community cover preview" className="h-28 w-full rounded-lg object-cover sm:w-44" />
                ) : (
                  <span className="flex h-20 items-center justify-center gap-2 rounded-lg bg-stone-50 text-sm sm:w-44">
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
                  <span className="mt-1 block text-xs">
                    {coverFile ? `${coverFile.name} · ${(coverFile.size / 1024 / 1024).toFixed(1)} MB` : "JPEG, PNG, WebP or GIF"}
                  </span>
                </span>
              </span>
            </label>
          </div>
          {formError && (
            <p role="alert" className="mt-4 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-800">
              {formError}
            </p>
          )}
          <button
            type="submit"
            disabled={saving}
            className="mt-5 rounded-xl bg-orange-800 px-5 py-3 text-sm font-semibold text-white transition hover:bg-orange-900 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {saving ? "Creating..." : "Create community"}
          </button>
        </form>
      )}

      {loadError && (
        <p role="status" className="mt-6 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900">
          Could not fetch created communities: {loadError}
        </p>
      )}

      <div className="mt-9 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-stone-500">
          {loading ? "Loading communities..." : `${results.length} ${results.length === 1 ? "community" : "communities"}`}
        </p>
        <div className="flex items-center gap-2 rounded-xl border border-stone-200 bg-white px-4 py-3 sm:w-72">
          <Search size={18} className="text-stone-400" />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search communities..."
            aria-label="Search communities"
            className="w-full bg-transparent text-sm outline-none"
          />
        </div>
      </div>

      <div className="mt-5 grid gap-6 sm:grid-cols-2 xl:grid-cols-3">
        {results.map((community) => (
          <CommunityCard key={community.id} community={community} />
        ))}
      </div>

      {!loading && results.length === 0 && (
        <p className="mt-8 rounded-2xl border border-stone-200 bg-white p-8 text-center text-stone-500">
          No communities found.
        </p>
      )}
    </main>
  );
}
