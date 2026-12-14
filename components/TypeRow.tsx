import Feather from '@expo/vector-icons/Feather';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';

import { EventTypeIcon } from '@/components/EventTypeIcon';
import { ScaleTouchable } from '@/components/ScaleTouchable';
import { useTheme } from '@/hooks/useTheme';
import type { EventTypeId } from '@/types/event';
import { haptics } from '@/utils/haptics';
import { themeRadius, typeface } from '@/utils/themeTokens';

interface TypeRowProps {
  type: EventTypeId;
  selected: boolean;
  onPress: () => void;
}

/** One event type in the wizard's first step: icon and name, nothing else. */
export function TypeRow({ type, selected, onPress }: TypeRowProps) {
  const { t } = useTranslation();
  const { tokens } = useTheme();
  // Outings are the Personal list's "Something else".
  const shown = type === 'spontaneous' ? 'other' : type;

  return (
    <ScaleTouchable
      scaleTo={0.98}
      onPress={() => {
        haptics.tap();
        onPress();
      }}
      activeOpacity={0.9}
      accessibilityRole="radio"
      accessibilityState={{ selected, checked: selected }}
      style={[styles.row, { backgroundColor: tokens.surface, borderColor: selected ? tokens.accentFill : tokens.border }]}
    >
      <EventTypeIcon type={shown} size={22} color={tokens.textPrimary} strokeWidth={1.6} />
      <Text style={[styles.label, { color: tokens.textPrimary }]}>{t(`eventTypes.${shown}.label`)}</Text>
      {selected ? (
        <View style={[styles.check, { backgroundColor: tokens.accentFill }]}>
          <Feather name="check" size={14} color={tokens.onAccent} />
        </View>
      ) : null}
    </ScaleTouchable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    minHeight: 60,
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderWidth: 1.5,
    borderRadius: themeRadius.lg,
  },
  label: {
    flex: 1,
    fontFamily: typeface.bodyMedium,
    fontSize: 17,
  },
  check: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
