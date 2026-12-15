import { useEffect } from 'react';
import { StyleSheet, View, type ColorValue } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';

import { LineIcon, type Shape } from '@/components/EventTypeIcon';
import { useTheme } from '@/hooks/useTheme';
import { gRadius } from '@/utils/guestTheme';

const SPRING = { damping: 14, stiffness: 260, mass: 0.6 };

/**
 * Event tab icons, in the same line style as the event-type and moment icons
 * (Lucide geometry, ISC, https://lucide.dev): house, clipboard-list, gift,
 * message-circle-heart, radio, images.
 */
export const TAB_ICONS = {
  home: [
    { type: 'path', d: 'M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8' },
    { type: 'path', d: 'M3 10a2 2 0 0 1 .709-1.528l7-5.999a2 2 0 0 1 2.582 0l7 5.999A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z' },
  ],
  // An event's first tab: the logo's thread with a heart (utils/brandMark.ts MARK_PATH, scaled to 24).
  story: [
    { type: 'path', d: 'M1.92 14.88C5.28 14.88 9.12 16.32 12 18.72C6.24 14.4 4.8 8.64 7.68 6.24C9.6 4.56 12 5.76 12 8.16C12 5.76 14.4 4.56 16.32 6.24C19.2 8.64 17.76 14.4 12 18.72C14.88 16.32 18.72 14.88 22.08 14.88' },
  ],
  info: [
    { type: 'circle', cx: 12, cy: 12, r: 10 },
    { type: 'path', d: 'M12 16v-4' },
    { type: 'path', d: 'M12 8h.01' },
  ],
  plan: [
    { type: 'rect', x: 8, y: 2, width: 8, height: 4, rx: 1 },
    { type: 'path', d: 'M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2' },
    { type: 'path', d: 'M12 11h4' },
    { type: 'path', d: 'M12 16h4' },
    { type: 'path', d: 'M8 11h.01' },
    { type: 'path', d: 'M8 16h.01' },
  ],
  fund: [
    { type: 'rect', x: 3, y: 8, width: 18, height: 4, rx: 1 },
    { type: 'path', d: 'M12 8v13' },
    { type: 'path', d: 'M19 12v7a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-7' },
    { type: 'path', d: 'M7.5 8a2.5 2.5 0 0 1 0-5A4.8 8 0 0 1 12 8a4.8 8 0 0 1 4.5-5 2.5 2.5 0 0 1 0 5' },
  ],
  guests: [
    { type: 'path', d: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2' },
    { type: 'circle', cx: 9, cy: 7, r: 4 },
    { type: 'path', d: 'M22 21v-2a4 4 0 0 0-3-3.87' },
    { type: 'path', d: 'M16 3.13a4 4 0 0 1 0 7.75' },
  ],
  chat: [
    { type: 'path', d: 'M7.9 20A9 9 0 1 0 4 16.1L2 22Z' },
    { type: 'path', d: 'M15.8 9.2a2.5 2.5 0 0 0-3.5 0l-.3.4-.35-.3a2.42 2.42 0 1 0-3.2 3.6l3.6 3.5 3.6-3.5c1.2-1.2 1.1-2.7.2-3.7' },
  ],
  live: [
    { type: 'circle', cx: 12, cy: 12, r: 2 },
    { type: 'path', d: 'M4.9 19.1C1 15.2 1 8.8 4.9 4.9' },
    { type: 'path', d: 'M7.8 16.2c-2.3-2.3-2.3-6.1 0-8.5' },
    { type: 'path', d: 'M16.2 7.8c2.3 2.3 2.3 6.1 0 8.5' },
    { type: 'path', d: 'M19.1 4.9C23 8.8 23 15.1 19.1 19' },
  ],
  album: [
    { type: 'path', d: 'M18 22H4a2 2 0 0 1-2-2V6' },
    { type: 'path', d: 'm22 13-1.296-1.296a2.41 2.41 0 0 0-3.408 0L11 18' },
    { type: 'circle', cx: 12, cy: 8, r: 2 },
    { type: 'rect', x: 6, y: 2, width: 16, height: 16, rx: 2 },
  ],
  // Spontaneous events' bill split: receipt.
  bill: [
    { type: 'path', d: 'M4 2v20l2-1 2 1 2-1 2 1 2-1 2 1 2-1 2 1V2l-2 1-2-1-2 1-2-1-2 1-2-1-2 1Z' },
    { type: 'path', d: 'M16 8h-6a2 2 0 1 0 0 4h4a2 2 0 1 1 0 4H8' },
    { type: 'path', d: 'M12 17.5v-11' },
  ],
  // Venue nights: moon (Tonight), armchair (Book), ticket.
  tonight: [{ type: 'path', d: 'M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z' }],
  book: [
    { type: 'path', d: 'M19 9V6a2 2 0 0 0-2-2H7a2 2 0 0 0-2 2v3' },
    { type: 'path', d: 'M3 16a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-5a2 2 0 0 0-4 0v1.5a.5.5 0 0 1-.5.5h-9a.5.5 0 0 1-.5-.5V11a2 2 0 0 0-4 0z' },
    { type: 'path', d: 'M5 18v2' },
    { type: 'path', d: 'M19 18v2' },
  ],
  // Home's bars: envelope (Invitations), calendar (Events / Nights), dots (More).
  mail: [
    { type: 'rect', x: 2, y: 4, width: 20, height: 16, rx: 2 },
    { type: 'path', d: 'm22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7' },
  ],
  nights: [
    { type: 'rect', x: 3, y: 4, width: 18, height: 18, rx: 2 },
    { type: 'path', d: 'M16 2v4' },
    { type: 'path', d: 'M8 2v4' },
    { type: 'path', d: 'M3 10h18' },
  ],
  more: [
    { type: 'circle', cx: 5, cy: 12, r: 1.5 },
    { type: 'circle', cx: 12, cy: 12, r: 1.5 },
    { type: 'circle', cx: 19, cy: 12, r: 1.5 },
  ],
  ticket: [
    { type: 'path', d: 'M2 9a3 3 0 0 1 0 6v2a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-2a3 3 0 0 1 0-6V7a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2Z' },
    { type: 'path', d: 'M13 5v2' },
    { type: 'path', d: 'M13 17v2' },
    { type: 'path', d: 'M13 11v2' },
  ],
} as const satisfies Record<string, readonly Shape[]>;

export type TabIconId = keyof typeof TAB_ICONS;

interface TabBarIconProps {
  name: TabIconId;
  color: ColorValue;
  focused: boolean;
  /** Small dot on the icon, e.g. unread chat messages. */
  badge?: boolean;
}

/**
 * Tab icon with the Warm Story accentTint pill. When a tab becomes active the
 * pill grows in and the icon does a short pop. Transform + opacity only.
 */
export function TabBarIcon({ name, color, focused, badge = false }: TabBarIconProps) {
  const { tokens } = useTheme();
  const pill = useSharedValue(focused ? 1 : 0);
  const pop = useSharedValue(1);

  useEffect(() => {
    pill.set(withTiming(focused ? 1 : 0, { duration: 200 }));
    if (focused) {
      pop.set(withSequence(withTiming(1.14, { duration: 110 }), withSpring(1, SPRING)));
    }
  }, [focused, pill, pop]);

  const pillStyle = useAnimatedStyle(() => ({
    opacity: pill.get(),
    transform: [{ scaleX: 0.6 + pill.get() * 0.4 }],
  }));
  const iconStyle = useAnimatedStyle(() => ({ transform: [{ scale: pop.get() }] }));

  return (
    <View style={styles.wrap}>
      <Animated.View style={[StyleSheet.absoluteFill, styles.pill, { backgroundColor: tokens.accentTint }, pillStyle]} />
      <Animated.View style={iconStyle}>
        <LineIcon shapes={TAB_ICONS[name]} size={22} color={String(color)} strokeWidth={focused ? 2 : 1.8} />
      </Animated.View>
      {badge ? (
        <View style={[styles.badge, { backgroundColor: tokens.accentFill, borderColor: tokens.surface }]} />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    width: 48,
    height: 30,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pill: {
    borderRadius: gRadius.pill,
  },
  badge: {
    position: 'absolute',
    top: 0,
    right: 8,
    width: 10,
    height: 10,
    borderRadius: 5,
    borderWidth: 2,
  },
});
