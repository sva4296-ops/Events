import type { VenueEntryType } from '@/types/event';
import i18n from '@/utils/i18n';

/** One line for a venue night's entry: "Bilet · 30 lei", "Intrare liberă", or the organizer's own text. */
export function entryText(entryType: VenueEntryType, priceInfo: string | null): string {
  const detail = priceInfo?.trim() ?? '';
  if (entryType === 'ticket') return detail.length > 0 ? `${i18n.t('venue.entry.ticket')} · ${detail}` : i18n.t('venue.entry.ticket');
  return detail.length > 0 ? detail : i18n.t(`venue.entry.${entryType}`);
}
