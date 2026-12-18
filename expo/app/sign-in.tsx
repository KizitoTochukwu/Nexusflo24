import { Image } from "expo-image";
import { Redirect } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Text } from "@/components/ui/Text";
import { useSession } from "@/lib/session";

export default function SignIn() {
  const insets = useSafeAreaInsets();
  const { status } = useSession();
  if (status === "ready") return <Redirect href="/" />;

  return (
    <View className="flex-1 justify-between bg-navy px-margin" style={{ paddingTop: insets.top + 48, paddingBottom: insets.bottom + 20 }}>
      <StatusBar style="light" />
      <View className="items-center">
        <Image source={require("../assets/emblem.png")} style={{ width: 120, height: 120 }} contentFit="contain" accessibilityLabel="NexusFlo24 logo" />
        <Text className="mt-inset text-[34px] font-bold tracking-tight text-white">NexusFlo24</Text>
        <Text className="mt-inline text-[17px] font-medium text-gold">Every lead. One place.</Text>
      </View>
      <View className="gap-item">
        <Text className="text-center text-[15px] leading-[21px] text-[#B9C4D6]">
          You'll sign in with the same email and password you use on nexusflo24.com.
        </Text>
        <View
          accessibilityRole="button"
          accessibilityState={{ disabled: true }}
          className="min-h-[56px] items-center justify-center rounded-control bg-gold/40"
        >
          <Text className="text-[17px] font-bold text-navy">Sign in</Text>
        </View>
        <Text className="text-center text-[13px] text-[#B9C4D6]">Sign-in isn't switched on in the app yet.</Text>
      </View>
    </View>
  );
}
