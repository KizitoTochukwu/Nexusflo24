import { StatusBar } from "expo-status-bar";
import { FlatList, RefreshControl, View } from "react-native";

import { useTabBarClearance } from "@/components/floating-tab-bar";
import { LoadFailed, NavyHeader, Notice, SkeletonRows } from "@/components/screen";
import { Text } from "@/components/ui/Text";
import { type ListMobileSocialPostsOutput } from "@/lib/api.gen";
import { listMobileSocialPosts } from "@/lib/sample-data";
import { dayAndTime, titleCase } from "@/lib/format";
import { useSession } from "@/lib/session";
import { useApi } from "@/lib/use-api";
import { cn } from "@/lib/utils";

type Post = ListMobileSocialPostsOutput["posts"][number];

function when(post: Post): string {
  if (post.publishedAt) return `Published ${dayAndTime(post.publishedAt)}`;
  if (post.scheduledAt) return `Scheduled for ${dayAndTime(post.scheduledAt)}`;
  return `Created ${dayAndTime(post.createdAt)}`;
}

export default function Social() {
  const clearance = useTabBarClearance();
  const { workspace } = useSession();
  const posts = useApi(workspace ? () => listMobileSocialPosts({ workspaceId: workspace.id }) : null, workspace?.id ?? "");

  return (
    <View className="flex-1 bg-background">
      <StatusBar style="light" />
      <NavyHeader title="Social" />
      <FlatList
        data={posts.data?.posts ?? []}
        keyExtractor={(item) => item.id}
        contentContainerStyle={{ paddingTop: 16, paddingBottom: clearance + 20 }}
        refreshControl={<RefreshControl refreshing={posts.refreshing} onRefresh={posts.refresh} />}
        ListEmptyComponent={
          posts.failed ? (
            <LoadFailed what="your posts" onRetry={posts.retry} />
          ) : !posts.data ? (
            <SkeletonRows />
          ) : (
            <Notice title="No posts yet" body="Posts you create or schedule in Social & Ads will appear here with their status." />
          )
        }
        renderItem={({ item }) => (
          <View className="mx-margin mb-stack gap-stack rounded-card bg-card p-inset">
            <View className="flex-row items-center justify-between gap-item">
              <Text className="flex-1 text-[13px] text-muted-foreground">{when(item)}</Text>
              <View className={cn("rounded-full px-item py-inline", item.status === "published" ? "bg-primary" : "bg-secondary")}>
                <Text className={cn("text-[13px] font-semibold", item.status === "published" ? "text-primary-foreground" : "text-foreground")}>
                  {titleCase(item.status)}
                </Text>
              </View>
            </View>
            <Text className="text-[17px] leading-[22px]" numberOfLines={3}>
              {item.caption || "No caption"}
            </Text>
            {item.networks.length ? (
              <Text className="text-[13px] text-muted-foreground">
                {item.networks.map((n) => `${titleCase(n.network)}: ${titleCase(n.status)}`).join("   ")}
              </Text>
            ) : null}
          </View>
        )}
      />
    </View>
  );
}
