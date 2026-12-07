import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/Button';
import { Header } from '@/components/Header';
import { Screen } from '@/components/Screen';
import { Toggle } from '@/components/Toggle';
import { isFollowingVenue, joinVenueFromTable, resolveVenueFollowToken, setVenueFollow } from '@/data/venueRepository';
import { useAuth } from '@/hooks/useAuth';
import { useTheme } from '@/hooks/useTheme';
import { useUserProfile } from '@/hooks/useUserProfile';
import { confirmUnsubscribe } from '@/utils/confirm';
import { formatPhoneDisplay } from '@/utils/countryCodes';
import { haptics } from '@/utils/haptics';
import { reportSupabaseError } from '@/utils/reportError';
import { spacing } from '@/utils/theme';

/**
 * Opened from a venue's table QR (https://<site>/i/<agencies.follow_token>,
 * routed by app/i/[token].tsx). The customer ticks an unticked box themselves
 * to join the venue's invitation list; the ticked sentence is stored as proof
 * (venue_consent_log). Already subscribed: shows that, with Unsubscribe.
 */
export default function VenueJoinScreen() {
  const { t } = useTranslation();
  const { tokens } = useTheme();
  const { token } = useLocalSearchParams<{ token: string }>();
  const { user } = useAuth();
  const { displayName } = useUserProfile();
  const queryClient = useQueryClient();
  const [agreed, setAgreed] = useState(false);
  const userId = user?.id ?? null;

  const query = useQuery({
    queryKey: ['venueJoin', token, userId],
    queryFn: async () => {
      const venue = await resolveVenueFollowToken(token as string);
      if (venue === null || userId === null) return null;
      return { ...venue, subscribed: await isFollowingVenue(venue.agencyId, userId) };
    },
    enabled: token !== undefined && userId !== null,
  });
  const venue = query.data ?? null;
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['venueJoin', token, userId] });

  const consentText = t('venue.subscribe.consent', { venue: venue?.companyName ?? '' });
  const join = useMutation({
    mutationFn: () => joinVenueFromTable((venue as NonNullable<typeof venue>).agencyId, consentText),
    onSuccess: () => {
      haptics.success();
      void refresh();
    },
    onError: reportSupabaseError,
  });

  const unsubscribe = () => {
    if (venue === null || userId === null) return;
    confirmUnsubscribe(venue.companyName, () =>
      setVenueFollow(venue.agencyId, false, userId)
        .then(refresh)
        .catch(reportSupabaseError),
    );
  };

  if (query.isLoading) {
    return (
      <Screen>
        <Header title={t('rsvp.openingTitle')} />
      </Screen>
    );
  }
  if (venue === null) {
    return (
      <Screen>
        <Header title={t('rsvp.notFoundTitle')} />
        <Text style={[styles.note, { color: tokens.textSecondary }]}>{t('rsvp.notFoundNote')}</Text>
      </Screen>
    );
  }

  return (
    <Screen
      contentStyle={styles.content}
      footer={
        venue.subscribed ? (
          <View style={styles.footer}>
            <Button label={t('venue.subscribe.done')} onPress={() => router.replace('/')} />
            <Button label={t('venue.subscribe.unsubscribe')} variant="secondary" onPress={unsubscribe} />
          </View>
        ) : (
          <Button
            label={join.isPending ? t('venue.subscribe.joining') : t('venue.subscribe.join')}
            disabled={!agreed || join.isPending}
            onPress={() => join.mutate()}
          />
        )
      }
    >
      <Header title={venue.companyName} subtitle={t('venue.subscribe.subtitle')} />

      <View style={[styles.card, { backgroundColor: tokens.surface, borderColor: tokens.border }]}>
        <Text style={[styles.label, { color: tokens.textSecondary }]}>{t('venue.consent.colName')}</Text>
        <Text style={[styles.value, { color: tokens.textPrimary }]}>{displayName ?? '—'}</Text>
        <Text style={[styles.label, { color: tokens.textSecondary }]}>{t('venue.consent.colPhone')}</Text>
        <Text style={[styles.value, { color: tokens.textPrimary }]}>{user?.phone ? formatPhoneDisplay(user.phone) : '—'}</Text>
      </View>

      {venue.subscribed ? (
        <View style={[styles.card, { backgroundColor: tokens.statusConfirmedSoft, borderColor: tokens.statusConfirmedSoft }]}>
          <Text style={[styles.value, { color: tokens.statusConfirmed }]}>{t('venue.subscribe.subscribedNote', { venue: venue.companyName })}</Text>
        </View>
      ) : (
        <>
          <View style={[styles.card, { backgroundColor: tokens.surface, borderColor: tokens.border }]}>
            <Toggle label={consentText} value={agreed} onChange={setAgreed} />
          </View>
          <Text style={[styles.note, { color: tokens.textSecondary }]}>{t('venue.subscribe.howToStop')}</Text>
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: {
    gap: spacing.lg,
  },
  card: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 16,
    gap: 4,
  },
  label: {
    fontSize: 12,
    fontWeight: '600',
  },
  value: {
    fontSize: 15,
    lineHeight: 21,
    fontWeight: '500',
  },
  footer: {
    gap: spacing.sm,
  },
  note: {
    fontSize: 13,
    lineHeight: 18,
  },
});
