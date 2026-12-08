import type { Metadata } from "next";
import ProductPage from "../../../components/product-page";

export const metadata: Metadata = { title: "Smart Advice" };

export default function SmartAdvicePage() {
  return <ProductPage page="smart-advice" />;
}