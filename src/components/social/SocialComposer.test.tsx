import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SocialComposer } from "./SocialComposer";

const { mutate } = vi.hoisted(() => ({ mutate: vi.fn() }));
vi.mock("@/hooks/useSocialPosts", () => ({
  useSaveSocialPost: () => ({ mutate, isPending: false }),
  useSocialMediaUrls: () => ({ data: {} }),
  uploadSocialImage: vi.fn(),
}));
afterEach(() => { cleanup(); vi.restoreAllMocks(); });
beforeEach(() => { mutate.mockClear(); });

function composer(initialDate: Date | null = new Date(2099, 11, 24)) {
  render(<SocialComposer open onOpenChange={vi.fn()} workspaceId="workspace" post={null} linkedInReady={false} initialDate={initialDate} />);
  fireEvent.click(screen.getByRole("checkbox", { name: "Instagram" }));
  fireEvent.change(screen.getByLabelText("Caption"), { target: { value: "A scheduled workshop" } });
}

describe("Social scheduling intent", () => {
  it("schedules for the chosen time without requesting immediate publication", () => {
    composer();
    const confirm = vi.spyOn(window, "confirm");
    fireEvent.click(screen.getByRole("button", { name: "Schedule" }));
    expect(mutate).toHaveBeenCalledWith(expect.objectContaining({ mode: "schedule", scheduledAt: new Date(2099, 11, 24, 9).toISOString() }), expect.any(Object));
    expect(confirm).not.toHaveBeenCalled();
  });
  it("does not publish when the user declines to override their selected time", () => {
    composer();
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    fireEvent.click(screen.getByRole("button", { name: "Publish now" }));
    expect(confirm).toHaveBeenCalledWith(expect.stringContaining("Publish now ignores that time"));
    expect(mutate).not.toHaveBeenCalled();
  });
  it("allows immediate publishing only after explicit confirmation", () => {
    composer();
    vi.spyOn(window, "confirm").mockReturnValue(true);
    fireEvent.click(screen.getByRole("button", { name: "Publish now" }));
    expect(mutate).toHaveBeenCalledWith(expect.objectContaining({ mode: "now" }), expect.any(Object));
  });
  it("cannot schedule without a chosen time", () => {
    composer(null);
    fireEvent.click(screen.getByRole("button", { name: "Schedule" }));
    expect(mutate).not.toHaveBeenCalled();
  });
  it("keeps disconnected LinkedIn as draft-only", () => {
    composer();
    fireEvent.click(screen.getByRole("checkbox", { name: /LinkedIn Page/ }));
    expect(screen.getByRole("button", { name: "Schedule" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Publish now" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Save draft" }));
    expect(mutate).toHaveBeenCalledWith(expect.objectContaining({ mode: "draft", networks: ["facebook", "linkedin"] }), expect.any(Object));
  });
  it("schedules a connected LinkedIn Page with no manual publish", () => {
    render(<SocialComposer open onOpenChange={vi.fn()} workspaceId="workspace" post={null} linkedInReady initialDate={new Date(2099, 11, 24)} />);
    fireEvent.click(screen.getByRole("checkbox", { name: "Instagram" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Facebook Page" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "LinkedIn Page" }));
    fireEvent.change(screen.getByLabelText("Caption"), { target: { value: "LinkedIn workshop" } });
    fireEvent.click(screen.getByRole("button", { name: "Schedule" }));
    expect(mutate).toHaveBeenCalledWith(expect.objectContaining({ mode: "schedule", networks: ["linkedin"] }), expect.any(Object));
  });
});