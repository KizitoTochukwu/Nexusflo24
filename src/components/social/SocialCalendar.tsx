import { useMemo } from "react";
import {
  addDays, addMonths, endOfMonth, endOfWeek, format, isSameDay, isSameMonth, startOfMonth, startOfWeek,
} from "date-fns";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { SocialPost } from "@/hooks/useSocialPosts";

const DOT: Record<string, string> = {
  published: "bg-emerald-500", failed: "bg-destructive", partially_published: "bg-amber-500",
  scheduled: "bg-primary", publishing: "bg-accent", draft: "bg-muted-foreground", cancelled: "bg-muted-foreground/40",
};

export function SocialCalendar({ posts, month, onMonth, onOpen }: {
  posts: SocialPost[]; month: Date; onMonth: (d: Date) => void; onOpen: (p: SocialPost) => void;
}) {
  const days = useMemo(() => {
    const out: Date[] = [];
    for (let d = startOfWeek(startOfMonth(month), { weekStartsOn: 1 }); d <= endOfWeek(endOfMonth(month), { weekStartsOn: 1 }); d = addDays(d, 1)) out.push(d);
    return out;
  }, [month]);
  const dated = posts.filter((p) => p.scheduled_at || p.published_at);
  return (
    <div className="rounded-xl border bg-card">
      <div className="flex items-center justify-between border-b px-3 py-2">
        <Button variant="ghost" size="icon" aria-label="Previous month" onClick={() => onMonth(addMonths(month, -1))}><ChevronLeft className="h-4 w-4" /></Button>
        <span className="text-sm font-semibold">{format(month, "MMMM yyyy")}</span>
        <Button variant="ghost" size="icon" aria-label="Next month" onClick={() => onMonth(addMonths(month, 1))}><ChevronRight className="h-4 w-4" /></Button>
      </div>
      <div className="grid grid-cols-7 border-b text-center text-[11px] font-medium text-muted-foreground">
        {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => <div key={d} className="py-1.5">{d}</div>)}
      </div>
      <div className="grid grid-cols-7">
        {days.map((d) => {
          const items = dated.filter((p) => isSameDay(new Date(p.scheduled_at ?? p.published_at!), d));
          return (
            <div key={d.toISOString()} className={`min-h-[92px] border-b border-r p-1 ${isSameMonth(d, month) ? "" : "bg-muted/30 text-muted-foreground"}`}>
              <div className={`mb-1 text-[11px] ${isSameDay(d, new Date()) ? "font-bold text-primary" : ""}`}>{format(d, "d")}</div>
              <div className="space-y-0.5">
                {items.slice(0, 3).map((p) => (
                  <button key={p.id} type="button" onClick={() => onOpen(p)}
                    className="flex w-full items-center gap-1 truncate rounded px-1 py-0.5 text-left text-[11px] hover:bg-muted">
                    <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${DOT[p.status] ?? DOT.draft}`} />
                    <span className="truncate">{format(new Date(p.scheduled_at ?? p.published_at!), "HH:mm")} {p.caption}</span>
                  </button>
                ))}
                {items.length > 3 && <div className="px-1 text-[10px] text-muted-foreground">+{items.length - 3} more</div>}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
