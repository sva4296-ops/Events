import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';

import { Button } from '@/components/Button';
import { EventTypeIcon } from '@/components/EventTypeIcon';
import { Header } from '@/components/Header';
import { Screen } from '@/components/Screen';
import { Eyebrow } from '@/components/spontaneous/parts';
import { Toggle } from '@/components/Toggle';
import {
  fetchVenueUpcomingByFollowToken,
  isFollowingVenue,
  joinVenueFromTable,
  resolveVenueFollowToken,
  setVenueFollow,
} from '@/data/venueRepository';
import { useAuth } from '@/hooks/useAuth';
import { useTheme } from '@/hooks/useTheme';
import { useUserProfile } from '@/hooks/useUserProfile';
import { confirmUnsubscribe } from '@/utils/confirm';
import { formatPhoneDisplay } from '@/utils/countryCodes';
import { haptics } from '@/utils/haptics';
import { reportSupabaseError } from '@/utils/reportError';
import { formatSpontaneousWhen } from '@/utils/spontaneous';
import { spacing } from '@/utils/theme';
import { themeRadius } from '@/utils/themeTokens';

/**
 * Opened from a venue's table QR (https://<site>/i/<agencies.follow_token>,
 * routed by app/i/[token].tsx). The customer ticks an unticked box themselves
 * to join the venue's invitation list; the ticked sentence is stored as proof
 * (venue_consent_log). Already subscribed: shows that, with Unsubscribe.
 * Below, the venue's next nights: booking doesn't need subscribing.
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
      const [subscribed, upcoming] = await Promise.all([
        isFollowingVenue(venue.agencyId, userId),
        fetchVenueUpcomingByFollowToken(token as string),
      ]);
      return { ...venue, subscribed, upcoming };
    },
    enabled: token !== undefined && userId !== null,
  });
  const venue = query.data ?? null;
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['venueJoin', token, userId] });

  const consentText = t('venue.subscribe.consent', {
    venue: venue?.companyName ?? '',
  });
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
    confirmUnsubscribe(venue.companyName, () => setVenueFollow(venue.agencyId, false, userId).then(refresh).catch(reportSupabaseError));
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
        <View
          style={[
            styles.card,
            {
              backgroundColor: tokens.statusConfirmedSoft,
              borderColor: tokens.statusConfirmedSoft,
            },
          ]}
        >
          <Text style={[styles.value, { color: tokens.statusConfirmed }]}>
            {t('venue.subscribe.subscribedNote', { venue: venue.companyName })}
          </Text>
        </View>
      ) : (
        <>
          <View style={[styles.card, { backgroundColor: tokens.surface, borderColor: tokens.border }]}>
            <Toggle label={consentText} value={agreed} onChange={setAgreed} />
          </View>
          <Text style={[styles.note, { color: tokens.textSecondary }]}>{t('venue.subscribe.howToStop')}</Text>
        </>
      )}

      {venue.upcoming.length > 0 ? (
        <View style={styles.nights}>
          <Eyebrow>{t('venue.tonight.comingUp', { venue: venue.companyName })}</Eyebrow>
          {venue.upcoming.map((night) => (
            <View key={night.eventId} style={[styles.night, { backgroundColor: tokens.surface, borderColor: tokens.border }]}>
              <View style={[styles.nightIcon, { backgroundColor: tokens.accentTint }]}>
                <EventTypeIcon type="venue" size={20} color={tokens.accentText} />
              </View>
              <View style={styles.flex}>
                <Text style={[styles.value, { color: tokens.textPrimary }]} numberOfLines={1}>
                  {night.name}
                </Text>
                <Text style={[styles.note, { color: tokens.textSecondary }]}>{formatSpontaneousWhen(night.date, night.startTime)}</Text>
              </View>
              <TouchableOpacity
                onPress={() => router.push(night.booked ? `/guest/${night.eventId}` : `/book/${night.eventId}?t=${night.publicToken}`)}
                accessibilityRole="button"
                accessibilityLabel={`${t('venue.tonight.bookShort')} ${night.name}`}
                style={[
                  styles.book,
                  night.booked
                    ? {
                        backgroundColor: tokens.accentFill,
                        borderColor: tokens.accentFill,
                      }
                    : { borderColor: tokens.accentPrimary },
                ]}
              >
                <Text
                  style={[
                    styles.bookText,
                    {
                      color: night.booked ? tokens.onAccent : tokens.accentText,
                    },
                  ]}
                >
                  {night.booked ? t('venue.tonight.bookedShort') : t('venue.tonight.bookShort')}
                </Text>
              </TouchableOpacity>
            </View>
          ))}
        </View>
      ) : null}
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
  nights: {
    gap: spacing.sm,
  },
  night: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderRadius: 20,
    borderWidth: 1,
    padding: 14,
  },
  nightIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  flex: {
    flex: 1,
  },
  book: {
    borderWidth: 1.5,
    borderRadius: themeRadius.pill,
    paddingHorizontal: 14,
    height: 34,
    justifyContent: 'center',
  },
  bookText: {
    fontSize: 13,
    fontWeight: '700',
  },
  note: {
    fontSize: 13,
    lineHeight: 18,
  },
});
