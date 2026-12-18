import { Redirect } from "expo-router";
import { NativeTabs } from "expo-router/native-tabs";

import { usePlatformTabsOptions } from "@/components/native";
import { useSession } from "@/lib/session";
import { accent, accentTint, tabs } from "@/lib/tabs";

export default function TabsLayout() {
  const options = usePlatformTabsOptions();
  const { status, onboarded } = useSession();
  if (onboarded === false) return <Redirect href="/onboarding" />;
  if (status === "signedOut") return <Redirect href="/sign-in" />;

  return (
    <NativeTabs {...options} tintColor={accent} indicatorColor={accentTint} labelVisibilityMode="labeled">
      {tabs.map((tab) => (
        <NativeTabs.Trigger key={tab.name} name={tab.name}>
          <NativeTabs.Trigger.Icon sf={tab.sf} md={tab.md} />
          <NativeTabs.Trigger.Label>{tab.title}</NativeTabs.Trigger.Label>
        </NativeTabs.Trigger>
      ))}
    </NativeTabs>
  );
}
