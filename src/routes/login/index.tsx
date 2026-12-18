import { createFileRoute } from "@tanstack/react-router";
import RedirectIfAuth from "@/components/auth/RedirectIfAuth";
import Login from "@/pages/Login";

export const Route = createFileRoute("/login/")({
  ssr: false,
  component: () => (
    <RedirectIfAuth>
      <Login />
    </RedirectIfAuth>
  ),
});
