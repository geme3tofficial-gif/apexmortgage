export function getSiteOrigin(request: Request): string {
  const configuredSiteUrl = process.env.SITE_URL?.trim();
  const vercelHost =
    process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim() ||
    process.env.VERCEL_URL?.trim();
  const candidate =
    configuredSiteUrl ??
    (vercelHost
      ? /^https?:\/\//i.test(vercelHost)
        ? vercelHost
        : `https://${vercelHost}`
      : null);

  if (!candidate && process.env.NODE_ENV !== "production") {
    return new URL(request.url).origin;
  }

  if (!candidate) {
    throw new Error("SITE_URL or a Vercel deployment URL must be configured.");
  }

  const siteUrl = new URL(candidate);

  if (
    siteUrl.protocol !== "https:" &&
    !(
      process.env.NODE_ENV !== "production" &&
      siteUrl.protocol === "http:" &&
      ["localhost", "127.0.0.1", "[::1]"].includes(siteUrl.hostname)
    )
  ) {
    throw new Error("SITE_URL must use HTTPS outside local development.");
  }

  return siteUrl.origin;
}

export function getEmailConfirmationRedirectUrl(request: Request): string {
  return new URL("/auth/callback", getSiteOrigin(request)).toString();
}
