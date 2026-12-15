import Feather from "@expo/vector-icons/Feather";
import { LinearGradient } from "expo-linear-gradient";
import { router, useLocalSearchParams } from "expo-router";
import { useTranslation } from "react-i18next";
import { StyleSheet, Text, View } from "react-native";

import { Button, buttonLabelColor } from "@/components/Button";
import { defaultCover, EventCover } from "@/components/EventCover";
import { Header } from "@/components/Header";
import { Screen } from "@/components/Screen";
import { useEventDraft } from "@/hooks/useEventDraft";
import { useEvents } from "@/hooks/useEvents";
import { useTheme } from "@/hooks/useTheme";
import { getCoverTheme } from "@/utils/coverThemes";
import { formatEventDate } from "@/utils/format";
import { spacing } from "@/utils/theme";
import { themeRadius, typeface, typography } from "@/utils/themeTokens";

/** Last step of the create wizard (5 of 5): the event exists; send it out. */
export default function ShareScreen() {
  const { t } = useTranslation();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { getEvent } = useEvents();
  const { resetDraft } = useEventDraft();
  const { tokens } = useTheme();
  const event = getEvent(id);

  if (event === undefined) {
    return (
      <Screen>
        <Header title={t("rsvp.notFoundTitle")} showBack />
      </Screen>
    );
  }

  // The WhatsApp queue only lists pending guests with a phone who haven't
  // been messaged yet. A brand-new event has none, so send the organizer to
  // add guests first instead of into an empty queue.
  const hasGuestsToMessage = event.guests.some(
    (guest) =>
      guest.status === "pending" &&
      guest.whatsappSentAt === null &&
      guest.phone !== null,
  );

  // Drop the whole wizard (type/details stay mounted under this screen), then
  // open the target on top of the event, so "back" from add-guest or
  // send-invites lands on the event and never on an empty create form.
  const leave = (
    path:
      | `/guest/${string}`
      | `/add-guest/${string}`
      | `/send-invites/${string}`
      | `/venue-send/${string}`,
  ) => {
    resetDraft();
    router.dismissTo("/");
    router.push(`/guest/${event.id}`);
    if (path !== `/guest/${event.id}`) router.push(path);
  };

  // Same card as the wizard's invitation step, finished.
  const lightCover = (getCoverTheme(event.coverTheme) ?? defaultCover(event.type, tokens)).light;
  const coverInk = lightCover ? "#2B2740" : "#FFFFFF";
  const when = [formatEventDate(event.date), event.startTime?.trim() ?? ""].filter((part) => part.length > 0).join(" · ");
  const location = event.location.trim();
  const message = event.welcomeMessage.trim();

  return (
    <Screen
      coverTheme={event.coverTheme}
      contentStyle={styles.content}
      footer={
        // One way forward: invite (WhatsApp is offered right on that screen),
        // or a quiet "later" into the event.
        <>
          <Button
            label={event.type === "venue" ? t("createWizard.shareVenue") : t("createWizard.shareInvite")}
            icon={<Feather name="send" size={19} color={buttonLabelColor("primary", tokens)} />}
            onPress={() =>
              leave(
                // A venue sends its public booking link to its customers.
                event.type === "venue"
                  ? `/venue-send/${event.id}`
                  : hasGuestsToMessage
                    ? `/send-invites/${event.id}`
                    : `/add-guest/${event.id}`,
              )
            }
          />
          <Button label={t("createWizard.shareLater")} variant="ghost" onPress={() => leave(`/guest/${event.id}`)} />
        </>
      }
    >
      <View style={styles.copy}>
        <Text style={[styles.title, { color: tokens.textPrimary }]}>{t("createWizard.shareTitle")}</Text>
        <Text style={[styles.subtitle, { color: tokens.textSecondary }]}>{t("createWizard.shareSubtitle")}</Text>
      </View>

      {/* Takes all the height left above the buttons; long texts push it taller and the screen scrolls. */}
      <View style={[styles.card, { backgroundColor: tokens.surface, borderColor: tokens.border }, tokens.surfaceElevatedShadow ?? undefined]}>
        <EventCover type={event.type} coverTheme={event.coverTheme} tall style={styles.cover}>
          <View style={[styles.chip, { borderColor: coverInk }]}>
            <Text style={[styles.chipText, { color: coverInk }]}>{t(`eventTypes.${event.type}.label`)}</Text>
          </View>
          {/* Keeps the text readable over the illustration. */}
          <LinearGradient
            colors={lightCover ? ["rgba(255,255,255,0)", "rgba(255,255,255,0.6)"] : ["rgba(0,0,0,0)", "rgba(0,0,0,0.55)"]}
            style={styles.coverText}
          >
            <Text style={[styles.name, { color: coverInk, fontFamily: tokens.displayFont }]}>{event.name}</Text>
            <Text style={[styles.meta, { color: coverInk }]}>{when}</Text>
            {location.length > 0 ? <Text style={[styles.meta, { color: coverInk }]}>{location}</Text> : null}
          </LinearGradient>
        </EventCover>
        {message.length > 0 ? <Text style={[styles.message, { color: tokens.textPrimary }]}>{message}</Text> : null}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: {
    flexGrow: 1,
    paddingTop: spacing.xl,
    paddingBottom: spacing.sm,
    gap: spacing.xl,
  },
  copy: {
    gap: 6,
    alignItems: "center",
  },
  title: {
    ...typography.title1,
    fontSize: 30,
    lineHeight: 36,
    textAlign: "center",
  },
  subtitle: {
    fontSize: 15,
    lineHeight: 22,
    textAlign: "center",
  },
  card: {
    flexGrow: 1,
    borderRadius: themeRadius.xl,
    borderWidth: 1,
    overflow: "hidden",
  },
  cover: {
    flexGrow: 1,
    minHeight: 260,
    justifyContent: "space-between",
  },
  coverText: {
    padding: spacing.lg,
    paddingTop: 48,
    gap: 4,
  },
  chip: {
    alignSelf: "flex-start",
    margin: spacing.lg,
    borderWidth: 1,
    borderRadius: themeRadius.pill,
    paddingHorizontal: 10,
    paddingVertical: 3,
  },
  chipText: {
    fontFamily: typeface.bodySemiBold,
    fontSize: 12,
  },
  name: {
    fontSize: 36,
    lineHeight: 42,
    marginBottom: 4,
  },
  meta: {
    fontFamily: typeface.bodyMedium,
    fontSize: 15,
    lineHeight: 21,
  },
  message: {
    fontFamily: typeface.body,
    fontSize: 16,
    lineHeight: 23,
    padding: spacing.lg,
  },
});
