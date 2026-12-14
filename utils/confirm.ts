import { showDialog } from '@/components/ActionSheet';
import { runWithBusy } from '@/components/BusyOverlay';
import i18n from '@/utils/i18n';

/**
 * Standard destructive confirmation used before structural deletes (the app's own popup).
 * When `onConfirm` returns a promise, a "Se șterge…" overlay covers the screen until it settles.
 */
export function confirmDelete(title: string, message: string, onConfirm: () => void | Promise<unknown>): void {
  showDialog({
    title,
    message,
    buttons: [
      { label: i18n.t('common.cancel'), style: 'cancel' },
      {
        label: i18n.t('common.delete'),
        style: 'destructive',
        onPress: () => {
          const result = onConfirm();
          if (result instanceof Promise) void runWithBusy(result, i18n.t('common.deleting')).catch(() => undefined);
        },
      },
    ],
  });
}

/** Before an organizer closes an open-ended event by hand: it becomes an archive (Acasă + Album). */
export function confirmCloseEvent(name: string, onConfirm: () => void): void {
  showDialog({
    title: i18n.t('endDate.closeTitle'),
    message: i18n.t('endDate.closeBody', { name }),
    buttons: [
      { label: i18n.t('common.cancel'), style: 'cancel' },
      { label: i18n.t('endDate.closeButton'), style: 'destructive', onPress: onConfirm },
    ],
  });
}

/** Before a customer leaves a venue's invitation list (the in-app "STOP"). */
export function confirmUnsubscribe(venue: string, onConfirm: () => void | Promise<unknown>): void {
  showDialog({
    title: i18n.t('venue.subscribe.confirmTitle'),
    message: i18n.t('venue.subscribe.confirmBody', { venue }),
    buttons: [
      { label: i18n.t('common.cancel'), style: 'cancel' },
      { label: i18n.t('venue.subscribe.unsubscribe'), style: 'destructive', onPress: () => void onConfirm() },
    ],
  });
}

/** Venue owner takes a customer off the list (e.g. they asked by message). Logged as an unsubscribe by the venue. */
export function confirmRemoveSubscriber(name: string, onConfirm: () => void | Promise<unknown>): void {
  showDialog({
    title: i18n.t('venue.subscribers.removeTitle'),
    message: i18n.t('venue.subscribers.removeBody', { name }),
    buttons: [
      { label: i18n.t('common.cancel'), style: 'cancel' },
      { label: i18n.t('venue.subscribers.remove'), style: 'destructive', onPress: () => void onConfirm() },
    ],
  });
}

/** Venue owner cancels a customer's booking. `hasAccount`: they get a push; otherwise the venue has to tell them. */
export function confirmCancelBooking(name: string, hasAccount: boolean, onConfirm: () => Promise<unknown>): void {
  showDialog({
    title: i18n.t('venue.cancelBooking.title'),
    message: i18n.t(hasAccount ? 'venue.cancelBooking.bodyPush' : 'venue.cancelBooking.bodyCall', { name }),
    buttons: [
      { label: i18n.t('venue.cancelBooking.keep'), style: 'cancel' },
      {
        label: i18n.t('venue.cancelBooking.confirm'),
        style: 'destructive',
        onPress: () => void runWithBusy(onConfirm(), i18n.t('venue.cancelBooking.busy')).catch(() => undefined),
      },
    ],
  });
}
