import Feather from '@expo/vector-icons/Feather';
import { LinearGradient } from 'expo-linear-gradient';
import { router, useIsFocused } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useRef, useState, type ComponentProps, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Modal, Pressable, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Animated, { FadeIn, FadeInUp, FadeOut } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useSpace } from '@/hooks/useSpace';
import { useTheme } from '@/hooks/useTheme';
import { bannerGradient } from '@/utils/color';
import { haptics } from '@/utils/haptics';
import { SPACE_STYLE } from '@/utils/spaces';
import { spacing } from '@/utils/theme';
import { themeRadius, typeface, typography } from '@/utils/themeTokens';

/** Home's banner, up under the status bar, in the app theme's color: switcher, avatar or bell, small line and title. */
export function SpaceHeader({ overline, title, right }: { overline: string; title: string; right: ReactNode }) {
  const { t } = useTranslation();
  const { tokens } = useTheme();
  const insets = useSafeAreaInsets();
  const focused = useIsFocused();
  const { space, agency, setSpace } = useSpace();
  const gradient = bannerGradient(tokens, space === 'personal' ? 'personal' : 'business');

  const name = space === 'personal' || agency === null ? t('spaces.personal') : agency.companyName;

  const pillRef = useRef<View>(null);
  // Where the menu hangs: just under the pill, in window coordinates.
  const [anchor, setAnchor] = useState<{ top: number; left: number } | null>(null);

  const openSwitcher = () => {
    haptics.tap();
    pillRef.current?.measureInWindow((x, y, _w, h) => setAnchor({ top: y + h + 8, left: x }));
  };

  const options: {
    key: string;
    label: string;
    icon: ComponentProps<typeof Feather>['name'];
    selected: boolean;
    onPress: () => void;
  }[] = [
    {
      key: 'personal',
      label: t('spaces.personal'),
      icon: SPACE_STYLE.personal.icon,
      selected: space === 'personal',
      onPress: () => setSpace('personal'),
    },
    agency === null
      ? {
          key: 'add',
          label: t('spaces.addBusiness'),
          icon: 'plus',
          selected: false,
          onPress: () => router.push('/agency-signup?kind=venue'),
        }
      : {
          key: 'business',
          label: `${t('spaces.business')} · ${agency.companyName}`,
          icon: SPACE_STYLE[agency.kind].icon,
          selected: space !== 'personal',
          onPress: () => setSpace(agency.kind),
        },
  ];

  return (
    <LinearGradient
      colors={gradient}
      start={{ x: 0.1, y: 0 }}
      end={{ x: 0.9, y: 1 }}
      style={[styles.banner, { paddingTop: insets.top + 6 }]}
    >
      {/* Home stays mounted under other screens: only light while it's the one showing. */}
      {focused ? <StatusBar style="light" /> : null}
      <View style={styles.circle} pointerEvents="none" />
      <View style={styles.top}>
        <TouchableOpacity
          ref={pillRef}
          onPress={openSwitcher}
          activeOpacity={0.8}
          accessibilityRole="button"
          accessibilityLabel={t('spaces.switchA11y', { name })}
          style={styles.pill}
        >
          <View style={styles.pillIcon}>
            <Feather name={SPACE_STYLE[space].icon} size={17} color={gradient[1]} />
          </View>
          <Text style={styles.pillText} numberOfLines={1}>
            {name}
          </Text>
          <Feather name="chevron-down" size={16} color="#FFFFFF" />
        </TouchableOpacity>
        {right}
      </View>
      <Modal transparent visible={anchor !== null} onRequestClose={() => setAnchor(null)} statusBarTranslucent>
        <Animated.View entering={FadeIn.duration(150)} exiting={FadeOut.duration(120)} style={StyleSheet.absoluteFill}>
          <Pressable
            style={[StyleSheet.absoluteFill, styles.backdrop]}
            onPress={() => setAnchor(null)}
            accessibilityLabel={t('common.close')}
          />
        </Animated.View>
        {anchor !== null ? (
          <Animated.View
            entering={FadeInUp.duration(200)}
            accessibilityRole="menu"
            style={[
              styles.menu,
              tokens.surfaceElevatedShadow,
              { top: anchor.top, left: anchor.left, backgroundColor: tokens.surfaceElevated, borderColor: tokens.border },
            ]}
          >
            <Text style={[styles.menuTitle, { color: tokens.textSecondary }]}>{t('spaces.title')}</Text>
            {options.map((o) => (
              <TouchableOpacity
                key={o.key}
                accessibilityRole="menuitem"
                accessibilityState={{ selected: o.selected }}
                activeOpacity={0.7}
                style={[styles.option, o.selected && { backgroundColor: tokens.accentTint }]}
                onPress={() => {
                  haptics.tap();
                  setAnchor(null);
                  o.onPress();
                }}
              >
                <Feather name={o.icon} size={18} color={o.selected ? tokens.accentText : tokens.textPrimary} />
                <Text
                  style={[styles.optionText, { color: o.selected ? tokens.accentText : tokens.textPrimary }]}
                  numberOfLines={1}
                >
                  {o.label}
                </Text>
                {o.selected ? <Feather name="check" size={18} color={tokens.accentText} /> : null}
              </TouchableOpacity>
            ))}
          </Animated.View>
        ) : null}
      </Modal>
      <View>
        <Text style={styles.overline}>{overline}</Text>
        <Text style={[styles.title, { fontFamily: tokens.displayFont }]} numberOfLines={1}>
          {title}
        </Text>
      </View>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  banner: {
    overflow: 'hidden',
    paddingHorizontal: 20,
    paddingBottom: 22,
    gap: 18,
  },
  circle: {
    position: 'absolute',
    top: -60,
    right: -60,
    width: 240,
    height: 240,
    borderRadius: 120,
    backgroundColor: 'rgba(255,255,255,0.07)',
  },
  top: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  pill: {
    flexShrink: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 44,
    paddingLeft: 6,
    paddingRight: 14,
    borderRadius: themeRadius.pill,
    backgroundColor: 'rgba(255,255,255,0.14)',
  },
  pillIcon: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFFFFF',
  },
  pillText: {
    flexShrink: 1,
    color: '#FFFFFF',
    fontFamily: typeface.bodySemiBold,
    fontSize: 15,
  },
  backdrop: {
    backgroundColor: 'rgba(0,0,0,0.25)',
  },
  menu: {
    position: 'absolute',
    minWidth: 240,
    maxWidth: 320,
    padding: 6,
    borderRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
  },
  menuTitle: {
    paddingHorizontal: 12,
    paddingTop: 8,
    paddingBottom: 6,
    fontFamily: typeface.bodyMedium,
    fontSize: 13,
  },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 48,
    paddingHorizontal: 12,
    borderRadius: 14,
  },
  optionText: {
    flex: 1,
    fontFamily: typeface.bodySemiBold,
    fontSize: 15,
  },
  overline: {
    color: 'rgba(255,255,255,0.85)',
    fontFamily: typeface.bodyMedium,
    fontSize: 14,
  },
  title: {
    ...typography.title1,
    color: '#FFFFFF',
  },
});
