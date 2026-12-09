import { randomBytes } from "node:crypto";
import {
  AccountStatus,
  AccountType,
  VerificationStatus,
} from "@/generated/prisma/client";
import { isSameOriginRequest } from "@/lib/admin/auth";
import { prisma } from "@/lib/prisma";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const currencies = new Set(["USD", "EUR", "GBP", "CAD"]);
const accountTypes: Record<string, AccountType> = {
  checking: AccountType.CHECKING,
  savings: AccountType.SAVINGS,
  current: AccountType.CURRENT,
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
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

  try {
    body = await request.json();
  } catch (error) {
    if (error instanceof SyntaxError) {
      return Response.json({ error: "Invalid request body." }, { status: 400 });
    }

    throw error;
  }

  if (!isRecord(body)) {
    return Response.json({ error: "Invalid request body." }, { status: 400 });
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

  const email = emailValue.toLowerCase();
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
  });

  if (error || !data.user || data.user.identities?.length === 0) {
    return Response.json(
      { error: "Could not create the account. Check the email and try again." },
      { status: 400 },
    );
  }

  const registeredUser = data.user;
  const isDemo = process.env.NODE_ENV !== "production";

  const { loginId } = await prisma.$transaction(async (transaction) => {
    const profile = await transaction.user.create({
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
        accountNumber: randomBytes(10).toString("hex").toUpperCase(),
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

    return profile;
  });

  if (data.session) {
    return Response.json(
      { authenticated: true, loginId },
      { status: 201, headers: { "Cache-Control": "no-store" } },
    );
  }

  return Response.json(
    {
      authenticated: false,
      loginId,
      message: `Your User ID is ${loginId}. Save it for sign-in. Check your email to confirm your new account.`,
    },
    { status: 201, headers: { "Cache-Control": "no-store" } },
  );
}
