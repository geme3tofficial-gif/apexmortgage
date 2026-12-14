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

function hasStorageStatus(
  error: { status?: number; statusCode?: string },
  expectedStatus: number,
) {
  return (
    error.status === expectedStatus ||
    error.statusCode === String(expectedStatus)
  );
}

export function getProfileImageErrorDetails(error: unknown) {
  if (!(error instanceof Error)) {
    return { errorName: "UnknownError" };
  }

  const details: {
    errorName: string;
    errorMessage: string;
    causeName?: string;
    causeMessage?: string;
    causeStatus?: number;
    causeStatusCode?: string;
    causeCode?: string;
  } = {
    errorName: error.name,
    errorMessage: error.message,
  };

  if (error.cause instanceof Error) {
    details.causeName = error.cause.name;
    details.causeMessage = error.cause.message;

    if ("status" in error.cause && typeof error.cause.status === "number") {
      details.causeStatus = error.cause.status;
    }
    if (
      "statusCode" in error.cause &&
      typeof error.cause.statusCode === "string"
    ) {
      details.causeStatusCode = error.cause.statusCode;
    }
    if ("code" in error.cause && typeof error.cause.code === "string") {
      details.causeCode = error.cause.code;
    }
  }

  return details;
}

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

  if (!hasStorageStatus(getError, 404)) {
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
  if (!hasStorageStatus(createError, 409)) {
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
