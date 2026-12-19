import { router, useLocalSearchParams } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useEffect, useState } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { LoadFailed, SkeletonRows, StackHeader } from "@/components/screen";
import { Input } from "@/components/ui/Input";
import { Text } from "@/components/ui/Text";
import { useToast } from "@/components/ui/Toast";
import { ApiError } from "@/lib/api.gen";
import { createMobileContact, getMobileContact, SampleDataReadOnly, updateMobileContact } from "@/lib/sample-data";
import { useSession } from "@/lib/session";
import { useApi } from "@/lib/use-api";

function Field({ label, ...props }: { label: string } & React.ComponentProps<typeof Input>) {
  return (
    <View className="gap-inline">
      <Text className="text-[13px] font-medium text-muted-foreground">{label}</Text>
      <Input accessibilityLabel={label} className="min-h-[52px] bg-card text-[17px]" {...props} />
    </View>
  );
}

/** Adds a contact, or edits the one named by `id`. */
export default function ContactForm() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const insets = useSafeAreaInsets();
  const { workspace } = useSession();
  const toast = useToast();
  const existing = useApi(id ? () => getMobileContact({ id }) : null, id ?? "new");
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [company, setCompany] = useState("");
  const [filled, setFilled] = useState(!id);
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    const c = existing.data?.contact;
    if (!c || filled) return;
    setFirstName(c.firstName ?? c.name);
    setLastName(c.lastName ?? "");
    setEmail(c.email ?? "");
    setPhone(c.phone ?? "");
    setCompany(c.company ?? "");
    setFilled(true);
  }, [existing.data, filled]);

  const ready = filled && firstName.trim().length > 0 && (email.trim().length > 0 || phone.trim().length > 0) && !saving;

  async function save() {
    if (!ready || !workspace) return;
    setSaving(true);
    setProblem(null);
    const fields = { firstName: firstName.trim(), lastName: lastName.trim(), email: email.trim(), phone: phone.trim(), company: company.trim() };
    try {
      if (id) await updateMobileContact({ id, ...fields });
      else await createMobileContact({ workspaceId: workspace.id, ...fields });
      toast.show({ message: id ? "Contact saved" : "Contact added", symbol: "checkmark.circle" });
      router.back();
    } catch (error) {
      setProblem(
        error instanceof SampleDataReadOnly
          ? "These are example records, so nothing can be saved."
          : error instanceof ApiError && error.status === 409
            ? "Someone with this email or phone is already in your contacts."
            : error instanceof ApiError && error.status === 400
              ? "Check the email address and try again."
              : error instanceof ApiError && error.status === 403
                ? "Your role in this business can't change contacts."
                : "We couldn't save this contact. Check your connection and try again.",
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"}>
      <View className="flex-1 bg-background">
        <StatusBar style="light" />
        <StackHeader title={id ? "Edit contact" : "Add lead"} actionLabel={saving ? "Saving" : "Save"} onAction={() => void save()} actionDisabled={!ready} />
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: insets.bottom + 32 }}>
          {id && existing.failed ? (
            <LoadFailed what="this contact" onRetry={existing.retry} />
          ) : !filled ? (
            <SkeletonRows count={4} />
          ) : (
            <View className="gap-inset px-margin pt-inset">
              <Field label="First name" value={firstName} onChangeText={setFirstName} autoFocus={!id} autoComplete="given-name" textContentType="givenName" autoCapitalize="words" returnKeyType="next" />
              <Field label="Last name" value={lastName} onChangeText={setLastName} autoComplete="family-name" textContentType="familyName" autoCapitalize="words" returnKeyType="next" />
              <Field label="Email" value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} autoComplete="email" textContentType="emailAddress" returnKeyType="next" />
              <Field label="Phone" value={phone} onChangeText={setPhone} keyboardType="phone-pad" autoComplete="tel" textContentType="telephoneNumber" />
              <Field label="Company" value={company} onChangeText={setCompany} autoCapitalize="words" returnKeyType="done" />
              {problem ? (
                <Text accessibilityRole="alert" className="text-[15px] text-destructive">
                  {problem}
                </Text>
              ) : (
                <Text className="text-[13px] text-muted-foreground">Add a first name and an email or phone number.</Text>
              )}
            </View>
          )}
        </ScrollView>
      </View>
    </KeyboardAvoidingView>
  );
}
