import type { Metadata } from "next";
import ProductPage from "../../../components/product-page";

export const metadata: Metadata = { title: "Ways to Finance" };

export default function WaysToFinancePage() {
  return <ProductPage page="ways-to-finance" />;
}