import * as Linking from "expo-linking";
import { router, useLocalSearchParams } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { SymbolView } from "expo-symbols";
import { Pressable, RefreshControl, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Avatar, LoadFailed, SkeletonRows, StackHeader } from "@/components/screen";
import { Text } from "@/components/ui/Text";
import { dayAndTime, initials, money, shortAgo, titleCase } from "@/lib/format";
import { getMobileContact } from "@/lib/sample-data";
import { symbolProps } from "@/lib/symbols";
import { useThemeColors } from "@/lib/theme";
import { useApi } from "@/lib/use-api";

function Reach({ symbol, label, onPress }: { symbol: "phone" | "message" | "envelope"; label: string; onPress: () => void }) {
  const c = useThemeColors();
  return (
    <Pressable accessibilityRole="button" onPress={onPress} className="min-h-[64px] flex-1 items-center justify-center gap-inline rounded-card bg-card active:bg-secondary">
      <SymbolView {...symbolProps(symbol)} size={22} tintColor={c.primary} />
      <Text className="text-[13px] font-semibold">{label}</Text>
    </Pressable>
  );
}

export default function ContactDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const insets = useSafeAreaInsets();
  const detail = useApi(() => getMobileContact({ id }), id);
  const d = detail.data;
  const c = d?.contact;
  const phone = c?.phone?.replace(/[^\d+]/g, "");

  return (
    <View className="flex-1 bg-background">
      <StatusBar style="light" />
      <StackHeader
        title={c?.name ?? "Contact"}
        {...(c ? { actionLabel: "Edit", onAction: () => router.push({ pathname: "/contact-form", params: { id } }) } : {})}
      />
      <ScrollView
        contentContainerStyle={{ paddingBottom: insets.bottom + 32 }}
        refreshControl={<RefreshControl refreshing={detail.refreshing} onRefresh={detail.refresh} />}
      >
        {detail.failed ? (
          <LoadFailed what="this contact" onRetry={detail.retry} />
        ) : !d || !c ? (
          <SkeletonRows count={5} />
        ) : (
          <View className="gap-group px-margin pt-inset">
            <View className="gap-item">
              <View className="flex-row items-center gap-item">
                <Avatar label={initials(c.name)} />
                <View className="flex-1">
                  <Text className="text-[22px] font-bold leading-[28px]">{c.name}</Text>
                  <Text className="text-[15px] text-muted-foreground">
                    {[c.jobTitle, c.company].filter(Boolean).join(", ") || (c.temperature === "hot" ? "Hot lead" : c.temperature === "warm" ? "Warm lead" : "Cold lead")}
                  </Text>
                </View>
                <View className={c.temperature === "hot" ? "rounded-full bg-primary px-item py-inline" : "rounded-full bg-secondary px-item py-inline"}>
                  <Text className={c.temperature === "hot" ? "text-[13px] font-semibold text-primary-foreground" : "text-[13px] font-semibold"}>
                    {c.temperature === "hot" ? "Hot" : c.temperature === "warm" ? "Warm" : c.temperature === "cold" ? "Cold" : "Other"} {c.score}
                  </Text>
                </View>
              </View>
              {phone || c.email ? (
                <View className="flex-row gap-item">
                  {phone ? <Reach symbol="phone" label="Call" onPress={() => void Linking.openURL(`tel:${phone}`)} /> : null}
                  {phone ? <Reach symbol="message" label="Text" onPress={() => void Linking.openURL(`sms:${phone}`)} /> : null}
                  {c.email ? <Reach symbol="envelope" label="Email" onPress={() => void Linking.openURL(`mailto:${c.email}`)} /> : null}
                </View>
              ) : null}
              <View className="rounded-card bg-card px-inset">
                {[
                  ["Email", c.email],
                  ["Phone", c.phone],
                  ["Company", c.company],
                ].map(([label, value], i) => (
                  <View key={label} className={i < 2 ? "min-h-[52px] flex-row items-center justify-between border-b-hairline border-border" : "min-h-[52px] flex-row items-center justify-between"}>
                    <Text className="text-[15px] text-muted-foreground">{label}</Text>
                    <Text selectable numberOfLines={1} className="ml-item flex-1 text-right text-[15px]">
                      {value || "Not added"}
                    </Text>
                  </View>
                ))}
              </View>
            </View>

            {d.tasks.length ? (
              <View>
                <Text className="mb-item text-[17px] font-semibold">Open tasks</Text>
                <View className="rounded-card bg-card px-inset">
                  {d.tasks.map((t, i) => (
                    <View key={t.id} className={i < d.tasks.length - 1 ? "min-h-[56px] justify-center border-b-hairline border-border py-stack" : "min-h-[56px] justify-center py-stack"}>
                      <Text className="text-[15px] font-semibold">{t.title}</Text>
                      <Text className="text-[13px] text-muted-foreground">{t.dueAt ? `Due ${dayAndTime(t.dueAt)}` : "No due date"}</Text>
                    </View>
                  ))}
                </View>
              </View>
            ) : null}

            {d.deals.length ? (
              <View>
                <Text className="mb-item text-[17px] font-semibold">Deals</Text>
                <View className="rounded-card bg-card px-inset">
                  {d.deals.map((deal, i) => (
                    <View key={deal.id} className={i < d.deals.length - 1 ? "min-h-[56px] flex-row items-center border-b-hairline border-border py-stack" : "min-h-[56px] flex-row items-center py-stack"}>
                      <View className="flex-1">
                        <Text className="text-[15px] font-semibold">{deal.name}</Text>
                        <Text className="text-[13px] text-muted-foreground">{titleCase(deal.status)}</Text>
                      </View>
                      <Text className="text-[15px] font-semibold" style={{ fontVariant: ["tabular-nums"] }}>
                        {money(deal.amount, deal.currency)}
                      </Text>
                    </View>
                  ))}
                </View>
              </View>
            ) : null}

            <View>
              <Text className="mb-item text-[17px] font-semibold">Timeline</Text>
              {d.timeline.length === 0 ? (
                <Text className="text-[15px] text-muted-foreground">Calls, messages, notes and deals with {c.name} will appear here.</Text>
              ) : (
                <View className="rounded-card bg-card px-inset">
                  {d.timeline.map((a, i) => (
                    <View key={a.id} className={i < d.timeline.length - 1 ? "min-h-[56px] justify-center border-b-hairline border-border py-item" : "min-h-[56px] justify-center py-item"}>
                      <View className="flex-row items-baseline justify-between gap-item">
                        <Text className="flex-1 text-[15px] font-semibold">{a.title}</Text>
                        <Text className="text-[13px] text-muted-foreground">{shortAgo(a.at)}</Text>
                      </View>
                      {a.description ? (
                        <Text numberOfLines={2} className="text-[13px] text-muted-foreground">
                          {a.description}
                        </Text>
                      ) : null}
                    </View>
                  ))}
                </View>
              )}
            </View>
          </View>
        )}
      </ScrollView>
    </View>
  );
}
