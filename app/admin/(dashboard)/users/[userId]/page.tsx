import { Suspense } from "react";
import AdminUserDetails from "./user-details";

export default function AdminUserDetailsPage() {
  return (
    <Suspense fallback={<p>Loading user profile...</p>}>
      <AdminUserDetails />
    </Suspense>
  );
}
