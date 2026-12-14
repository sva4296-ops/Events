import Feather from '@expo/vector-icons/Feather';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';

import { Header } from '@/components/Header';
import { ScaleTouchable } from '@/components/ScaleTouchable';
import { Screen } from '@/components/Screen';
import { useSpace } from '@/hooks/useSpace';
import { useTheme } from '@/hooks/useTheme';
import { SPACE_STYLE } from '@/utils/spaces';
import { spacing } from '@/utils/theme';
import { themeRadius, typeface } from '@/utils/themeTokens';

const OPTIONS = [
  { id: 'personal', ...SPACE_STYLE.personal },
  { id: 'business', ...SPACE_STYLE.venue, icon: 'briefcase' },
] as const;

/** One question after the tutorial: what you start with. A business can also be added later from Home. */
export default function ChooseSpaceScreen() {
  const { t } = useTranslation();
  const { tokens } = useTheme();
  const { setSpace } = useSpace();

  const choose = (id: (typeof OPTIONS)[number]['id']) => {
    // Home first in both cases, so "back" from the company form lands there.
    router.replace('/');
    if (id === 'personal') setSpace('personal');
    else router.push('/agency-signup?kind=venue');
  };

  return (
    <Screen>
      <Header title={t('spaces.chooseTitle')} subtitle={t('spaces.chooseSubtitle')} />
      {OPTIONS.map(({ id, icon, gradient }) => (
        <ScaleTouchable
          key={id}
          onPress={() => choose(id)}
          accessibilityRole="button"
          style={[styles.option, { backgroundColor: tokens.surface, borderColor: tokens.border }]}
        >
          <LinearGradient colors={gradient} style={styles.tile}>
            <Feather name={icon} size={22} color="#FFFFFF" />
          </LinearGradient>
          <View style={styles.text}>
            <Text style={[styles.label, { color: tokens.textPrimary }]}>{t(`spaces.${id}`)}</Text>
            <Text style={[styles.hint, { color: tokens.textSecondary }]}>{t(`spaces.${id}Hint`)}</Text>
          </View>
          <Feather name="chevron-right" size={20} color={tokens.textSecondary} />
        </ScaleTouchable>
      ))}
      <Text style={[styles.hint, styles.foot, { color: tokens.textSecondary }]}>{t('spaces.chooseFoot')}</Text>
    </Screen>
  );
}

const styles = StyleSheet.create({
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.lg,
    borderWidth: 1,
    borderRadius: themeRadius.lg,
  },
  tile: {
    width: 48,
    height: 48,
    borderRadius: themeRadius.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  text: {
    flex: 1,
    gap: 2,
  },
  label: {
    fontFamily: typeface.bodySemiBold,
    fontSize: 16,
  },
  hint: {
    fontFamily: typeface.body,
    fontSize: 13,
  },
  foot: {
    textAlign: 'center',
  },
});
