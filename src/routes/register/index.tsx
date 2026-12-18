import { createFileRoute } from "@tanstack/react-router";
import RedirectIfAuth from "@/components/auth/RedirectIfAuth";
import Register from "@/pages/Register";

export const Route = createFileRoute("/register/")({
  ssr: false,
  component: () => (
    <RedirectIfAuth>
      <Register />
    </RedirectIfAuth>
  ),
});
