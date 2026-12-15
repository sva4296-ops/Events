import Feather from '@expo/vector-icons/Feather';
import Ionicons from '@expo/vector-icons/Ionicons';
import { LinearGradient } from 'expo-linear-gradient';
import { router, useFocusEffect } from 'expo-router';
import { Fragment, useCallback, type ComponentProps, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { BackHandler, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BackButton } from '@/components/BackButton';
import { LineIcon } from '@/components/EventTypeIcon';
import { TAB_ICONS, type TabIconId } from '@/components/guest/TabBarIcon';
import { useTheme } from '@/hooks/useTheme';
import { bannerGradient } from '@/utils/color';
import { floatingTabBar, tabBarBottomInset } from '@/utils/guestTheme';
import { haptics } from '@/utils/haptics';
import { SPACE_STYLE } from '@/utils/spaces';
import { spacing } from '@/utils/theme';
import { themeRadius, typeface } from '@/utils/themeTokens';

/** What every space's home is made of (components/venue/VenueHome.tsx, components/PersonalHome.tsx). */

export interface HomeTabItem<T extends string> {
  key: T;
  icon: TabIconId;
  label: string;
  /** Number on the icon; 0 or absent = none. `badgeLabel` is what a screen reader says for it. */
  badge?: number;
  badgeLabel?: string;
}

/** Content over the docked bottom bar. Tabs are the caller's state, not routes; the first one is home. */
export function HomeShell<T extends string>({
  tabs,
  tab,
  onTab,
  create,
  children,
}: {
  tabs: readonly HomeTabItem<T>[];
  tab: T;
  onTab: (tab: T) => void;
  /** Round "+" in the middle of the bar. */
  create?: { label: string; onPress: () => void };
  children: ReactNode;
}) {
  const { tokens } = useTheme();
  const insets = useSafeAreaInsets();
  const home = tabs[0]?.key;

  // Android back: to the first tab, then out of the app.
  useFocusEffect(
    useCallback(() => {
      if (home === undefined || tab === home) return undefined;
      const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
        onTab(home);
        return true;
      });
      return () => subscription.remove();
    }, [home, tab, onTab]),
  );

  return (
    <View style={styles.flex}>
      <View style={styles.flex}>{children}</View>
      <View
        accessibilityRole="tablist"
        style={[
          styles.bar,
          {
            backgroundColor: tokens.tabBar.background,
            borderTopColor: tokens.border,
            paddingBottom: tabBarBottomInset(insets.bottom),
          },
        ]}
      >
        {tabs.map((item, index) => {
          const on = tab === item.key;
          const color = on ? tokens.tabBar.active : tokens.tabBar.inactive;
          const badge = item.badge ?? 0;
          return (
            <Fragment key={item.key}>
              {create !== undefined && index === Math.ceil(tabs.length / 2) ? (
                <View style={styles.barItem}>
                  <AddButton
                    label={create.label}
                    onPress={() => {
                      haptics.tap();
                      create.onPress();
                    }}
                  />
                </View>
              ) : null}
              <TouchableOpacity
                onPress={() => {
                  haptics.tap();
                  onTab(item.key);
                }}
                activeOpacity={0.7}
                accessibilityRole="tab"
                accessibilityState={{ selected: on }}
                accessibilityLabel={badge > 0 && item.badgeLabel !== undefined ? `${item.label}, ${item.badgeLabel}` : item.label}
                style={styles.barItem}
              >
                <View>
                  <LineIcon shapes={TAB_ICONS[item.icon]} size={22} color={color} strokeWidth={on ? 2.2 : 1.8} />
                  {badge > 0 ? (
                    <View style={[styles.badge, { backgroundColor: SPACE_STYLE.venue.accent, borderColor: tokens.tabBar.background }]}>
                      <Text style={styles.badgeText}>{badge > 99 ? '99+' : badge}</Text>
                    </View>
                  ) : null}
                </View>
                <Text style={[styles.barText, { color, fontWeight: on ? '700' : '500' }]} numberOfLines={1}>
                  {item.label}
                </Text>
              </TouchableOpacity>
            </Fragment>
          );
        })}
      </View>
    </View>
  );
}

/** Opens the notifications list, in the banner's right corner. */
export function BellButton({ hasNews }: { hasNews: boolean }) {
  const { t } = useTranslation();
  return (
    <TouchableOpacity
      onPress={() => router.push('/activity')}
      activeOpacity={0.8}
      accessibilityRole="button"
      accessibilityLabel={t(hasNews ? 'home.activity.newA11y' : 'profile.notifications')}
      style={styles.bell}
    >
      <Feather name="bell" size={20} color="#FFFFFF" />
      {hasNews ? <View style={styles.bellDot} /> : null}
    </TouchableOpacity>
  );
}

export function QuickRow({ children }: { children: ReactNode }) {
  return <View style={styles.quickRow}>{children}</View>;
}

/** Tile with the icon, label under it. Feather has no QR glyph, so 'qr' comes from Ionicons. */
export function QuickAction({
  icon,
  label,
  onPress,
}: {
  icon: keyof typeof Feather.glyphMap | 'qr';
  label: string;
  onPress: () => void;
}) {
  const { tokens } = useTheme();
  return (
    <TouchableOpacity onPress={onPress} activeOpacity={0.8} accessibilityRole="button" style={styles.quick}>
      <View
        style={[
          styles.quickTile,
          { backgroundColor: tokens.surface, borderColor: tokens.border },
          tokens.surfaceElevatedShadow ?? undefined,
        ]}
      >
        {icon === 'qr' ? (
          <Ionicons name="qr-code-outline" size={21} color={tokens.accentText} />
        ) : (
          <Feather name={icon} size={21} color={tokens.accentText} />
        )}
      </View>
      <Text style={[styles.quickText, { color: tokens.textPrimary }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
        {label}
      </Text>
    </TouchableOpacity>
  );
}

/** Titled block; `onSeeAll` shows "All" on the right. */
export function HomeSection({ title, onSeeAll, children }: { title: string; onSeeAll?: () => void; children: ReactNode }) {
  const { t } = useTranslation();
  const { tokens } = useTheme();
  return (
    <View style={styles.section}>
      <View style={styles.sectionHead}>
        <Text style={[styles.sectionTitle, { color: tokens.textPrimary, fontFamily: tokens.displayFont }]}>{title}</Text>
        {onSeeAll !== undefined ? (
          <TouchableOpacity onPress={onSeeAll} hitSlop={12} accessibilityRole="button">
            <Text style={[styles.link, { color: tokens.accentText }]}>{t('home.tabAll')}</Text>
          </TouchableOpacity>
        ) : null}
      </View>
      {children}
    </View>
  );
}

/** Upcoming / Past switch. */
export function PastSwitch({ past, onChange }: { past: boolean; onChange: (past: boolean) => void }) {
  const { t } = useTranslation();
  const { tokens } = useTheme();
  return (
    <View style={[styles.segment, { backgroundColor: tokens.surface2 }]}>
      {[false, true].map((value) => {
        const on = past === value;
        return (
          <TouchableOpacity
            key={String(value)}
            onPress={() => onChange(value)}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            style={[styles.segmentItem, on && { backgroundColor: tokens.surface }]}
          >
            <Text style={[styles.segmentText, { color: on ? tokens.textPrimary : tokens.textSecondary }]}>
              {t(value ? 'spaces.nightsPast' : 'spaces.nightsNext')}
            </Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

/** A tab's title with a small line above it and one control on the same row. */
export function TabHeader({ overline, title, back = false, right }: { overline?: string; title: string; back?: boolean; right?: ReactNode }) {
  const { tokens } = useTheme();
  return (
    <View style={styles.tabHeader}>
      {back ? <BackButton /> : null}
      <View style={styles.flex}>
        {overline !== undefined ? <Text style={[styles.tabOverline, { color: tokens.textSecondary }]}>{overline}</Text> : null}
        <Text style={[styles.tabTitle, { color: tokens.textPrimary, fontFamily: tokens.displayFont }]}>{title}</Text>
      </View>
      {right}
    </View>
  );
}

/** Round "+" (or another icon) in the space's color, for TabHeader. */
export function GradientAddButton({
  label,
  onPress,
  icon = 'plus',
}: {
  label: string;
  onPress: () => void;
  icon?: ComponentProps<typeof Feather>['name'];
}) {
  const { tokens } = useTheme();
  return (
    <TouchableOpacity onPress={onPress} activeOpacity={0.8} accessibilityRole="button" accessibilityLabel={label}>
      <LinearGradient colors={bannerGradient(tokens, 'business')} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.add}>
        <Feather name={icon} size={icon === 'plus' ? 21 : 19} color="#FFFFFF" />
      </LinearGradient>
    </TouchableOpacity>
  );
}

/** The bar's round "+". */
function AddButton({ label, onPress }: { label: string; onPress: () => void }) {
  const { tokens } = useTheme();
  return (
    <TouchableOpacity
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={[styles.add, { backgroundColor: tokens.accentFill }]}
    >
      <Feather name="plus" size={21} color={tokens.onAccent} />
    </TouchableOpacity>
  );
}

/** Screen content padding shared by the tabs; `home` is the one under the banner. */
export const homeContent = StyleSheet.create({
  tab: {
    paddingTop: spacing.sm,
    paddingHorizontal: 20,
    gap: spacing.lg,
  },
  home: {
    paddingTop: spacing.lg,
    paddingHorizontal: 20,
    gap: spacing.lg,
  },
});

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  bar: {
    flexDirection: 'row',
    borderTopWidth: 1,
  },
  barItem: {
    flex: 1,
    height: floatingTabBar.height,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  barText: {
    fontSize: 11.5,
  },
  badge: {
    position: 'absolute',
    top: -7,
    left: 12,
    minWidth: 20,
    height: 20,
    paddingHorizontal: 4,
    borderRadius: 10,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: {
    color: '#FFFFFF',
    fontSize: 10.5,
    fontWeight: '700',
  },
  bell: {
    width: 44,
    height: 44,
    borderRadius: themeRadius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.14)',
  },
  bellDot: {
    position: 'absolute',
    top: 9,
    right: 10,
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: '#FFC53D',
  },
  quickRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  quick: {
    flex: 1,
    alignItems: 'center',
    gap: 7,
  },
  quickTile: {
    width: 58,
    height: 58,
    borderRadius: 18,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickText: {
    fontFamily: typeface.bodySemiBold,
    fontSize: 13,
  },
  section: {
    gap: spacing.sm,
  },
  sectionHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  sectionTitle: {
    flexShrink: 1,
    fontSize: 20,
    lineHeight: 27,
  },
  link: {
    fontFamily: typeface.bodySemiBold,
    fontSize: 14,
  },
  add: {
    width: 44,
    height: 44,
    borderRadius: themeRadius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 56,
    paddingTop: spacing.sm,
  },
  tabOverline: {
    fontFamily: typeface.bodyMedium,
    fontSize: 14,
  },
  tabTitle: {
    fontSize: 28,
    lineHeight: 36,
  },
  segment: {
    flexDirection: 'row',
    borderRadius: 14,
    padding: 4,
  },
  segmentItem: {
    flex: 1,
    minHeight: 40,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segmentText: {
    fontFamily: typeface.bodySemiBold,
    fontSize: 14,
  },
});
