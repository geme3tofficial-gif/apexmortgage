import { redirect } from "next/navigation";

export default function CounterTransactionsRedirect() {
  redirect("/admin/funding");
}
