import { fireEvent, render, screen, cleanup } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SocialCalendar } from "./SocialCalendar";
import type { SocialPost } from "@/hooks/useSocialPosts";

afterEach(cleanup);
const month = new Date(2026, 11, 1);
describe("Social calendar date shortcuts", () => {
  it("opens creation with the selected local date", () => {
    const onCreate = vi.fn();
    render(<SocialCalendar posts={[]} month={month} onMonth={vi.fn()} onOpen={vi.fn()} onCreate={onCreate} />);
    fireEvent.click(screen.getByRole("button", { name: "Create post for 20 December 2026" }));
    expect(onCreate).toHaveBeenCalledWith(new Date(2026, 11, 20));
  });
  it("does not offer creation without management permission", () => {
    render(<SocialCalendar posts={[]} month={month} onMonth={vi.fn()} onOpen={vi.fn()} />);
    expect(screen.queryByRole("button", { name: /Create post for/ })).toBeNull();
  });
  it("opens an existing post without also creating a new post", () => {
    const onOpen = vi.fn(), onCreate = vi.fn();
    const post = { id: "test", caption: "Existing workshop post", status: "scheduled", scheduled_at: new Date(2026, 11, 20, 10).toISOString() } as SocialPost;
    render(<SocialCalendar posts={[post]} month={month} onMonth={vi.fn()} onOpen={onOpen} onCreate={onCreate} />);
    fireEvent.click(screen.getByRole("button", { name: "10:00 Existing workshop post" }));
    expect(onOpen).toHaveBeenCalledWith(post);
    expect(onCreate).not.toHaveBeenCalled();
  });
});