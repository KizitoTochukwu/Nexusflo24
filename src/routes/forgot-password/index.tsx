import { createFileRoute } from "@tanstack/react-router";
import RedirectIfAuth from "@/components/auth/RedirectIfAuth";
import ForgotPassword from "@/pages/ForgotPassword";

export const Route = createFileRoute("/forgot-password/")({
  ssr: false,
  component: () => (
    <RedirectIfAuth>
      <ForgotPassword />
    </RedirectIfAuth>
  ),
});
