import { useState, useRef, useEffect } from "react";
import DashboardLayout from "@/components/dashboard/DashboardLayout";
import { useWorkspaceId } from "@/hooks/useWorkspaceId";
import { useWhatsAppThreads, useWhatsAppMessages } from "@/hooks/useWhatsAppInbox";
import { useEmailThreads, useEmailMessages } from "@/hooks/useEmailInbox";
import { useSmsThreads, useSmsMessages } from "@/hooks/useSmsInbox";
import { supabase } from "@/integrations/supabase/client";
import { useQueryClient } from "@tanstack/react-query";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import AiReplyButton from "@/components/messages/AiReplyButton";
import LinkContactDialog from "@/components/messages/LinkContactDialog";
import { Send, MessageCircle, Search, User, Phone, Loader2, Mail, Smartphone, Inbox, LayoutTemplate, Sparkles, AlertTriangle } from "lucide-react";
import { useWhatsAppSettings, useApprovedWhatsAppTemplates } from "@/hooks/useWhatsAppTemplates";
import { toast } from "sonner";
import { format } from "date-fns";
import { cn } from "@/lib/utils";

type Channel = "all" | "whatsapp" | "email" | "sms";

interface UnifiedThread {
  id: string;
  channel: "whatsapp" | "email" | "sms";
  identifier: string;
  displayName: string;
  subtitle: string;
  lastMessage: string;
  lastMessageAt: string;
  badge?: number | undefined;
  contactId?: string | null | undefined;
}

export default function DashboardMessages() {
  const workspaceId = useWorkspaceId();
  const [channel, setChannel] = useState<Channel>("all");
  const [selectedThread, setSelectedThread] = useState<UnifiedThread | null>(null);
  const [search, setSearch] = useState("");
  const [reply, setReply] = useState("");
  const [sending, setSending] = useState(false);
  const [templateMode, setTemplateMode] = useState(false);
  const [templateName, setTemplateName] = useState("hello_world");
  const [templateLang, setTemplateLang] = useState("en_US");
  const [linkOpen, setLinkOpen] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);

  // Data sources
  const { data: waThreads = [], isLoading: waLoading } = useWhatsAppThreads(workspaceId);
  const { data: emailThreads = [], isLoading: emailLoading } = useEmailThreads(workspaceId);
  const { data: smsThreads = [], isLoading: smsLoading } = useSmsThreads(workspaceId);

  // Messages for selected thread
  const { data: waMessages = [] } = useWhatsAppMessages(
    workspaceId,
    selectedThread?.channel === "whatsapp" ? selectedThread.identifier : null,
  );
  const { data: emailMessages = [] } = useEmailMessages(
    workspaceId,
    selectedThread?.channel === "email" ? selectedThread.identifier : null,
  );
  const { data: smsMessages = [] } = useSmsMessages(
    workspaceId,
    selectedThread?.channel === "sms" ? selectedThread.identifier : null,
  );

  // Unify threads
  const unifiedThreads: UnifiedThread[] = [
    ...waThreads.map((t) => ({
      id: `wa-${t.phone_number}`,
      channel: "whatsapp" as const,
      identifier: t.phone_number,
      displayName: t.contact_name || t.lead_name || t.phone_number,
      subtitle: t.phone_number,
      lastMessage: t.last_message || "...",
      lastMessageAt: t.last_message_at,
      badge: t.unread_count || undefined,
      contactId: t.contact_id,
    })),
    ...emailThreads.map((t) => ({
      id: `email-${t.to_email}`,
      channel: "email" as const,
      identifier: t.to_email,
      displayName: t.lead_name || t.to_email,
      subtitle: t.last_subject || t.to_email,
      lastMessage: t.last_subject || "...",
      lastMessageAt: t.last_message_at,
    })),
    ...smsThreads.map((t) => ({
      id: `sms-${t.to_number}`,
      channel: "sms" as const,
      identifier: t.to_number,
      displayName: t.contact_name || t.to_number,
      subtitle: t.contact_name ? `${t.to_number} · ${t.count} messages` : `${t.count} messages`,
      lastMessage: t.last_message || "...",
      lastMessageAt: t.last_message_at,
      contactId: t.contact_id,
    })),
  ]
    .filter((t) => channel === "all" || t.channel === channel)
    .filter((t) => {
      const q = search.toLowerCase();
      return t.displayName.toLowerCase().includes(q) || t.identifier.toLowerCase().includes(q);
    })
    .sort((a, b) => new Date(b.lastMessageAt).getTime() - new Date(a.lastMessageAt).getTime());

  // Get current messages
  const currentMessages = selectedThread?.channel === "whatsapp"
    ? waMessages.map((m: any) => ({ id: m.id, body: m.body, direction: m.direction, created_at: m.created_at, status: m.status }))
    : selectedThread?.channel === "email"
    ? emailMessages.map((m: any) => ({ id: m.id, body: m.subject ? `${m.subject}\n\n${m.body || ""}` : m.body, direction: m.direction, created_at: m.created_at, status: m.status }))
    : selectedThread?.channel === "sms"
    ? smsMessages.map((m: any) => ({ id: m.id, body: m.message, direction: (m as any).direction || "outbound", created_at: m.created_at, status: m.status }))
    : [];

  useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
  }, [currentMessages]);

  // Realtime inbox: refetch threads + messages when any related row changes
  const qc = useQueryClient();
  useEffect(() => {
    if (!workspaceId) return;
    const filter = `workspace_id=eq.${workspaceId}`;
    const channel = supabase
      .channel(`inbox-${workspaceId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "whatsapp_messages", filter }, () => {
        qc.invalidateQueries({ queryKey: ["whatsapp-threads", workspaceId] });
        qc.invalidateQueries({ queryKey: ["whatsapp-messages", workspaceId] });
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "sms_logs", filter }, () => {
        qc.invalidateQueries({ queryKey: ["sms-threads", workspaceId] });
        qc.invalidateQueries({ queryKey: ["sms-messages", workspaceId] });
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "email_logs", filter }, () => {
        qc.invalidateQueries({ queryKey: ["email-threads", workspaceId] });
        qc.invalidateQueries({ queryKey: ["email-messages", workspaceId] });
      })
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [workspaceId, qc]);

  // ─── WhatsApp 24h window awareness ───
  // The backend auto-sends an approved template (workspace default) when the
  // window is closed, so the user can keep typing freely. We compute the
  // window state here purely for transparency — to show a small banner that
  // matches HubSpot / ManyChat / Wati UX.
  const { data: waSettings } = useWhatsAppSettings(
    selectedThread?.channel === "whatsapp" ? workspaceId : null,
  );
  const { data: approvedTemplates = [] } = useApprovedWhatsAppTemplates(
    selectedThread?.channel === "whatsapp" ? workspaceId : null,
  );
  const lastInboundAt = selectedThread?.channel === "whatsapp"
    ? waMessages.find((m: any) => m.direction === "inbound")?.created_at
    : null;
  const waWindowOpen = lastInboundAt
    ? (Date.now() - new Date(lastInboundAt).getTime()) < 24 * 60 * 60 * 1000
    : false;
  const defaultTemplate = waSettings?.default_reengagement_template_id
    ? approvedTemplates.find((t) => t.id === waSettings.default_reengagement_template_id)
    : null;

  // Template mode is kept for manual use but 24h auto-fallback is handled server-side


  const handleSend = async () => {
    if ((!reply.trim() && !templateMode) || !selectedThread || !workspaceId) return;
    setSending(true);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const headers = { "Content-Type": "application/json", Authorization: `Bearer ${session?.access_token}` };

      if (selectedThread.channel === "whatsapp") {
        const payload: Record<string, unknown> = { workspaceId, to: selectedThread.identifier };

        if (templateMode) {
          payload["template"] = { name: templateName, language: templateLang };
          payload["body"] = ""; // body is optional for templates
        } else {
          payload["body"] = reply.trim();
        }

        const resp = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/whatsapp-send`, {
          method: "POST", headers,
          body: JSON.stringify(payload),
        });
        if (!resp.ok) throw new Error((await resp.json()).error || "Failed");
      } else if (selectedThread.channel === "sms") {
        const { error } = await supabase.functions.invoke("sms-send", {
          body: { workspaceId, to: selectedThread.identifier, message: reply.trim() },
        });
        if (error) throw error;
      } else if (selectedThread.channel === "email") {
        const { error } = await supabase.functions.invoke("email-send", {
          body: { workspaceId, to: selectedThread.identifier, subject: "Re: Conversation", html: `<p>${reply.trim()}</p>` },
        });
        if (error) throw error;
      }
      setReply("");
      setTemplateMode(false);
      toast.success("Message sent");
    } catch (err: any) {
      toast.error(err.message || "Failed to send");
    } finally {
      setSending(false);
    }
  };

  const channelIcon = (ch: string) => {
    switch (ch) {
      case "whatsapp": return <MessageCircle className="h-3.5 w-3.5 text-green-600" />;
      case "email": return <Mail className="h-3.5 w-3.5 text-blue-600" />;
      case "sms": return <Smartphone className="h-3.5 w-3.5 text-orange-600" />;
      default: return null;
    }
  };

  const conversationContext = currentMessages.map(m => `${m.direction === "outbound" ? "You" : "Them"}: ${m.body}`).join("\n");

  const isLoading = waLoading || emailLoading || smsLoading;

  return (
    <DashboardLayout>
      <div className="p-4 md:p-6">
        <div className="flex items-center justify-between mb-4">
          <h1 className="text-2xl font-bold text-foreground flex items-center gap-2">
            <Inbox className="h-6 w-6 text-accent" />
            Messages
          </h1>
        </div>

        {/* Channel tabs */}
        <Tabs value={channel} onValueChange={(v) => { setChannel(v as Channel); setSelectedThread(null); }} className="mb-4">
          <TabsList>
            <TabsTrigger value="all" className="gap-1.5"><Inbox className="h-3.5 w-3.5" />All</TabsTrigger>
            <TabsTrigger value="whatsapp" className="gap-1.5"><MessageCircle className="h-3.5 w-3.5" />WhatsApp</TabsTrigger>
            <TabsTrigger value="email" className="gap-1.5"><Mail className="h-3.5 w-3.5" />Email</TabsTrigger>
            <TabsTrigger value="sms" className="gap-1.5"><Smartphone className="h-3.5 w-3.5" />SMS</TabsTrigger>
          </TabsList>
        </Tabs>

        <div className="grid grid-cols-1 md:grid-cols-[340px_1fr] gap-4 h-[calc(100vh-240px)]">
          {/* Thread List */}
          <Card className="flex flex-col overflow-hidden">
            <div className="p-3 border-b">
              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search conversations..." className="pl-9" />
              </div>
            </div>
            <ScrollArea className="flex-1">
              {isLoading ? (
                <div className="flex items-center justify-center py-12"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>
              ) : unifiedThreads.length === 0 ? (
                <div className="text-center py-12 text-muted-foreground text-sm">No conversations yet</div>
              ) : (
                unifiedThreads.map(t => (
                  <button
                    key={t.id}
                    onClick={() => setSelectedThread(t)}
                    className={cn(
                      "w-full text-left px-4 py-3 border-b hover:bg-muted/50 transition-colors",
                      selectedThread?.id === t.id && "bg-accent/10 border-l-2 border-l-accent",
                    )}
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2 min-w-0">
                        <div className="h-9 w-9 rounded-full bg-accent/20 flex items-center justify-center shrink-0">
                          {channelIcon(t.channel) || <User className="h-4 w-4 text-accent" />}
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm font-medium truncate text-foreground">{t.displayName}</p>
                          <p className="text-xs text-muted-foreground truncate">{t.subtitle}</p>
                        </div>
                      </div>
                      <div className="flex flex-col items-end gap-1 shrink-0">
                        <span className="text-[10px] text-muted-foreground">{format(new Date(t.lastMessageAt), "MMM d")}</span>
                        {t.badge && t.badge > 0 && (
                          <Badge variant="default" className="h-5 min-w-[20px] text-[10px] bg-accent text-accent-foreground">{t.badge}</Badge>
                        )}
                        {(t.channel === "whatsapp" || t.channel === "sms") && !t.contactId && (
                          <Badge variant="outline" className="text-[9px] h-4 border-amber-300 text-amber-700">Unlinked</Badge>
                        )}
                      </div>
                    </div>
                    <p className="text-xs text-muted-foreground truncate mt-1 pl-11">{t.lastMessage}</p>
                  </button>
                ))
              )}
            </ScrollArea>
          </Card>

          {/* Chat View */}
          <Card className="flex flex-col overflow-hidden">
            {!selectedThread ? (
              <div className="flex-1 flex flex-col items-center justify-center text-muted-foreground gap-3">
                <Inbox className="h-12 w-12 opacity-30" />
                <p className="text-sm">Select a conversation to start chatting</p>
              </div>
            ) : (
              <>
                <div className="flex items-center gap-3 p-4 border-b bg-muted/30">
                  <div className="h-10 w-10 rounded-full bg-accent/20 flex items-center justify-center">
                    {channelIcon(selectedThread.channel)}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="font-medium text-foreground truncate">{selectedThread.displayName}</p>
                    <p className="text-xs text-muted-foreground flex items-center gap-1">
                      <Badge variant="outline" className="text-[10px] h-4 capitalize">{selectedThread.channel}</Badge>
                      {selectedThread.identifier}
                    </p>
                  </div>
                  <AiReplyButton conversationContext={conversationContext} onSuggestion={(text) => setReply(text)} />
                  {(selectedThread.channel === "whatsapp" || selectedThread.channel === "sms") && (
                    selectedThread.contactId ? (
                      <Button
                        variant="ghost"
                        size="sm"
                        className="text-xs"
                        onClick={() => window.open(`/dashboard/${workspaceId}/crm/contacts/${selectedThread.contactId}`, "_blank")}
                      >
                        <User className="h-3.5 w-3.5 mr-1" /> View contact
                      </Button>
                    ) : (
                      <Button variant="outline" size="sm" className="text-xs border-amber-300 text-amber-700" onClick={() => setLinkOpen(true)}>
                        <User className="h-3.5 w-3.5 mr-1" /> Link to contact
                      </Button>
                    )
                  )}
                </div>

                <div ref={scrollRef} className="flex-1 overflow-y-auto p-4 space-y-3">
                  {currentMessages.length === 0 ? (
                    <p className="text-center text-muted-foreground text-sm py-12">No messages yet</p>
                  ) : (
                    currentMessages.map(msg => (
                      <div
                        key={msg.id}
                        className={cn(
                          "max-w-[75%] rounded-2xl px-4 py-2.5 text-sm",
                          msg.direction === "outbound"
                            ? "ml-auto bg-accent text-accent-foreground rounded-br-md"
                            : "mr-auto bg-muted text-foreground rounded-bl-md",
                        )}
                      >
                        <p className="whitespace-pre-wrap break-words">{msg.body}</p>
                        <p className={cn("text-[10px] mt-1", msg.direction === "outbound" ? "text-accent-foreground/60" : "text-muted-foreground")}>
                          {format(new Date(msg.created_at), "h:mm a")}
                          {msg.direction === "outbound" && msg.status && <span className="ml-1.5">• {msg.status}</span>}
                        </p>
                      </div>
                    ))
                  )}
                </div>


                {/* WhatsApp 24h window status banner */}
                {selectedThread.channel === "whatsapp" && !templateMode && (
                  waWindowOpen ? (
                    <div className="mx-3 mt-3 rounded-md bg-green-50 border border-green-200 px-3 py-1.5 text-[11px] text-green-800 flex items-center gap-1.5">
                      <span className="h-1.5 w-1.5 rounded-full bg-green-500" />
                      24h window open — free-form replies allowed
                    </div>
                  ) : defaultTemplate ? (
                    <div className="mx-3 mt-3 rounded-md bg-accent/10 border border-accent/30 px-3 py-1.5 text-[11px] text-foreground flex items-center gap-1.5">
                      <Sparkles className="h-3 w-3 text-accent" />
                      <span>
                        Window closed — your message will auto-send as template{" "}
                        <strong>{defaultTemplate.name}</strong> (~£0.04)
                      </span>
                    </div>
                  ) : (
                    <div className="mx-3 mt-3 rounded-md bg-amber-50 border border-amber-200 px-3 py-1.5 text-[11px] text-amber-900 flex items-center gap-1.5">
                      <AlertTriangle className="h-3 w-3" />
                      <span>
                        Window closed — sends will fail.{" "}
                        <a href={`/dashboard/${workspaceId}/settings?tab=channels`} className="underline font-medium">
                          Set a default re-engagement template
                        </a>
                      </span>
                    </div>
                  )
                )}

                {/* Template selector */}
                {templateMode && selectedThread.channel === "whatsapp" && (
                  <div className="mx-3 mt-3 p-3 rounded-lg bg-muted/50 border space-y-2">
                    <div className="flex items-center justify-between">
                      <p className="text-xs font-medium text-foreground flex items-center gap-1.5">
                        <LayoutTemplate className="h-3.5 w-3.5" />
                        Send Template Message
                      </p>
                      <Button variant="ghost" size="sm" className="h-6 text-xs" onClick={() => setTemplateMode(false)}>Cancel</Button>
                    </div>
                    <div className="flex gap-2">
                      <Input
                        value={templateName}
                        onChange={e => setTemplateName(e.target.value)}
                        placeholder="Template name (e.g. hello_world)"
                        className="flex-1 h-8 text-xs"
                      />
                      <Input
                        value={templateLang}
                        onChange={e => setTemplateLang(e.target.value)}
                        placeholder="Language code"
                        className="w-24 h-8 text-xs"
                      />
                    </div>
                    <p className="text-[10px] text-muted-foreground">
                      Enter the exact template name from your Meta Business Manager. The template must be approved before use.
                    </p>
                  </div>
                )}

                <div className="p-3 border-t flex gap-2">
                  {selectedThread.channel === "whatsapp" && !templateMode && (
                    <Button
                      variant="outline"
                      size="icon"
                      className="shrink-0"
                      title="Send template message"
                      onClick={() => setTemplateMode(true)}
                    >
                      <LayoutTemplate className="h-4 w-4" />
                    </Button>
                  )}
                  {templateMode ? (
                    <Button
                      onClick={handleSend}
                      disabled={sending || !templateName.trim()}
                      className="flex-1 bg-accent text-accent-foreground hover:bg-accent/90"
                    >
                      {sending ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <Send className="h-4 w-4 mr-2" />}
                      Send Template
                    </Button>
                  ) : (
                    <>
                      <Input
                        value={reply}
                        onChange={e => setReply(e.target.value)}
                        placeholder={`Reply via ${selectedThread.channel}...`}
                        className="flex-1"
                        onKeyDown={e => e.key === "Enter" && !e.shiftKey && handleSend()}
                        disabled={sending}
                      />
                      <Button
                        onClick={handleSend}
                        disabled={sending || !reply.trim()}
                        size="icon"
                        className="bg-accent text-accent-foreground hover:bg-accent/90 shrink-0"
                      >
                        {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                      </Button>
                    </>
                  )}
                </div>
              </>
            )}
          </Card>
        </div>
      </div>

      {selectedThread && (selectedThread.channel === "whatsapp" || selectedThread.channel === "sms") && workspaceId && (
        <LinkContactDialog
          open={linkOpen}
          onOpenChange={setLinkOpen}
          workspaceId={workspaceId}
          channel={selectedThread.channel}
          identifier={selectedThread.identifier}
          suggestedName={
            selectedThread.displayName !== selectedThread.identifier ? selectedThread.displayName : undefined
          }
          onLinked={() => {
            qc.invalidateQueries({ queryKey: ["whatsapp-threads", workspaceId] });
            qc.invalidateQueries({ queryKey: ["sms-threads", workspaceId] });
          }}
        />
      )}
    </DashboardLayout>
  );
}
