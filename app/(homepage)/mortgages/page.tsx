import type { Metadata } from "next";
import ProductPage from "../../../components/product-page";

export const metadata: Metadata = { title: "Mortgages" };

export default function MortgagesPage() {
  return <ProductPage page="mortgages" />;
}
