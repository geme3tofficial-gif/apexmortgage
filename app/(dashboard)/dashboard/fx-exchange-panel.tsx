"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import {
  currencyMinorUnits,
  formatCurrencyAmount,
  supportedCurrencies,
} from "@/lib/currencies";
import styles from "./dashboard.module.css";

export type ReferenceRates = {
  provider: "Frankfurter";
  baseCurrency: "USD";
  asOf: string;
  usdRates: Record<string, string>;
};

type FxExchangePanelProps = {
  onReferenceRatesLoaded: (rates: ReferenceRates) => void;
};

type FxAccount = {
  id: string;
  accountType: string;
  accountNumberLastFour: string;
  currency: string;
  balance: string;
};

type FxWallet = {
  id: string;
  currency: string;
  balance: string;
};

type FxData = {
  referenceRates: ReferenceRates;
  accounts: FxAccount[];
  wallets: FxWallet[];
  supportedCurrencies: string[];
};

type SourceOption = {
  id: string;
  type: "account" | "wallet";
  currency: string;
  balance: number;
  label: string;
};

export default function FxExchangePanel({
  onReferenceRatesLoaded,
}: FxExchangePanelProps) {
  const router = useRouter();
  const [data, setData] = useState<FxData | null>(null);
  const [sourceValue, setSourceValue] = useState("");
  const [targetCurrency, setTargetCurrency] = useState("EUR");
  const [destinationAccountId, setDestinationAccountId] = useState("");
  const [amount, setAmount] = useState("");
  const [idempotencyKey, setIdempotencyKey] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const loadData = useCallback(async () => {
    const response = await fetch("/api/account/fx", { cache: "no-store" });
    if (response.status === 401) {
      router.replace("/login");
      return;
    }

    const result = (await response.json()) as {
      error?: string;
      referenceRates?: ReferenceRates;
      accounts?: FxAccount[];
      wallets?: FxWallet[];
      supportedCurrencies?: string[];
    };
    if (!response.ok) {
      throw new Error(result.error ?? "Could not load currency exchange rates.");
    }
    if (!result.referenceRates || !result.accounts || !result.wallets) {
      throw new Error("Currency exchange data was incomplete.");
    }
    setData({
      referenceRates: result.referenceRates,
      accounts: result.accounts,
      wallets: result.wallets,
      supportedCurrencies: result.supportedCurrencies ?? [...supportedCurrencies],
    });
    onReferenceRatesLoaded(result.referenceRates);
    setLoading(false);
  }, [onReferenceRatesLoaded, router]);

  useEffect(() => {
    let active = true;
    const refresh = () => {
      loadData().catch((loadError: unknown) => {
        if (!active) return;
        notifyDashboardToast(
          "error",
          loadError instanceof Error
            ? loadError.message
            : "Could not load currency exchange rates.",
        );
        setLoading(false);
      });
    };
    refresh();
    return () => {
      active = false;
    };
  }, [loadData]);

  const sources = useMemo<SourceOption[]>(() => {
    if (!data) return [];
    return [
      ...data.accounts.map((account) => ({
        id: account.id,
        type: "account" as const,
        currency: account.currency,
        balance: Number(account.balance),
        label: `${account.accountType.toLowerCase()} · ${account.currency} · •••• ${account.accountNumberLastFour}`,
      })),
      ...data.wallets.map((wallet) => ({
        id: wallet.id,
        type: "wallet" as const,
        currency: wallet.currency,
        balance: Number(wallet.balance),
        label: `${wallet.currency} FX wallet · ${formatMoney(Number(wallet.balance), wallet.currency)}`,
      })),
    ];
  }, [data]);

  const effectiveSourceValue =
    sourceValue || (sources[0] ? `${sources[0].type}:${sources[0].id}` : "");
  const selectedSource = sources.find(
    (source) => `${source.type}:${source.id}` === effectiveSourceValue,
  );
  const allowedCurrencies = data?.supportedCurrencies ?? [...supportedCurrencies];
  const destinationCurrencies = allowedCurrencies.filter(
    (currency) => currency !== selectedSource?.currency,
  );
  const selectedTargetCurrency = destinationCurrencies.includes(targetCurrency)
    ? targetCurrency
    : destinationCurrencies[0] ?? "";
  const destinationAccounts =
    data?.accounts.filter((account) => account.currency === selectedTargetCurrency) ?? [];
  const usdRates = data?.referenceRates.usdRates;
  const sourceUsdRate = selectedSource
    ? Number(usdRates?.[selectedSource.currency] ?? 0)
    : 0;
  const destinationUsdRate = Number(usdRates?.[selectedTargetCurrency] ?? 0);
  const amountValue = Number(amount);
  const payoutRate =
    sourceUsdRate > 0 && destinationUsdRate > 0
      ? (destinationUsdRate / sourceUsdRate) * 0.98
      : 0;
  const previewAmount =
    payoutRate > 0 && Number.isFinite(amountValue)
      ? roundCurrency(amountValue * payoutRate, selectedTargetCurrency)
      : 0;
  const sourceCurrencyOptions = supportedCurrencies.filter(
    (currency) => currency !== "USD",
  );

  async function submitConversion(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (
      !data ||
      !selectedSource ||
      !selectedTargetCurrency ||
      !amount.trim() ||
      !usdRates
    ) {
      return;
    }

    setBusy(true);
    const requestKey = idempotencyKey || crypto.randomUUID();
    setIdempotencyKey(requestKey);

    try {
      const response = await fetch("/api/account/fx", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sourceType: selectedSource.type,
          sourceId: selectedSource.id,
          targetCurrency: selectedTargetCurrency,
          destinationAccountId: destinationAccountId || null,
          amount: amount.trim(),
          idempotencyKey: requestKey,
          expectedMarketDate: data.referenceRates.asOf,
          expectedSourceRate: usdRates[selectedSource.currency],
          expectedDestinationRate: usdRates[selectedTargetCurrency],
        }),
      });
      const result = (await response.json()) as {
        code?: string;
        error?: string;
        conversion?: {
          sourceCurrency: string;
          destinationCurrency: string;
          sourceAmount: string;
          destinationAmount: string;
          appliedRate: string;
          marketDate: string;
        };
        referenceRates?: ReferenceRates;
      };

      if (response.status === 401) {
        router.replace("/login");
        return;
      }
      const updatedRates = result.referenceRates;
      if (result.code === "QUOTE_UPDATED" && updatedRates) {
        setData((current) =>
          current ? { ...current, referenceRates: updatedRates } : current,
        );
        onReferenceRatesLoaded(updatedRates);
        notifyDashboardToast(
          "success",
          "Rates refreshed. Review the updated payout and confirm again.",
        );
        return;
      }
      if (!response.ok) {
        throw new Error(result.error ?? "Could not convert this balance.");
      }
      if (!result.conversion) {
        throw new Error("The completed conversion details were not returned.");
      }

      notifyDashboardToast(
        "success",
        `Converted ${formatMoney(
          Number(result.conversion.sourceAmount),
          result.conversion.sourceCurrency,
        )} to ${formatMoney(
          Number(result.conversion.destinationAmount),
          result.conversion.destinationCurrency,
        )}. The transaction and 2% payout spread are recorded in your history.`,
      );
      setAmount("");
      setIdempotencyKey("");
      setDestinationAccountId("");
      window.dispatchEvent(new Event("dashboard:refresh"));
      try {
        await loadData();
      } catch (refreshError) {
        notifyDashboardToast(
          "error",
          `Conversion completed, but balances could not be refreshed: ${
            refreshError instanceof Error
              ? refreshError.message
              : "please reload the page."
          }`,
        );
      }
    } catch (actionError) {
      notifyDashboardToast(
        "error",
        actionError instanceof Error
          ? actionError.message
          : "Could not convert this balance.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <section
      aria-labelledby="currency-exchange-title"
      className={`${styles.overviewPanel} ${styles.fxPanel}`}
      id="currency-exchange"
    >
      <div className={styles.overviewPanelHeader}>
        <div>
          <p className={styles.eyebrow}>Foreign exchange</p>
          <h2 id="currency-exchange-title">Currency exchange</h2>
        </div>
        {data && (
          <span className={styles.fxRateDate}>
            Reference rates · {formatDate(data.referenceRates.asOf)}
          </span>
        )}
      </div>

      {loading ? (
        <p className={styles.emptyState}>Loading market reference rates…</p>
      ) : data ? (
        <>
          <p className={styles.fxDisclosure}>
            Reference rates from Frankfurter use public central-bank data and update
            during the day; they are indicative, not tick-by-tick market quotes.
            Conversions use the displayed reference rate less a 2% payout spread.
          </p>
          <div className={styles.fxTableWrap}>
            <table className={styles.fxTicker}>
              <thead>
                <tr>
                  <th scope="col">Pair</th>
                  <th scope="col">Market reference</th>
                  <th scope="col">Bank buys</th>
                  <th scope="col">Bank sells</th>
                </tr>
              </thead>
              <tbody>
                {sourceCurrencyOptions.map((currency) => {
                  const rate = Number(data.referenceRates.usdRates[currency]);
                  if (!Number.isFinite(rate) || rate <= 0) return null;
                  return (
                    <tr key={currency}>
                      <th scope="row">USD/{currency}</th>
                      <td>1 USD = {formatRate(rate)} {currency}</td>
                      <td className={styles.fxBuyRate}>
                        {formatRate((0.98 / rate))} USD / {currency}
                      </td>
                      <td className={styles.fxSellRate}>
                        {formatRate(rate * 0.98)} {currency} / USD
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className={styles.fxWalletSummary}>
            <strong>Your FX wallets</strong>
            {data.wallets.length === 0 ? (
              <span>No wallets yet; one is created automatically when you convert.</span>
            ) : (
              <div>
                {data.wallets.map((wallet) => (
                  <span key={wallet.id}>
                    {formatMoney(Number(wallet.balance), wallet.currency)}
                  </span>
                ))}
              </div>
            )}
          </div>

          <form
            className={styles.fxConversionForm}
            onSubmit={(event) => void submitConversion(event)}
          >
            <h3>Convert your balance</h3>
            <div className={styles.fxFormGrid}>
              <label className={styles.field}>
                <span>From account or wallet</span>
                <select
                  onChange={(event) => {
                    const value = event.target.value;
                    const source = sources.find(
                      (item) => `${item.type}:${item.id}` === value,
                    );
                    setSourceValue(value);
                    setTargetCurrency(source?.currency === "USD" ? "EUR" : "USD");
                    setDestinationAccountId("");
                    setIdempotencyKey("");
                  }}
                  required
                  value={effectiveSourceValue}
                >
                  <option value="">Select a source</option>
                  {sources.map((source) => (
                    <option key={`${source.type}:${source.id}`} value={`${source.type}:${source.id}`}>
                      {source.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className={styles.field}>
                <span>Amount ({selectedSource?.currency ?? "currency"})</span>
                <input
                  inputMode="decimal"
                  min="0"
                  onChange={(event) => {
                    setAmount(event.target.value);
                    setIdempotencyKey("");
                  }}
                  required
                  step={
                    selectedSource
                      ? 1 / 10 ** currencyMinorUnits(selectedSource.currency)
                      : "0.01"
                  }
                  type="number"
                  value={amount}
                />
              </label>
              <label className={styles.field}>
                <span>Convert to</span>
                <select
                  onChange={(event) => {
                    setTargetCurrency(event.target.value);
                    setDestinationAccountId("");
                    setIdempotencyKey("");
                  }}
                  required
                  value={selectedTargetCurrency}
                >
                  {destinationCurrencies.map((currency) => (
                    <option key={currency} value={currency}>{currency}</option>
                  ))}
                </select>
              </label>
              <label className={styles.field}>
                <span>Destination</span>
                <select
                  onChange={(event) => {
                    setDestinationAccountId(event.target.value);
                    setIdempotencyKey("");
                  }}
                  value={destinationAccountId}
                >
                  <option value="">
                    {data.wallets.some((wallet) => wallet.currency === selectedTargetCurrency)
                      ? `FX wallet · ${selectedTargetCurrency}`
                      : `Create ${selectedTargetCurrency} FX wallet`}
                  </option>
                  {destinationAccounts.map((account) => (
                    <option key={account.id} value={account.id}>
                      {account.accountType.toLowerCase()} · •••• {account.accountNumberLastFour}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            {selectedSource && amount && payoutRate > 0 && (
              <p className={styles.fxQuotePreview}>
                Estimated payout:{" "}
                <strong>
                  {formatMoney(previewAmount, selectedTargetCurrency)}
                </strong>
                {" · "}market {formatRate(payoutRate)} {selectedTargetCurrency} per{" "}
                {selectedSource.currency}; includes the 2% spread.
              </p>
            )}
            {sources.length === 0 && (
              <p className={styles.emptyState}>
                Converting requires an active, verified live account or an FX wallet.
                Demo and unverified accounts cannot be used.
              </p>
            )}
            <button
              className={styles.buttonPrimary}
              disabled={
                busy ||
                !selectedSource ||
                !amount ||
                amountValue <= 0 ||
                amountValue > (selectedSource?.balance ?? 0) ||
                !selectedTargetCurrency
              }
              type="submit"
            >
              {busy ? "Converting…" : "Convert currency"}
            </button>
          </form>
        </>
      ) : null}
    </section>
  );
}

function roundCurrency(amount: number, currency: string) {
  const factor = 10 ** currencyMinorUnits(currency);
  return Math.round((amount + Number.EPSILON) * factor) / factor;
}

function formatRate(value: number) {
  return new Intl.NumberFormat("en-US", {
    maximumSignificantDigits: 9,
  }).format(value);
}

function formatMoney(value: number, currency: string) {
  return formatCurrencyAmount(value, currency);
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat("en-US", {
    dateStyle: "medium",
    timeZone: "UTC",
  }).format(new Date(`${value}T00:00:00.000Z`));
}

function notifyDashboardToast(kind: "error" | "success", message: string) {
  window.dispatchEvent(
    new CustomEvent("dashboard:toast", { detail: { kind, message } }),
  );
}
