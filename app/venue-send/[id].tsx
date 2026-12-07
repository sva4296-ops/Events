import Feather from '@expo/vector-icons/Feather';
import { File, Paths } from 'expo-file-system';
import { router, useLocalSearchParams } from 'expo-router';
import * as Sharing from 'expo-sharing';
import { useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Share, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import QRCode from 'react-native-qrcode-svg';

import { showDialog } from '@/components/ActionSheet';
import { runWithBusy } from '@/components/BusyOverlay';
import { Button, buttonLabelColor } from '@/components/Button';
import { Header } from '@/components/Header';
import { Screen } from '@/components/Screen';
import { Avatar } from '@/components/spontaneous/parts';
import { sendVenueInvitations } from '@/data/venueRepository';
import { useAgency } from '@/hooks/useAgency';
import { useEvents } from '@/hooks/useEvents';
import { useTheme } from '@/hooks/useTheme';
import { useVenueFollowers } from '@/hooks/useVenue';
import { formatPhoneDisplay } from '@/utils/countryCodes';
import { haptics } from '@/utils/haptics';
import { reportSupabaseError } from '@/utils/reportError';
import { spacing } from '@/utils/theme';
import { themeRadius, whatsappFill } from '@/utils/themeTokens';
import { INVITE_SITE_URL, buildVenueMessage, sendPhoneMessage } from '@/utils/whatsappInvite';

/**
 * Venue owner: send a venue night to customers. Two ways, same rule as the
 * prototype: the public link anywhere (status, story, the venue's group), and
 * direct WhatsApp messages only to customers who agreed (venue_followers).
 */
export default function VenueSendScreen() {
  const { t } = useTranslation();
  const { tokens } = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { getEvent, isOwner } = useEvents();
  const { agency } = useAgency();
  const event = getEvent(id);
  const { followers, loading } = useVenueFollowers(event?.agency_id ?? agency?.id ?? null);
  const [sent, setSent] = useState<Set<string>>(() => new Set());
  const queryClient = useQueryClient();
  // react-native-svg's Svg ref: toDataURL hands back the QR as base64 PNG.
  const qrRef = useRef<{ toDataURL: (callback: (base64: string) => void) => void } | null>(null);

  if (event === undefined || event.type !== 'venue' || !isOwner(event)) {
    return (
      <Screen>
        <Header title={t('common.notAvailable')} showBack />
      </Screen>
    );
  }

  const publicMessage = buildVenueMessage(event, false);
  const directMessage = buildVenueMessage(event, true);
  const reachable = followers.filter((follower) => follower.phone !== null && follower.phone.length > 0);

  // Already on this night's guest list = invited in the app (like a wedding guest added by phone).
  const invited = (userId: string) => sent.has(userId) || event.guests.some((guest) => guest.userId === userId);
  const refreshGuests = () => void queryClient.invalidateQueries({ queryKey: ['events'] });

  const inviteAllInApp = () => {
    runWithBusy(sendVenueInvitations(event.id), t('venue.send.appInviting'))
      .then((count) => {
        refreshGuests();
        showDialog({
          title: t('venue.send.appInviteTitle'),
          message: count > 0 ? t('venue.send.appInviteDone', { count }) : t('venue.send.appInviteNone'),
          buttons: [{ label: t('common.done'), style: 'cancel' }],
        });
      })
      .catch(reportSupabaseError);
  };

  const shareLink = async () => {
    try {
      await Share.share({ message: publicMessage });
    } catch (error) {
      reportSupabaseError(error);
    }
  };

  const shareTableQr = () => {
    qrRef.current?.toDataURL((base64) => {
      try {
        const file = new File(Paths.cache, `${t('venue.tableQr.fileName')}.png`);
        file.create({ overwrite: true });
        file.write(base64, { encoding: 'base64' });
        void Sharing.shareAsync(file.uri, { mimeType: 'image/png', UTI: 'public.png', dialogTitle: t('venue.tableQr.title') }).catch(
          reportSupabaseError,
        );
      } catch (error) {
        reportSupabaseError(error);
      }
    });
  };

  return (
    <Screen coverTheme={event.coverTheme} contentStyle={styles.content}>
      <Header title={t('venue.send.title')} subtitle={t('venue.send.subtitle')} showBack />

      {agency !== null ? (
        <View style={[styles.card, { backgroundColor: tokens.surface, borderColor: tokens.border }]}>
          <Text style={[styles.cardTitle, { color: tokens.textPrimary }]}>{t('venue.tableQr.title')}</Text>
          <Text style={[styles.cardSub, { color: tokens.textSecondary }]}>{t('venue.tableQr.sub')}</Text>
          <View style={styles.qr}>
            <QRCode
              value={`${INVITE_SITE_URL}/i/${agency.followToken}`}
              size={168}
              quietZone={12}
              backgroundColor="#FFFFFF"
              color="#1E1A30"
              getRef={(ref) => {
                qrRef.current = ref;
              }}
            />
          </View>
          <Button
            label={t('venue.tableQr.share')}
            icon={<Feather name="share-2" size={18} color={buttonLabelColor('primary', tokens)} />}
            onPress={shareTableQr}
          />
          <Button
            label={t('venue.subscribers.seeAll')}
            variant="secondary"
            icon={<Feather name="users" size={18} color={buttonLabelColor('secondary', tokens)} />}
            onPress={() => router.push('/venue-subscribers')}
          />
        </View>
      ) : null}

      <View style={[styles.card, { backgroundColor: tokens.surface, borderColor: tokens.border }]}>
        <Text style={[styles.cardTitle, { color: tokens.textPrimary }]}>{t('venue.send.linkTitle')}</Text>
        <Text style={[styles.cardSub, { color: tokens.textSecondary }]}>{t('venue.send.linkSub')}</Text>
        <View style={[styles.bubble, { backgroundColor: tokens.surface2 }]}>
          <Text style={[styles.bubbleText, { color: tokens.textPrimary }]} selectable>
            {publicMessage}
          </Text>
        </View>
        <Button
          label={t('venue.send.share')}
          icon={<Feather name="share-2" size={18} color={buttonLabelColor('primary', tokens)} />}
          onPress={() => void shareLink()}
        />
      </View>

      <View style={[styles.card, { backgroundColor: tokens.surface, borderColor: tokens.border }]}>
        <Text style={[styles.cardTitle, { color: tokens.textPrimary }]}>{t('venue.send.customersTitle')}</Text>
        <Text style={[styles.cardSub, { color: tokens.textSecondary }]}>
          {loading ? t('rsvp.openingTitle') : t('venue.send.customersCount', { count: reachable.length })}
        </Text>
        {!loading && reachable.length === 0 ? (
          <Text style={[styles.cardSub, { color: tokens.textSecondary }]}>{t('venue.send.noCustomers')}</Text>
        ) : null}
        {reachable.length > 0 ? (
          <Button
            label={t('venue.send.appInvite')}
            icon={<Feather name="bell" size={18} color={buttonLabelColor('primary', tokens)} />}
            onPress={inviteAllInApp}
          />
        ) : null}
        {reachable.map((follower, index) => {
          const done = invited(follower.userId);
          return (
            <View key={follower.userId} style={[styles.row, index > 0 && { borderTopWidth: 1, borderTopColor: tokens.border }]}>
              <Avatar name={follower.name ?? '?'} index={index} size={36} />
              <View style={styles.rowText}>
                <Text style={[styles.rowName, { color: tokens.textPrimary }]} numberOfLines={1}>
                  {follower.name ?? (follower.phone !== null ? formatPhoneDisplay(follower.phone) : '—')}
                </Text>
                <Text style={[styles.rowSub, { color: tokens.textSecondary }]}>
                  {follower.source === 'booking'
                    ? t('venue.send.sourceBooking')
                    : follower.source === 'table'
                      ? t('venue.send.sourceTable')
                      : t('venue.send.sourceFollow')}
                </Text>
              </View>
              <TouchableOpacity
                onPress={() => {
                  haptics.press();
                  // In the app too (no-op if already invited), then WhatsApp with the message ready.
                  sendVenueInvitations(event.id, follower.userId).then(refreshGuests).catch(reportSupabaseError);
                  void sendPhoneMessage(follower.phone as string, directMessage, 'whatsapp');
                  setSent((current) => new Set(current).add(follower.userId));
                }}
                accessibilityRole="button"
                accessibilityLabel={t('venue.send.sendTo', { name: follower.name ?? '' })}
                style={[styles.send, { backgroundColor: done ? tokens.surface2 : whatsappFill }]}
              >
                <Feather name={done ? 'check' : 'message-circle'} size={16} color={done ? tokens.textSecondary : '#FFFFFF'} />
                <Text style={[styles.sendText, { color: done ? tokens.textSecondary : '#FFFFFF' }]}>
                  {done ? t('venue.send.sent') : 'WhatsApp'}
                </Text>
              </TouchableOpacity>
            </View>
          );
        })}
      </View>

      <Text style={[styles.rule, { color: tokens.textSecondary }]}>{t('venue.send.rule')}</Text>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: {
    gap: spacing.lg,
  },
  card: {
    borderRadius: 24,
    borderWidth: 1,
    padding: 18,
    gap: 10,
  },
  cardTitle: {
    fontSize: 16,
    fontWeight: '700',
  },
  cardSub: {
    fontSize: 13,
    lineHeight: 18,
  },
  qr: {
    alignSelf: 'center',
    borderRadius: 16,
    overflow: 'hidden',
    marginVertical: 4,
  },
  bubble: {
    borderRadius: 16,
    padding: 14,
  },
  bubbleText: {
    fontSize: 13.5,
    lineHeight: 19,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 10,
  },
  rowText: {
    flex: 1,
    gap: 2,
  },
  rowName: {
    fontSize: 14.5,
    fontWeight: '600',
  },
  rowSub: {
    fontSize: 12,
  },
  send: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 34,
    paddingHorizontal: 12,
    borderRadius: themeRadius.pill,
  },
  sendText: {
    fontSize: 13,
    fontWeight: '700',
  },
  rule: {
    fontSize: 12.5,
    lineHeight: 18,
    textAlign: 'center',
    paddingHorizontal: spacing.md,
  },
});
