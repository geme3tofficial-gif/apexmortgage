import type { Metadata } from "next";
import ProductPage from "../../../components/product-page";

export const metadata: Metadata = { title: "About Apex" };

export default function AboutPage() {
  return <ProductPage page="about" />;
}