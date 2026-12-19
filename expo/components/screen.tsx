import { router } from "expo-router";
import { SymbolView } from "expo-symbols";
import type { ReactNode } from "react";
import { Pressable, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
import { symbolProps } from "@/lib/symbols";
import { brand } from "@/lib/theme";
import { cn } from "@/lib/utils";

/** The navy band at the top of every tab: the screen's title, with room for what belongs beside or under it. */
export function NavyHeader({ title, detail, children }: { title: string; detail?: string | undefined; children?: ReactNode }) {
  const insets = useSafeAreaInsets();
  return (
    <View className="bg-navy px-margin pb-inset" style={{ paddingTop: insets.top + 12 }}>
      {detail ? <Text className="text-[13px] font-medium text-[#B9C4D6]">{detail}</Text> : null}
      <Text accessibilityRole="header" className="text-[28px] font-bold leading-[34px] text-white">
        {title}
      </Text>
      {children}
    </View>
  );
}

/** The navy band on a screen opened from a tab: a way back, the title, and at most one action on the right. */
export function StackHeader({ title, actionLabel, onAction, actionDisabled }: { title: string; actionLabel?: string; onAction?: () => void; actionDisabled?: boolean }) {
  const insets = useSafeAreaInsets();
  return (
    <View className="flex-row items-center bg-navy px-stack pb-stack" style={{ paddingTop: insets.top + 4 }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Back"
        onPress={() => (router.canGoBack() ? router.back() : router.replace("/"))}
        className="h-[48px] w-[48px] items-center justify-center rounded-full active:bg-white/10"
      >
        <SymbolView {...symbolProps("chevron.left")} size={24} tintColor={brand.onNavy} />
      </Pressable>
      <Text accessibilityRole="header" numberOfLines={1} className="flex-1 text-[17px] font-semibold text-white">
        {title}
      </Text>
      {actionLabel && onAction ? (
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ disabled: !!actionDisabled }}
          disabled={actionDisabled}
          onPress={onAction}
          className="min-h-[48px] min-w-[48px] items-center justify-center px-item active:opacity-70"
        >
          <Text className={cn("text-[17px] font-semibold text-gold", actionDisabled && "opacity-40")}>{actionLabel}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

/** Placeholder rows in the shape of a list while it loads. */
export function SkeletonRows({ count = 6 }: { count?: number }) {
  return (
    <View className="gap-item px-margin pt-inset" accessibilityLabel="Loading">
      {Array.from({ length: count }, (_, i) => (
        <View key={i} className="min-h-[64px] flex-row items-center gap-item rounded-card bg-card p-inset">
          <View className="h-[40px] w-[40px] rounded-full bg-muted" />
          <View className="flex-1 gap-stack">
            <View className="h-[12px] w-2/3 rounded-full bg-muted" />
            <View className="h-[10px] w-1/3 rounded-full bg-muted" />
          </View>
        </View>
      ))}
    </View>
  );
}

export function Notice({ title, body, actionLabel, onAction }: { title: string; body?: string; actionLabel?: string; onAction?: () => void }) {
  return (
    <View className="items-center gap-stack px-margin py-pause">
      <Text className="text-center text-[17px] font-semibold">{title}</Text>
      {body ? <Text className="text-center text-[15px] text-muted-foreground">{body}</Text> : null}
      {actionLabel && onAction ? (
        <Button variant="tinted" className="mt-item min-h-[48px] px-group" onPress={onAction}>
          {actionLabel}
        </Button>
      ) : null}
    </View>
  );
}

export function LoadFailed({ what, onRetry }: { what: string; onRetry: () => void }) {
  return <Notice title={`Couldn't load ${what}`} body="Check your connection and try again." actionLabel="Try again" onAction={onRetry} />;
}

/** A filter chip; the selected one wears the gold. */
export function Chip({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      className={cn(
        "min-h-[48px] items-center justify-center rounded-full px-inset active:opacity-80",
        selected ? "bg-primary" : "bg-secondary",
      )}
    >
      <Text className={cn("text-[15px] font-semibold", selected ? "text-primary-foreground" : "text-foreground")}>{label}</Text>
    </Pressable>
  );
}

export function Avatar({ label }: { label: string }) {
  return (
    <View className="h-[44px] w-[44px] items-center justify-center rounded-full bg-navy">
      <Text className="text-[15px] font-semibold text-gold">{label}</Text>
    </View>
  );
}
