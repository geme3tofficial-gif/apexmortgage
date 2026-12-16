export const supportedCurrencies = ["USD", "EUR", "GBP", "CAD", "JPY", "CNY"] as const;

const supportedCurrencySet: ReadonlySet<string> = new Set(supportedCurrencies);

export function isSupportedCurrency(value: string): value is (typeof supportedCurrencies)[number] {
  return supportedCurrencySet.has(value);
}

export function currencyMinorUnits(currency: string) {
  return currency === "JPY" ? 0 : 2;
}

export function formatCurrencyAmount(value: number | string, currency: string) {
  const amount = typeof value === "number" ? value : Number(value);
  const digits = currencyMinorUnits(currency);
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency,
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(amount);
}
