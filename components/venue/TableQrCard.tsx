import Feather from '@expo/vector-icons/Feather';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { useRef, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';
import QRCode from 'react-native-qrcode-svg';

import { Button, buttonLabelColor } from '@/components/Button';
import { useTheme } from '@/hooks/useTheme';
import { reportSupabaseError } from '@/utils/reportError';
import { INVITE_SITE_URL } from '@/utils/whatsappInvite';

/** The venue's permanent table QR, shareable as a PNG. `children` go under the share button. */
export function TableQrCard({ followToken, children }: { followToken: string; children?: ReactNode }) {
  const { t } = useTranslation();
  const { tokens } = useTheme();
  // react-native-svg's Svg ref: toDataURL hands back the QR as base64 PNG.
  const qrRef = useRef<{ toDataURL: (callback: (base64: string) => void) => void } | null>(null);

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
    <View style={[styles.card, { backgroundColor: tokens.surface, borderColor: tokens.border }]}>
      <Text style={[styles.cardTitle, { color: tokens.textPrimary }]}>{t('venue.tableQr.title')}</Text>
      <Text style={[styles.cardSub, { color: tokens.textSecondary }]}>{t('venue.tableQr.sub')}</Text>
      <View style={styles.qr}>
        <QRCode
          value={`${INVITE_SITE_URL}/i/${followToken}`}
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
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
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
});
