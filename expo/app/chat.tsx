import { useLocalSearchParams } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { SymbolView } from "expo-symbols";
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, FlatList, type FlatListInstance, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { LoadFailed, Notice, SkeletonRows, StackHeader } from "@/components/screen";
import { Text } from "@/components/ui/Text";
import { ApiError, type GetMobileThreadOutput } from "@/lib/api.gen";
import { dayAndTime, titleCase } from "@/lib/format";
import { getMobileThread, SampleDataReadOnly, sendMobileMessage, suggestMobileReply } from "@/lib/sample-data";
import { useSession } from "@/lib/session";
import { symbolProps } from "@/lib/symbols";
import { useThemeColors } from "@/lib/theme";
import { useApi } from "@/lib/use-api";
import { cn } from "@/lib/utils";

type Message = GetMobileThreadOutput["messages"][number];
type Template = NonNullable<GetMobileThreadOutput["whatsapp"]>["templates"][number];

const channelLabels: Record<string, string> = { whatsapp: "WhatsApp", sms: "SMS", email: "Email", messenger: "Messenger", instagram: "Instagram" };
const channelLabel = (value: string) => channelLabels[value] ?? "Other";

function Bubble({ message, sending }: { message: Message; sending: boolean }) {
  const failed = message.status === "failed";
  return (
    <View className={cn("mb-item max-w-[84%] px-margin", message.outbound ? "self-end items-end" : "self-start items-start")}>
      <View className={cn("rounded-card px-inset py-item", message.outbound ? "bg-primary" : "bg-card")}>
        {message.subject ? (
          <Text className={cn("text-[15px] font-semibold", message.outbound ? "text-primary-foreground" : "text-foreground")}>{message.subject}</Text>
        ) : null}
        <Text className={cn("text-[17px] leading-[23px]", message.outbound ? "text-primary-foreground" : "text-foreground")}>
          {message.text || "No text"}
        </Text>
      </View>
      <Text className={cn("mt-inline text-[13px]", failed ? "text-destructive" : "text-muted-foreground")}>
        {sending ? "Sending" : `${dayAndTime(message.at)}${message.outbound && message.status ? ` · ${failed ? "Not sent" : titleCase(message.status)}` : ""}`}
      </Text>
    </View>
  );
}

/** One conversation: its messages, a reply box, WhatsApp templates and a reply drafted by Nexus AI. */
export default function Chat() {
  const { threadId, title } = useLocalSearchParams<{ threadId: string; title?: string }>();
  const insets = useSafeAreaInsets();
  const colors = useThemeColors();
  const { workspace } = useSession();
  const list = useRef<FlatListInstance>(null);
  const thread = useApi(workspace && threadId ? () => getMobileThread({ workspaceId: workspace.id, threadId }) : null, `${workspace?.id ?? ""}|${threadId ?? ""}`);
  const [text, setText] = useState("");
  const [template, setTemplate] = useState<Template | null>(null);
  const [picking, setPicking] = useState(false);
  const [pending, setPending] = useState<Message | null>(null);
  const [drafting, setDrafting] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const data = thread.data;
  const messages = data ? (pending ? [...data.messages, pending] : data.messages) : [];
  const whatsapp = data?.whatsapp ?? null;
  const canSend = !!data && !pending && (template !== null || text.trim().length > 0);

  useEffect(() => {
    if (!messages.length) return;
    const timer = setTimeout(() => list.current?.scrollToEnd({ animated: false }), 50);
    return () => clearTimeout(timer);
  }, [messages.length]);

  async function send() {
    if (!canSend || !workspace || !threadId) return;
    const body = text.trim();
    const chosen = template;
    setProblem(null);
    setPending({ id: "pending", outbound: true, text: chosen ? `Template: ${chosen.name}` : body, subject: null, at: new Date().toISOString(), status: null });
    setText("");
    setTemplate(null);
    try {
      const result = await sendMobileMessage({
        workspaceId: workspace.id,
        threadId,
        ...(chosen ? { template: { name: chosen.name, language: chosen.language } } : { text: body }),
      });
      if (!result.sent) {
        setText(body);
        setTemplate(chosen);
        setProblem(result.notice ?? "This message wasn't sent. Try again.");
      }
    } catch (error) {
      setText(body);
      setTemplate(chosen);
      setProblem(
        error instanceof SampleDataReadOnly
          ? "These are example conversations, so nothing can be sent."
          : error instanceof ApiError && error.status === 403
            ? "Your role in this business can't send messages."
            : "This message wasn't sent. Check your connection and try again.",
      );
    } finally {
      setPending(null);
      thread.refresh();
    }
  }

  async function suggest() {
    if (drafting || !workspace || !threadId) return;
    setDrafting(true);
    setProblem(null);
    try {
      const draft = await suggestMobileReply({ workspaceId: workspace.id, threadId });
      setTemplate(null);
      setText(draft.text);
    } catch (error) {
      setProblem(
        error instanceof SampleDataReadOnly
          ? "Nexus AI is off while example conversations are showing."
          : error instanceof ApiError && error.status === 429
            ? "Nexus AI has reached its hourly limit. Try again shortly."
            : error instanceof ApiError && error.status === 409
              ? "There's nothing to reply to yet."
              : "Nexus AI couldn't draft a reply. Try again.",
      );
    } finally {
      setDrafting(false);
    }
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"}>
      <View className="flex-1 bg-background">
        <StatusBar style="light" />
        <StackHeader title={data?.title ?? title ?? "Conversation"} />
        <FlatList
          ref={list}
          data={messages}
          keyExtractor={(item) => item.id}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ paddingTop: 16, paddingBottom: 8, flexGrow: 1 }}
          ListHeaderComponent={
            data ? <Text className="mb-inset text-center text-[13px] font-medium text-muted-foreground">{channelLabel(data.channel)} conversation</Text> : undefined
          }
          ListEmptyComponent={
            thread.failed ? (
              <LoadFailed what="this conversation" onRetry={thread.retry} />
            ) : !data ? (
              <SkeletonRows count={5} />
            ) : (
              <Notice title="No messages yet" body="Write the first message below." />
            )
          }
          renderItem={({ item }) => <Bubble message={item} sending={item.id === "pending"} />}
        />

        {data ? (
          <View className="border-t border-border bg-card px-margin pt-stack" style={{ paddingBottom: insets.bottom + 8 }}>
            {whatsapp && !whatsapp.windowOpen && !template ? (
              <Text className="mb-stack text-[13px] text-muted-foreground">
                It's been more than 24 hours since their last message, so WhatsApp only delivers an approved template.
              </Text>
            ) : null}
            {problem ? (
              <Text accessibilityRole="alert" className="mb-stack text-[15px] text-destructive">
                {problem}
              </Text>
            ) : null}
            <View className="mb-stack flex-row gap-stack">
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="AI Suggest Reply"
                accessibilityState={{ busy: drafting }}
                disabled={drafting}
                onPress={() => void suggest()}
                className="min-h-[48px] flex-row items-center gap-stack rounded-full bg-secondary px-inset active:opacity-80"
              >
                {drafting ? <ActivityIndicator color={colors.foreground} /> : <SymbolView {...symbolProps("sparkles")} size={18} tintColor={colors.foreground} />}
                <Text className="text-[15px] font-semibold">{drafting ? "Drafting" : "AI Suggest Reply"}</Text>
              </Pressable>
              {whatsapp ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => setPicking(true)}
                  className="min-h-[48px] flex-row items-center gap-stack rounded-full bg-secondary px-inset active:opacity-80"
                >
                  <SymbolView {...symbolProps("doc.text")} size={18} tintColor={colors.foreground} />
                  <Text className="text-[15px] font-semibold">Templates</Text>
                </Pressable>
              ) : null}
            </View>
            <View className="flex-row items-end gap-stack">
              {template ? (
                <View className="min-h-[48px] flex-1 flex-row items-center rounded-control bg-input pl-inset">
                  <View className="flex-1 py-stack">
                    <Text className="text-[13px] font-medium text-muted-foreground">Template</Text>
                    <Text className="text-[17px]" numberOfLines={2}>
                      {template.preview || template.name}
                    </Text>
                  </View>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Remove template"
                    onPress={() => setTemplate(null)}
                    className="h-[48px] w-[48px] items-center justify-center active:opacity-70"
                  >
                    <SymbolView {...symbolProps("xmark")} size={18} tintColor={colors.mutedForeground} />
                  </Pressable>
                </View>
              ) : (
                <TextInput
                  accessibilityLabel="Message"
                  value={text}
                  onChangeText={setText}
                  placeholder="Write a message"
                  placeholderTextColor={colors.mutedForeground}
                  multiline
                  className="max-h-[140px] min-h-[48px] flex-1 rounded-control bg-input px-inset py-item text-[17px] text-foreground"
                />
              )}
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Send"
                accessibilityState={{ disabled: !canSend }}
                disabled={!canSend}
                onPress={() => void send()}
                className={cn("h-[48px] w-[48px] items-center justify-center rounded-full bg-primary active:opacity-80", !canSend && "opacity-40")}
              >
                <SymbolView {...symbolProps("arrow.up")} size={22} tintColor={colors.primaryForeground} />
              </Pressable>
            </View>
          </View>
        ) : null}

        <Modal visible={picking} transparent animationType="slide" onRequestClose={() => setPicking(false)}>
          <View className="flex-1 justify-end">
            <Pressable accessibilityRole="button" accessibilityLabel="Close templates" onPress={() => setPicking(false)} className="flex-1 bg-black/40" />
            <View className="max-h-[70%] rounded-t-card bg-background" style={{ paddingBottom: insets.bottom + 16 }}>
              <View className="flex-row items-center px-margin pt-inset">
                <Text accessibilityRole="header" className="flex-1 text-[20px] font-bold">
                  WhatsApp templates
                </Text>
                <Pressable accessibilityRole="button" onPress={() => setPicking(false)} className="min-h-[48px] min-w-[48px] items-center justify-center active:opacity-70">
                  <Text className="text-[17px] font-semibold">Close</Text>
                </Pressable>
              </View>
              <ScrollView contentContainerClassName="gap-stack px-margin pb-inset pt-stack">
                {whatsapp?.templates.length ? (
                  whatsapp.templates.map((t) => (
                    <Pressable
                      key={`${t.name}|${t.language}`}
                      accessibilityRole="button"
                      onPress={() => {
                        setTemplate(t);
                        setPicking(false);
                      }}
                      className="min-h-[64px] justify-center rounded-card bg-card p-inset active:opacity-80"
                    >
                      <Text className="text-[17px] font-semibold">{titleCase(t.name)}</Text>
                      {t.preview ? (
                        <Text className="text-[15px] text-muted-foreground" numberOfLines={3}>
                          {t.preview}
                        </Text>
                      ) : null}
                      <Text className="text-[13px] text-muted-foreground">{t.language}</Text>
                    </Pressable>
                  ))
                ) : (
                  <Notice title="No approved templates yet" body="Add WhatsApp templates on nexusflo24.com under Settings, then they'll appear here." />
                )}
              </ScrollView>
            </View>
          </View>
        </Modal>
      </View>
    </KeyboardAvoidingView>
  );
}
