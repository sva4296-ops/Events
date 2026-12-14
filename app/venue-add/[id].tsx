import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text } from 'react-native';

import { Button } from '@/components/Button';
import { Field } from '@/components/Field';
import { Header } from '@/components/Header';
import { PhoneField } from '@/components/PhoneField';
import { Screen } from '@/components/Screen';
import { BookingFields } from '@/components/venue/BookingFields';
import { useAuth } from '@/hooks/useAuth';
import { useEvents } from '@/hooks/useEvents';
import { useTheme } from '@/hooks/useTheme';
import { useVenue } from '@/hooks/useVenue';
import type { VenueZone } from '@/types/venue';
import { DEFAULT_COUNTRY_CODE, toStoredPhone } from '@/utils/countryCodes';
import { haptics } from '@/utils/haptics';
import { spacing } from '@/utils/theme';

/** Same cap as event_guests_party_size_check; the night's own max is for customers. */
const MAX_PEOPLE = 50;
const freeIn = (zone: VenueZone) => zone.capacity - zone.booked;

/** Venue owner adds a booking: by phone, or with `?walkIn=1` someone already at the door. */
export default function VenueAddScreen() {
  const { t } = useTranslation();
  const { tokens } = useTheme();
  const { id, walkIn: walkInParam } = useLocalSearchParams<{ id: string; walkIn?: string }>();
  const walkIn = walkInParam === '1';
  const { user } = useAuth();
  const { getEvent, isOwner } = useEvents();
  const event = getEvent(id);
  const { venue, addBooking, adding } = useVenue(id ?? '');

  const [name, setName] = useState('');
  const [dialCode, setDialCode] = useState(DEFAULT_COUNTRY_CODE.dialCode);
  const [localNumber, setLocalNumber] = useState('');
  const [phoneError, setPhoneError] = useState<string | null>(null);
  const [partySize, setPartySize] = useState(2);
  const [pickedZone, setPickedZone] = useState<string | null>(null);
  const [pickedTime, setPickedTime] = useState<string | null>(null);

  if (event === undefined || event.type !== 'venue' || !isOwner(event)) {
    return (
      <Screen>
        <Header title={t('common.notAvailable')} showBack />
      </Screen>
    );
  }

  const zones = venue?.zones ?? [];
  const zone = zones.find((z) => z.id === pickedZone) ?? zones.find((z) => freeIn(z) > 0) ?? null;
  const times = walkIn ? [] : (venue?.bookingTimes ?? []);
  const time = pickedTime ?? times[0] ?? null;
  const canSave = zone !== null && freeIn(zone) >= partySize && (walkIn || name.trim().length > 0) && !adding;

  const save = async () => {
    if (zone === null) return;
    let phone: string | null = null;
    if (!walkIn) {
      phone = toStoredPhone(dialCode, localNumber);
      if (localNumber.replace(/\D/g, '').length < 6) {
        setPhoneError(t('phoneAuth.errors.invalidPhone'));
        return;
      }
      if (phone === user?.phone) {
        setPhoneError(t('addGuestForm.selfInviteError'));
        return;
      }
    }
    try {
      await addBooking({
        name: name.trim().length > 0 ? name.trim() : t('venue.add.noName'),
        phone,
        partySize,
        zoneId: zone.id,
        time: time ?? '',
        walkIn,
      });
      haptics.success();
      router.back();
    } catch {
      // useVenue already showed the reason.
    }
  };

  return (
    <Screen
      coverTheme={event.coverTheme}
      contentStyle={styles.content}
      footer={
        <Button
          label={adding ? t('venue.add.saving') : t(walkIn ? 'venue.add.walkInSave' : 'venue.add.save')}
          disabled={!canSave}
          onPress={() => void save()}
        />
      }
    >
      <Header
        title={t(walkIn ? 'venue.add.walkInTitle' : 'venue.add.phoneTitle')}
        subtitle={`${event.name} · ${t(walkIn ? 'venue.add.walkInSub' : 'venue.add.phoneSub')}`}
        showBack
      />
      <Field
        label={t(walkIn ? 'venue.add.nameOptional' : 'venue.add.name')}
        value={name}
        onChangeText={setName}
        placeholder={t('venue.add.namePlaceholder')}
        maxLength={80}
      />
      {walkIn ? null : (
        <PhoneField
          label={t('venue.add.phone')}
          dialCode={dialCode}
          onChangeDialCode={setDialCode}
          localNumber={localNumber}
          onChangeLocalNumber={(value) => {
            setPhoneError(null);
            setLocalNumber(value);
          }}
          error={phoneError}
        />
      )}
      {venue !== null && zones.length === 0 ? (
        <Text style={[styles.note, { color: tokens.statusDeclined }]}>{t('venue.add.noZones')}</Text>
      ) : null}
      {zones.length > 0 ? (
        <BookingFields
          zones={zones}
          times={times}
          maxPeople={MAX_PEOPLE}
          free={freeIn}
          partySize={partySize}
          onPartySize={setPartySize}
          zoneId={zone?.id ?? null}
          onZone={setPickedZone}
          time={time}
          onTime={setPickedTime}
        />
      ) : null}
      {walkIn ? null : <Text style={[styles.note, { color: tokens.textSecondary }]}>{t('venue.add.note')}</Text>}
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: {
    gap: spacing.lg,
  },
  note: {
    fontSize: 13,
    lineHeight: 18,
  },
});
