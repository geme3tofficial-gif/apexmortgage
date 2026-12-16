import { supportedCurrencies } from "@/lib/currencies";

export type FxReferenceRates = {
  provider: "Frankfurter";
  baseCurrency: "USD";
  asOf: string;
  usdRates: Record<string, string>;
};

type FrankfurterResponse = {
  date?: unknown;
  rates?: unknown;
};

export class FxRateError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "FxRateError";
  }
}

export async function fetchFxReferenceRates(): Promise<FxReferenceRates> {
  const quotes = supportedCurrencies.filter((currency) => currency !== "USD");
  const url = new URL("https://api.frankfurter.dev/v1/latest");
  url.searchParams.set("base", "USD");
  url.searchParams.set("symbols", quotes.join(","));

  const response = await fetch(url, {
    next: { revalidate: 900 },
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) {
    throw new FxRateError(`The reference-rate provider returned HTTP ${response.status}.`);
  }

  let payload: FrankfurterResponse;
  try {
    payload = (await response.json()) as FrankfurterResponse;
  } catch {
    throw new FxRateError("The reference-rate provider returned invalid data.");
  }

  if (
    typeof payload.date !== "string" ||
    !/^\d{4}-\d{2}-\d{2}$/.test(payload.date) ||
    typeof payload.rates !== "object" ||
    payload.rates === null
  ) {
    throw new FxRateError("The reference-rate provider returned incomplete data.");
  }

  const providerRates = payload.rates as Record<string, unknown>;
  const usdRates: Record<string, string> = { USD: "1" };

  for (const currency of quotes) {
    const rate = providerRates[currency];
    if (typeof rate !== "number" || !Number.isFinite(rate) || rate <= 0) {
      throw new FxRateError(`A reference rate for ${currency} is unavailable.`);
    }
    usdRates[currency] = String(rate);
  }

  return {
    provider: "Frankfurter",
    baseCurrency: "USD",
    asOf: payload.date,
    usdRates,
  };
}
