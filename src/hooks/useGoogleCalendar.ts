import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { toast } from "sonner";
import { useEffect, useCallback } from "react";

export type GoogleCalendarItem = {
  id: string;
  summary: string;
  primary: boolean;
  backgroundColor?: string | undefined;
};

export function useGoogleCalendarStatus(bookingPageId: string | undefined) {
  const { user } = useAuth();

  return useQuery({
    queryKey: ["google-calendar-status", bookingPageId],
    queryFn: async () => {
      if (!bookingPageId) return null;
      const { data, error } = await supabase
        .rpc("get_booking_calendar_status" as any, { p_booking_page_id: bookingPageId })
        .maybeSingle();
      if (error) throw error;
      return {
        connected: Boolean((data as any)?.connected),
        tokenId: (data as any)?.token_id ?? null,
        calendarId: (data as any)?.calendar_id ?? null,
      };
    },
    enabled: !!user && !!bookingPageId,
  });
}

export function useGoogleCalendarList(tokenId: string | null | undefined) {
  const { user } = useAuth();

  return useQuery({
    queryKey: ["google-calendar-list", tokenId],
    queryFn: async (): Promise<{ calendars: GoogleCalendarItem[]; selected: string }> => {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) throw new Error("Not authenticated");

      const projectId = import.meta.env.VITE_SUPABASE_PROJECT_ID;
      const res = await fetch(
        `https://${projectId}.supabase.co/functions/v1/google-calendar-auth?action=calendars`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${session.access_token}`,
          },
          body: JSON.stringify({ token_id: tokenId }),
        }
      );
      const data = await res.json();
      if (data.error) throw new Error(data.error);
      return data;
    },
    enabled: !!user && !!tokenId,
  });
}

export function useSelectGoogleCalendar() {
  const qc = useQueryClient();

  return useMutation({
    mutationFn: async ({ tokenId, calendarId }: { tokenId: string; calendarId: string }) => {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) throw new Error("Not authenticated");

      const projectId = import.meta.env.VITE_SUPABASE_PROJECT_ID;
      const res = await fetch(
        `https://${projectId}.supabase.co/functions/v1/google-calendar-auth?action=select-calendar`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${session.access_token}`,
          },
          body: JSON.stringify({ token_id: tokenId, calendar_id: calendarId }),
        }
      );
      const data = await res.json();
      if (data.error) throw new Error(data.error);
      return data;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["google-calendar-status"] });
      qc.invalidateQueries({ queryKey: ["google-calendar-list"] });
      toast.success("Calendar updated");
    },
    onError: (e: any) => toast.error(e.message || "Failed to update calendar"),
  });
}

export function useGoogleCalendarConnect() {
  const qc = useQueryClient();

  useEffect(() => {
    // The sign-in popup is served by the backend, so only messages from the
    // backend's address (or this app) count as a "connected" notice.
    const trusted = new Set<string>([window.location.origin]);
    try {
      trusted.add(new URL(import.meta.env.VITE_SUPABASE_URL as string).origin);
    } catch {
      // no backend address configured: only this app's own messages count
    }
    const handler = (e: MessageEvent) => {
      if (!trusted.has(e.origin)) return;
      if (e.data?.type === "GOOGLE_CALENDAR_CONNECTED") {
        qc.invalidateQueries({ queryKey: ["google-calendar-status"] });
        qc.invalidateQueries({ queryKey: ["google-calendar-list"] });
        qc.invalidateQueries({ queryKey: ["booking-pages"] });
        qc.invalidateQueries({ queryKey: ["getting-started"] });
        toast.success("Google Calendar connected!");
      }
    };
    window.addEventListener("message", handler);
    return () => window.removeEventListener("message", handler);
  }, [qc]);

  const connect = useCallback(async (workspaceId: string, bookingPageId: string) => {
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) {
        toast.error("Please log in first");
        return;
      }

      const projectId = import.meta.env.VITE_SUPABASE_PROJECT_ID;
      const res = await fetch(
        `https://${projectId}.supabase.co/functions/v1/google-calendar-auth?action=start`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${session.access_token}`,
          },
          body: JSON.stringify({ workspace_id: workspaceId, booking_page_id: bookingPageId }),
        }
      );

      const data = await res.json();
      if (data.error) {
        toast.error(data.error);
        return;
      }

      window.open(data.url, "google-calendar-auth", "width=600,height=700");
    } catch (err: any) {
      toast.error(err.message || "Failed to start Google Calendar connection");
    }
  }, []);

  const disconnect = useCallback(async (bookingPageId: string, tokenId: string) => {
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) return;

      const projectId = import.meta.env.VITE_SUPABASE_PROJECT_ID;
      const res = await fetch(
        `https://${projectId}.supabase.co/functions/v1/google-calendar-auth?action=disconnect`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${session.access_token}`,
          },
          body: JSON.stringify({ booking_page_id: bookingPageId, token_id: tokenId }),
        }
      );

      const data = await res.json();
      if (data.error) {
        toast.error(data.error);
        return;
      }

      qc.invalidateQueries({ queryKey: ["google-calendar-status"] });
      qc.invalidateQueries({ queryKey: ["google-calendar-list"] });
      qc.invalidateQueries({ queryKey: ["booking-pages"] });
      toast.success("Google Calendar disconnected");
    } catch (err: any) {
      toast.error(err.message || "Failed to disconnect");
    }
  }, [qc]);

  return { connect, disconnect };
}
