import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';

import { useTheme } from '@/hooks/useTheme';
import type { AppEvent } from '@/types/event';
import { spacing } from '@/utils/theme';
import { themeRadius, typeface } from '@/utils/themeTokens';

function Stat({ value, label }: { value: string; label: string }) {
  const { tokens } = useTheme();
  return (
    <View
      accessible
      accessibilityLabel={`${value} ${label}`}
      style={[styles.stat, { backgroundColor: tokens.surface, borderColor: tokens.border }]}
    >
      <Text style={[styles.value, { color: tokens.textPrimary, fontFamily: tokens.displayFont }]}>{value}</Text>
      <Text style={[styles.label, { color: tokens.textSecondary }]}>{label}</Text>
    </View>
  );
}

/** Planner space: what's still ahead, across every client. */
export function PlannerSummary({ events }: { events: readonly AppEvent[] }) {
  const { t } = useTranslation();
  return (
    <View style={styles.stats}>
      <Stat value={`${events.length}`} label={t('spaces.activeEvents')} />
      <Stat value={`${events.reduce((sum, event) => sum + event.guests.length, 0)}`} label={t('spaces.managedGuests')} />
    </View>
  );
}

const styles = StyleSheet.create({
  stats: {
    flexDirection: 'row',
    gap: spacing.md,
  },
  stat: {
    flex: 1,
    borderWidth: 1,
    borderRadius: themeRadius.lg,
    padding: spacing.lg,
    gap: 2,
  },
  value: {
    fontSize: 28,
    lineHeight: 34,
  },
  label: {
    fontFamily: typeface.body,
    fontSize: 13,
  },
});
