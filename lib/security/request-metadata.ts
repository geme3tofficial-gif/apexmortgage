import { isIP } from "node:net";

export type RequestActivityMetadata = {
  ipAddress: string | null;
  ipSource: string | null;
  countryCode: string | null;
};

function validIp(value: string | null): string | null {
  const candidate = value?.trim();
  return candidate && isIP(candidate) ? candidate : null;
}

function validCountry(value: string | null): string | null {
  const candidate = value?.trim().toUpperCase();
  return candidate && /^[A-Z]{2}$/.test(candidate) ? candidate : null;
}

export function getRequestActivityMetadata(
  request: Request,
): RequestActivityMetadata {
  const provider = process.env.TRUSTED_GEO_HEADER_PROVIDER;

  if (provider === "cloudflare") {
    return {
      ipAddress: validIp(request.headers.get("cf-connecting-ip")),
      ipSource: "cloudflare",
      countryCode: validCountry(request.headers.get("cf-ipcountry")),
    };
  }

  if (provider === "vercel") {
    const forwardedIp = request.headers
      .get("x-forwarded-for")
      ?.split(",")[0];

    return {
      ipAddress: validIp(forwardedIp ?? null),
      ipSource: "vercel",
      countryCode: validCountry(
        request.headers.get("x-vercel-ip-country"),
      ),
    };
  }

  const forwardedIp = request.headers.get("x-forwarded-for")?.split(",")[0];

  return {
    ipAddress: validIp(forwardedIp ?? null),
    ipSource: forwardedIp ? "forwarded-unverified" : null,
    countryCode: null,
  };
}
