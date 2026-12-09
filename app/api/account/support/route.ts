import { SupportTicketCategory } from "@/generated/prisma/client";
import {
  authorizeDashboardRequest,
  readJsonObject,
  readString,
} from "@/lib/dashboard/request";
import { prisma } from "@/lib/prisma";

const categories: Record<string, SupportTicketCategory> = {
  account: SupportTicketCategory.ACCOUNT,
  transfers: SupportTicketCategory.TRANSFERS,
  cards: SupportTicketCategory.CARDS,
  loans: SupportTicketCategory.LOANS,
  security: SupportTicketCategory.SECURITY,
  other: SupportTicketCategory.OTHER,
};

export async function GET(request: Request) {
  const auth = await authorizeDashboardRequest(request);
  if ("response" in auth) return auth.response;

  const tickets = await prisma.supportTicket.findMany({
    where: { userId: auth.userId },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      subject: true,
      category: true,
      status: true,
      createdAt: true,
    },
  });

  return Response.json(
    { tickets },
    { headers: { "Cache-Control": "no-store" } },
  );
}

export async function POST(request: Request) {
  const auth = await authorizeDashboardRequest(request, true);
  if ("response" in auth) return auth.response;

  const body = await readJsonObject(request);
  if (!body) {
    return Response.json({ error: "Invalid support request." }, { status: 400 });
  }

  const email = readString(body, "email", 254);
  const subject = readString(body, "subject", 160);
  const categoryValue = readString(body, "category", 32);
  const description = readString(body, "description", 4000, 8);
  const category = categoryValue ? categories[categoryValue.toLowerCase()] : null;

  if (!email || !email.includes("@") || !subject || !category || !description) {
    return Response.json(
      { error: "Enter a valid email, subject, category, and message." },
      { status: 400 },
    );
  }

  const ticket = await prisma.supportTicket.create({
    data: {
      userId: auth.userId,
      email: email.toLowerCase(),
      subject,
      category,
      description,
    },
    select: { id: true, subject: true, status: true, createdAt: true },
  });

  return Response.json(
    { ticket },
    { status: 201, headers: { "Cache-Control": "no-store" } },
  );
}
