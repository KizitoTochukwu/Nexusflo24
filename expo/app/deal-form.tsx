import { router } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useState } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { StackHeader } from "@/components/screen";
import { Input } from "@/components/ui/Input";
import { Text } from "@/components/ui/Text";
import { useToast } from "@/components/ui/Toast";
import { ApiError } from "@/lib/api.gen";
import { parseAmount } from "@/lib/format";
import { createMobileDeal, SampleDataReadOnly } from "@/lib/sample-data";
import { useSession } from "@/lib/session";

export default function DealForm() {
  const insets = useSafeAreaInsets();
  const { workspace } = useSession();
  const toast = useToast();
  const [name, setName] = useState("");
  const [amount, setAmount] = useState("");
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const value = parseAmount(amount);
  const ready = name.trim().length > 0 && value !== null && !saving;

  async function save() {
    if (!ready || !workspace || value === null) return;
    setSaving(true);
    setProblem(null);
    try {
      await createMobileDeal({ workspaceId: workspace.id, name: name.trim(), amount: value });
      toast.show({ message: "Deal added to your pipeline", symbol: "checkmark.circle" });
      router.back();
    } catch (error) {
      setProblem(
        error instanceof SampleDataReadOnly
          ? "These are example records, so nothing can be saved."
          : error instanceof ApiError && error.status === 409
            ? "Your pipeline isn't set up yet. Open Deals on nexusflo24.com once, then try again."
            : error instanceof ApiError && error.status === 403
              ? "Your role in this business can't add deals."
              : "We couldn't save this deal. Check your connection and try again.",
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"}>
      <View className="flex-1 bg-background">
        <StatusBar style="light" />
        <StackHeader title="Add deal" actionLabel={saving ? "Saving" : "Save"} onAction={() => void save()} actionDisabled={!ready} />
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: insets.bottom + 32 }}>
          <View className="gap-inset px-margin pt-inset">
            <View className="gap-inline">
              <Text className="text-[13px] font-medium text-muted-foreground">Deal name</Text>
              <Input accessibilityLabel="Deal name" value={name} onChangeText={setName} autoFocus autoCapitalize="sentences" returnKeyType="next" className="min-h-[52px] bg-card text-[17px]" />
            </View>
            <View className="gap-inline">
              <Text className="text-[13px] font-medium text-muted-foreground">Value</Text>
              <Input accessibilityLabel="Value" value={amount} onChangeText={setAmount} keyboardType="decimal-pad" placeholder="0" className="min-h-[52px] bg-card text-[17px]" />
            </View>
            {problem ? (
              <Text accessibilityRole="alert" className="text-[15px] text-destructive">
                {problem}
              </Text>
            ) : (
              <Text className="text-[13px] text-muted-foreground">It starts in the first stage of your pipeline.</Text>
            )}
          </View>
        </ScrollView>
      </View>
    </KeyboardAvoidingView>
  );
}
