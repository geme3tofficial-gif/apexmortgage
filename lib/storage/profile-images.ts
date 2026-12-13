import "server-only";

import { randomUUID } from "node:crypto";
import {
  getProfileImageFormat,
  MAX_PROFILE_IMAGE_SIZE_BYTES,
  PROFILE_IMAGE_CONTENT_TYPES,
} from "@/lib/profile-image";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export const PROFILE_IMAGE_BUCKET = "profile-images";
const signedUrlLifetimeSeconds = 60 * 60;

function isOwnedProfileImagePath(path: string, userId: string) {
  return path.startsWith(`${userId}/`) && !path.includes("..");
}

async function ensurePrivateBucket(
  supabase: ReturnType<typeof createSupabaseAdminClient>,
) {
  const { data: existingBucket, error: getError } =
    await supabase.storage.getBucket(PROFILE_IMAGE_BUCKET);

  if (existingBucket) {
    if (existingBucket.public) {
      throw new Error("The profile image bucket must be private.");
    }

    return;
  }

  if (getError.status !== 404) {
    throw new Error("Could not verify the profile image bucket.", {
      cause: getError,
    });
  }

  const { error: createError } = await supabase.storage.createBucket(
    PROFILE_IMAGE_BUCKET,
    {
      public: false,
      fileSizeLimit: MAX_PROFILE_IMAGE_SIZE_BYTES,
      allowedMimeTypes: [...PROFILE_IMAGE_CONTENT_TYPES],
    },
  );

  if (!createError) return;
  if (createError.status !== 409) {
    throw new Error("Could not create the private profile image bucket.", {
      cause: createError,
    });
  }

  const { data: bucketAfterConflict, error: verifyError } =
    await supabase.storage.getBucket(PROFILE_IMAGE_BUCKET);

  if (verifyError || !bucketAfterConflict || bucketAfterConflict.public) {
    throw new Error("Could not verify the private profile image bucket.", {
      cause: verifyError ?? createError,
    });
  }
}

export async function uploadProfileImage(userId: string, file: File) {
  const format = await getProfileImageFormat(file);

  if (!format) {
    throw new Error("Choose a valid JPEG, PNG, or WebP image smaller than 4 MB.");
  }

  const supabase = createSupabaseAdminClient();
  await ensurePrivateBucket(supabase);

  const path = `${userId}/${randomUUID()}.${format.extension}`;
  const { error } = await supabase.storage
    .from(PROFILE_IMAGE_BUCKET)
    .upload(path, file, {
      cacheControl: String(signedUrlLifetimeSeconds),
      contentType: format.contentType,
      upsert: false,
    });

  if (error) {
    throw new Error("Could not upload the profile image.", { cause: error });
  }

  return path;
}

export async function createProfileImageSignedUrl(
  userId: string,
  path: string,
) {
  if (!isOwnedProfileImagePath(path, userId)) {
    throw new Error("The profile image path is invalid.");
  }

  const supabase = createSupabaseAdminClient();
  await ensurePrivateBucket(supabase);
  const { data, error } = await supabase.storage
    .from(PROFILE_IMAGE_BUCKET)
    .createSignedUrl(path, signedUrlLifetimeSeconds);

  if (error) {
    throw new Error("Could not create a profile image link.", { cause: error });
  }

  return data.signedUrl;
}

export async function deleteProfileImage(userId: string, path: string) {
  if (!isOwnedProfileImagePath(path, userId)) {
    throw new Error("The profile image path is invalid.");
  }

  const supabase = createSupabaseAdminClient();
  await ensurePrivateBucket(supabase);
  const { error } = await supabase.storage
    .from(PROFILE_IMAGE_BUCKET)
    .remove([path]);

  if (error) {
    throw new Error("Could not delete the previous profile image.", {
      cause: error,
    });
  }
}
