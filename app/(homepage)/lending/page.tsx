import type { Metadata } from "next";
import ProductPage from "../../../components/product-page";

export const metadata: Metadata = { title: "Lending" };

export default function LendingPage() {
  return <ProductPage page="lending" />;
}