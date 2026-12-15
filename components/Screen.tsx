import { LinearGradient } from "expo-linear-gradient";
import type { ReactElement, ReactNode } from "react";
import { ScrollView, StyleSheet, View, type RefreshControlProps, type ViewStyle } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { AmbientBackground } from "@/components/AmbientBackground";
import { useKeyboardHeight } from "@/hooks/useKeyboardHeight";
import { EventAccentProvider, useTheme } from "@/hooks/useTheme";
import type { Gradient } from "@/types/event";
import { spacing } from "@/utils/theme";

interface ScreenProps {
  children: ReactNode;
  /** Fixed footer that stays below the scrollable content, hidden while the keyboard is open. */
  footer?: ReactNode;
  /** Defaults to the active theme's background wash — pass an explicit
   * gradient (e.g. an event type's colors) to override it, as invite/[id].tsx does. */
  gradient?: Gradient;
  scroll?: boolean;
  contentStyle?: ViewStyle;
  /** Skips the gradient so a ScreenBackground behind it shows through. */
  transparent?: boolean;
  /** Screens opened from an event: its cover theme's accent (null = the app's). */
  coverTheme?: string | null;
  /** False = content scrolls all the way under the home indicator / nav bar
   * (no bottom safe-area edge); the screen adds that inset to its own padding. */
  bottomSafeArea?: boolean;
  /** False = something above this screen already clears the status bar. */
  topSafeArea?: boolean;
  /** Pull-to-refresh, for scrolling screens. */
  refreshControl?: ReactElement<RefreshControlProps>;
}

export function Screen({
  children,
  footer,
  gradient,
  scroll = true,
  contentStyle,
  transparent = false,
  coverTheme = null,
  bottomSafeArea = true,
  topSafeArea = true,
  refreshControl,
}: ScreenProps) {
  const { tokens } = useTheme();
  const Wrapper = transparent ? TransparentWrapper : LinearGradient;
  const resolvedGradient = gradient ?? tokens.background;
  // The footer hides while typing; closing the keyboard brings it back.
  const keyboardUp = useKeyboardHeight() > 0;

  return (
    <Wrapper colors={resolvedGradient} style={styles.fill}>
      {transparent || gradient !== undefined ? null : <AmbientBackground />}
      <EventAccentProvider coverTheme={coverTheme}>
        <SafeAreaView
          style={styles.fill}
          edges={{ top: topSafeArea ? "additive" : "off", bottom: bottomSafeArea ? "additive" : "off" }}
        >
          {scroll ? (
            <ScrollView
              contentContainerStyle={[styles.content, contentStyle]}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
              refreshControl={refreshControl}
            >
              {children}
            </ScrollView>
          ) : (
            <View style={[styles.fill, styles.content, contentStyle]}>
              {children}
            </View>
          )}
          {footer !== undefined && !keyboardUp ? (
            <View style={styles.footer}>{footer}</View>
          ) : null}
        </SafeAreaView>
      </EventAccentProvider>
    </Wrapper>
  );
}

/** Same props shape as LinearGradient so the two are interchangeable above. */
function TransparentWrapper({
  children,
  style,
}: {
  colors?: Gradient;
  style?: ViewStyle;
  children: ReactNode;
}) {
  return <View style={style}>{children}</View>;
}

const styles = StyleSheet.create({
  fill: {
    flex: 1,
  },
  content: {
    paddingHorizontal: spacing.xl,
    paddingBottom: spacing.xl,
    gap: spacing.lg,
  },
  // SafeAreaView already stops above the Android nav bar / iOS home
  // indicator; this keeps the buttons from touching it (3-button nav).
  footer: {
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.md,
    paddingBottom: spacing.md,
    gap: spacing.md,
  },
});
