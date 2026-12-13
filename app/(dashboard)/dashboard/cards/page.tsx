"use client";

import Image from "next/image";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import DashboardModal from "../dashboard-modal";
import { ListingSkeleton } from "../dashboard-skeleton";
import styles from "../dashboard.module.css";

type CardType = "credit" | "debit";
type ProductCode = "everyday" | "rewards" | "travel";
type CardProduct = {
  code: ProductCode;
  name: string;
  type: CardType;
  description: string;
};
type CardRequest = {
  id: string;
  cardType: string;
  productCode: string;
  status: string;
  createdAt: string;
};

const products: CardProduct[] = [
  {
    code: "everyday",
    name: "Surecrest Everyday",
    type: "debit",
    description: "A debit card request linked to your everyday account.",
  },
  {
    code: "rewards",
    name: "Surecrest Rewards",
    type: "credit",
    description: "A credit card request for everyday purchases.",
  },
  {
    code: "travel",
    name: "Surecrest Travel",
    type: "credit",
    description: "A credit card request designed for travel spending.",
  },
];

export default function CardsPage() {
  const router = useRouter();
  const [requests, setRequests] = useState<CardRequest[]>([]);
  const [filter, setFilter] = useState<"all" | CardType>("all");
  const [selectedProduct, setSelectedProduct] = useState<CardProduct | null>(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loaded, setLoaded] = useState(false);

  const loadRequests = useCallback(async () => {
    const response = await fetch("/api/account/cards", { cache: "no-store" });
    if (response.status === 401) {
      router.replace("/login");
      return;
    }
    const result = (await response.json()) as {
      error?: string;
      requests?: CardRequest[];
    };
    if (!response.ok) throw new Error(result.error ?? "Could not load card requests.");
    setRequests(result.requests ?? []);
    setLoaded(true);
    setLoading(false);
  }, [router]);

  useEffect(() => {
    const refresh = () => {
      loadRequests().catch((loadError: unknown) => {
        setError(
          loadError instanceof Error ? loadError.message : "Could not load card requests.",
        );
        setLoading(false);
      });
    };
    refresh();
  }, [loadRequests]);

  const visibleProducts = useMemo(
    () => products.filter((product) => filter === "all" || product.type === filter),
    [filter],
  );

  async function submitRequest() {
    if (!selectedProduct) return;
    setBusy(true);
    setError("");

    try {
      const response = await fetch("/api/account/cards", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          cardType: selectedProduct.type,
          productCode: selectedProduct.code,
        }),
      });
      const result = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(result.error ?? "Could not submit the card request.");

      setSelectedProduct(null);
      setMessage("Card request submitted for review. No card has been issued.");
      await loadRequests();
    } catch (actionError) {
      setError(
        actionError instanceof Error
          ? actionError.message
          : "Could not submit the card request.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className={styles.page}>
      <header className={styles.pageHeading}>
        <div>
          <p className={styles.eyebrow}>Payment cards</p>
          <h1>Cards</h1>
          <p>Explore card options and follow the status of your requests.</p>
        </div>
        <button
          className={styles.buttonPrimary}
          onClick={() => setSelectedProduct(products[0])}
          type="button"
        >
          Request a card
        </button>
      </header>

      {error && <p className={styles.alert} role="alert">{error}</p>}
      {message && <p className={styles.success} role="status">{message}</p>}

      <div aria-label="Filter card types" className={styles.filterPills} role="group">
        {(["all", "credit", "debit"] as const).map((value) => (
          <button
            aria-pressed={filter === value}
            className={filter === value ? styles.filterPillActive : styles.filterPill}
            key={value}
            onClick={() => setFilter(value)}
            type="button"
          >
            {value === "all" ? "All" : value}
          </button>
        ))}
      </div>

      <section aria-label="Available card products" className={styles.productGrid}>
        {visibleProducts.map((product) => (
          <article className={styles.productCard} key={product.code}>
            <div className={styles.productCardArt}>
              <Image
                alt=""
                className={styles.productCardEmblem}
                height={38}
                src="/images/surecrest-emblem.png"
                width={68}
              />
              <strong>{product.name}</strong>
              <small>{product.type} card</small>
            </div>
            <p>{product.description}</p>
            <button
              className={styles.buttonSecondary}
              onClick={() => setSelectedProduct(product)}
              type="button"
            >
              Choose card
            </button>
          </article>
        ))}
      </section>

      <section aria-busy={loading} className={styles.listPanel}>
        <div className={styles.listPanelHeader}>
          <h2>Your card requests</h2>
        </div>
        {loading ? (
          <ListingSkeleton label="card requests" rows={3} />
        ) : !loaded ? (
          <p className={styles.emptyState}>Card requests could not be loaded.</p>
        ) : requests.length === 0 ? (
          <p className={styles.emptyState}>You have no card requests.</p>
        ) : (
          <div className={styles.dataList}>
            {requests.map((request) => {
              const product = products.find((item) => item.code === request.productCode);
              return (
                <article className={styles.dataRow} key={request.id}>
                  <div>
                    <strong>{product?.name ?? "Card request"}</strong>
                    <small>{request.cardType.toLowerCase()} · {formatDate(request.createdAt)}</small>
                  </div>
                  <span className={styles.pill}>{request.status.toLowerCase()}</span>
                  <span />
                </article>
              );
            })}
          </div>
        )}
      </section>

      {selectedProduct && (
        <DashboardModal
          onClose={() => {
            setSelectedProduct(null);
            setError("");
          }}
          title="Request a card"
        >
          <p className={styles.modalCopy}>
            Request {selectedProduct.name} ({selectedProduct.type}). This creates a request for review; it does not issue a payment card.
          </p>
          {error && <p className={styles.alert} role="alert">{error}</p>}
          <div className={styles.modalActions}>
            <button
              className={styles.buttonSecondary}
              onClick={() => setSelectedProduct(null)}
              type="button"
            >
              Cancel
            </button>
            <button
              className={styles.buttonPrimary}
              disabled={busy}
              onClick={() => void submitRequest()}
              type="button"
            >
              {busy ? "Submitting..." : "Continue"}
            </button>
          </div>
        </DashboardModal>
      )}
    </main>
  );
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat("en-US", { dateStyle: "medium" }).format(new Date(value));
}
