import { randomInt } from "node:crypto";
import {
  AccountStatus,
  AccountType,
  VerificationStatus,
} from "@/generated/prisma/client";
import { isSameOriginRequest } from "@/lib/admin/auth";
import { prisma } from "@/lib/prisma";
import { getProfileImageFormat } from "@/lib/profile-image";
import { hashSecurityAnswer } from "@/lib/security/security-questions";
import { issueEmailMfaChallenge } from "@/lib/security/email-mfa";
import {
  deleteProfileImage,
  getProfileImageErrorDetails,
  uploadProfileImage,
} from "@/lib/storage/profile-images";
import { getEmailConfirmationRedirectUrl } from "@/lib/supabase/site-url";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const currencies = new Set(["USD", "EUR", "GBP", "CAD"]);
const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const accountTypes: Record<string, AccountType> = {
  checking: AccountType.CHECKING,
  savings: AccountType.SAVINGS,
  current: AccountType.CURRENT,
};

function createAccountNumber(): string {
  return String(randomInt(1_000_000_000, 10_000_000_000));
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function getErrorCode(error: unknown): string {
  return isRecord(error) && typeof error.code === "string"
    ? error.code
    : "unknown";
}

function getErrorName(error: unknown): string {
  return error instanceof Error ? error.name : "UnknownError";
}

function getAuthSignUpFailure(
  code: string | undefined,
  status: number | undefined,
): { message: string; status: number } {
  if (
    status === 429 ||
    code === "over_email_send_rate_limit" ||
    code === "over_request_rate_limit"
  ) {
    return {
      message:
        "Too many registration or confirmation attempts. Please wait before trying again.",
      status: 429,
    };
  }

  switch (code) {
    case "email_exists":
    case "user_already_exists":
    case "identity_already_exists":
      return {
        message:
          "An account with this email may already exist. Try signing in or use Forgot User ID. If you have not registered, contact support.",
        status: 409,
      };
    case "email_address_invalid":
      return { message: "Enter a valid email address.", status: 400 };
    case "weak_password":
      return {
        message:
          "Choose a stronger password that meets the account security requirements.",
        status: 400,
      };
    case "email_provider_disabled":
    case "signup_disabled":
    case "provider_disabled":
      return {
        message:
          "Email registration is currently unavailable. Please contact support.",
        status: 503,
      };
    case "email_address_not_authorized":
      return {
        message:
          "This email address is not authorized for registration. Please contact support.",
        status: 403,
      };
    case "captcha_failed":
      return {
        message:
          "Registration verification failed. Please refresh the page and try again.",
        status: 400,
      };
    default:
      if (status === undefined || status >= 500) {
        return {
          message:
            "The account service is temporarily unavailable. Please try again later.",
          status: 503,
        };
      }

      return {
        message:
          "The account service could not create your account. Please check your details or contact support.",
        status: 400,
      };
  }
}

function stringField(
  body: Record<string, unknown>,
  field: string,
  maxLength: number,
): string | null {
  const value = body[field];

  if (typeof value !== "string") {
    return null;
  }

  const trimmed = value.trim();
  return trimmed.length > 0 && trimmed.length <= maxLength ? trimmed : null;
}

function isAdultDate(value: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return null;
  }

  const date = new Date(`${value}T00:00:00.000Z`);

  if (
    Number.isNaN(date.getTime()) ||
    date.toISOString().slice(0, 10) !== value
  ) {
    return null;
  }

  const latestAdultBirthDate = new Date();
  latestAdultBirthDate.setUTCFullYear(
    latestAdultBirthDate.getUTCFullYear() - 18,
  );
  latestAdultBirthDate.setUTCHours(0, 0, 0, 0);

  return date <= latestAdultBirthDate ? date : null;
}

export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) {
    return Response.json({ error: "Forbidden." }, { status: 403 });
  }

  let body: unknown;
  let profileImage: File | null = null;
  const contentType = request.headers.get("content-type") ?? "";

  if (contentType.includes("multipart/form-data")) {
    let formData: FormData;

    try {
      formData = await request.formData();
    } catch (error) {
      if (error instanceof TypeError) {
        return Response.json({ error: "Invalid request body." }, { status: 400 });
      }

      throw error;
    }

    const formBody: Record<string, unknown> = {};
    for (const field of [
      "email",
      "password",
      "firstName",
      "lastName",
      "countryCode",
      "phoneNumber",
      "dob",
      "gender",
      "country",
      "state",
      "city",
      "address",
      "zipCode",
      "accountType",
      "accountCurrency",
      "securityQuestion1",
      "securityAnswer1",
      "securityQuestion2",
      "securityAnswer2",
    ]) {
      const value = formData.get(field);
      if (typeof value === "string") formBody[field] = value;
    }
    formBody.acceptTerms = formData.get("acceptTerms") === "true";

    const imageValue = formData.get("profileImage");
    if (imageValue instanceof File && imageValue.size > 0) {
      profileImage = imageValue;
    } else if (imageValue !== null && typeof imageValue !== "string") {
      return Response.json(
        { error: "Choose a valid profile picture." },
        { status: 400 },
      );
    }

    body = formBody;
  } else {
    try {
      body = await request.json();
    } catch (error) {
      if (error instanceof SyntaxError) {
        return Response.json({ error: "Invalid request body." }, { status: 400 });
      }

      throw error;
    }
  }

  if (!isRecord(body)) {
    return Response.json({ error: "Invalid request body." }, { status: 400 });
  }

  if (profileImage && !(await getProfileImageFormat(profileImage))) {
    return Response.json(
      { error: "Choose a JPEG, PNG, or WebP image smaller than 4 MB." },
      { status: 400 },
    );
  }

  const emailValue = stringField(body, "email", 254);
  const password = body.password;
  const firstName = stringField(body, "firstName", 100);
  const lastName = stringField(body, "lastName", 100);
  const countryCode = stringField(body, "countryCode", 8);
  const phoneNumber = stringField(body, "phoneNumber", 32);
  const birthDateValue = stringField(body, "dob", 10);
  const gender = stringField(body, "gender", 32);
  const country = stringField(body, "country", 100);
  const state = stringField(body, "state", 100);
  const city = stringField(body, "city", 100);
  const address = stringField(body, "address", 255);
  const zipCode = stringField(body, "zipCode", 32);
  const accountTypeValue = stringField(body, "accountType", 16);
  const accountCurrency = stringField(body, "accountCurrency", 3);
  const securityQuestion1 = stringField(body, "securityQuestion1", 160);
  const securityAnswer1 = stringField(body, "securityAnswer1", 200);
  const securityQuestion2 = stringField(body, "securityQuestion2", 160);
  const securityAnswer2 = stringField(body, "securityAnswer2", 200);

  if (
    !emailValue ||
    !emailValue.includes("@") ||
    typeof password !== "string" ||
    password.length < 12 ||
    password.length > 1024 ||
    !firstName ||
    !lastName ||
    !countryCode ||
    !phoneNumber ||
    !birthDateValue ||
    !gender ||
    !["male", "female"].includes(gender.toLowerCase()) ||
    !country ||
    !state ||
    !city ||
    !address ||
    !zipCode ||
    !accountTypeValue ||
    !accountTypes[accountTypeValue] ||
    !accountCurrency ||
    !currencies.has(accountCurrency) ||
    !securityQuestion1 ||
    !securityAnswer1 ||
    securityAnswer1.length < 3 ||
    !securityQuestion2 ||
    !securityAnswer2 ||
    securityAnswer2.length < 3 ||
    securityQuestion1.toLowerCase() === securityQuestion2.toLowerCase() ||
    body.acceptTerms !== true
  ) {
    return Response.json(
      { error: "Review the registration details and try again." },
      { status: 400 },
    );
  }

  const dateOfBirth = isAdultDate(birthDateValue);

  if (!dateOfBirth) {
    return Response.json(
      { error: "You must be at least 18 and provide a valid birth date." },
      { status: 400 },
    );
  }

  const [securityAnswerHash1, securityAnswerHash2] = await Promise.all([
    hashSecurityAnswer(securityAnswer1),
    hashSecurityAnswer(securityAnswer2),
  ]);
  const email = emailValue.toLowerCase();
  let supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>;

  try {
    supabase = await createSupabaseServerClient();
  } catch (error) {
    console.error("Supabase client setup failed during registration.", {
      errorName: getErrorName(error),
    });
    return Response.json(
      {
        error:
          "Account registration is temporarily unavailable. Please try again later.",
      },
      { status: 503 },
    );
  }

  let signUpResult: Awaited<ReturnType<typeof supabase.auth.signUp>>;

  try {
    signUpResult = await supabase.auth.signUp({
      email,
      password,
      options: {
        emailRedirectTo: getEmailConfirmationRedirectUrl(request),
      },
    });
  } catch (error) {
    console.error("Supabase sign-up request failed.", {
      errorName: getErrorName(error),
    });
    return Response.json(
      {
        error:
          "The account service could not be reached. Please try again later.",
      },
      { status: 503 },
    );
  }

  const { data, error } = signUpResult;

  if (error) {
    console.error("Supabase rejected account registration.", {
      code: error.code ?? "unknown",
      status: error.status ?? null,
    });
    const failure = getAuthSignUpFailure(error.code, error.status);

    return Response.json(
      { error: failure.message },
      { status: failure.status },
    );
  }

  if (!data.user) {
    console.error("Supabase registration returned no user.");
    return Response.json(
      {
        error:
          "The account service did not finish creating your account. Please contact support.",
      },
      { status: 502 },
    );
  }

  if (data.user.identities?.length === 0) {
    console.warn("Supabase returned no identities for account registration.");
    return Response.json(
      {
        error:
          "An account with this email may already exist. Try signing in or use Forgot User ID. If you have not registered, contact support.",
      },
      { status: 409 },
    );
  }

  const registeredUser = data.user;
  const isDemo = process.env.NODE_ENV !== "production";

  let loginId: string;

  try {
    const profile = await prisma.$transaction(async (transaction) => {
      const createdProfile = await transaction.user.create({
        data: {
          id: registeredUser.id,
          firstName,
          lastName,
          countryCode,
          phoneNumber,
          dateOfBirth,
          gender: gender.toLowerCase(),
          country,
          state,
          city,
          address,
          zipCode,
        },
        select: { loginId: true },
      });

      await transaction.account.create({
        data: {
          userId: registeredUser.id,
          accountNumber: createAccountNumber(),
          accountType: accountTypes[accountTypeValue],
          currency: accountCurrency,
          balance: "0.00",
          verificationStatus: isDemo
            ? VerificationStatus.VERIFIED
            : VerificationStatus.PENDING,
          status: AccountStatus.ACTIVE,
          transferAccess: isDemo,
          isDemo,
        },
      });

      await transaction.userSecurity.create({
        data: {
          userId: registeredUser.id,
          securityQuestion1,
          securityAnswerHash1,
          securityQuestion2,
          securityAnswerHash2,
        },
      });

      return createdProfile;
    });

    loginId = profile.loginId;
  } catch (error) {
    const code = getErrorCode(error);
    console.error("Surecrest profile setup failed after Supabase sign-up.", {
      code,
    });

    if (code === "P2002") {
      return Response.json(
        {
          error:
            "Supabase accepted the sign-up, but a Surecrest Bank profile already exists for this account. Try signing in or contact support instead of registering again.",
        },
        { status: 409 },
      );
    }

    return Response.json(
      {
        error:
          "Supabase accepted the sign-up, but Surecrest Bank could not finish setting up your profile. Contact support before trying again.",
      },
      { status: 500 },
    );
  }

  let profileImageWarning: string | undefined;

  if (profileImage) {
    let uploadedPath: string | null = null;

    try {
      uploadedPath = await uploadProfileImage(registeredUser.id, profileImage);
      await prisma.user.update({
        where: { id: registeredUser.id },
        data: { profileImagePath: uploadedPath },
      });
    } catch (error) {
      if (uploadedPath) {
        try {
          await deleteProfileImage(registeredUser.id, uploadedPath);
        } catch (cleanupError) {
          console.error("Could not clean up an unlinked registration image.", {
            ...getProfileImageErrorDetails(cleanupError),
          });
        }
      }
      console.error("Profile image upload failed during registration.", {
        ...getProfileImageErrorDetails(error),
      });
      profileImageWarning =
        "Your account was created, but the profile picture could not be uploaded. You can try again in Settings.";
    }
  }

  if (data.session) {
    const { data: claimsData, error: claimsError } =
      await supabase.auth.getClaims();
    const sessionId = claimsData?.claims?.session_id;

    if (
      claimsError ||
      claimsData?.claims?.sub !== registeredUser.id ||
      typeof sessionId !== "string" ||
      !uuidPattern.test(sessionId)
    ) {
      const { error: signOutError } = await supabase.auth.signOut();
      if (signOutError) {
        throw new Error("Could not clear the incomplete registration session.", {
          cause: signOutError,
        });
      }

      return Response.json(
        {
          error:
            "Your account was created, but sign-in verification could not start. Sign in again to continue.",
        },
        { status: 503 },
      );
    }

    const issueResult = await issueEmailMfaChallenge({
      sessionId,
      userId: registeredUser.id,
      email,
    });

    if (issueResult !== "sent") {
      const { error: signOutError } = await supabase.auth.signOut();
      if (signOutError) {
        throw new Error("Could not clear the unverified registration session.", {
          cause: signOutError,
        });
      }

      return Response.json(
        {
          error:
            "Your account was created, but an email sign-in code could not be sent. Sign in again to continue.",
        },
        { status: 503 },
      );
    }

    return Response.json(
      {
        authenticated: true,
        requiresEmailMfa: true,
        loginId,
        profileImageWarning,
      },
      { status: 201, headers: { "Cache-Control": "no-store" } },
    );
  }

  return Response.json(
    {
      authenticated: false,
      loginId,
      message: `Your User ID is ${loginId}. Save it for sign-in. Check your email to confirm your new account.${profileImageWarning ? ` ${profileImageWarning}` : ""}`,
    },
    { status: 201, headers: { "Cache-Control": "no-store" } },
  );
}
