import Feather from "@expo/vector-icons/Feather";
import { router } from "expo-router";
import { useTranslation } from "react-i18next";
import { StyleSheet, Text, View } from "react-native";

import { EmptyState } from "@/components/EmptyState";
import {
  DetaliiHubCard,
  DetaliiHubCardSkeleton,
} from "@/components/guest/DetaliiHubCard";
import { GuestScreen } from "@/components/guest/GuestScreen";
import { SpontaneousPlan } from "@/components/spontaneous/SpontaneousPlan";
import { VenueTicketTab } from "@/components/venue/VenueTabs";
import { useEventContent } from "@/hooks/useEventContent";
import { useEvents } from "@/hooks/useEvents";
import { useEventTasks } from "@/hooks/useEventTasks";
import { useGuestEvent } from "@/hooks/useGuestEvent";
import { usePlanGate } from "@/hooks/usePlanGate";
import { useTheme } from "@/hooks/useTheme";
import { gSpace } from "@/utils/guestTheme";
import { typography } from "@/utils/themeTokens";

type FeatherName = keyof typeof Feather.glyphMap;

interface DetaliiHubCardEntry {
  key: string;
  icon: FeatherName;
  title: string;
  status: string;
  /** Drives the card's at-a-glance StatusDot — same true/false condition
   * that picks between the "unset" and "set" status text below. */
  complete: boolean;
  /** Plan-gated sub-feature — see hooks/usePlanGate.tsx. */
  locked?: boolean;
  route: string;
}

/**
 * All six sub-features load together (one combined content fetch — see
 * useEventContent), so there's no per-card loading state to track; six
 * skeleton cards mirror the real hub layout so nothing shifts on load.
 */
function DetaliiSkeleton() {
  return (
    <GuestScreen transparent>
      <View style={styles.grid}>
        {Array.from({ length: 6 }, (_, index) => (
          <DetaliiHubCardSkeleton key={index} />
        ))}
      </View>
    </GuestScreen>
  );
}

/** The restaurant role only manages these sections. */
const RESTAURANT_CARDS = ["location", "menu", "seating"];

export default function DetaliiScreen() {
  const { event } = useGuestEvent();
  const { isOwner } = useEvents();
  if (event?.type === 'spontaneous') return <SpontaneousPlan event={event} owner={isOwner(event)} />;
  // Old links to a night's Book tab: the Ticket tab now holds the booking.
  if (event?.type === 'venue') return <VenueTicketTab event={event} owner={isOwner(event)} />;
  return <DetaliiHub />;
}

function DetaliiHub() {
  const { t } = useTranslation();
  const { id, event } = useGuestEvent();
  const { content } = useEventContent(id);
  const { isVenueManager, isRestaurant } = useEvents();
  // Owner + co-organizers only (false for guests and the restaurant).
  const { tasks, organizer } = useEventTasks(id);
  // Organizers and the restaurant both get the editing view of the hub.
  const owner = event !== undefined && isVenueManager(event);
  const restaurant = isRestaurant(event);
  const { capabilities } = usePlanGate(id);
  const { tokens } = useTheme();

  if (content === null) return <DetaliiSkeleton />;

  const hasVenue =
    content.venue.name.trim().length > 0 ||
    content.venue.address.trim().length > 0;
  // The free-text location typed when the event was created, shown until a venue is set.
  const eventLocation = event?.location.trim() ?? "";
  // Seats aren't people: count who's actually at a table, starting from the
  // confirmed; anyone seated who hasn't confirmed is called out separately.
  const seatedGuests = (event?.guests ?? []).filter((guest) => guest.tableId !== null);
  const seatedCount = seatedGuests.filter((guest) => guest.status === "confirmed").length;
  const unconfirmedSeated = seatedGuests.length - seatedCount;
  // A guest's event.guests is RLS-scoped to their own row, so [0] is theirs.
  const myMenuOptionId = owner
    ? null
    : (event?.guests[0]?.menuOptionId ?? null);
  const myMenuOptionName =
    content.menuOptions.find((option) => option.id === myMenuOptionId)?.name ??
    null;

  const cards: DetaliiHubCardEntry[] = [
    {
      key: "schedule",
      icon: "clock",
      title: t("detalii.hub.scheduleTitle"),
      status:
        content.schedule.length === 0
          ? t("detalii.hub.scheduleUnset")
          : t("detalii.hub.scheduleCount", { count: content.schedule.length }),
      complete: content.schedule.length > 0,
      route: `/detalii-schedule/${id}`,
    },
    {
      key: "location",
      icon: "map-pin",
      title: t("detalii.hub.locationTitle"),
      status: hasVenue
        ? content.venue.address.trim().length > 0
          ? content.venue.address
          : content.venue.name
        : eventLocation.length > 0
          ? eventLocation
          : t("detalii.hub.locationUnset"),
      complete: hasVenue || eventLocation.length > 0,
      route: `/detalii-location/${id}`,
    },
    {
      key: "menu",
      icon: "coffee",
      title: t("detalii.hub.menuTitle"),
      status:
        content.menuOptions.length === 0
          ? t("detalii.hub.menuUnset")
          : owner
            ? t("detalii.hub.menuOptionsCount", {
                count: content.menuOptions.length,
              })
            : myMenuOptionName !== null
              ? t("detalii.hub.menuGuestChosen", { name: myMenuOptionName })
              : t("detalii.hub.menuGuest"),
      complete: content.menuOptions.length > 0,
      route: `/detalii-menu/${id}`,
    },
    {
      key: "seating",
      icon: "grid",
      title: t("detalii.hub.seatingTitle"),
      status:
        content.seatingTables.length === 0
          ? t("detalii.hub.seatingUnset")
          : owner
            ? [
                t("detalii.hub.seatingCount", { count: seatedCount }),
                ...(unconfirmedSeated > 0
                  ? [t("detalii.hub.seatingUnconfirmed", { count: unconfirmedSeated })]
                  : []),
              ].join(" · ")
            : t("detalii.hub.seatingGuest"),
      complete: content.seatingTables.length > 0,
      route: `/detalii-seating/${id}`,
    },
    {
      key: "accommodation",
      icon: "home",
      title: t("detalii.hub.accommodationTitle"),
      status: capabilities.lodgingTransportEnabled
        ? content.accommodations.length === 0
          ? t("detalii.hub.accommodationUnset")
          : t("detalii.hub.accommodationCount", {
              count: content.accommodations.length,
            })
        : t("planGate.hubLockedStatus"),
      complete: content.accommodations.length > 0,
      locked: !capabilities.lodgingTransportEnabled,
      route: capabilities.lodgingTransportEnabled
        ? `/detalii-accommodation/${id}`
        : `/pricing/${id}`,
    },
    {
      key: "vendors",
      icon: "briefcase",
      title: t("detalii.hub.vendorsTitle"),
      status: capabilities.vendorTaggingEnabled
        ? content.vendors.length === 0
          ? t("detalii.hub.vendorsUnset")
          : t("detalii.hub.vendorsCount", { count: content.vendors.length })
        : t("planGate.hubLockedStatus"),
      complete: content.vendors.length > 0,
      locked: !capabilities.vendorTaggingEnabled,
      route: capabilities.vendorTaggingEnabled
        ? `/detalii-vendors/${id}`
        : `/pricing/${id}`,
    },
  ];

  if (organizer) {
    const doneTasks = tasks.filter((task) => task.done).length;
    cards.push({
      key: "checklist",
      icon: "check-square",
      title: t("checklist.title"),
      status:
        tasks.length === 0
          ? t("checklist.hubStatusEmpty")
          : t("checklist.hubStatus", { done: doneTasks, total: tasks.length }),
      complete: tasks.length > 0,
      route: `/checklist/${id}`,
    });
  }

  // A guest only sees sections that actually have something in them: no
  // plan-locked cards (an upsell only the organizer can act on) and no empty
  // "not set yet" cards (a to-do list for the organizer, not guest info).
  const visibleCards = restaurant
    ? cards.filter((card) => RESTAURANT_CARDS.includes(card.key))
    : owner
      ? cards
      : cards.filter((card) => !card.locked && card.complete);

  if (visibleCards.length === 0) {
    return (
      <GuestScreen transparent contentStyle={{ gap: gSpace.md }}>
        <EmptyState icon="info" message={t("detalii.hub.guestEmpty")} />
      </GuestScreen>
    );
  }

  return (
    <GuestScreen transparent>
      <Text style={[styles.title, { color: tokens.textPrimary }]}>
        {t("detalii.hub.hubTitle")}
      </Text>
      <View style={styles.grid}>
        {visibleCards.map((card) => (
          <DetaliiHubCard
            key={card.key}
            icon={card.icon}
            title={card.title}
            status={card.status}
            complete={card.complete}
            locked={card.locked}
            showStatusDot={owner}
            onPress={() => router.push(card.route)}
            tourKey={owner ? `plan-${card.key}` : undefined}
          />
        ))}
      </View>
    </GuestScreen>
  );
}

const styles = StyleSheet.create({
  title: {
    ...typography.title2,
    fontSize: 24,
    lineHeight: 29,
  },
  grid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
  },
});
