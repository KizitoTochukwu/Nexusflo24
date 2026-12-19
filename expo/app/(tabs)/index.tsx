import { router } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { SymbolView } from "expo-symbols";
import { Pressable, RefreshControl, ScrollView, View } from "react-native";

import { useTabBarClearance } from "@/components/floating-tab-bar";
import { LoadFailed, NavyHeader, Notice, SkeletonRows } from "@/components/screen";
import { Text } from "@/components/ui/Text";
import { type GetMobileOverviewOutput } from "@/lib/api.gen";
import { money, shortAgo, startOfToday } from "@/lib/format";
import { getMobileOverview } from "@/lib/sample-data";
import { useSession } from "@/lib/session";
import { symbolProps } from "@/lib/symbols";
import { useThemeColors } from "@/lib/theme";
import { useApi } from "@/lib/use-api";

function greeting(): string {
  const hour = new Date().getHours();
  return hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
}

function Figure({ label, value }: { label: string; value: string }) {
  return (
    <View className="min-h-[84px] flex-1 justify-between rounded-card bg-card p-inset">
      <Text className="text-[13px] font-medium text-muted-foreground">{label}</Text>
      <Text className="text-[28px] font-bold leading-[34px]" style={{ fontVariant: ["tabular-nums"] }}>
        {value}
      </Text>
    </View>
  );
}

function LeadsChart({ days }: { days: GetMobileOverviewOutput["leadsByDay"] }) {
  const max = Math.max(1, ...days.map((d) => d.count));
  const total = days.reduce((sum, d) => sum + d.count, 0);
  return (
    <View className="rounded-card bg-card p-inset" accessibilityLabel={`${total} new leads in the last 7 days`}>
      <Text className="text-[13px] font-medium text-muted-foreground">New leads, last 7 days</Text>
      {total === 0 ? (
        <Text className="mt-item text-[15px] text-muted-foreground">No new leads this week yet.</Text>
      ) : (
        <View className="mt-item flex-row items-end gap-stack" style={{ height: 96 }}>
          {days.map((d, i) => (
            <View key={d.day} className="flex-1 items-center justify-end gap-inline" style={{ height: 96 }}>
              <Text className="text-[13px] font-semibold" style={{ fontVariant: ["tabular-nums"] }}>
                {d.count}
              </Text>
              <View
                className={i === days.length - 1 ? "w-full rounded-t-[6px] bg-primary" : "w-full rounded-t-[6px] bg-navy dark:bg-secondary"}
                style={{ height: Math.max(4, (d.count / max) * 56) }}
              />
              <Text className="text-[13px] text-muted-foreground">
                {new Date(d.day).toLocaleDateString(undefined, { weekday: "narrow" })}
              </Text>
            </View>
          ))}
        </View>
      )}
    </View>
  );
}

function Attention({ data }: { data: GetMobileOverviewOutput }) {
  const c = useThemeColors();
  const rows = [
    ...(data.unreadMessages > 0
      ? [{ key: "unread", symbol: "message" as const, title: `${data.unreadMessages} unread WhatsApp ${data.unreadMessages === 1 ? "message" : "messages"}`, detail: "Waiting for a reply" }]
      : []),
    ...data.missedCalls.map((call) => ({
      key: call.id,
      symbol: "phone" as const,
      title: `Missed call from ${call.fromNumber ?? "a hidden number"}`,
      detail: shortAgo(call.at),
    })),
    ...data.hotLeads.map((lead) => ({
      key: lead.id,
      symbol: "flame" as const,
      title: lead.name,
      detail: `Hot lead, score ${lead.score}, no follow-up planned`,
    })),
  ];
  return (
    <View>
      <Text className="mb-item text-[17px] font-semibold">Needs attention</Text>
      {rows.length === 0 ? (
        <Text className="text-[15px] text-muted-foreground">Nothing is waiting on you right now.</Text>
      ) : (
        <View className="rounded-card bg-card">
          {rows.map((row, i) => (
            <View key={row.key} className="min-h-[64px] flex-row items-center gap-item px-inset py-item">
              <SymbolView {...symbolProps(row.symbol)} size={22} tintColor={c.primary} />
              <View className={i < rows.length - 1 ? "flex-1 border-b-hairline border-border pb-item" : "flex-1"}>
                <Text className="text-[15px] font-semibold">{row.title}</Text>
                <Text className="text-[13px] text-muted-foreground">{row.detail}</Text>
              </View>
            </View>
          ))}
        </View>
      )}
    </View>
  );
}

export default function Home() {
  const clearance = useTabBarClearance();
  const { account, workspace, status, reload } = useSession();
  const overview = useApi(
    workspace ? () => getMobileOverview({ workspaceId: workspace.id, dayStart: startOfToday() }) : null,
    workspace?.id ?? "",
  );
  const first = account?.fullName?.trim().split(/\s+/)[0];
  const d = overview.data;

  return (
    <View className="flex-1 bg-background">
      <StatusBar style="light" />
      <NavyHeader title={workspace?.name ?? "NexusFlo24"} detail={first ? `${greeting()}, ${first}` : greeting()} />
      <ScrollView
        contentContainerStyle={{ paddingBottom: clearance + 20 }}
        refreshControl={<RefreshControl refreshing={overview.refreshing} onRefresh={overview.refresh} />}
      >
        {status === "error" ? (
          <LoadFailed what="your account" onRetry={reload} />
        ) : status === "ready" && !workspace ? (
          <Notice title="No business on this account yet" body="Create your workspace on nexusflo24.com and it will appear here." />
        ) : overview.failed ? (
          <LoadFailed what="today's figures" onRetry={overview.retry} />
        ) : !d ? (
          <SkeletonRows count={5} />
        ) : (
          <View className="gap-group px-margin pt-inset">
            <View className="flex-row flex-wrap gap-item">
              <Pressable
                accessibilityRole="button"
                onPress={() => router.push("/contact-form")}
                className="min-h-[52px] min-w-[45%] flex-1 items-center justify-center rounded-control bg-primary active:opacity-80"
              >
                <Text className="text-[15px] font-bold text-primary-foreground">Add lead</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                onPress={() => router.push("/deal-form")}
                className="min-h-[52px] min-w-[45%] flex-1 items-center justify-center rounded-control bg-card active:bg-secondary"
              >
                <Text className="text-[15px] font-bold">Add deal</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                onPress={() => router.push("/messages")}
                className="min-h-[52px] min-w-[45%] flex-1 items-center justify-center rounded-control bg-card active:bg-secondary"
              >
                <Text className="text-[15px] font-bold">Send message</Text>
              </Pressable>
            </View>
            <View className="gap-item">
              <View className="flex-row gap-item">
                <Figure label="New leads this week" value={String(d.newLeads)} />
                <Figure label="Follow-ups due" value={String(d.followUpsDue)} />
              </View>
              <View className="flex-row gap-item">
                <Figure label="Bookings today" value={String(d.bookingsToday)} />
                <Figure label="Won, last 30 days" value={d.revenue30d ? money(d.revenue30d.amount, d.revenue30d.currency) : "–"} />
              </View>
              {d.adSpend30d ? (
                <View className="min-h-[52px] flex-row items-center justify-between rounded-card bg-card px-inset">
                  <Text className="text-[15px] text-muted-foreground">Ad spend, last 30 days</Text>
                  <Text className="text-[17px] font-semibold">{money(d.adSpend30d.amount, d.adSpend30d.currency)}</Text>
                </View>
              ) : null}
            </View>
            <LeadsChart days={d.leadsByDay} />
            <Attention data={d} />
          </View>
        )}
      </ScrollView>
    </View>
  );
}
