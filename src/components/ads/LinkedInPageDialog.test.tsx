import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import LinkedInPageDialog from "./LinkedInPageDialog";
const { invoke } = vi.hoisted(() => ({ invoke: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { functions: { invoke } } }));
vi.mock("sonner", () => ({ toast: { success: vi.fn() } }));
afterEach(() => { cleanup(); invoke.mockReset(); });
function open() {
  const onOpenChange = vi.fn();
  render(<QueryClientProvider client={new QueryClient()}><LinkedInPageDialog open onOpenChange={onOpenChange} workspaceId="workspace" /></QueryClientProvider>);
  return onOpenChange;
}
describe("Secure LinkedIn connection form", () => {
  it("masks the token and prevents an empty connection attempt", () => {
    open();
    expect(screen.getByLabelText("LinkedIn access token")).toHaveAttribute("type", "password");
    expect(screen.getByRole("button", { name: "Verify and connect" })).toBeDisabled();
    expect(invoke).not.toHaveBeenCalled();
  });
  it("only closes after verification and removes the entered token", async () => {
    invoke.mockResolvedValue({ data: { connected: true }, error: null });
    const closed = open();
    fireEvent.change(screen.getByLabelText("LinkedIn Page ID"), { target: { value: "123" } });
    fireEvent.change(screen.getByLabelText("LinkedIn access token"), { target: { value: "fixture-only" } });
    fireEvent.click(screen.getByRole("button", { name: "Verify and connect" }));
    await waitFor(() => expect(closed).toHaveBeenCalledWith(false));
    expect(invoke).toHaveBeenCalledWith("linkedin-page-connect", expect.objectContaining({ body: expect.objectContaining({ workspace_id: "workspace", page_id: "123" }) }));
    expect(screen.getByLabelText("LinkedIn access token")).toHaveValue("");
  });
});