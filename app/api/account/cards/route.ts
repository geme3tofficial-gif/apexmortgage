import {
  CardProductCode,
  CardType,
} from "@/generated/prisma/client";
import {
  authorizeDashboardRequest,
  readJsonObject,
  readString,
} from "@/lib/dashboard/request";
import { prisma } from "@/lib/prisma";

const cardTypes: Record<string, CardType> = {
  credit: CardType.CREDIT,
  debit: CardType.DEBIT,
};

const cardProducts: Record<string, CardProductCode> = {
  everyday: CardProductCode.EVERYDAY,
  rewards: CardProductCode.REWARDS,
  travel: CardProductCode.TRAVEL,
};

export async function GET(request: Request) {
  const auth = await authorizeDashboardRequest(request);
  if ("response" in auth) return auth.response;

  const requests = await prisma.cardRequest.findMany({
    where: { userId: auth.userId },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      cardType: true,
      productCode: true,
      status: true,
      createdAt: true,
    },
  });

  return Response.json(
    { requests },
    { headers: { "Cache-Control": "no-store" } },
  );
}

export async function POST(request: Request) {
  const auth = await authorizeDashboardRequest(request, true);
  if ("response" in auth) return auth.response;

  const body = await readJsonObject(request);
  const cardTypeValue = body ? readString(body, "cardType", 16) : null;
  const productValue = body ? readString(body, "productCode", 32) : null;
  const cardType = cardTypeValue ? cardTypes[cardTypeValue.toLowerCase()] : null;
  const productCode = productValue ? cardProducts[productValue.toLowerCase()] : null;

  if (!cardType || !productCode) {
    return Response.json(
      { error: "Choose a valid card type and product." },
      { status: 400 },
    );
  }

  const requestRecord = await prisma.cardRequest.create({
    data: { userId: auth.userId, cardType, productCode },
    select: {
      id: true,
      cardType: true,
      productCode: true,
      status: true,
      createdAt: true,
    },
  });

  return Response.json(
    { request: requestRecord },
    { status: 201, headers: { "Cache-Control": "no-store" } },
  );
}
