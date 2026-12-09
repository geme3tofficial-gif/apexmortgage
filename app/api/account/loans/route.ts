import { LoanType } from "@/generated/prisma/client";
import {
  authorizeDashboardRequest,
  readJsonObject,
  readString,
} from "@/lib/dashboard/request";
import { prisma } from "@/lib/prisma";

const loanTypes: Record<string, LoanType> = {
  personal: LoanType.PERSONAL,
  business: LoanType.BUSINESS,
};

function parseBirthDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;

  const date = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
    return null;
  }

  const adultThreshold = new Date();
  adultThreshold.setUTCFullYear(adultThreshold.getUTCFullYear() - 18);
  adultThreshold.setUTCHours(0, 0, 0, 0);

  return date <= adultThreshold ? date : null;
}

export async function GET(request: Request) {
  const auth = await authorizeDashboardRequest(request);
  if ("response" in auth) return auth.response;

  const applications = await prisma.loanApplication.findMany({
    where: { userId: auth.userId },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      loanType: true,
      status: true,
      createdAt: true,
    },
  });

  return Response.json(
    { applications },
    { headers: { "Cache-Control": "no-store" } },
  );
}

export async function POST(request: Request) {
  const auth = await authorizeDashboardRequest(request, true);
  if ("response" in auth) return auth.response;

  const body = await readJsonObject(request);
  if (!body) {
    return Response.json({ error: "Invalid application details." }, { status: 400 });
  }

  const loanTypeValue = readString(body, "loanType", 16);
  const loanType = loanTypeValue ? loanTypes[loanTypeValue.toLowerCase()] : null;
  const fullName = readString(body, "fullName", 200);
  const birthDateValue = readString(body, "dateOfBirth", 10);
  const gender = readString(body, "gender", 32);
  const countryCode = readString(body, "countryCode", 8);
  const phoneNumber = readString(body, "phoneNumber", 32);
  const email = readString(body, "email", 254);
  const residentialAddress = readString(body, "residentialAddress", 255);
  const maritalStatus = readString(body, "maritalStatus", 32);
  const dateOfBirth = birthDateValue ? parseBirthDate(birthDateValue) : null;

  if (
    !loanType ||
    !fullName ||
    !dateOfBirth ||
    !gender ||
    !countryCode ||
    !phoneNumber ||
    !email ||
    !email.includes("@") ||
    !residentialAddress ||
    !maritalStatus
  ) {
    return Response.json(
      { error: "Review the application details and enter a valid date of birth." },
      { status: 400 },
    );
  }

  const application = await prisma.loanApplication.create({
    data: {
      userId: auth.userId,
      loanType,
      fullName,
      dateOfBirth,
      gender,
      countryCode,
      phoneNumber,
      email: email.toLowerCase(),
      residentialAddress,
      maritalStatus,
    },
    select: {
      id: true,
      loanType: true,
      status: true,
      createdAt: true,
    },
  });

  return Response.json(
    { application },
    { status: 201, headers: { "Cache-Control": "no-store" } },
  );
}
