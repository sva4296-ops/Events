import { useTranslation } from 'react-i18next';

import { Header } from '@/components/Header';
import { Screen } from '@/components/Screen';
import { TableQrCard } from '@/components/venue/TableQrCard';
import { useAgency } from '@/hooks/useAgency';

/** Venue owner: the table QR on its own, no night needed. */
export default function VenueQrScreen() {
  const { t } = useTranslation();
  const { agency, hydrated } = useAgency();
  return (
    <Screen>
      <Header title={hydrated && agency === null ? t('common.notAvailable') : t('spaces.quickQr')} showBack />
      {agency !== null ? <TableQrCard followToken={agency.followToken} /> : null}
    </Screen>
  );
}
