import { StatusBar } from "expo-status-bar";
import { useState } from "react";
import { router } from "expo-router";
import { FlatList, Pressable, RefreshControl, ScrollView, View } from "react-native";

import { useTabBarClearance } from "@/components/floating-tab-bar";
import { Avatar, Chip, LoadFailed, NavyHeader, Notice, SkeletonRows } from "@/components/screen";
import { Text } from "@/components/ui/Text";
import { type ListMobileThreadsInput } from "@/lib/api.gen";
import { listMobileThreads } from "@/lib/sample-data";
import { initials, shortAgo } from "@/lib/format";
import { useSession } from "@/lib/session";
import { useApi } from "@/lib/use-api";

type Channel = NonNullable<ListMobileThreadsInput["channel"]>;

const channels: { label: string; value: Channel | null }[] = [
  { label: "All", value: null },
  { label: "WhatsApp", value: "whatsapp" },
  { label: "SMS", value: "sms" },
  { label: "Email", value: "email" },
  { label: "Messenger", value: "messenger" },
  { label: "Instagram", value: "instagram" },
];

const channelName = (value: string) => channels.find((c) => c.value === value)?.label ?? "Other";

export default function Messages() {
  const clearance = useTabBarClearance();
  const { workspace } = useSession();
  const [channel, setChannel] = useState<Channel | null>(null);
  const inbox = useApi(
    workspace ? () => listMobileThreads({ workspaceId: workspace.id, ...(channel ? { channel } : {}) }) : null,
    `${workspace?.id ?? ""}|${channel ?? ""}`,
  );

  return (
    <View className="flex-1 bg-background">
      <StatusBar style="light" />
      <NavyHeader title="Messages" />
      <FlatList
        data={inbox.data?.threads ?? []}
        keyExtractor={(item) => item.id}
        contentContainerStyle={{ paddingBottom: clearance + 20 }}
        refreshControl={<RefreshControl refreshing={inbox.refreshing} onRefresh={inbox.refresh} />}
        ListHeaderComponent={
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerClassName="gap-stack px-margin py-inset">
            {channels.map((c) => (
              <Chip key={c.label} label={c.label} selected={channel === c.value} onPress={() => setChannel(c.value)} />
            ))}
          </ScrollView>
        }
        ListEmptyComponent={
          inbox.failed ? (
            <LoadFailed what="your messages" onRetry={inbox.retry} />
          ) : !inbox.data ? (
            <SkeletonRows />
          ) : (
            <Notice
              title={channel ? `No ${channelName(channel)} conversations yet` : "No conversations yet"}
              body="Messages from your connected channels will appear here."
            />
          )
        }
        renderItem={({ item }) => (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${item.title}, ${channelName(item.channel)}`}
            onPress={() => router.push({ pathname: "/chat", params: { threadId: item.id, title: item.title } })}
            className="mx-margin mb-stack min-h-[76px] flex-row items-center gap-item rounded-card bg-card p-inset active:opacity-80"
          >
            <Avatar label={initials(item.title)} />
            <View className="flex-1">
              <View className="flex-row items-baseline gap-stack">
                <Text className="flex-1 text-[17px] font-semibold" numberOfLines={1}>
                  {item.title}
                </Text>
                <Text className="text-[13px] text-muted-foreground">{shortAgo(item.lastAt)}</Text>
              </View>
              <Text className="text-[15px] text-muted-foreground" numberOfLines={1}>
                {item.preview || "No text"}
              </Text>
              <Text className="text-[13px] font-medium text-muted-foreground">{channelName(item.channel)}</Text>
            </View>
            {item.unread > 0 ? (
              <View className="min-w-[24px] items-center rounded-full bg-primary px-stack py-inline" accessibilityLabel={`${item.unread} unread`}>
                <Text className="text-[13px] font-bold text-primary-foreground">{item.unread}</Text>
              </View>
            ) : null}
          </Pressable>
        )}
      />
    </View>
  );
}
