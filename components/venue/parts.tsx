import Feather from '@expo/vector-icons/Feather';
import Ionicons from '@expo/vector-icons/Ionicons';
import { LinearGradient } from 'expo-linear-gradient';
import type { ReactNode } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';

import { useTheme } from '@/hooks/useTheme';
import { bannerGradient } from '@/utils/color';
import { typeface } from '@/utils/themeTokens';

/** Pieces shared by the venue's Bookings and Customers tabs. */

export function StatRow({ children }: { children: ReactNode }) {
  return <View style={styles.stats}>{children}</View>;
}

export function Stat({ value, label, color }: { value: string; label: string; color?: string }) {
  const { tokens } = useTheme();
  return (
    <View accessible style={[styles.stat, { backgroundColor: tokens.surface, borderColor: tokens.border }]}>
      <Text
        style={[styles.statValue, { color: color ?? tokens.textPrimary, fontFamily: tokens.displayFont }]}
        numberOfLines={1}
        adjustsFontSizeToFit
      >
        {value}
      </Text>
      <Text style={[styles.statLabel, { color: tokens.textSecondary }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
        {label}
      </Text>
    </View>
  );
}

/** Wide row with an icon in the space's color: "Grow the list", "Walk-in". 'qr' comes from Ionicons, Feather has none. */
export function LinkCard({
  icon,
  title,
  body,
  onPress,
}: {
  icon: keyof typeof Feather.glyphMap | 'qr';
  title: string;
  body: string;
  onPress: () => void;
}) {
  const { tokens } = useTheme();
  return (
    <TouchableOpacity
      onPress={onPress}
      activeOpacity={0.8}
      accessibilityRole="button"
      style={[styles.link, { backgroundColor: tokens.surface, borderColor: tokens.border }]}
    >
      <LinearGradient colors={bannerGradient(tokens, 'business')} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.linkIcon}>
        {icon === 'qr' ? <Ionicons name="qr-code-outline" size={20} color="#FFFFFF" /> : <Feather name={icon} size={20} color="#FFFFFF" />}
      </LinearGradient>
      <View style={styles.linkText}>
        <Text style={[styles.linkTitle, { color: tokens.textPrimary }]}>{title}</Text>
        <Text style={[styles.linkBody, { color: tokens.textSecondary }]}>{body}</Text>
      </View>
      <Feather name="chevron-right" size={18} color={tokens.textSecondary} />
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  stats: {
    flexDirection: 'row',
    gap: 8,
  },
  stat: {
    flex: 1,
    borderRadius: 18,
    borderWidth: 1,
    padding: 12,
    gap: 2,
  },
  statValue: {
    fontSize: 24,
    lineHeight: 30,
  },
  statLabel: {
    fontFamily: typeface.body,
    fontSize: 12.5,
  },
  link: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderRadius: 18,
    borderWidth: 1,
    padding: 14,
  },
  linkIcon: {
    width: 42,
    height: 42,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  linkText: {
    flex: 1,
    gap: 2,
  },
  linkTitle: {
    fontSize: 15,
    fontWeight: '600',
  },
  linkBody: {
    fontSize: 12.5,
  },
});
