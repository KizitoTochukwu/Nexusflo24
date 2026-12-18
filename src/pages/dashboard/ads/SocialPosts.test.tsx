import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { RouterProvider, createMemoryHistory, createRootRoute, createRoute, createRouter } from "@tanstack/react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import SocialPosts from "./SocialPosts";

vi.mock("@tanstack/react-query", () => ({ useQuery: () => ({ data: undefined }) }));
vi.mock("@/hooks/useWorkspaceId", () => ({ useWorkspaceId: () => "workspace" }));
vi.mock("@/hooks/useWorkspaceRole", () => ({ useWorkspaceRole: () => ({ canManage: true }) }));
vi.mock("@/hooks/useSocialPosts", () => ({
  useSocialPosts: () => ({ data: [
    { id: "scheduled", caption: "Queued workshop", status: "scheduled", scheduled_at: "2099-12-24T09:00:00Z", social_post_destinations: [] },
    { id: "published", caption: "Earlier workshop", status: "published", published_at: "2099-12-20T09:00:00Z", social_post_destinations: [] },
  ] }),
}));
vi.mock("@/components/social/SocialComposer", () => ({ SocialComposer: () => null }));
vi.mock("@/components/social/SocialCalendar", () => ({ SocialCalendar: ({ posts }: { posts: { id: string; caption: string }[] }) => <div>{posts.map(p => <p key={p.id}>{p.caption}</p>)}</div> }));
afterEach(cleanup);
async function open(url: string) {
  const rootRoute = createRootRoute();
  const page = createRoute({ getParentRoute: () => rootRoute, path: "$", component: SocialPosts });
  const router = createRouter({ routeTree: rootRoute.addChildren([page]), history: createMemoryHistory({ initialEntries: [url] }) });
  await router.load();
  render(<RouterProvider router={router} />);
  await screen.findByRole("tab", { name: "Calendar" });
}

describe("Calendar status filtering", () => {
  it("shows scheduled and published posts by default", async () => {
    await open("/social?layout=calendar");
    expect(screen.getByText("Queued workshop")).toBeTruthy();
    expect(screen.getByText("Earlier workshop")).toBeTruthy();
  });
  it("preserves an explicit filter and lets the user return to all", async () => {
    await open("/social?layout=calendar&view=published");
    expect(screen.queryByText("Queued workshop")).toBeNull();
    expect(screen.getByText("Earlier workshop")).toBeTruthy();
    fireEvent.mouseDown(screen.getByRole("tab", { name: "All" }), { button: 0, ctrlKey: false });
    expect(screen.getByText("Queued workshop")).toBeTruthy();
  });
  it("resets to all statuses when switching to calendar", async () => {
    await open("/social?layout=list&view=failed");
    fireEvent.mouseDown(screen.getByRole("tab", { name: "Calendar" }), { button: 0, ctrlKey: false });
    expect(screen.getByText("Queued workshop")).toBeTruthy();
    expect(screen.getByText("Earlier workshop")).toBeTruthy();
  });
});