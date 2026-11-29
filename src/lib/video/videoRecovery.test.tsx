import { cleanup, render, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import PromoVideoStudio from "@/pages/dashboard/PromoVideoStudio";

const { invoke } = vi.hoisted(() => ({ invoke: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { functions: { invoke } } }));
vi.mock("@/hooks/useWorkspaceId", () => ({ useWorkspaceId: () => "workspace-test" }));
vi.mock("@/hooks/useWorkspaceRole", () => ({ useWorkspaceRole: () => ({ role: "owner", isAdmin: true }) }));

afterEach(() => { cleanup(); invoke.mockReset(); });

describe("pending video recovery", () => {
  it("resumes a stored job on opening without creating another paid generation", async () => {
    invoke.mockImplementation(async (_name, { body }) => ({ data: body.action === "list"
      ? { items: [], active_job: { video_id: "existing-job", started_at: Date.now() - 120_000 } }
      : { status: "completed", url: "https://example.test/clip.mp4" }, error: null }));
    render(<PromoVideoStudio />);
    await waitFor(() => expect(invoke.mock.calls.some(([, args]) => args.body.action === "status" && args.body.video_id === "existing-job" && args.body.workspace_id === "workspace-test")).toBe(true));
    expect(invoke.mock.calls.some(([, args]) => args.body.action === "create")).toBe(false);
  });

  it("never starts another generation when status tracking fails", async () => {
    invoke.mockImplementation(async (_name, { body }) => body.action === "list"
      ? { data: { items: [], active_job: { video_id: "pending-job", started_at: Date.now() } }, error: null }
      : { data: null, error: new Error("Connection interrupted") });
    render(<PromoVideoStudio />);
    await waitFor(() => expect(invoke.mock.calls.some(([, args]) => args.body.action === "status")).toBe(true));
    expect(invoke.mock.calls.some(([, args]) => args.body.action === "create")).toBe(false);
  });
});