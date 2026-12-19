import { StatusBar } from "expo-status-bar";
import { SymbolView } from "expo-symbols";
import { useState } from "react";
import { Pressable, ScrollView, View } from "react-native";

import { useTabBarClearance } from "@/components/floating-tab-bar";
import { NotificationPrimer } from "@/components/os/NotificationPrimer";
import { LoadFailed, NavyHeader, SkeletonRows } from "@/components/screen";
import { Text } from "@/components/ui/Text";
import { titleCase } from "@/lib/format";
import { useNotificationPermission } from "@/lib/os/notifications";
import { useSession } from "@/lib/session";
import { symbolProps } from "@/lib/symbols";
import { useThemeColors } from "@/lib/theme";

function planLine(plan: { status: string; currentPeriodEnd: string | null; cancelAtPeriodEnd: boolean }): string {
  const until = plan.currentPeriodEnd ? new Date(plan.currentPeriodEnd).toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" }) : null;
  if (plan.status === "trialing") return until ? `Free trial, ends ${until}` : "Free trial";
  if (plan.status === "active") return until ? `${plan.cancelAtPeriodEnd ? "Ends" : "Renews"} ${until}` : "Active";
  return titleCase(plan.status);
}

export default function More() {
  const c = useThemeColors();
  const clearance = useTabBarClearance();
  const { account, workspace, status, selectWorkspace, reload, signOut } = useSession();
  const [askAlerts, setAskAlerts] = useState(false);
  const { state: alerts } = useNotificationPermission();

  return (
    <View className="flex-1 bg-background">
      <StatusBar style="light" />
      <NavyHeader title="More" detail={account?.email ?? undefined} />
      <ScrollView contentContainerStyle={{ paddingBottom: clearance + 20 }}>
        {status === "error" ? (
          <LoadFailed what="your account" onRetry={reload} />
        ) : !account ? (
          <SkeletonRows count={3} />
        ) : (
          <View className="gap-group px-margin pt-inset">
            <View className="rounded-card bg-navy p-inset">
              <Text className="text-[13px] font-medium text-[#B9C4D6]">Your plan</Text>
              <Text className="text-[28px] font-bold leading-[34px] text-gold">{account.plan ? titleCase(account.plan.name) : "No plan"}</Text>
              <Text className="text-[15px] text-white">
                {account.plan ? planLine(account.plan) : "Choose a plan on nexusflo24.com to unlock your tools."}
              </Text>
            </View>

            {account.workspaces.length > 1 ? (
              <View>
                <Text className="mb-item text-[17px] font-semibold">Business</Text>
                <View className="rounded-card bg-card">
                  {account.workspaces.map((w) => (
                    <Pressable
                      key={w.id}
                      accessibilityRole="button"
                      accessibilityState={{ selected: w.id === workspace?.id }}
                      onPress={() => selectWorkspace(w.id)}
                      className="min-h-[56px] flex-row items-center justify-between px-inset active:bg-secondary"
                    >
                      <Text className="flex-1 text-[17px]">{w.name}</Text>
                      {w.id === workspace?.id ? <SymbolView {...symbolProps("checkmark")} size={20} tintColor={c.primary} /> : null}
                    </Pressable>
                  ))}
                </View>
              </View>
            ) : null}

            <View>
              <Text className="mb-item text-[17px] font-semibold">Alerts</Text>
              <Pressable
                accessibilityRole="button"
                disabled={alerts !== "undetermined"}
                onPress={() => setAskAlerts(true)}
                className="min-h-[64px] flex-row items-center gap-item rounded-card bg-card px-inset active:bg-secondary"
              >
                <SymbolView {...symbolProps("bell.badge")} size={22} tintColor={c.primary} />
                <View className="flex-1 py-item">
                  <Text className="text-[17px]">Notifications on this phone</Text>
                  <Text className="text-[13px] text-muted-foreground">
                    {alerts === "granted" ? "Allowed" : alerts === "undetermined" ? "Tap to allow" : "Not allowed. You can change this in your phone's settings."}
                  </Text>
                </View>
              </Pressable>
            </View>

            <Pressable
              accessibilityRole="button"
              onPress={() => void signOut()}
              className="min-h-[56px] items-center justify-center rounded-card bg-card active:bg-secondary"
            >
              <Text className="text-[17px] font-semibold text-destructive">Sign out</Text>
            </Pressable>
          </View>
        )}
      </ScrollView>
      <NotificationPrimer
        when={askAlerts}
        symbol="bell.badge"
        title="Hear about new leads and missed calls"
        body="Allow notifications so this phone can alert you the moment something needs you."
        onAnswer={() => setAskAlerts(false)}
      />
    </View>
  );
}
