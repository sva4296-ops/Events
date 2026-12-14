import Feather from '@expo/vector-icons/Feather';
import { router } from 'expo-router';
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, TouchableOpacity } from 'react-native';

import { ActivityList } from '@/components/ActivityList';
import { EmptyState } from '@/components/EmptyState';
import { Header } from '@/components/Header';
import { Screen } from '@/components/Screen';
import { useActivity } from '@/hooks/useActivity';
import { useSpace } from '@/hooks/useSpace';
import { useTheme } from '@/hooks/useTheme';
import { themeRadius } from '@/utils/themeTokens';

/** The current space's notifications (the bell on Home). Opening it clears the dot. */
export default function ActivityScreen() {
  const { t } = useTranslation();
  const { tokens } = useTheme();
  const { space } = useSpace();
  const { items, markSeen } = useActivity();

  useEffect(markSeen, [markSeen]);

  return (
    <Screen>
      <Header
        title={t('profile.notifications')}
        showBack
        right={
          <TouchableOpacity
            onPress={() => router.push('/notifications')}
            accessibilityRole="button"
            accessibilityLabel={t('home.activity.settings')}
            style={[styles.settings, { backgroundColor: tokens.surface, borderColor: tokens.border }]}
          >
            <Feather name="settings" size={19} color={tokens.textPrimary} />
          </TouchableOpacity>
        }
      />
      {items.length === 0 ? (
        <EmptyState message={t(space === 'venue' ? 'home.activity.emptyVenue' : 'home.activity.empty')} />
      ) : (
        <ActivityList items={items} />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  settings: {
    width: 44,
    height: 44,
    borderRadius: themeRadius.pill,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
