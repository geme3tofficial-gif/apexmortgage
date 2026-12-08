import type { Metadata } from "next";
import ProductPage from "../../../components/product-page";

export const metadata: Metadata = { title: "Credit Cards" };

export default function CreditCardsPage() {
  return <ProductPage page="credit-cards" />;
}