import type { Metadata } from "next";
import ProductPage from "../../../components/product-page";

export const metadata: Metadata = { title: "Investments" };

export default function InvestmentPage() {
  return <ProductPage page="investment" />;
}