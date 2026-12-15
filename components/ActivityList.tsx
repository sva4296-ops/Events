import Feather from '@expo/vector-icons/Feather';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';

import { SpCard } from '@/components/spontaneous/parts';
import type { ActivityRow } from '@/hooks/useActivity';
import { useTheme } from '@/hooks/useTheme';
import { chatDayLabel } from '@/utils/relativeTime';
import { typeface } from '@/utils/themeTokens';

const ICON = {
  booked: 'calendar',
  cancelled: 'x-circle',
  subscribed: 'user-plus',
  confirmed: 'check-circle',
  maybe: 'help-circle',
  declined: 'x-circle',
  invited: 'mail',
} as const;

export function ActivityList({ items }: { items: readonly ActivityRow[] }) {
  const { t } = useTranslation();
  const { tokens } = useTheme();
  return (
    <SpCard>
      {items.map((item) => (
        <TouchableOpacity
          key={item.key}
          onPress={() => router.push(item.href)}
          activeOpacity={0.7}
          accessibilityRole="button"
          style={styles.row}
        >
          <Feather name={ICON[item.kind]} size={17} color={tokens.accentText} />
          <View style={styles.texts}>
            <Text style={[styles.main, { color: tokens.textPrimary }]}>
              {t(`home.activity.${item.kind}`, { name: item.name ?? t('home.activity.someone'), event: item.eventName })}
            </Text>
            <Text style={[styles.day, { color: tokens.textSecondary }]}>{chatDayLabel(item.at)}</Text>
          </View>
        </TouchableOpacity>
      ))}
    </SpCard>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 44,
  },
  texts: {
    flex: 1,
  },
  main: {
    fontFamily: typeface.body,
    fontSize: 14,
    lineHeight: 19,
  },
  day: {
    fontFamily: typeface.body,
    fontSize: 13,
    lineHeight: 18,
  },
});
