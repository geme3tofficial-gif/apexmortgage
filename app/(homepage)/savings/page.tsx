import type { Metadata } from "next";
import ProductPage from "../../../components/product-page";

export const metadata: Metadata = { title: "Savings" };

export default function SavingsPage() {
  return <ProductPage page="savings" />;
}