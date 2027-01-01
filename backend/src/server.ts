import {
  createClient,
  type SupabaseClient,
  type SupabaseClientOptions,
} from "@supabase/supabase-js";
import cors from "cors";
import { config as loadEnv } from "dotenv";
import express, { type NextFunction, type Request, type Response } from "express";
import { resolve } from "node:path";
import WebSocket from "ws";

loadEnv({ path: resolve(__dirname, "../.env") });

type RealtimeTransport = NonNullable<
  NonNullable<SupabaseClientOptions<"public">["realtime"]>["transport"]
>;

// ws implements the supported Node transport; its event typings differ from the browser-shaped Supabase interface.
const realtimeTransport = WebSocket as unknown as RealtimeTransport;

declare global {
  namespace Express {
    interface Request {
      supabase?: SupabaseClient;
      userId?: string;
    }
  }
}

class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string
  ) {
    super(message);
  }
}

const supabaseUrl = process.env.SUPABASE_URL;
const supabaseAnonKey = process.env.SUPABASE_ANON_KEY;

if (!supabaseUrl || !supabaseAnonKey) {
  throw new Error(
    "SUPABASE_URL and SUPABASE_ANON_KEY must be configured. Copy backend/.env.example to backend/.env and set your Supabase project values."
  );
}

const app = express();
const PORT = Number(process.env.PORT ?? 5000);
const frontendOrigins = [
  "http://localhost:5173",
  "http://127.0.0.1:5173",
  "https://hermesheart.vercel.app",
  ...(process.env.FRONTEND_ORIGIN ?? "")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean),
];
const privateCommunityImagePrefix = "private-community-images:";

if (!Number.isInteger(PORT) || PORT < 1 || PORT > 65535) {
  throw new Error("PORT must be a valid TCP port.");
}

app.use(cors({ origin: frontendOrigins }));
app.use(express.json({ limit: "50kb" }));

app.get("/", (_req, res) => {
  res.send("Hermes API is running!");
});

app.get("/api/hello", (_req, res) => {
  res.json({
    message: "Hello from the Hermes backend!",
    status: "success",
  });
});

app.use("/api", async (req, res, next) => {
  const authorization = req.header("authorization");
  const match = authorization?.match(/^Bearer\s+(.+)$/i);

  if (!match) {
    res.status(401).json({ error: "A valid bearer token is required." });
    return;
  }

  const supabase = createClient(supabaseUrl, supabaseAnonKey, {
    auth: { autoRefreshToken: false, persistSession: false },
    global: { headers: { Authorization: `Bearer ${match[1]}` } },
    realtime: { transport: realtimeTransport },
  });
  const { data, error } = await supabase.auth.getUser(match[1]);

  if (error || !data.user) {
    res.status(401).json({ error: "The access token is invalid or expired." });
    return;
  }
  if (data.user.email && !data.user.email_confirmed_at) {
    res.status(403).json({ error: "Verify your email address before using Hermes." });
    return;
  }

  req.supabase = supabase;
  req.userId = data.user.id;
  next();
});

function getSupabase(req: Request): SupabaseClient {
  if (!req.supabase) {
    throw new ApiError(401, "Authentication is required.");
  }
  return req.supabase;
}

function getUserId(req: Request): string {
  if (!req.userId) {
    throw new ApiError(401, "Authentication is required.");
  }
  return req.userId;
}

function getParam(req: Request, name: string): string {
  const value = req.params[name];
  if (!value || Array.isArray(value)) {
    throw new ApiError(400, `The ${name} parameter is required.`);
  }
  if (!/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(value)) {
    throw new ApiError(400, `The ${name} parameter must be a UUID.`);
  }
  return value;
}

function getBody(req: Request): Record<string, unknown> {
  if (!req.body || typeof req.body !== "object" || Array.isArray(req.body)) {
    throw new ApiError(400, "A JSON object is required.");
  }
  return req.body as Record<string, unknown>;
}

function requiredString(
  body: Record<string, unknown>,
  key: string,
  maxLength: number
): string {
  const value = body[key];
  if (typeof value !== "string" || !value.trim()) {
    throw new ApiError(400, `${key} must be a non-empty string.`);
  }
  const trimmed = value.trim();
  if (trimmed.length > maxLength) {
    throw new ApiError(400, `${key} must be at most ${maxLength} characters.`);
  }
  return trimmed;
}

function optionalString(
  body: Record<string, unknown>,
  key: string,
  maxLength: number
): string | null {
  const value = body[key];
  if (value === undefined || value === null || value === "") {
    return null;
  }
  if (typeof value !== "string" || value.trim().length > maxLength) {
    throw new ApiError(400, `${key} must be a string of at most ${maxLength} characters.`);
  }
  return value.trim() || null;
}

function optionalUrl(body: Record<string, unknown>, key: string): string | null {
  const value = optionalString(body, key, 2048);
  if (!value) {
    return null;
  }
  try {
    const url = new URL(value);
    if (url.protocol !== "http:" && url.protocol !== "https:") {
      throw new Error("Unsupported protocol");
    }
  } catch {
    throw new ApiError(400, `${key} must be a valid HTTP or HTTPS URL.`);
  }
  return value;
}

function optionalPostImage(body: Record<string, unknown>, key: string): string | null {
  const value = optionalString(body, key, 2048);
  if (!value) {
    return null;
  }
  if (value.startsWith(privateCommunityImagePrefix)) {
    const path = value.slice(privateCommunityImagePrefix.length);
    if (!/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}\/[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}\/[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}\.(?:jpg|png|webp|gif)$/i.test(path)) {
      throw new ApiError(400, `${key} must be a valid private community image path.`);
    }
    return value;
  }
  return optionalUrl(body, key);
}

function optionalUuid(body: Record<string, unknown>, key: string): string | null {
  const value = body[key];
  if (value === undefined || value === null || value === "") {
    return null;
  }
  if (typeof value !== "string" ||
    !/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(value)) {
    throw new ApiError(400, `${key} must be a UUID.`);
  }
  return value;
}

async function signPrivateCommunityImages<T extends { image_url: string | null }>(
  req: Request,
  posts: T[] | null
): Promise<T[]> {
  return Promise.all((posts ?? []).map(async (post) => {
    if (!post.image_url?.startsWith(privateCommunityImagePrefix)) {
      return post;
    }
    const path = post.image_url.slice(privateCommunityImagePrefix.length);
    const { data, error } = await getSupabase(req)
      .storage
      .from("community-private-images")
      .createSignedUrl(path, 900);
    if (error || !data?.signedUrl) {
      throw new ApiError(403, "You do not have permission to view this community image.");
    }
    return { ...post, image_url: data.signedUrl };
  }));
}

function optionalBoolean(body: Record<string, unknown>, key: string): boolean | undefined {
  const value = body[key];
  if (value === undefined) {
    return undefined;
  }
  if (typeof value !== "boolean") {
    throw new ApiError(400, `${key} must be a boolean.`);
  }
  return value;
}

function stringArray(
  body: Record<string, unknown>,
  key: string,
  maxItems: number,
  maxLength: number
): string[] {
  const value = body[key];
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > maxItems ||
    value.some((item) => typeof item !== "string" || item.trim().length > maxLength)) {
    throw new ApiError(400, `${key} must be an array of at most ${maxItems} strings of up to ${maxLength} characters.`);
  }
  return [...new Set(value.map((item: string) => item.trim()).filter(Boolean))];
}

function socialLinks(body: Record<string, unknown>): Record<string, string> {
  const value = body.social_links;
  if (value === undefined || value === null) return {};
  if (typeof value !== "object" || Array.isArray(value)) {
    throw new ApiError(400, "social_links must be an object of profile URLs.");
  }
  const links: Record<string, string> = {};
  for (const key of ["instagram", "youtube", "tiktok", "x", "facebook", "linkedin"]) {
    const url = optionalUrl(value as Record<string, unknown>, key);
    if (url) links[key] = url;
  }
  return links;
}

function throwOnDatabaseError(
  error: { code?: string; message: string } | null
): void {
  if (error) {
    if (error.code === "PGRST202" || error.code === "PGRST205") {
      throw new ApiError(
        503,
        "The Supabase database schema is missing or out of date. Run backend/supabase/schema.sql in your Supabase project's SQL Editor."
      );
    }
    if (error.code === "23505") {
      throw new ApiError(409, "A record with the same unique value already exists.");
    }
    if (error.code === "42501") {
      throw new ApiError(403, "You do not have permission to perform this action.");
    }
    if (error.code === "23503") {
      throw new ApiError(404, "The referenced record does not exist.");
    }
    if (error.code === "23514" || error.code === "22P02") {
      throw new ApiError(400, "The request contains invalid data.");
    }
    if (error.code === "P0001") {
      const message = error.message;
      const status = /not found/i.test(message)
        ? 404
        : /cannot send a friend request to yourself|cannot remove yourself/i.test(message)
          ? 400
        : /only the room creator|authentication is required|permission/i.test(message)
          ? 403
          : 409;
      throw new ApiError(status, message);
    }
    throw error;
  }
}

app.get("/api/posts", async (req, res) => {
  function queryInteger(name: string, fallback: number, max: number) {
    const raw = req.query[name];
    if (raw === undefined) return fallback;
    if (typeof raw !== "string" || !/^\d+$/.test(raw)) {
      throw new ApiError(400, `${name} must be a non-negative integer.`);
    }
    const value = Number(raw);
    if (!Number.isSafeInteger(value) || value > max) {
      throw new ApiError(400, `${name} must be at most ${max}.`);
    }
    return value;
  }
  const limit = queryInteger("limit", 50, 50);
  const offset = queryInteger("offset", 0, 1_000_000);
  const cursorCreatedAt = req.query.before_created_at;
  const cursorId = req.query.before_id;
  if ((cursorCreatedAt === undefined) !== (cursorId === undefined)) {
    throw new ApiError(400, "before_created_at and before_id must be supplied together.");
  }
  let beforeCreatedAt: string | null = null;
  if (cursorCreatedAt !== undefined || cursorId !== undefined) {
    if (
      typeof cursorCreatedAt !== "string" ||
      !Number.isFinite(Date.parse(cursorCreatedAt)) ||
      typeof cursorId !== "string" ||
      !/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(cursorId)
    ) {
      throw new ApiError(400, "The post cursor is invalid.");
    }
    beforeCreatedAt = new Date(cursorCreatedAt).toISOString();
  }
  if (limit < 1) {
    throw new ApiError(400, "limit must be at least 1.");
  }
  let query = getSupabase(req)
    .from("post_feed")
    .select("*")
    .order("created_at", { ascending: false })
    .order("id", { ascending: false });
  if (beforeCreatedAt && typeof cursorId === "string") {
    query = query
      .or(`created_at.lt.${beforeCreatedAt},and(created_at.eq.${beforeCreatedAt},id.lt.${cursorId})`)
      .limit(limit);
  } else {
    query = query.range(offset, offset + limit - 1);
  }
  const { data, error } = await query;
  throwOnDatabaseError(error);
  res.json(await signPrivateCommunityImages(req, data));
});

app.post("/api/posts", async (req, res) => {
  const body = getBody(req);
  const communityId = optionalUuid(body, "community_id");
  const supabase = getSupabase(req);
  if (communityId) {
    const { data: membership, error: membershipError } = await supabase
      .from("community_members")
      .select("community_id")
      .eq("community_id", communityId)
      .eq("user_id", getUserId(req))
      .maybeSingle();
    throwOnDatabaseError(membershipError);
    if (!membership) {
      throw new ApiError(403, "Join this community before posting.");
    }
  }
  const post = {
    author_id: getUserId(req),
    community_id: communityId,
    content: requiredString(body, "content", 2000),
    location: optionalString(body, "location", 120),
    image_url: optionalPostImage(body, "image_url"),
  };
  const { error } = await supabase
    .from("posts")
    .insert(post);
  if (error?.code === "42501") {
    const isRlsRejection = error.message.toLowerCase().includes("row-level security");
    const databaseReason = isRlsRejection
      ? "The posts INSERT policy rejected this row. Verify auth.uid() matches the post author and the community membership is current."
      : "The authenticated database role lacks permission for the post operation. Apply the current backend/supabase/schema.sql grants.";
    throw new ApiError(
      403,
      databaseReason
    );
  }
  throwOnDatabaseError(error);
  res.status(204).end();
});

app.get("/api/posts/:postId/comments", async (req, res) => {
  const { data, error } = await getSupabase(req)
    .from("comment_feed")
    .select("*")
    .eq("post_id", getParam(req, "postId"))
    .order("created_at", { ascending: true })
    .limit(100);
  throwOnDatabaseError(error);
  res.json(data);
});

app.post("/api/posts/:postId/comments", async (req, res) => {
  const supabase = getSupabase(req);
  const body = getBody(req);
  const postId = getParam(req, "postId");
  const parentCommentId = optionalUuid(body, "parent_comment_id");
  if (parentCommentId) {
    const { data: parent, error: parentError } = await supabase
      .from("comments")
      .select("id, post_id, parent_comment_id")
      .eq("id", parentCommentId)
      .eq("post_id", postId)
      .maybeSingle();
    throwOnDatabaseError(parentError);
    if (!parent) {
      throw new ApiError(404, "The comment you are replying to was not found.");
    }
    if (parent.parent_comment_id) {
      throw new ApiError(400, "Replies must be attached to a top-level comment.");
    }
  }
  const { data: inserted, error } = await supabase
    .from("comments")
    .insert({
      post_id: postId,
      parent_comment_id: parentCommentId,
      author_id: getUserId(req),
      content: requiredString(body, "content", 1000),
    })
    .select()
    .single();
  throwOnDatabaseError(error);
  const { data, error: feedError } = await supabase
    .from("comment_feed")
    .select("*")
    .eq("id", inserted.id)
    .single();
  throwOnDatabaseError(feedError);
  res.status(201).json(data);
});

app.get("/api/posts/:postId/likes", async (req, res) => {
  const supabase = getSupabase(req);
  const postId = getParam(req, "postId");
  const [countResult, likedResult] = await Promise.all([
    supabase
      .from("post_likes")
      .select("post_id", { count: "exact", head: true })
      .eq("post_id", postId),
    supabase
      .from("post_likes")
      .select("post_id")
      .eq("post_id", postId)
      .eq("user_id", getUserId(req))
      .maybeSingle(),
  ]);
  throwOnDatabaseError(countResult.error);
  throwOnDatabaseError(likedResult.error);
  res.json({ count: countResult.count ?? 0, liked: Boolean(likedResult.data) });
});

app.post("/api/posts/:postId/likes", async (req, res) => {
  const { error } = await getSupabase(req)
    .from("post_likes")
    .upsert(
      { post_id: getParam(req, "postId"), user_id: getUserId(req) },
      { onConflict: "post_id,user_id", ignoreDuplicates: true }
    );
  throwOnDatabaseError(error);
  res.status(204).end();
});

app.delete("/api/posts/:postId/likes", async (req, res) => {
  const { error } = await getSupabase(req)
    .from("post_likes")
    .delete()
    .eq("post_id", getParam(req, "postId"))
    .eq("user_id", getUserId(req));
  throwOnDatabaseError(error);
  res.status(204).end();
});

app.get("/api/saved-posts", async (req, res) => {
  const supabase = getSupabase(req);
  const { data: saved, error } = await supabase
    .from("saved_posts")
    .select("post_id")
    .eq("user_id", getUserId(req))
    .order("created_at", { ascending: false });
  throwOnDatabaseError(error);
  const postIds = (saved ?? []).map((item) => item.post_id);
  if (!postIds.length) {
    res.json([]);
    return;
  }
  const { data: posts, error: postsError } = await supabase
    .from("post_feed")
    .select("*")
    .in("id", postIds);
  throwOnDatabaseError(postsError);
  const byId = new Map((posts ?? []).map((post) => [post.id, post]));
  const orderedPosts = postIds.map((id) => byId.get(id)).filter((post) => post !== undefined);
  res.json(await signPrivateCommunityImages(req, orderedPosts));
});

app.post("/api/posts/:postId/save", async (req, res) => {
  const { error } = await getSupabase(req)
    .from("saved_posts")
    .upsert(
      { post_id: getParam(req, "postId"), user_id: getUserId(req) },
      { onConflict: "post_id,user_id", ignoreDuplicates: true }
    );
  throwOnDatabaseError(error);
  res.status(204).end();
});

app.delete("/api/posts/:postId/save", async (req, res) => {
  const { error } = await getSupabase(req)
    .from("saved_posts")
    .delete()
    .eq("post_id", getParam(req, "postId"))
    .eq("user_id", getUserId(req));
  throwOnDatabaseError(error);
  res.status(204).end();
});

app.get("/api/stories", async (req, res) => {
  const { data, error } = await getSupabase(req)
    .from("stories")
    .select("*")
    .gt("expires_at", new Date().toISOString())
    .order("created_at", { ascending: false })
    .limit(100);
  throwOnDatabaseError(error);
  res.json(data);
});

app.post("/api/stories", async (req, res) => {
  const body = getBody(req);
  const content = optionalString(body, "content", 1000);
  const mediaUrl = optionalUrl(body, "media_url");
  if (!content && !mediaUrl) {
    throw new ApiError(400, "Provide story content, a media_url, or both.");
  }
  const { data, error } = await getSupabase(req)
    .from("stories")
    .insert({
      author_id: getUserId(req),
      content,
      media_url: mediaUrl,
    })
    .select()
    .single();
  throwOnDatabaseError(error);
  res.status(201).json(data);
});

app.delete("/api/stories/:storyId", async (req, res) => {
  const { error } = await getSupabase(req)
    .from("stories")
    .delete()
    .eq("id", getParam(req, "storyId"))
    .eq("author_id", getUserId(req));
  throwOnDatabaseError(error);
  res.status(204).end();
});

app.get("/api/rooms/:roomId/messages", async (req, res) => {
  const { data, error } = await getSupabase(req)
    .from("room_messages")
    .select("*")
    .eq("room_id", getParam(req, "roomId"))
    .order("created_at", { ascending: false })
    .limit(100);
  throwOnDatabaseError(error);
  res.json(data?.reverse() ?? []);
});

app.post("/api/rooms/:roomId/messages", async (req, res) => {
  const { data, error } = await getSupabase(req)
    .from("room_messages")
    .insert({
      room_id: getParam(req, "roomId"),
      author_id: getUserId(req),
      content: requiredString(getBody(req), "content", 2000),
    })
    .select()
    .single();
  throwOnDatabaseError(error);
  res.status(201).json(data);
});

app.get("/api/conversations", async (req, res) => {
  const { data, error } = await getSupabase(req)
    .from("conversation_feed")
    .select("*")
    .or(`user_one.eq.${getUserId(req)},user_two.eq.${getUserId(req)}`)
    .order("updated_at", { ascending: false })
    .limit(100);
  throwOnDatabaseError(error);
  res.json(data);
});

app.post("/api/conversations", async (req, res) => {
  const username = requiredString(getBody(req), "username", 30).replace(/^@/, "").toLowerCase();
  if (!/^[a-z0-9_]{3,30}$/.test(username)) {
    throw new ApiError(400, "username must contain 3-30 lowercase letters, numbers, or underscores.");
  }
  const supabase = getSupabase(req);
  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("user_id")
    .eq("username", username)
    .maybeSingle();
  throwOnDatabaseError(profileError);
  if (!profile) {
    throw new ApiError(404, "No traveler has that username.");
  }
  const currentUserId = getUserId(req);
  if (profile.user_id === currentUserId) {
    throw new ApiError(400, "You cannot start a conversation with yourself.");
  }
  const [userOne, userTwo] = currentUserId < profile.user_id
    ? [currentUserId, profile.user_id]
    : [profile.user_id, currentUserId];
  const { data: existing, error: existingError } = await supabase
    .from("conversations")
    .select("id")
    .eq("user_one", userOne)
    .eq("user_two", userTwo)
    .maybeSingle();
  throwOnDatabaseError(existingError);
  if (existing) {
    res.json({ id: existing.id });
    return;
  }
  const { data, error } = await supabase
    .from("conversations")
    .insert({ user_one: userOne, user_two: userTwo, created_by: currentUserId })
    .select("id")
    .single();
  throwOnDatabaseError(error);
  res.status(201).json(data);
});

app.get("/api/conversations/:conversationId/messages", async (req, res) => {
  const { data, error } = await getSupabase(req)
    .from("direct_messages")
    .select("*")
    .eq("conversation_id", getParam(req, "conversationId"))
    .order("created_at", { ascending: false })
    .limit(100);
  throwOnDatabaseError(error);
  res.json(data?.reverse() ?? []);
});

app.post("/api/conversations/:conversationId/messages", async (req, res) => {
  const { data, error } = await getSupabase(req)
    .from("direct_messages")
    .insert({
      conversation_id: getParam(req, "conversationId"),
      sender_id: getUserId(req),
      content: requiredString(getBody(req), "content", 2000),
    })
    .select()
    .single();
  throwOnDatabaseError(error);
  res.status(201).json(data);
});

app.post("/api/profiles/:userId/follow", async (req, res) => {
  const followingId = getParam(req, "userId");
  const followerId = getUserId(req);
  if (followingId === followerId) {
    throw new ApiError(400, "You cannot follow your own profile.");
  }
  const { error } = await getSupabase(req)
    .from("follows")
    .upsert(
      { follower_id: followerId, following_id: followingId },
      { onConflict: "follower_id,following_id", ignoreDuplicates: true }
    );
  throwOnDatabaseError(error);
  res.status(204).end();
});

app.delete("/api/profiles/:userId/follow", async (req, res) => {
  const { error } = await getSupabase(req)
    .from("follows")
    .delete()
    .eq("follower_id", getUserId(req))
    .eq("following_id", getParam(req, "userId"));
  throwOnDatabaseError(error);
  res.status(204).end();
});

app.get("/api/users", async (req, res) => {
  const search = req.query.search;
  if (search !== undefined && typeof search !== "string") {
    throw new ApiError(400, "search must be a single string.");
  }
  const searchTerm = search?.trim() ?? "";
  if (searchTerm.length > 80) {
    throw new ApiError(400, "search must be at most 80 characters.");
  }

  const supabase = getSupabase(req);
  const userId = getUserId(req);
  const { data: profiles, error: profilesError } = await supabase.rpc(
    "discover_profiles",
    { search_term: searchTerm }
  );
  throwOnDatabaseError(profilesError);
  type DiscoveredProfile = {
    user_id: string;
    username: string;
    display_name: string;
    bio: string | null;
    location: string | null;
    avatar_url: string | null;
    cover_url: string | null;
    interests: string[];
    created_at: string;
  };
  const discoveredProfiles: DiscoveredProfile[] = profiles ?? [];
  if (!discoveredProfiles.length) {
    res.json([]);
    return;
  }

  const { data: relationships, error: relationshipsError } = await supabase
    .from("friend_requests")
    .select("id, requester_id, recipient_id, status")
    .or(`requester_id.eq.${userId},recipient_id.eq.${userId}`);
  throwOnDatabaseError(relationshipsError);

  const relationshipByUser = new Map(
    (relationships ?? []).map((relationship) => [
      relationship.requester_id === userId
        ? relationship.recipient_id
        : relationship.requester_id,
      relationship,
    ])
  );
  res.json(discoveredProfiles.map((profile) => {
    const relationship = relationshipByUser.get(profile.user_id);
    const status = relationship?.status === "accepted"
      ? "friends"
      : relationship?.status === "pending"
        ? relationship.requester_id === userId
          ? "outgoing_pending"
          : "incoming_pending"
        : "none";
    return {
      ...profile,
      relationship: {
        status,
        request_id: relationship?.status === "pending" ? relationship.id : null,
      },
    };
  }));
});

app.get("/api/friends", async (req, res) => {
  const supabase = getSupabase(req);
  const userId = getUserId(req);
  const { data: relationships, error: relationshipsError } = await supabase
    .from("friend_requests")
    .select("id, requester_id, recipient_id, status, created_at")
    .or(`requester_id.eq.${userId},recipient_id.eq.${userId}`)
    .order("updated_at", { ascending: false });
  throwOnDatabaseError(relationshipsError);

  const records = relationships ?? [];
  const profileIds = [...new Set(records.map((record) =>
    record.requester_id === userId ? record.recipient_id : record.requester_id
  ))];
  const { data: profiles, error: profilesError } = profileIds.length
    ? await supabase
      .from("profiles")
      .select("user_id, username, display_name, bio, location, avatar_url")
      .in("user_id", profileIds)
    : { data: [], error: null };
  throwOnDatabaseError(profilesError);
  const profileById = new Map((profiles ?? []).map((profile) => [profile.user_id, profile]));
  const entries = records.flatMap((record) => {
    const profileId = record.requester_id === userId
      ? record.recipient_id
      : record.requester_id;
    const profile = profileById.get(profileId);
    return profile ? [{ request_id: record.id, profile, created_at: record.created_at }] : [];
  });

  res.json({
    friends: entries.filter((entry) =>
      records.find((record) => record.id === entry.request_id)?.status === "accepted"
    ),
    incoming: entries.filter((entry) =>
      records.find((record) => record.id === entry.request_id)?.status === "pending"
      && records.find((record) => record.id === entry.request_id)?.recipient_id === userId
    ),
    outgoing: entries.filter((entry) =>
      records.find((record) => record.id === entry.request_id)?.status === "pending"
      && records.find((record) => record.id === entry.request_id)?.requester_id === userId
    ),
  });
});

app.post("/api/friend-requests", async (req, res) => {
  const recipientId = requiredString(getBody(req), "recipient_id", 36);
  if (!/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(recipientId)) {
    throw new ApiError(400, "recipient_id must be a UUID.");
  }
  const { data, error } = await getSupabase(req).rpc("send_friend_request", {
    target_user_id: recipientId,
  });
  throwOnDatabaseError(error);
  res.status(201).json({ id: data });
});

app.delete("/api/friend-requests/:requestId", async (req, res) => {
  const { error } = await getSupabase(req).rpc("cancel_friend_request", {
    target_request_id: getParam(req, "requestId"),
  });
  throwOnDatabaseError(error);
  res.status(204).end();
});

app.post("/api/friend-requests/:requestId/respond", async (req, res) => {
  const accept = getBody(req).accept;
  if (typeof accept !== "boolean") {
    throw new ApiError(400, "accept must be a boolean.");
  }
  const { error } = await getSupabase(req).rpc("respond_to_friend_request", {
    target_request_id: getParam(req, "requestId"),
    accept_request: accept,
  });
  throwOnDatabaseError(error);
  res.status(204).end();
});

app.delete("/api/friends/:userId", async (req, res) => {
  const { error } = await getSupabase(req).rpc("remove_friend", {
    target_user_id: getParam(req, "userId"),
  });
  throwOnDatabaseError(error);
  res.status(204).end();
});

app.get("/api/posts/:postId", async (req, res) => {
  const { data, error } = await getSupabase(req)
    .from("post_feed")
    .select("*")
    .eq("id", getParam(req, "postId"))
    .maybeSingle();
  throwOnDatabaseError(error);
  if (!data) {
    throw new ApiError(404, "Post not found.");
  }
  const [postWithSignedImage] = await signPrivateCommunityImages(req, [data]);
  res.json(postWithSignedImage);
});

app.put("/api/posts/:postId", async (req, res) => {
  const body = getBody(req);
  const updates: Record<string, unknown> = {
    updated_at: new Date().toISOString(),
  };
  if (body.content !== undefined) {
    updates.content = requiredString(body, "content", 2000);
  }
  if (body.location !== undefined) {
    updates.location = optionalString(body, "location", 120);
  }
  if (body.image_url !== undefined) {
    updates.image_url = optionalPostImage(body, "image_url");
  }
  if (Object.keys(updates).length === 1) {
    throw new ApiError(400, "Provide at least one post field to update.");
  }
  const { data, error } = await getSupabase(req)
    .from("posts")
    .update(updates)
    .eq("id", getParam(req, "postId"))
    .eq("author_id", getUserId(req))
    .select()
    .maybeSingle();
  throwOnDatabaseError(error);
  if (!data) {
    throw new ApiError(404, "Post not found or you do not have permission to edit it.");
  }
  res.json(data);
});

app.delete("/api/posts/:postId", async (req, res) => {
  const { data, error } = await getSupabase(req)
    .from("posts")
    .delete()
    .eq("id", getParam(req, "postId"))
    .select("id")
    .maybeSingle();
  throwOnDatabaseError(error);
  if (!data) {
    throw new ApiError(404, "Post not found or you do not have permission to delete it.");
  }
  res.status(204).end();
});

app.put("/api/posts/:postId/comments/:commentId", async (req, res) => {
  const { data, error } = await getSupabase(req)
    .from("comments")
    .update({
      content: requiredString(getBody(req), "content", 1000),
      updated_at: new Date().toISOString(),
    })
    .eq("id", getParam(req, "commentId"))
    .eq("post_id", getParam(req, "postId"))
    .eq("author_id", getUserId(req))
    .select()
    .maybeSingle();
  throwOnDatabaseError(error);
  if (!data) {
    throw new ApiError(404, "Comment not found or you do not have permission to edit it.");
  }
  res.json(data);
});

app.delete("/api/posts/:postId/comments/:commentId", async (req, res) => {
  const { data, error } = await getSupabase(req)
    .from("comments")
    .delete()
    .eq("id", getParam(req, "commentId"))
    .eq("post_id", getParam(req, "postId"))
    .select("id")
    .maybeSingle();
  throwOnDatabaseError(error);
  if (!data) {
    throw new ApiError(404, "Comment not found or you do not have permission to delete it.");
  }
  res.status(204).end();
});

app.get("/api/profiles/:userId", async (req, res) => {
  const userId = getParam(req, "userId");
  const supabase = getSupabase(req);
  let { data: currentProfile, error: currentProfileError } = await supabase
    .from("profiles")
    .select("*")
    .eq("user_id", userId)
    .maybeSingle();
  throwOnDatabaseError(currentProfileError);
  if (!currentProfile && userId === getUserId(req)) {
    const { data: authData, error: authError } = await supabase.auth.getUser();
    if (authError) {
      throw authError;
    }
    if (authData.user) {
      const metadata = authData.user.user_metadata ?? {};
      const requestedUsername = typeof metadata.username === "string"
        ? metadata.username.toLowerCase()
        : "";
      let username = /^[a-z0-9_]{3,30}$/.test(requestedUsername)
        ? requestedUsername
        : `traveler_${userId.slice(0, 8)}`;
      const { data: usernameOwner, error: usernameError } = await supabase
        .from("profiles")
        .select("user_id")
        .eq("username", username)
        .maybeSingle();
      throwOnDatabaseError(usernameError);
      if (usernameOwner && usernameOwner.user_id !== userId) {
        username = `traveler_${userId.slice(0, 8)}`;
      }
      const displayName = typeof metadata.full_name === "string" && metadata.full_name.trim()
        ? metadata.full_name.trim().slice(0, 80)
        : authData.user.email?.split("@")[0]?.slice(0, 80) || "Traveler";
      const { data, error } = await supabase
        .from("profiles")
        .upsert({
          user_id: userId,
          username,
          display_name: displayName,
          bio: typeof metadata.bio === "string" ? metadata.bio.slice(0, 300) : null,
          location: typeof metadata.location === "string" ? metadata.location.slice(0, 120) : null,
          interests: Array.isArray(metadata.interests)
            ? metadata.interests.filter((interest: unknown): interest is string => typeof interest === "string").slice(0, 30)
            : [],
        }, { onConflict: "user_id", ignoreDuplicates: true })
        .select()
        .maybeSingle();
      throwOnDatabaseError(error);
      currentProfile = data;
    }
  }
  const viewerId = getUserId(req);
  const isOwnProfile = userId === viewerId;
  const [
    postsResult,
    postCountResult,
    followersResult,
    followingResult,
    followResult,
    membershipsResult,
    commentsResult,
    savedPostsResult,
    communityMembershipsResult,
  ] =
    await Promise.all([
      supabase
        .from("post_feed")
        .select("*")
        .eq("author_id", userId)
        .order("created_at", { ascending: false })
        .limit(50),
      supabase
        .from("posts")
        .select("id", { count: "exact", head: true })
        .eq("author_id", userId),
      supabase
        .from("follows")
        .select("follower_id", { count: "exact", head: true })
        .eq("following_id", userId),
      supabase
        .from("follows")
        .select("following_id", { count: "exact", head: true })
        .eq("follower_id", userId),
      supabase
        .from("follows")
        .select("follower_id")
        .eq("follower_id", getUserId(req))
        .eq("following_id", userId)
        .maybeSingle(),
      supabase
        .from("room_members")
        .select("room_id")
        .eq("user_id", userId),
      supabase
        .from("comment_feed")
        .select("id, post_id, content, created_at")
        .eq("author_id", userId)
        .order("created_at", { ascending: false })
        .limit(30),
      isOwnProfile
        ? supabase
          .from("saved_posts")
          .select("post_id, created_at")
          .eq("user_id", userId)
          .order("created_at", { ascending: false })
          .limit(30)
        : Promise.resolve({ data: [], error: null }),
      supabase
        .from("community_members")
        .select("community_id")
        .eq("user_id", userId)
        .limit(100),
    ]);
  throwOnDatabaseError(postsResult.error);
  throwOnDatabaseError(postCountResult.error);
  throwOnDatabaseError(followersResult.error);
  throwOnDatabaseError(followingResult.error);
  throwOnDatabaseError(followResult.error);
  throwOnDatabaseError(membershipsResult.error);
  throwOnDatabaseError(commentsResult.error);
  throwOnDatabaseError(savedPostsResult.error);
  throwOnDatabaseError(communityMembershipsResult.error);
  if (!currentProfile) {
    throw new ApiError(404, "Profile not found.");
  }
  const roomIds = (membershipsResult.data ?? []).map((membership) => membership.room_id);
  const { data: joinedRooms, error: roomsError } = roomIds.length
    ? await supabase
      .from("rooms")
      .select("id, name, destination, departure_date, return_date, cover_url, is_public")
      .in("id", roomIds)
      .order("departure_date")
    : { data: [], error: null };
  throwOnDatabaseError(roomsError);

  const [friendshipsResult, outgoingRequestResult, incomingRequestResult] = await Promise.all([
    supabase
      .from("friend_requests")
      .select("requester_id, recipient_id")
      .eq("status", "accepted")
      .or(`requester_id.eq.${userId},recipient_id.eq.${userId}`),
    supabase
      .from("friend_requests")
      .select("id")
      .eq("requester_id", viewerId)
      .eq("recipient_id", userId)
      .eq("status", "pending")
      .maybeSingle(),
    supabase
      .from("friend_requests")
      .select("id")
      .eq("requester_id", userId)
      .eq("recipient_id", viewerId)
      .eq("status", "pending")
      .maybeSingle(),
  ]);
  throwOnDatabaseError(friendshipsResult.error);
  throwOnDatabaseError(outgoingRequestResult.error);
  throwOnDatabaseError(incomingRequestResult.error);
  const friendIds = (friendshipsResult.data ?? []).map((friendship) =>
    friendship.requester_id === userId
      ? friendship.recipient_id
      : friendship.requester_id
  );
  const { data: friendProfiles, error: friendProfilesError } = friendIds.length
    ? await supabase
      .from("profiles")
      .select("user_id, username, display_name, avatar_url, location")
      .in("user_id", friendIds)
      .order("display_name")
    : { data: [], error: null };
  throwOnDatabaseError(friendProfilesError);
  const savedPostIds = (savedPostsResult.data ?? []).map((savedPost) => savedPost.post_id);
  const communityIds = (communityMembershipsResult.data ?? []).map((membership) => membership.community_id);
  const [savedPostsQuery, communitiesQuery] = await Promise.all([
    savedPostIds.length
      ? supabase.from("post_feed").select("*").in("id", savedPostIds)
      : Promise.resolve({ data: [], error: null }),
    communityIds.length
      ? supabase.from("communities").select("id, slug, name, city").in("id", communityIds)
      : Promise.resolve({ data: [], error: null }),
  ]);
  throwOnDatabaseError(savedPostsQuery.error);
  throwOnDatabaseError(communitiesQuery.error);
  const savedOrder = new Map(savedPostIds.map((id, index) => [id, index]));
  const savedPosts = (savedPostsQuery.data ?? [])
    .sort((left, right) => (savedOrder.get(left.id) ?? 0) - (savedOrder.get(right.id) ?? 0));
  const acceptedFriend = friendIds.includes(viewerId);
  if (
    userId !== viewerId &&
    (currentProfile.profile_visibility === "private" ||
      (currentProfile.profile_visibility === "friends" && !acceptedFriend))
  ) {
    throw new ApiError(403, "This profile is only visible to its owner or accepted friends.");
  }
  const relationship = userId === viewerId
    ? { status: "self", request_id: null }
    : acceptedFriend
      ? { status: "friends", request_id: null }
      : outgoingRequestResult.data
        ? { status: "outgoing_pending", request_id: outgoingRequestResult.data.id }
        : incomingRequestResult.data
          ? { status: "incoming_pending", request_id: incomingRequestResult.data.id }
          : { status: "none", request_id: null };

  res.json({
    profile: currentProfile,
    posts: await signPrivateCommunityImages(req, postsResult.data),
    posts_count: postCountResult.count ?? 0,
    followers_count: followersResult.count ?? 0,
    following_count: followingResult.count ?? 0,
    is_following: Boolean(followResult.data),
    joined_rooms: joinedRooms ?? [],
    friends: friendProfiles ?? [],
    friends_count: friendIds.length,
    comments: commentsResult.data ?? [],
    saved_posts: await signPrivateCommunityImages(req, savedPosts),
    joined_communities: communitiesQuery.data ?? [],
    relationship,
  });
});

app.put("/api/profile", async (req, res) => {
  const body = getBody(req);
  const username = requiredString(body, "username", 30).toLowerCase();
  if (!/^[a-z0-9_]{3,30}$/.test(username)) {
    throw new ApiError(400, "username must contain 3-30 lowercase letters, numbers, or underscores.");
  }
  const travelExperience = body.travel_experience;
  if (travelExperience !== undefined && travelExperience !== null &&
    !["beginner", "intermediate", "experienced", "expert"].includes(String(travelExperience))) {
    throw new ApiError(400, "travel_experience must be beginner, intermediate, experienced, or expert.");
  }
  const profileVisibility = body.profile_visibility ?? "public";
  if (!["public", "friends", "private"].includes(String(profileVisibility))) {
    throw new ApiError(400, "profile_visibility must be public, friends, or private.");
  }
  const profile = {
    user_id: getUserId(req),
    username,
    display_name: requiredString(body, "display_name", 80),
    bio: optionalString(body, "bio", 300),
    location: optionalString(body, "location", 120),
    avatar_url: optionalUrl(body, "avatar_url"),
    cover_url: optionalUrl(body, "cover_url"),
    interests: stringArray(body, "interests", 30, 40),
    favorite_destinations: stringArray(body, "favorite_destinations", 30, 80),
    languages_spoken: stringArray(body, "languages_spoken", 20, 60),
    travel_experience: travelExperience ?? null,
    travel_style: optionalString(body, "travel_style", 120),
    social_links: socialLinks(body),
    website_url: optionalUrl(body, "website_url"),
    profile_visibility: profileVisibility,
    updated_at: new Date().toISOString(),
  };
  const { data, error } = await getSupabase(req)
    .from("profiles")
    .upsert(profile, { onConflict: "user_id" })
    .select()
    .single();
  throwOnDatabaseError(error);
  res.json(data);
});

app.get("/api/communities", async (req, res) => {
  const supabase = getSupabase(req);
  const { data, error } = await supabase
    .from("communities")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(100);
  throwOnDatabaseError(error);
  const { data: memberships, error: membershipError } = await supabase
    .from("community_members")
    .select("community_id, role")
    .eq("user_id", getUserId(req));
  throwOnDatabaseError(membershipError);
  const membershipByCommunity = new Map(
    (memberships ?? []).map((membership) => [membership.community_id, membership.role])
  );
  res.json((data ?? []).map((community) => ({
    ...community,
    is_member: membershipByCommunity.has(community.id),
    membership_role: membershipByCommunity.get(community.id) ?? null,
  })));
});

app.get("/api/communities/:slug", async (req, res) => {
  const slug = req.params.slug;
  if (!slug || Array.isArray(slug) || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) {
    throw new ApiError(400, "A valid community slug is required.");
  }
  const supabase = getSupabase(req);
  const { data, error } = await supabase
    .from("communities")
    .select("*")
    .eq("slug", slug)
    .maybeSingle();
  throwOnDatabaseError(error);
  if (!data) {
    throw new ApiError(404, "Community not found.");
  }
  const [{ data: membership, error: membershipError }, { data: memberCount, error: countError }] =
    await Promise.all([
      supabase
        .from("community_members")
        .select("role")
        .eq("community_id", data.id)
        .eq("user_id", getUserId(req))
        .maybeSingle(),
      supabase.rpc("community_member_count", { target_community_id: data.id }),
    ]);
  throwOnDatabaseError(membershipError);
  throwOnDatabaseError(countError);
  res.json({
    ...data,
    is_member: Boolean(membership),
    membership_role: membership?.role ?? null,
    member_count: memberCount ?? 0,
  });
});

app.get("/api/communities/:communityId/posts", async (req, res) => {
  const { data, error } = await getSupabase(req)
    .from("post_feed")
    .select("*")
    .eq("community_id", getParam(req, "communityId"))
    .order("created_at", { ascending: false })
    .limit(50);
  throwOnDatabaseError(error);
  res.json(await signPrivateCommunityImages(req, data));
});

app.post("/api/communities/:communityId/membership", async (req, res) => {
  const { error } = await getSupabase(req)
    .from("community_members")
    .upsert(
      { community_id: getParam(req, "communityId"), user_id: getUserId(req), role: "member" },
      { onConflict: "community_id,user_id", ignoreDuplicates: true }
    );
  throwOnDatabaseError(error);
  res.status(204).end();
});

app.delete("/api/communities/:communityId/membership", async (req, res) => {
  const supabase = getSupabase(req);
  const communityId = getParam(req, "communityId");
  const { data: membership, error: membershipError } = await supabase
    .from("community_members")
    .select("role")
    .eq("community_id", communityId)
    .eq("user_id", getUserId(req))
    .maybeSingle();
  throwOnDatabaseError(membershipError);
  if (membership?.role === "owner") {
    throw new ApiError(403, "Community owners cannot leave their own community.");
  }
  const { error } = await supabase
    .from("community_members")
    .delete()
    .eq("community_id", communityId)
    .eq("user_id", getUserId(req));
  throwOnDatabaseError(error);
  res.status(204).end();
});

app.post("/api/communities", async (req, res) => {
  const body = getBody(req);
  const slug = requiredString(body, "slug", 60).toLowerCase();
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) {
    throw new ApiError(400, "slug must contain lowercase letters, numbers, and single hyphens.");
  }
  const isPrivate = optionalBoolean(body, "is_private") ?? false;
  const category = optionalString(body, "category", 40);
  const rules = optionalString(body, "rules", 2000);
  const tagsValue = body.tags;
  const tags = tagsValue === undefined
    ? []
    : Array.isArray(tagsValue)
      ? tagsValue
        .filter((tag): tag is string => typeof tag === "string")
        .map((tag) => tag.trim())
        .filter(Boolean)
        .slice(0, 12)
        .map((tag) => tag.slice(0, 30))
      : null;
  if (tags === null) throw new ApiError(400, "tags must be an array of strings.");
  const themeColor = typeof body.theme_color === "string" &&
    /^#[\da-f]{6}$/i.test(body.theme_color)
    ? body.theme_color
    : "#512c58";
  const { data, error } = await getSupabase(req)
    .from("communities")
    .insert({
      creator_id: getUserId(req),
      slug,
      name: requiredString(body, "name", 80),
      city: requiredString(body, "city", 120),
      description: optionalString(body, "description", 500),
      image_url: optionalUrl(body, "image_url"),
      is_private: isPrivate,
      category,
      tags,
      rules,
      theme_color: themeColor,
    })
    .select()
    .single();
  throwOnDatabaseError(error);
  res.status(201).json(data);
});

async function getCommunityManagementRole(req: Request, communityId: string) {
  const supabase = getSupabase(req);
  const { data, error } = await supabase
    .from("community_members")
    .select("role")
    .eq("community_id", communityId)
    .eq("user_id", getUserId(req))
    .maybeSingle();
  throwOnDatabaseError(error);
  if (!data || !["owner", "admin", "moderator"].includes(data.role)) {
    throw new ApiError(403, "Community management permission is required.");
  }
  return data.role as "owner" | "admin" | "moderator";
}

app.put("/api/communities/:communityId", async (req, res) => {
  const communityId = getParam(req, "communityId");
  await getCommunityManagementRole(req, communityId);
  const body = getBody(req);
  const tagsValue = body.tags;
  let tags: string[] | undefined;
  if (tagsValue !== undefined) {
    if (!Array.isArray(tagsValue)) throw new ApiError(400, "tags must be an array of strings.");
    tags = tagsValue
      .filter((tag): tag is string => typeof tag === "string")
      .map((tag) => tag.trim())
      .filter(Boolean)
      .slice(0, 12)
      .map((tag) => tag.slice(0, 30));
  }
  const updates: Record<string, unknown> = {};
  if (body.name !== undefined) updates.name = requiredString(body, "name", 80);
  if (body.slug !== undefined) {
    const slug = requiredString(body, "slug", 60).toLowerCase();
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) {
      throw new ApiError(400, "slug must contain lowercase letters, numbers, and single hyphens.");
    }
    updates.slug = slug;
  }
  if (body.city !== undefined) updates.city = requiredString(body, "city", 120);
  if (body.description !== undefined) updates.description = optionalString(body, "description", 500);
  if (body.image_url !== undefined) updates.image_url = optionalUrl(body, "image_url");
  if (body.is_private !== undefined) {
    const isPrivate = optionalBoolean(body, "is_private");
    if (isPrivate === null) throw new ApiError(400, "is_private must be a boolean.");
    updates.is_private = isPrivate;
  }
  if (body.category !== undefined) updates.category = optionalString(body, "category", 40);
  if (tags !== undefined) updates.tags = tags;
  if (body.rules !== undefined) updates.rules = optionalString(body, "rules", 2000);
  if (body.theme_color !== undefined) {
    if (typeof body.theme_color !== "string" || !/^#[\da-f]{6}$/i.test(body.theme_color)) {
      throw new ApiError(400, "theme_color must be a 6-digit hex color.");
    }
    updates.theme_color = body.theme_color;
  }
  if (!Object.keys(updates).length) throw new ApiError(400, "No community changes were provided.");
  const { data, error } = await getSupabase(req)
    .from("communities")
    .update(updates)
    .eq("id", communityId)
    .select()
    .single();
  throwOnDatabaseError(error);
  res.json(data);
});

app.get("/api/communities/:communityId/members", async (req, res) => {
  const communityId = getParam(req, "communityId");
  await getCommunityManagementRole(req, communityId);
  const supabase = getSupabase(req);
  const { data: memberships, error } = await supabase
    .from("community_members")
    .select("user_id, role, created_at")
    .eq("community_id", communityId)
    .order("created_at");
  throwOnDatabaseError(error);
  const userIds = (memberships ?? []).map((membership) => membership.user_id);
  const { data: profiles, error: profilesError } = userIds.length
    ? await supabase
      .from("profiles")
      .select("user_id, username, display_name, avatar_url")
      .in("user_id", userIds)
    : { data: [], error: null };
  throwOnDatabaseError(profilesError);
  const profileById = new Map((profiles ?? []).map((profile) => [profile.user_id, profile]));
  res.json((memberships ?? []).map((membership) => ({
    ...membership,
    profile: profileById.get(membership.user_id) ?? null,
  })));
});

app.put("/api/communities/:communityId/members/:memberId", async (req, res) => {
  const communityId = getParam(req, "communityId");
  const managerRole = await getCommunityManagementRole(req, communityId);
  const memberId = getParam(req, "memberId");
  const role = requiredString(getBody(req), "role", 20).toLowerCase();
  const allowed = managerRole === "owner"
    ? ["admin", "moderator", "member"]
    : managerRole === "admin"
      ? ["moderator", "member"]
      : ["member"];
  if (!allowed.includes(role)) throw new ApiError(403, "That member role cannot be assigned.");
  const { data: target, error: targetError } = await getSupabase(req)
    .from("community_members")
    .select("role")
    .eq("community_id", communityId)
    .eq("user_id", memberId)
    .maybeSingle();
  throwOnDatabaseError(targetError);
  if (!target) throw new ApiError(404, "Community member not found.");
  if (target.role === "owner") throw new ApiError(403, "The community owner cannot be changed.");
  const { error } = await getSupabase(req)
    .from("community_members")
    .update({ role })
    .eq("community_id", communityId)
    .eq("user_id", memberId);
  throwOnDatabaseError(error);
  res.status(204).end();
});

app.delete("/api/communities/:communityId/members/:memberId", async (req, res) => {
  const communityId = getParam(req, "communityId");
  await getCommunityManagementRole(req, communityId);
  const memberId = getParam(req, "memberId");
  const supabase = getSupabase(req);
  const { data: target, error: targetError } = await supabase
    .from("community_members")
    .select("role")
    .eq("community_id", communityId)
    .eq("user_id", memberId)
    .maybeSingle();
  throwOnDatabaseError(targetError);
  if (!target) throw new ApiError(404, "Community member not found.");
  if (target.role === "owner") throw new ApiError(403, "The community owner cannot be removed.");
  const { error } = await supabase
    .from("community_members")
    .delete()
    .eq("community_id", communityId)
    .eq("user_id", memberId);
  throwOnDatabaseError(error);
  res.status(204).end();
});

function optionalNumber(
  body: Record<string, unknown>,
  key: string,
  min: number,
  max: number
): number | null {
  const value = body[key];
  if (value === undefined || value === null || value === "") {
    return null;
  }
  if (typeof value !== "number" || !Number.isFinite(value) || value < min || value > max) {
    throw new ApiError(400, `${key} must be a number between ${min} and ${max}.`);
  }
  return value;
}

function optionalDate(body: Record<string, unknown>, key: string): string | null {
  const value = body[key];
  if (value === undefined || value === null || value === "") {
    return null;
  }
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value) ||
    Number.isNaN(Date.parse(`${value}T00:00:00Z`)) ||
    new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) !== value) {
    throw new ApiError(400, `${key} must be a valid YYYY-MM-DD date.`);
  }
  return value;
}

app.get("/api/rooms", async (req, res) => {
  const supabase = getSupabase(req);
  const minBudget = typeof req.query.minBudget === "string" ? Number(req.query.minBudget) : null;
  const maxBudget = typeof req.query.maxBudget === "string" ? Number(req.query.maxBudget) : null;
  if ((minBudget !== null && (!Number.isFinite(minBudget) || minBudget < 0)) ||
    (maxBudget !== null && (!Number.isFinite(maxBudget) || maxBudget < 0)) ||
    (minBudget !== null && maxBudget !== null && minBudget > maxBudget)) {
    throw new ApiError(400, "Budget filters must be non-negative numbers and minBudget cannot exceed maxBudget.");
  }
  const dateFilter: Record<string, unknown> = {
    earliest: typeof req.query.earliest === "string" ? req.query.earliest : null,
    latest: typeof req.query.latest === "string" ? req.query.latest : null,
  };
  const earliest = optionalDate(dateFilter, "earliest");
  const latest = optionalDate(dateFilter, "latest");
  if (earliest && latest && latest < earliest) {
    throw new ApiError(400, "latest must be on or after earliest.");
  }
  const { data, error } = await supabase.rpc("discover_rooms", {
    destination_query: typeof req.query.destination === "string" && req.query.destination.trim()
      ? req.query.destination.trim().slice(0, 100)
      : null,
    category_filter: typeof req.query.category === "string" && req.query.category.trim()
      ? req.query.category.trim().slice(0, 40)
      : null,
    min_budget: minBudget,
    max_budget: maxBudget,
    earliest_departure: earliest,
    latest_departure: latest,
  });
  throwOnDatabaseError(error);
  res.json(data);
});

app.post("/api/rooms", async (req, res) => {
  const body = getBody(req);
  const departureDate = optionalDate(body, "departure_date");
  const returnDate = optionalDate(body, "return_date");
  if (departureDate && returnDate && returnDate < departureDate) {
    throw new ApiError(400, "return_date must be on or after departure_date.");
  }
  const maxMembers = optionalNumber(body, "max_members", 2, 100) ?? 8;
  if (!Number.isInteger(maxMembers)) {
    throw new ApiError(400, "max_members must be a whole number.");
  }
  if (body.is_public !== undefined && typeof body.is_public !== "boolean") {
    throw new ApiError(400, "is_public must be a boolean.");
  }
  const { data, error } = await getSupabase(req).rpc("create_room", {
    p_name: requiredString(body, "name", 80),
    p_description: optionalString(body, "description", 500),
    p_destination: optionalString(body, "destination", 120),
    p_start_location: optionalString(body, "start_location", 120),
    p_departure_date: departureDate,
    p_return_date: returnDate,
    p_budget: optionalNumber(body, "budget", 0, 10000000),
    p_max_members: maxMembers,
    p_category: optionalString(body, "category", 40),
    p_cover_url: optionalUrl(body, "cover_url"),
    p_is_public: body.is_public === undefined ? true : body.is_public,
  });
  throwOnDatabaseError(error);
  if (!data) {
    throw new ApiError(500, "The travel room was not created.");
  }
  res.status(201).json(data);
});

app.get("/api/rooms/:roomId", async (req, res) => {
  const supabase = getSupabase(req);
  const roomId = getParam(req, "roomId");
  const { data: room, error } = await supabase.from("rooms").select("*").eq("id", roomId).maybeSingle();
  throwOnDatabaseError(error);
  if (!room) {
    throw new ApiError(404, "Room not found or you do not have access.");
  }
  const { data: members, error: membersError } = await supabase
    .from("room_members")
    .select("user_id, joined_at")
    .eq("room_id", roomId)
    .order("joined_at");
  throwOnDatabaseError(membersError);
  const memberIds = (members ?? []).map((member) => member.user_id);
  const { data: profiles, error: profilesError } = memberIds.length
    ? await supabase.from("profiles").select("user_id, username, display_name, avatar_url").in("user_id", memberIds)
    : { data: [], error: null };
  throwOnDatabaseError(profilesError);
  const { data: creatorProfile, error: creatorProfileError } = await supabase
    .from("profiles")
    .select("user_id, username, display_name, avatar_url")
    .eq("user_id", room.creator_id)
    .maybeSingle();
  throwOnDatabaseError(creatorProfileError);
  res.json({
    ...room,
    creator_profile: creatorProfile,
    members: (members ?? []).map((member) => ({
      ...member,
      profile: profiles?.find((profile) => profile.user_id === member.user_id) ?? null,
    })),
  });
});

app.post("/api/rooms/:roomId/join", async (req, res) => {
  const supabase = getSupabase(req);
  const roomId = getParam(req, "roomId");
  const { data, error } = await supabase.rpc("request_or_join_room", { target_room_id: roomId });
  throwOnDatabaseError(error);
  res.status(data === "requested" ? 202 : 200).json({ status: data });
});

app.delete("/api/rooms/:roomId/membership", async (req, res) => {
  const { data, error } = await getSupabase(req)
    .from("room_members")
    .delete()
    .eq("room_id", getParam(req, "roomId"))
    .eq("user_id", getUserId(req))
    .select("room_id")
    .maybeSingle();
  throwOnDatabaseError(error);
  if (!data) {
    throw new ApiError(404, "Membership not found or room creator cannot leave their own room.");
  }
  res.status(204).end();
});

app.delete("/api/rooms/:roomId/members/:memberId", async (req, res) => {
  const roomId = getParam(req, "roomId");
  const memberId = getParam(req, "memberId");
  if (memberId === getUserId(req)) {
    throw new ApiError(400, "Room creators cannot remove themselves.");
  }
  const { data, error } = await getSupabase(req)
    .from("room_members")
    .delete()
    .eq("room_id", roomId)
    .eq("user_id", memberId)
    .select("user_id")
    .maybeSingle();
  throwOnDatabaseError(error);
  if (!data) {
    throw new ApiError(404, "Member not found or only the room creator can remove members.");
  }
  res.status(204).end();
});

app.get("/api/rooms/:roomId/invitations", async (req, res) => {
  const { data, error } = await getSupabase(req)
    .from("room_invitations")
    .select("invitee_id, status")
    .eq("room_id", getParam(req, "roomId"))
    .eq("status", "pending");
  throwOnDatabaseError(error);
  res.json(data ?? []);
});

app.post("/api/rooms/:roomId/invitations", async (req, res) => {
  const body = getBody(req);
  const supabase = getSupabase(req);
  let inviteeId: string;
  if (typeof body.invitee_username === "string" && body.invitee_username.trim()) {
    const username = body.invitee_username.trim().replace(/^@/, "").toLowerCase();
    if (!/^[a-z0-9_]{3,30}$/.test(username)) {
      throw new ApiError(400, "invitee_username must be a valid username.");
    }
    const { data: profile, error: profileError } = await supabase
      .from("profiles")
      .select("user_id")
      .eq("username", username)
      .maybeSingle();
    throwOnDatabaseError(profileError);
    if (!profile) {
      throw new ApiError(404, "No traveler has that username.");
    }
    inviteeId = profile.user_id;
  } else {
    inviteeId = requiredString(body, "invitee_id", 36);
    if (!/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(inviteeId)) {
      throw new ApiError(400, "invitee_id must be a UUID.");
    }
  }
  if (inviteeId === getUserId(req)) {
    throw new ApiError(400, "You cannot invite yourself.");
  }
  const { data: membership, error: membershipError } = await supabase
    .from("room_members")
    .select("user_id")
    .eq("room_id", getParam(req, "roomId"))
    .eq("user_id", inviteeId)
    .maybeSingle();
  throwOnDatabaseError(membershipError);
  if (membership) {
    throw new ApiError(409, "This traveler is already a room member.");
  }
  const { data, error } = await supabase
    .from("room_invitations")
    .insert({
      room_id: getParam(req, "roomId"),
      inviter_id: getUserId(req),
      invitee_id: inviteeId,
    })
    .select()
    .single();
  throwOnDatabaseError(error);
  res.status(201).json(data);
});

app.get("/api/invitations", async (req, res) => {
  const { data, error } = await getSupabase(req)
    .from("room_invitations")
    .select("*, rooms(id, name, destination, cover_url, is_public)")
    .eq("invitee_id", getUserId(req))
    .eq("status", "pending")
    .order("created_at", { ascending: false });
  throwOnDatabaseError(error);
  res.json(data);
});

app.post("/api/invitations/:invitationId/respond", async (req, res) => {
  const accepted = getBody(req).accept;
  if (typeof accepted !== "boolean") {
    throw new ApiError(400, "accept must be a boolean.");
  }
  const { error } = await getSupabase(req).rpc("respond_room_invitation", {
    target_invitation_id: getParam(req, "invitationId"),
    accept_invitation: accepted,
  });
  throwOnDatabaseError(error);
  res.status(204).end();
});

app.get("/api/rooms/:roomId/requests", async (req, res) => {
  const supabase = getSupabase(req);
  const { data, error } = await supabase
    .from("room_join_requests")
    .select("*")
    .eq("room_id", getParam(req, "roomId"))
    .eq("status", "pending")
    .order("created_at");
  throwOnDatabaseError(error);
  const userIds = (data ?? []).map((request) => request.user_id);
  const { data: profiles, error: profilesError } = userIds.length
    ? await supabase.from("profiles").select("user_id, username, display_name, avatar_url").in("user_id", userIds)
    : { data: [], error: null };
  throwOnDatabaseError(profilesError);
  res.json((data ?? []).map((request) => ({
    ...request,
    profile: profiles?.find((profile) => profile.user_id === request.user_id) ?? null,
  })));
});

app.post("/api/rooms/:roomId/requests/:requestId/respond", async (req, res) => {
  const approved = getBody(req).approve;
  if (typeof approved !== "boolean") {
    throw new ApiError(400, "approve must be a boolean.");
  }
  const { error } = await getSupabase(req).rpc("resolve_room_join_request", {
    target_request_id: getParam(req, "requestId"),
    target_room_id: getParam(req, "roomId"),
    approve_request: approved,
  });
  throwOnDatabaseError(error);
  res.status(204).end();
});

app.get("/api/notifications", async (req, res) => {
  const { data, error } = await getSupabase(req)
    .from("notifications")
    .select("*")
    .eq("user_id", getUserId(req))
    .order("created_at", { ascending: false })
    .limit(100);
  throwOnDatabaseError(error);
  res.json(data);
});

app.get("/api/notifications/unread-count", async (req, res) => {
  const { count, error } = await getSupabase(req)
    .from("notifications")
    .select("id", { count: "exact", head: true })
    .eq("user_id", getUserId(req))
    .is("read_at", null);
  throwOnDatabaseError(error);
  res.json({ count: count ?? 0 });
});

app.patch("/api/notifications/read", async (req, res) => {
  const body = getBody(req);
  let query = getSupabase(req)
    .from("notifications")
    .update({ read_at: new Date().toISOString() })
    .eq("user_id", getUserId(req))
    .is("read_at", null);
  if (typeof body.id === "string") {
    query = query.eq("id", body.id);
  }
  const { error } = await query;
  throwOnDatabaseError(error);
  res.status(204).end();
});

app.use(
  (error: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (error instanceof ApiError) {
      res.status(error.status).json({ error: error.message });
      return;
    }
    console.error("API request failed:", error);
    res.status(500).json({ error: "An unexpected server error occurred." });
  }
);

app.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
});
