import Feather from '@expo/vector-icons/Feather';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';

import { useTheme } from '@/hooks/useTheme';
import type { VenueZone } from '@/types/venue';
import { haptics } from '@/utils/haptics';
import { themeRadius, typography } from '@/utils/themeTokens';

/** How many, where and when: shared by the customer's booking and the one the venue adds (app/venue-add). */
export function BookingFields({
  zones,
  times,
  maxPeople,
  free,
  partySize,
  onPartySize,
  zoneId,
  onZone,
  time,
  onTime,
}: {
  zones: readonly VenueZone[];
  /** Arrival slots; empty hides the picker. */
  times: readonly string[];
  maxPeople: number;
  /** Spots left in a zone for this booking. */
  free: (zone: VenueZone) => number;
  partySize: number;
  onPartySize: (value: number) => void;
  zoneId: string | null;
  onZone: (id: string) => void;
  time: string | null;
  onTime: (slot: string) => void;
}) {
  const { t } = useTranslation();
  const { tokens } = useTheme();
  const zone = zones.find((z) => z.id === zoneId) ?? null;
  const fits = zone !== null && free(zone) >= partySize;
  const card = [styles.card, { backgroundColor: tokens.surface, borderColor: tokens.border }];

  return (
    <>
      <View style={card}>
        <Text style={[styles.title, { color: tokens.textPrimary }]}>{t('venue.book.howMany')}</Text>
        <View style={[styles.stepper, { backgroundColor: tokens.accentTint }]}>
          <StepButton icon="minus" disabled={partySize <= 1} onPress={() => onPartySize(Math.max(1, partySize - 1))} />
          <Text style={[styles.stepValue, { color: tokens.textPrimary }]}>
            {partySize} <Text style={[styles.stepUnit, { color: tokens.textSecondary }]}>{t('venue.book.peopleShort')}</Text>
          </Text>
          <StepButton
            icon="plus"
            disabled={partySize >= maxPeople}
            onPress={() => onPartySize(Math.min(maxPeople, partySize + 1))}
          />
        </View>
      </View>

      <View style={card}>
        <Text style={[styles.title, { color: tokens.textPrimary }]}>{t('venue.book.where')}</Text>
        {zones.map((z) => {
          const left = free(z);
          const selected = z.id === zoneId;
          return (
            <TouchableOpacity
              key={z.id}
              disabled={left <= 0}
              onPress={() => {
                haptics.tap();
                onZone(z.id);
              }}
              accessibilityRole="radio"
              accessibilityState={{ checked: selected, disabled: left <= 0 }}
              style={[
                styles.zone,
                { borderColor: selected ? tokens.accentPrimary : tokens.border, borderWidth: selected ? 2 : 1 },
                left <= 0 && styles.disabled,
              ]}
            >
              <View style={styles.flex}>
                <Text style={[styles.zoneName, { color: tokens.textPrimary }]}>{z.name}</Text>
                {z.detail.length > 0 ? <Text style={[styles.zoneDetail, { color: tokens.textSecondary }]}>{z.detail}</Text> : null}
              </View>
              <View style={[styles.pill, { backgroundColor: left <= 0 ? tokens.statusDeclinedSoft : tokens.accentTint }]}>
                <Text style={[styles.pillText, { color: left <= 0 ? tokens.statusDeclined : tokens.accentText }]}>
                  {left <= 0 ? t('venue.book.full') : t('venue.book.free', { count: left })}
                </Text>
              </View>
            </TouchableOpacity>
          );
        })}
        {zone !== null && !fits && free(zone) > 0 ? (
          <Text style={[styles.note, { color: tokens.statusDeclined }]}>{t('venue.book.tooMany', { count: free(zone) })}</Text>
        ) : null}
      </View>

      {times.length > 0 ? (
        <View style={card}>
          <Text style={[styles.title, { color: tokens.textPrimary }]}>{t('venue.book.arrival')}</Text>
          <View style={styles.chips}>
            {times.map((slot) => {
              const on = slot === time;
              return (
                <TouchableOpacity
                  key={slot}
                  onPress={() => {
                    haptics.tap();
                    onTime(slot);
                  }}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: on }}
                  style={[
                    styles.chip,
                    on ? { backgroundColor: tokens.accentFill, borderColor: tokens.accentFill } : { borderColor: tokens.border },
                  ]}
                >
                  <Text style={[styles.chipText, { color: on ? tokens.onAccent : tokens.textPrimary }]}>{slot}</Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>
      ) : null}
    </>
  );
}

function StepButton({ icon, disabled, onPress }: { icon: 'plus' | 'minus'; disabled: boolean; onPress: () => void }) {
  const { tokens } = useTheme();
  return (
    <TouchableOpacity
      disabled={disabled}
      onPress={() => {
        haptics.tap();
        onPress();
      }}
      accessibilityRole="button"
      accessibilityLabel={icon}
      style={[styles.stepButton, { backgroundColor: tokens.surface }, tokens.surfaceElevatedShadow ?? undefined, disabled && styles.disabled]}
    >
      <Feather name={icon} size={20} color={tokens.accentText} />
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: 22,
    borderWidth: 1,
    padding: 16,
    gap: 12,
  },
  title: {
    fontSize: 15,
    fontWeight: '700',
  },
  stepper: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderRadius: 16,
    padding: 6,
  },
  stepButton: {
    width: 46,
    height: 46,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepValue: {
    ...typography.title2,
  },
  stepUnit: {
    fontSize: 14,
    fontWeight: '400',
  },
  zone: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    borderRadius: 16,
  },
  zoneName: {
    fontSize: 15,
    fontWeight: '600',
  },
  zoneDetail: {
    fontSize: 12.5,
  },
  pill: {
    height: 26,
    paddingHorizontal: 10,
    borderRadius: themeRadius.pill,
    justifyContent: 'center',
  },
  pillText: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  disabled: {
    opacity: 0.45,
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  chip: {
    height: 38,
    minWidth: 64,
    paddingHorizontal: 14,
    borderRadius: themeRadius.pill,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipText: {
    fontSize: 14,
    fontWeight: '600',
  },
  flex: {
    flex: 1,
  },
  note: {
    fontSize: 12.5,
    lineHeight: 18,
  },
});
