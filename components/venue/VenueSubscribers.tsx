import Feather from '@expo/vector-icons/Feather';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';

import { showDialog } from '@/components/ActionSheet';
import { runWithBusy } from '@/components/BusyOverlay';
import { EmptyState } from '@/components/EmptyState';
import { Header } from '@/components/Header';
import { TabHeader } from '@/components/HomeShell';
import { Screen } from '@/components/Screen';
import { Avatar } from '@/components/spontaneous/parts';
import { LinkCard, Stat, StatRow } from '@/components/venue/parts';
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
import { themeRadius, typeface } from '@/utils/themeTokens';
import { newThisWeek } from '@/utils/venueStats';

type Filter = 'all' | 'active' | 'left';
const FILTERS: readonly Filter[] = ['all', 'active', 'left'];

/**
 * Venue owner: everyone subscribed to the venue (venue_followers), newest
 * first, with where they subscribed and when, plus the consent-proof export.
 * The owner can take someone off the list (RLS "venue owner removes follower";
 * the log trigger records it as an unsubscribe by the venue).
 * Tapping one shows the consent they gave and lets the owner take them off.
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
  const [filter, setFilter] = useState<Filter>('all');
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
  const active = new Set(followers.map((follower) => follower.userId));
  const left = [...lastEntry.values()].filter((entry) => entry.action === 'unsubscribe' && !active.has(entry.userId)).reverse();
  const people = [
    ...(filter === 'left' ? [] : followers.map((follower) => ({ id: follower.userId, name: follower.name, phone: follower.phone, at: follower.createdAt, follower }))),
    ...(filter === 'active' ? [] : left.map((entry) => ({ id: entry.userId, name: entry.name, phone: entry.phone, at: entry.createdAt, follower: null }))),
  ]
    .filter(matches)
    .sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
  const dateOf = (iso: string) => new Date(iso).toLocaleDateString(i18n.language);

  const open = (follower: VenueFollower) => {
    const entry = lastConsent.get(follower.userId);
    const text = entry?.consentText ?? null;
    const first = firstEvent.get(follower.userId);
    showDialog({
      title: follower.name ?? '—',
      message: [
        [follower.phone === null ? null : formatPhoneDisplay(follower.phone), first === undefined ? null : t('venue.subscribers.firstAt', { event: first })]
          .filter(Boolean)
          .join('\n'),
        `${t('venue.subscribers.proofTitle')}: ${sourceLabel(follower.source)} · ${dateOf(entry?.createdAt ?? follower.createdAt)}`,
        text === null ? t('venue.subscribers.proofNoText') : `${t('venue.subscribers.proofText')}: „${text}”`,
      ]
        .filter((line) => line.length > 0)
        .join('\n\n'),
      buttons: [
        { label: t('common.close'), style: 'cancel' },
        { label: t('venue.subscribers.removeShort'), style: 'destructive', onPress: () => remove(follower) },
      ],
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

  const leftCount = logQuery.data === undefined ? '—' : `${left.length}`;

  return (
    <Screen bottomSafeArea={!tab} contentStyle={styles.content}>
      <TabHeader
        overline={t('venue.subscribers.overline')}
        title={t('spaces.tabs.clients')}
        back={!tab}
        right={
          <TouchableOpacity
            onPress={exportConsent}
            accessibilityRole="button"
            accessibilityLabel={t('venue.consent.export')}
            style={[styles.export, { backgroundColor: tokens.surface, borderColor: tokens.border }]}
          >
            <Feather name="download" size={19} color={tokens.textPrimary} />
          </TouchableOpacity>
        }
      />

      <StatRow>
        <Stat value={loading ? '—' : `${followers.length}`} label={t('venue.subscribers.active')} color={tokens.statusConfirmed} />
        <Stat value={loading ? '—' : `${newThisWeek(followers)}`} label={t('venue.subscribers.newWeek')} color={tokens.statusPending} />
        <Stat value={leftCount} label={t('venue.subscribers.left')} />
      </StatRow>

      <LinkCard
        icon="qr"
        title={t('venue.subscribers.growTitle')}
        body={t('venue.subscribers.growBody')}
        onPress={() => router.push('/venue-qr')}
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
            {FILTERS.map((item) => {
              const on = filter === item;
              return (
                <TouchableOpacity
                  key={item}
                  onPress={() => setFilter(item)}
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
                    {t(`venue.subscribers.${item}`)}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </>
      ) : null}

      {!loading && people.length === 0 ? (
        <EmptyState
          message={t(
            needle.length > 0 ? 'venue.subscribers.noMatch' : filter === 'left' ? 'venue.subscribers.noLeft' : 'venue.send.noCustomers',
          )}
        />
      ) : null}

      {people.length > 0 ? (
        <View style={[styles.card, { backgroundColor: tokens.surface, borderColor: tokens.border }]}>
          {people.map(({ id, name, at, follower }, index) => (
            <TouchableOpacity
              key={id}
              onPress={follower === null ? undefined : () => open(follower)}
              disabled={follower === null}
              activeOpacity={0.7}
              accessibilityRole={follower === null ? undefined : 'button'}
              style={[styles.row, index > 0 && { borderTopWidth: 1, borderTopColor: tokens.border }]}
            >
              <Avatar name={name ?? '?'} index={index} size={40} />
              <View style={styles.rowText}>
                <Text style={[styles.rowName, { color: tokens.textPrimary }]} numberOfLines={1}>
                  {name ?? '—'}
                </Text>
                <Text style={[styles.rowSub, { color: tokens.textSecondary }]} numberOfLines={1}>
                  {follower === null ? t('venue.subscribers.leftOn', { date: dateOf(at) }) : `${sourceLabel(follower.source)} · ${dateOf(at)}`}
                </Text>
              </View>
              <View style={[styles.pill, { backgroundColor: follower === null ? tokens.surface2 : tokens.statusConfirmedSoft }]}>
                <Text style={[styles.pillText, { color: follower === null ? tokens.textSecondary : tokens.statusConfirmed }]}>
                  {t(follower === null ? 'venue.subscribers.pillLeft' : 'venue.subscribers.pillActive')}
                </Text>
              </View>
            </TouchableOpacity>
          ))}
        </View>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: {
    paddingTop: spacing.sm,
    paddingHorizontal: 20,
    gap: 14,
  },
  export: {
    width: 44,
    height: 44,
    borderRadius: themeRadius.pill,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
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
  pill: {
    borderRadius: themeRadius.pill,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  pillText: {
    fontFamily: typeface.bodySemiBold,
    fontSize: 12,
  },
});
