import type { Metadata } from "next";
import ProductPage from "../../../components/product-page";

export const metadata: Metadata = { title: "Accounts" };

export default function AccountsPage() {
  return <ProductPage page="accounts" />;
}