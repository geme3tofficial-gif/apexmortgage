import type { Metadata } from "next";
import ProductPage from "../../../components/product-page";

export const metadata: Metadata = { title: "Insurance" };

export default function InsurancePage() {
  return <ProductPage page="insurance" />;
}