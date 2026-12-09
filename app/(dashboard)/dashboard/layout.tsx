import type { ReactNode } from "react";
import DashboardShell from "./dashboard-shell";

export default function UserDashboardLayout({
  children,
}: {
  children: ReactNode;
}) {
  return <DashboardShell>{children}</DashboardShell>;
}
