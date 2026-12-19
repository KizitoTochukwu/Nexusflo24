import { Image } from "expo-image";
import * as Linking from "expo-linking";
import { Redirect } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useRef, useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  type TextInputInstance,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { SvgXml } from "react-native-svg";

import { Input } from "@/components/ui/Input";
import { Text } from "@/components/ui/Text";
import { lovable, NativeSignInError } from "@/integrations/lovable";
import { useSession } from "@/lib/session";
import { signIn } from "@/lib/supabase-auth";
import { brand } from "@/lib/theme";

const GOOGLE_G = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"/><path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"/><path fill="#FBBC05" d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"/><path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"/></svg>`;

const SITE = "https://nexusflo24.com";

/** Says why sign-in failed in the person's words; the provider's own text never reaches the screen. */
function failureText(error: unknown): string {
  const message = error instanceof Error ? error.message.toLowerCase() : "";
  if (message.includes("invalid login")) return "That email or password isn't right. Check them and try again.";
  if (message.includes("not confirmed")) return "Confirm your email first: open the link we sent when you signed up.";
  if (message.includes("network") || message.includes("fetch")) return "No connection. Check your internet and try again.";
  return "We couldn't sign you in. Please try again.";
}

export default function SignIn() {
  const insets = useSafeAreaInsets();
  const { status } = useSession();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState<"password" | "google" | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const passwordRef = useRef<TextInputInstance>(null);

  if (status === "ready") return <Redirect href="/" />;

  const ready = email.trim().length > 3 && password.length > 0;

  async function withPassword() {
    if (!ready || busy) return;
    setBusy("password");
    setProblem(null);
    try {
      await signIn(email.trim().toLowerCase(), password);
    } catch (error) {
      setProblem(failureText(error));
    } finally {
      setBusy(null);
    }
  }

  async function withGoogle() {
    if (busy) return;
    setBusy("google");
    setProblem(null);
    const result = await lovable.auth.signInWithOAuth("google");
    setBusy(null);
    if (!result.error) return;
    // Closing the browser is a choice, not a failure.
    if (result.error instanceof NativeSignInError && result.error.code === "cancelled") return;
    setProblem("Google sign-in didn't finish. Please try again.");
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: brand.navy }} behavior={Platform.OS === "ios" ? "padding" : "height"}>
      <StatusBar style="light" />
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ flexGrow: 1, justifyContent: "space-between", paddingTop: insets.top + 32, paddingBottom: insets.bottom + 20 }}
      >
        <View className="items-center px-margin">
          <Image source={require("../assets/emblem.png")} style={{ width: 88, height: 88 }} contentFit="contain" accessibilityLabel="NexusFlo24 logo" />
          <Text className="mt-item text-[28px] font-bold leading-[34px] text-white">NexusFlo24</Text>
          <Text className="mt-inline text-[15px] font-medium text-gold">Every lead. One place.</Text>
        </View>

        <View className="mt-group gap-item px-margin">
          <Text className="text-[15px] leading-[21px] text-[#B9C4D6]">Sign in with your nexusflo24.com account.</Text>
          <Input
            accessibilityLabel="Email"
            placeholder="Email"
            value={email}
            onChangeText={setEmail}
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="email"
            textContentType="username"
            keyboardType="email-address"
            returnKeyType="next"
            onSubmitEditing={() => passwordRef.current?.focus()}
            className="min-h-[52px] bg-white text-[17px] text-navy placeholder:text-[#6B778C]"
          />
          <Input
            ref={passwordRef}
            accessibilityLabel="Password"
            placeholder="Password"
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            autoCapitalize="none"
            autoComplete="current-password"
            textContentType="password"
            returnKeyType="go"
            onSubmitEditing={() => void withPassword()}
            className="min-h-[52px] bg-white text-[17px] text-navy placeholder:text-[#6B778C]"
          />
          {problem ? (
            <Text accessibilityRole="alert" className="text-[15px] leading-[21px] text-[#FFB4B4]">
              {problem}
            </Text>
          ) : null}
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ disabled: !ready || busy !== null, busy: busy === "password" }}
            disabled={!ready || busy !== null}
            onPress={() => void withPassword()}
            className={ready ? "min-h-[56px] items-center justify-center rounded-control bg-gold active:opacity-80" : "min-h-[56px] items-center justify-center rounded-control bg-gold/40"}
          >
            {busy === "password" ? <ActivityIndicator color={brand.navy} /> : <Text className="text-[17px] font-bold text-navy">Sign in</Text>}
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ disabled: busy !== null, busy: busy === "google" }}
            disabled={busy !== null}
            onPress={() => void withGoogle()}
            className="min-h-[56px] flex-row items-center justify-center rounded-control border border-[#747775] bg-white active:opacity-80"
            style={{ gap: 10 }}
          >
            {busy === "google" ? (
              <ActivityIndicator color={brand.navy} />
            ) : (
              <>
                <SvgXml xml={GOOGLE_G} width={18} height={18} accessible={false} />
                <Text className="text-[15px] font-medium text-[#1F1F1F]">Continue with Google</Text>
              </>
            )}
          </Pressable>
          <Pressable
            accessibilityRole="link"
            onPress={() => void Linking.openURL(`${SITE}/forgot-password`)}
            className="min-h-[48px] items-center justify-center active:opacity-70"
          >
            <Text className="text-[15px] font-medium text-gold">Forgot your password?</Text>
          </Pressable>
        </View>

        <Pressable
          accessibilityRole="link"
          onPress={() => void Linking.openURL(`${SITE}/register`)}
          className="mt-item min-h-[48px] items-center justify-center px-margin active:opacity-70"
        >
          <Text className="text-center text-[15px] text-[#B9C4D6]">
            New to NexusFlo24? <Text className="text-[15px] font-semibold text-gold">Create your account</Text>
          </Text>
        </Pressable>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
