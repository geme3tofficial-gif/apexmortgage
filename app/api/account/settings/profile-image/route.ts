import { authorizeDashboardRequest } from "@/lib/dashboard/request";
import { getProfileImageFormat } from "@/lib/profile-image";
import { prisma } from "@/lib/prisma";
import {
  createProfileImageSignedUrl,
  deleteProfileImage,
  getProfileImageErrorDetails,
  uploadProfileImage,
} from "@/lib/storage/profile-images";
import { isSupabaseAdminConfigured } from "@/lib/supabase/admin";

function getErrorName(error: unknown) {
  return error instanceof Error ? error.name : "UnknownError";
}

export async function GET(request: Request) {
  const auth = await authorizeDashboardRequest(request);
  if ("response" in auth) return auth.response;

  const user = await prisma.user.findUnique({
    where: { id: auth.userId },
    select: { profileImagePath: true },
  });

  if (!user) {
    return Response.json({ error: "Your profile is not available." }, { status: 404 });
  }

  if (!user.profileImagePath) {
    return Response.json({ imageUrl: null }, { headers: { "Cache-Control": "no-store" } });
  }

  if (!isSupabaseAdminConfigured()) {
    return Response.json(
      { error: "Profile images are not configured on the server." },
      { status: 503 },
    );
  }

  try {
    const imageUrl = await createProfileImageSignedUrl(
      auth.userId,
      user.profileImagePath,
    );
    return Response.json(
      { imageUrl },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    console.error("Could not load a signed profile image URL.", {
      ...getProfileImageErrorDetails(error),
    });
    return Response.json(
      { error: "Could not load your profile picture." },
      { status: 502 },
    );
  }
}

export async function POST(request: Request) {
  const auth = await authorizeDashboardRequest(request, true);
  if ("response" in auth) return auth.response;

  let formData: FormData;

  try {
    formData = await request.formData();
  } catch (error) {
    if (error instanceof TypeError) {
      return Response.json({ error: "Choose an image to upload." }, { status: 400 });
    }

    throw error;
  }

  const file = formData.get("profileImage");

  if (!(file instanceof File)) {
    return Response.json({ error: "Choose an image to upload." }, { status: 400 });
  }

  if (!(await getProfileImageFormat(file))) {
    return Response.json(
      { error: "Choose a JPEG, PNG, or WebP image smaller than 4 MB." },
      { status: 400 },
    );
  }

  if (!isSupabaseAdminConfigured()) {
    return Response.json(
      { error: "Profile images are not configured on the server." },
      { status: 503 },
    );
  }

  const user = await prisma.user.findUnique({
    where: { id: auth.userId },
    select: { profileImagePath: true },
  });

  if (!user) {
    return Response.json({ error: "Your profile is not available." }, { status: 404 });
  }

  let imagePath: string;
  let imageUrl: string;

  try {
    imagePath = await uploadProfileImage(auth.userId, file);
    imageUrl = await createProfileImageSignedUrl(auth.userId, imagePath);
  } catch (error) {
    console.error("Profile image upload failed.", {
      ...getProfileImageErrorDetails(error),
    });
    return Response.json(
      {
        error:
          "Could not upload your profile picture. Verify the server-side Supabase key and private Storage bucket settings.",
      },
      { status: 502 },
    );
  }

  try {
    await prisma.user.update({
      where: { id: auth.userId },
      data: { profileImagePath: imagePath },
    });
  } catch (error) {
    try {
      await deleteProfileImage(auth.userId, imagePath);
    } catch (cleanupError) {
      console.error("Could not clean up an unlinked profile image.", {
        errorName: getErrorName(cleanupError),
      });
    }
    console.error("Could not save the profile image path.", {
      errorName: getErrorName(error),
    });
    return Response.json(
      { error: "Your profile picture could not be saved." },
      { status: 500 },
    );
  }

  let warning: string | undefined;

  if (user.profileImagePath && user.profileImagePath !== imagePath) {
    try {
      await deleteProfileImage(auth.userId, user.profileImagePath);
    } catch (error) {
      console.error("Could not remove the previous profile image.", {
        errorName: getErrorName(error),
      });
      warning =
        "Your new picture is saved, but the previous image could not be removed.";
    }
  }

  return Response.json(
    { success: true, imageUrl, warning },
    { headers: { "Cache-Control": "no-store" } },
  );
}

export async function DELETE(request: Request) {
  const auth = await authorizeDashboardRequest(request, true);
  if ("response" in auth) return auth.response;

  const user = await prisma.user.findUnique({
    where: { id: auth.userId },
    select: { profileImagePath: true },
  });

  if (!user) {
    return Response.json({ error: "Your profile is not available." }, { status: 404 });
  }

  if (!user.profileImagePath) {
    return Response.json(
      { success: true, imageUrl: null },
      { headers: { "Cache-Control": "no-store" } },
    );
  }

  await prisma.user.update({
    where: { id: auth.userId },
    data: { profileImagePath: null },
  });

  let warning: string | undefined;

  if (isSupabaseAdminConfigured()) {
    try {
      await deleteProfileImage(auth.userId, user.profileImagePath);
    } catch (error) {
      console.error("Could not remove a deleted profile image.", {
        errorName: getErrorName(error),
      });
      warning =
        "Your picture was removed from your profile, but its stored file could not be deleted.";
    }
  } else {
    warning =
      "Your picture was removed from your profile, but its stored file could not be deleted.";
  }

  return Response.json(
    { success: true, imageUrl: null, warning },
    { headers: { "Cache-Control": "no-store" } },
  );
}
