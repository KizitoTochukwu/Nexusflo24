import { Image } from "expo-image";
import { router } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { SymbolView } from "expo-symbols";
import { useRef, useState } from "react";
import { FlatList, type FlatListInstance, Pressable, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Text } from "@/components/ui/Text";
import { useSession } from "@/lib/session";
import { symbolProps } from "@/lib/symbols";
import { brand } from "@/lib/theme";

const pages = [
  { symbol: "bell.badge", title: "Never miss a lead", body: "Every enquiry, call and message lands in one place, the moment it arrives." },
  { symbol: "arrow.triangle.2.circlepath", title: "Follow up automatically", body: "Your follow-ups keep running while you get on with the work." },
  { symbol: "megaphone", title: "Post and run ads from one place", body: "Schedule posts and keep an eye on your campaigns from your pocket." },
] as const;

export default function Onboarding() {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { finishOnboarding } = useSession();
  const list = useRef<FlatListInstance>(null);
  const [page, setPage] = useState(0);
  const [height, setHeight] = useState(0);
  const last = page === pages.length - 1;

  const next = () => {
    setPage(page + 1);
    list.current?.scrollToOffset({ offset: (page + 1) * width, animated: true });
  };

  const done = () => {
    finishOnboarding();
    router.replace("/sign-in");
  };

  return (
    <View className="flex-1 bg-navy" style={{ paddingTop: insets.top, paddingBottom: insets.bottom + 20 }}>
      <StatusBar style="light" />
      <View className="min-h-[48px] flex-row items-center justify-between px-margin">
        <View className="flex-row items-center gap-stack">
          <Image source={require("../assets/emblem.png")} style={{ width: 28, height: 28 }} contentFit="contain" />
          <Text className="text-[17px] font-bold text-white">NexusFlo24</Text>
        </View>
        {last ? null : (
          <Pressable accessibilityRole="button" onPress={done} className="min-h-[48px] min-w-[48px] items-end justify-center active:opacity-70">
            <Text className="text-[15px] font-semibold text-[#B9C4D6]">Skip</Text>
          </Pressable>
        )}
      </View>

      <FlatList
        ref={list}
        data={pages}
        keyExtractor={(item) => item.title}
        horizontal
        style={{ flex: 1 }}
        onLayout={(e) => setHeight(e.nativeEvent.layout.height)}
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        onMomentumScrollEnd={(e) => setPage(Math.round(e.nativeEvent.contentOffset.x / width))}
        renderItem={({ item }) => (
          <View style={{ width, height }} className="justify-end px-group pb-pause">
            <SymbolView {...symbolProps(item.symbol)} size={72} tintColor={brand.gold} />
            <Text className="mt-group text-[34px] font-bold leading-[40px] text-white">{item.title}</Text>
            <Text className="mt-item text-[17px] leading-[24px] text-[#B9C4D6]">{item.body}</Text>
          </View>
        )}
      />

      <View className="flex-row justify-center gap-stack pb-group" accessibilityLabel={`Step ${page + 1} of ${pages.length}`}>
        {pages.map((p, i) => (
          <View key={p.title} className={i === page ? "h-[8px] w-[24px] rounded-full bg-gold" : "h-[8px] w-[8px] rounded-full bg-white/30"} />
        ))}
      </View>
      <Pressable
        accessibilityRole="button"
        onPress={last ? done : next}
        className="mx-margin min-h-[56px] items-center justify-center rounded-control bg-gold active:opacity-90"
      >
        <Text className="text-[17px] font-bold text-navy">{last ? "Get started" : "Next"}</Text>
      </Pressable>
    </View>
  );
}
