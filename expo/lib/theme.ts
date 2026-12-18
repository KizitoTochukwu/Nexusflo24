import { DarkTheme, DefaultTheme, type Theme } from "expo-router";
import { colorScheme, useColorScheme } from "nativewind";
import { type ColorValue, DynamicColorIOS, Platform, StyleSheet } from "react-native";

export { innerRadius, radius } from "./radius";

// Spacing steps in pt; the same names as the Tailwind spacing tokens.
export const space = { inline: 4, stack: 8, item: 12, inset: 16, margin: 20, group: 32, pause: 48, hero: 96 } as const;

// One device pixel: the width of every separator line (`border-hairline`, `h-hairline` in classes).
export const hairline = StyleSheet.hairlineWidth;

// Hex mirror of the RGB channels in global.css — change a token in both places.
export const palette = {
  light: {
    background: "#f6f7fa",
    foreground: "#0b1f3b",
    card: "#ffffff",
    cardForeground: "#0b1f3b",
    primary: "#c9a227",
    primaryForeground: "#0b1f3b",
    secondary: "#e8ebf1",
    secondaryForeground: "#0b1f3b",
    muted: "#e8ebf1",
    mutedForeground: "#525f74",
    destructive: "#b91c2c",
    destructiveForeground: "#ffffff",
    border: "#e0e4eb",
    input: "#e8ebf1",
  },
  dark: {
    background: "#071326",
    foreground: "#f4f6fa",
    card: "#0f2240",
    cardForeground: "#f4f6fa",
    primary: "#d4af37",
    primaryForeground: "#0b1f3b",
    secondary: "#182e52",
    secondaryForeground: "#f4f6fa",
    muted: "#182e52",
    mutedForeground: "#a0aec4",
    destructive: "#ff7878",
    destructiveForeground: "#0b1f3b",
    border: "#22385c",
    input: "#182e52",
  },
} as const;

// The brand's two fixed colors: navy bands and the gold on them read the same in light and dark.
export const brand = { navy: "#0B1F3B", gold: "#D4AF37", onNavy: "#FFFFFF", onNavyMuted: "#B9C4D6" } as const;

export type ColorScheme = keyof typeof palette;
export type ThemeColors = (typeof palette)[ColorScheme];

// NativeWind's store is what `dark:` utilities read, so hook colors and utilities cannot disagree.
export function useAppColorScheme(): ColorScheme {
  return useColorScheme().colorScheme === "dark" ? "dark" : "light";
}

export function useThemeColors(): ThemeColors {
  return palette[useAppColorScheme()];
}

/**
 * A color with a light and a dark value, for style props on every platform (`DynamicColorIOS` throws on Android).
 *
 * iOS swaps it natively when the appearance changes. Android and web return the value for the scheme at the time
 * of the call, so call it while rendering a component that re-renders on a scheme change (one using `useThemeColors`).
 */
export function dynamicColor(light: string, dark: string): ColorValue {
  if (Platform.OS === "ios") return DynamicColorIOS({ light, dark });
  return colorScheme.get() === "dark" ? dark : light;
}

function navigationTheme(scheme: ColorScheme, base: Theme): Theme {
  const colors = palette[scheme];
  return {
    ...base,
    colors: {
      primary: colors.primary,
      background: colors.background,
      card: colors.card,
      text: colors.foreground,
      border: colors.border,
      notification: colors.destructive,
    },
  };
}

export const navigationThemes: Record<ColorScheme, Theme> = {
  light: navigationTheme("light", DefaultTheme),
  dark: navigationTheme("dark", DarkTheme),
};
