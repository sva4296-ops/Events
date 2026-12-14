import Feather from '@expo/vector-icons/Feather';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';

import { showDialog } from '@/components/ActionSheet';
import { runWithBusy } from '@/components/BusyOverlay';
import { Button, buttonLabelColor } from '@/components/Button';
import { EmptyState } from '@/components/EmptyState';
import { Header } from '@/components/Header';
import { Screen } from '@/components/Screen';
import { Avatar } from '@/components/spontaneous/parts';
import { fetchVenueConsentLog, setVenueFollow } from '@/data/venueRepository';
import { useAgency } from '@/hooks/useAgency';
import { useTheme } from '@/hooks/useTheme';
import { useVenueFollowers } from '@/hooks/useVenue';
import type { VenueConsentEntry, VenueFollower } from '@/types/venue';
import { confirmRemoveSubscriber } from '@/utils/confirm';
import { formatPhoneDisplay } from '@/utils/countryCodes';
import { shareConsentWorkbook } from '@/utils/guestExport';
import { reportSupabaseError } from '@/utils/reportError';
import { spacing } from '@/utils/theme';
import { themeRadius } from '@/utils/themeTokens';

/**
 * Venue owner: everyone subscribed to the venue (venue_followers), newest
 * first, with where they subscribed and when, plus the consent-proof export.
 * The owner can take someone off the list (RLS "venue owner removes follower";
 * the log trigger records it as an unsubscribe by the venue).
 * Tapping a subscriber shows the consent they gave; "Left" lists who unsubscribed.
 * `tab`: the venue home's Customers tab (no back). Also the /venue-subscribers screen.
 */
export function VenueSubscribers({ tab = false }: { tab?: boolean }) {
  const { t, i18n } = useTranslation();
  const { tokens } = useTheme();
  const { agency, hydrated } = useAgency();
  const { followers, loading } = useVenueFollowers(agency?.id ?? null);
  const queryClient = useQueryClient();
  // The log is oldest first, so the first consent per customer is the night they first subscribed from.
  const logQuery = useQuery({
    queryKey: ['venueConsentLog', agency?.id ?? null],
    queryFn: () => fetchVenueConsentLog(agency?.id as string),
    enabled: agency !== null,
    staleTime: 60_000,
  });
  const [query, setQuery] = useState('');
  const [showLeft, setShowLeft] = useState(false);
  const firstEvent = new Map<string, string>();
  const lastConsent = new Map<string, VenueConsentEntry>();
  const lastEntry = new Map<string, VenueConsentEntry>();
  for (const entry of logQuery.data ?? []) {
    lastEntry.set(entry.userId, entry);
    if (entry.action === 'consent') lastConsent.set(entry.userId, entry);
    if (entry.action === 'consent' && entry.eventName !== null && !firstEvent.has(entry.userId)) {
      firstEvent.set(entry.userId, entry.eventName);
    }
  }

  if (hydrated && agency === null) {
    return (
      <Screen>
        <Header title={t('common.notAvailable')} showBack />
      </Screen>
    );
  }

  const sourceLabel = (source: VenueFollower['source']) =>
    source === 'table' ? t('venue.send.sourceTable') : source === 'booking' ? t('venue.send.sourceBooking') : t('venue.send.sourceFollow');

  const needle = query.trim().toLowerCase();
  // Phones are stored as 40722...; people type 0722...
  const digits = needle.replace(/\D/g, '').replace(/^0+/, '');
  const matches = (person: { name: string | null; phone: string | null }) =>
    needle.length === 0 ||
    (person.name ?? '').toLowerCase().includes(needle) ||
    (digits.length > 0 && (person.phone ?? '').includes(digits));
  const visible = followers.filter(matches);
  const active = new Set(followers.map((follower) => follower.userId));
  const left = [...lastEntry.values()].filter((entry) => entry.action === 'unsubscribe' && !active.has(entry.userId)).reverse();
  const visibleLeft = left.filter(matches);
  const dateOf = (iso: string) => new Date(iso).toLocaleDateString(i18n.language);

  const showProof = (follower: VenueFollower) => {
    const entry = lastConsent.get(follower.userId);
    const text = entry?.consentText ?? null;
    showDialog({
      title: t('venue.subscribers.proofTitle'),
      message: [
        `${follower.name ?? '—'} · ${sourceLabel(follower.source)} · ${dateOf(entry?.createdAt ?? follower.createdAt)}`,
        text === null ? t('venue.subscribers.proofNoText') : `${t('venue.subscribers.proofText')}: „${text}”`,
      ].join('\n\n'),
    });
  };

  const exportConsent = () => {
    if (agency === null) return;
    void runWithBusy(
      fetchVenueConsentLog(agency.id).then((entries) => shareConsentWorkbook(agency.companyName, entries, t)),
      t('export.exporting'),
    ).catch(reportSupabaseError);
  };

  const remove = (follower: VenueFollower) => {
    if (agency === null) return;
    const label = follower.name ?? (follower.phone !== null ? formatPhoneDisplay(follower.phone) : '—');
    confirmRemoveSubscriber(label, () =>
      runWithBusy(setVenueFollow(agency.id, false, follower.userId), t('venue.subscribers.removing'))
        .then(() => queryClient.invalidateQueries({ queryKey: ['venueFollowers', agency.id] }))
        .catch(reportSupabaseError),
    );
  };

  return (
    <Screen bottomSafeArea={!tab} contentStyle={styles.content}>
      <Header
        title={t('venue.subscribers.title')}
        subtitle={loading ? t('rsvp.openingTitle') : t('venue.subscribers.count', { count: followers.length })}
        showBack={!tab}
      />

      <Button
        label={t('spaces.quickQr')}
        icon={<Feather name="grid" size={18} color={buttonLabelColor('primary', tokens)} />}
        onPress={() => router.push('/venue-qr')}
      />
      <Button
        label={t('venue.consent.export')}
        variant="secondary"
        icon={<Feather name="file-text" size={18} color={buttonLabelColor('secondary', tokens)} />}
        onPress={exportConsent}
      />

      {followers.length + left.length > 0 ? (
        <>
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder={t('venue.subscribers.search')}
            placeholderTextColor={tokens.textMuted}
            accessibilityLabel={t('venue.subscribers.search')}
            autoCorrect={false}
            style={[styles.search, { borderColor: tokens.border, color: tokens.textPrimary, backgroundColor: tokens.surface }]}
          />
          <View style={styles.filters}>
            {[false, true].map((isLeft) => {
              const on = showLeft === isLeft;
              return (
                <TouchableOpacity
                  key={String(isLeft)}
                  onPress={() => setShowLeft(isLeft)}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: on }}
                  style={[
                    styles.filter,
                    on
                      ? { backgroundColor: tokens.accentFill, borderColor: tokens.accentFill }
                      : { backgroundColor: tokens.surface, borderColor: tokens.border },
                  ]}
                >
                  <Text style={[styles.filterText, { color: on ? tokens.onAccent : tokens.textPrimary }]}>
                    {isLeft ? `${t('venue.subscribers.left')} ${left.length}` : `${t('venue.subscribers.active')} ${followers.length}`}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </>
      ) : null}

      {showLeft && left.length === 0 ? <EmptyState message={t('venue.subscribers.noLeft')} /> : null}
      {needle.length > 0 && (showLeft ? left.length > 0 && visibleLeft.length === 0 : followers.length > 0 && visible.length === 0) ? (
        <EmptyState message={t('venue.subscribers.noMatch')} />
      ) : null}

      {showLeft && visibleLeft.length > 0 ? (
        <View style={[styles.card, { backgroundColor: tokens.surface, borderColor: tokens.border }]}>
          {visibleLeft.map((entry, index) => (
            <View key={entry.userId} style={[styles.row, index > 0 && { borderTopWidth: 1, borderTopColor: tokens.border }]}>
              <Avatar name={entry.name ?? '?'} index={index} size={36} />
              <View style={styles.rowText}>
                <Text style={[styles.rowName, { color: tokens.textPrimary }]} numberOfLines={1}>
                  {entry.name ?? '—'}
                </Text>
                <Text style={[styles.rowSub, { color: tokens.textSecondary }]}>
                  {t('venue.subscribers.leftOn', { date: dateOf(entry.createdAt) })}
                </Text>
              </View>
            </View>
          ))}
        </View>
      ) : null}

      {!showLeft && !loading && followers.length === 0 ? <EmptyState message={t('venue.send.noCustomers')} /> : null}

      {!showLeft && visible.length > 0 ? (
        <View style={[styles.card, { backgroundColor: tokens.surface, borderColor: tokens.border }]}>
          {visible.map((follower, index) => (
            <View key={follower.userId} style={[styles.row, index > 0 && { borderTopWidth: 1, borderTopColor: tokens.border }]}>
              <Avatar name={follower.name ?? '?'} index={index} size={36} />
              <TouchableOpacity
                style={styles.rowText}
                onPress={() => showProof(follower)}
                accessibilityRole="button"
                accessibilityLabel={t('venue.subscribers.proofA11y', { name: follower.name ?? '' })}
              >
                <Text style={[styles.rowName, { color: tokens.textPrimary }]} numberOfLines={1}>
                  {follower.name ?? '—'}
                </Text>
                {follower.phone !== null ? (
                  <Text style={[styles.rowSub, { color: tokens.textSecondary }]}>{formatPhoneDisplay(follower.phone)}</Text>
                ) : null}
                <Text style={[styles.rowSub, { color: tokens.textSecondary }]}>
                  {sourceLabel(follower.source)} · {dateOf(follower.createdAt)}
                </Text>
                {firstEvent.has(follower.userId) ? (
                  <Text style={[styles.rowSub, { color: tokens.textSecondary }]}>
                    {t('venue.subscribers.firstAt', { event: firstEvent.get(follower.userId) })}
                  </Text>
                ) : null}
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => remove(follower)}
                accessibilityRole="button"
                accessibilityLabel={t('venue.subscribers.removeA11y', { name: follower.name ?? '' })}
                hitSlop={8}
                style={[styles.remove, { backgroundColor: tokens.surface2 }]}
              >
                <Feather name="user-x" size={17} color={tokens.destructive} />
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
  search: {
    height: 46,
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 14,
    fontSize: 15,
  },
  filters: {
    flexDirection: 'row',
    gap: 8,
  },
  filter: {
    height: 38,
    paddingHorizontal: 14,
    borderRadius: themeRadius.pill,
    borderWidth: 1,
    justifyContent: 'center',
  },
  filterText: {
    fontSize: 13.5,
    fontWeight: '600',
  },
  card: {
    borderRadius: 24,
    borderWidth: 1,
    paddingHorizontal: 18,
    paddingVertical: 6,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
  },
  rowText: {
    flex: 1,
    gap: 2,
  },
  rowName: {
    fontSize: 15,
    fontWeight: '600',
  },
  rowSub: {
    fontSize: 12.5,
  },
  remove: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
