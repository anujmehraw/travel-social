import { supabase } from "./supabase";

const bucket = "travel-social";
const privateCommunityBucket = "community-private-images";
const maxImageSize = 5 * 1024 * 1024;
const imageTypes: Record<string, { type: string; extension: string }> = {
  jpg: { type: "image/jpeg", extension: "jpg" },
  jpeg: { type: "image/jpeg", extension: "jpg" },
  png: { type: "image/png", extension: "png" },
  webp: { type: "image/webp", extension: "webp" },
  gif: { type: "image/gif", extension: "gif" },
};
const privateImagePrefix = "private-community-images:";

function getImageFormat(file: File) {
  const extension = file.name.split(".").pop()?.toLowerCase() ?? "";
  const format = imageTypes[extension];
  const fileType = file.type.toLowerCase() === "image/jpg" ? "image/jpeg" : file.type.toLowerCase();
  if (!format || (fileType && fileType !== format.type)) {
    throw new Error("Choose a JPEG, PNG, WebP, or GIF image.");
  }
  if (file.size > maxImageSize) {
    throw new Error("Images must be 5 MB or smaller.");
  }
  if (file.size === 0) {
    throw new Error("The selected image is empty. Choose another image.");
  }
  return format;
}

async function getUploadUserId(): Promise<string> {
  const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
  if (sessionError) {
    throw new Error(`Could not read the authentication session: ${sessionError.message}`);
  }
  const userId = sessionData.session?.user.id;
  if (!userId) {
    throw new Error("Please sign in again before uploading an image.");
  }
  return userId;
}

export async function uploadImage(file: File, folder: string): Promise<string> {
  const format = getImageFormat(file);
  const userId = await getUploadUserId();

  const path = `${userId}/${folder}/${crypto.randomUUID()}.${format.extension}`;
  const { error } = await supabase.storage.from(bucket).upload(path, file, {
    contentType: format.type,
    upsert: false,
  });
  if (error) {
    throw new Error(`Image upload failed: ${error.message}`);
  }
  return supabase.storage.from(bucket).getPublicUrl(path).data.publicUrl;
}

export async function uploadPrivateCommunityImage(file: File, communityId: string): Promise<string> {
  const format = getImageFormat(file);
  const userId = await getUploadUserId();
  const path = `${userId}/${communityId}/${crypto.randomUUID()}.${format.extension}`;
  const { error } = await supabase.storage.from(privateCommunityBucket).upload(path, file, {
    contentType: format.type,
    upsert: false,
  });
  if (error) {
    throw new Error(`Image upload failed: ${error.message}`);
  }
  return `${privateImagePrefix}${path}`;
}
