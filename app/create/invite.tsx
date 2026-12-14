import Feather from "@expo/vector-icons/Feather";
import { router } from "expo-router";
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from "react-native";

import { AiWriteButton } from "@/components/AiWriteButton";
import { Button } from "@/components/Button";
import { CoverArt } from "@/components/CoverArt";
import { DateTimeField } from "@/components/DateTimeField";
import { EndDateField } from "@/components/EndDateField";
import { defaultCover } from "@/components/EventCover";
import { Field } from "@/components/Field";
import { Header } from "@/components/Header";
import { LocationField } from "@/components/LocationField";
import { type PickedLocation } from "@/components/MapPickerModal";
import { Screen } from "@/components/Screen";
import { useCancelCreate } from "@/hooks/useCancelCreate";
import { useEventDraft } from "@/hooks/useEventDraft";
import { useTheme } from "@/hooks/useTheme";
import { coverThemesFor, getCoverTheme, suggestedCoverTheme, type CoverTheme } from "@/utils/coverThemes";
import { parseIsoDate, parseTimeString, toIsoDate, toTimeString } from "@/utils/dateInput";
import { formatEventDate, hasEndDate } from "@/utils/format";
import { haptics } from "@/utils/haptics";
import { wizardStep } from "@/utils/spontaneous";
import { spacing } from "@/utils/theme";
import { themeRadius, typeface } from "@/utils/themeTokens";

/** Soft cap for the invitation quote — keeps it readable on the invitation card. */
const WELCOME_MAX = 280;
/** What the AI writes: one or two short sentences. */
const AI_MESSAGE_MAX = 160;
const ON_COVER = "#FFFFFF";
const ON_COVER_MUTED = "rgba(255,255,255,0.75)";
const ON_LIGHT_COVER = "#2B2740";
const ON_LIGHT_COVER_MUTED = "rgba(43,39,64,0.6)";

/** Local midnight: a same-day event must still count as valid whatever the time. */
function todayAtLocalMidnight(): Date {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return today;
}

/**
 * The create wizard's main screen, Partiful/Luma style: the invitation itself,
 * edited in place (name on the cover, message on the card), the cover themes
 * right under it, then the few details that don't fit on the card.
 * Replaces the old Details → Theme → Preview steps.
 */
export default function ComposeInviteScreen() {
  const { t } = useTranslation();
  const { tokens } = useTheme();
  const { draft, updateDraft } = useEventDraft();
  const cancel = useCancelCreate();
  const pagerRef = useRef<ScrollView>(null);
  /** Cover width once measured, and where the pager opens (the picked theme). */
  const [pager, setPager] = useState<{ width: number; start: { x: number; y: number } } | null>(null);
  const nameRef = useRef<TextInput>(null);
  const [error, setError] = useState<string | null>(null);
  const spontaneous = draft.type === "spontaneous";
  const venue = draft.type === "venue";
  const step = wizardStep(draft.type, "invite");
  const canContinue = draft.name.trim().length > 0 && draft.date.trim().length > 0;

  const classic = defaultCover(draft.type ?? "other", tokens);
  const cover = getCoverTheme(draft.coverTheme) ?? classic;
  const suggested = suggestedCoverTheme(draft.type);
  // Only the themes that suit this type (a corporate event gets no Birthday), suggested first.
  const themes = coverThemesFor(draft.type).sort((a, b) => Number(b.id === suggested) - Number(a.id === suggested));
  const ink = cover.light ? ON_LIGHT_COVER : ON_COVER;
  const inkMuted = cover.light ? ON_LIGHT_COVER_MUTED : ON_COVER_MUTED;

  const chipLabel = t(`eventTypes.${draft.type ?? "other"}.label`);
  const when = [
    draft.date.trim().length > 0 ? formatEventDate(draft.date) : "",
    (spontaneous || venue) && draft.startTime.trim().length > 0 ? draft.startTime : "",
  ]
    .filter((part) => part.length > 0)
    .join(" · ");

  // Classic first, then the type's themes. The scroll position is what picks one, arrows included.
  const covers = [classic, ...themes];
  const themeIndex = Math.max(0, covers.findIndex((theme) => theme.id === draft.coverTheme));

  // Screen readers only: the arrows say which theme they lead to.
  const themeName = (theme: CoverTheme | undefined) =>
    theme === undefined || theme.id === classic.id ? t("coverTheme.classic") : t(`coverTheme.names.${theme.id}`);

  const stepTheme = (by: number) => {
    if (pager !== null) pagerRef.current?.scrollTo({ x: (themeIndex + by) * pager.width, animated: true });
  };

  const onThemeScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (pager === null) return;
    const index = Math.round(event.nativeEvent.contentOffset.x / pager.width);
    const picked = covers[index];
    if (picked === undefined || index === themeIndex) return;
    haptics.tap();
    updateDraft({ coverTheme: index === 0 ? null : picked.id });
  };

  const onPickLocation = (picked: PickedLocation) => {
    if (picked.address !== null) updateDraft({ location: picked.address });
  };

  const handleContinue = () => {
    // Backstop: the picker's minimumDate can't catch every edge case.
    if (parseIsoDate(draft.date) < todayAtLocalMidnight()) {
      setError(t("createWizard.pastDateError"));
      return;
    }
    if (spontaneous && draft.replyBy.trim().length > 0 && draft.replyBy > draft.date) {
      setError(t("spontaneous.wizard.replyByAfterDate"));
      return;
    }
    router.push(venue ? "/create/venue" : { pathname: "/pricing/[id]", params: { id: "draft", context: "create" } });
  };

  return (
    <KeyboardAvoidingView style={styles.fill} behavior={Platform.OS === "ios" ? "padding" : "height"}>
      <Screen
        coverTheme={draft.coverTheme}
        contentStyle={styles.content}
      >
        <Header
          title=""
          showBack
          onClose={cancel}
          flowTitle={t("createWizard.flowTitle")}
          stepLabel={t("createWizard.stepLabel", { ...step, name: t("compose.stepName") })}
          step={step.step}
          totalSteps={step.total}
          // This screen sits outside the cover accent, so these are the app theme's tokens.
          progressColor={tokens.accentFill}
        />

        {/* The invitation: type it right where guests will read it. */}
        <View style={[styles.card, { backgroundColor: tokens.surface, borderColor: tokens.border }, tokens.surfaceElevatedShadow ?? undefined]}>
          <View
            style={styles.cover}
            onLayout={(event) => {
              const { width } = event.nativeEvent.layout;
              if (width > 0 && width !== pager?.width) setPager({ width, start: { x: themeIndex * width, y: 0 } });
            }}
          >
            {/* The cover's theme: swipe the cover, or use the arrows on it. */}
            {pager !== null ? (
              <ScrollView
                key={pager.width}
                ref={pagerRef}
                horizontal
                pagingEnabled
                showsHorizontalScrollIndicator={false}
                contentOffset={pager.start}
                scrollEventThrottle={16}
                onScroll={onThemeScroll}
                keyboardShouldPersistTaps="handled"
                importantForAccessibility="no-hide-descendants"
                accessibilityElementsHidden
                style={StyleSheet.absoluteFill}
              >
                {covers.map((theme) => (
                  <CoverArt key={theme.id} theme={theme} style={{ width: pager.width }} />
                ))}
              </ScrollView>
            ) : null}
            {/* Everything but the title lets the swipe through to the covers behind. */}
            <View pointerEvents="none" style={[styles.chip, { borderColor: inkMuted }]}>
              <Text style={[styles.chipText, { color: ink }]}>{chipLabel}</Text>
            </View>
            <View pointerEvents="box-none" style={styles.coverText}>
              {/* A line and a pencil: typed on the cover, the bare text read as a finished title. */}
              <TouchableOpacity
                activeOpacity={1}
                accessible={false}
                onPress={() => nameRef.current?.focus()}
                style={[styles.nameRow, { borderBottomColor: inkMuted }]}
              >
                <TextInput
                  ref={nameRef}
                  value={draft.name}
                  onChangeText={(name) => updateDraft({ name })}
                  placeholder={t("compose.namePlaceholder")}
                  placeholderTextColor={inkMuted}
                  style={[styles.nameInput, { color: ink, fontFamily: tokens.displayFont }]}
                  multiline
                  maxLength={80}
                  accessibilityLabel={t("editEventForm.nameLabel")}
                />
                <Feather name="edit-2" size={18} color={inkMuted} />
              </TouchableOpacity>
              <View pointerEvents="none" style={styles.whenBox}>
                {when.length > 0 ? (
                  <Text style={[styles.when, { color: inkMuted }]} numberOfLines={1}>
                    {when}
                  </Text>
                ) : null}
                {draft.location.trim().length > 0 ? (
                  <Text style={[styles.when, { color: inkMuted }]} numberOfLines={1}>
                    {draft.location.trim()}
                  </Text>
                ) : null}
              </View>
            </View>
            {themeIndex > 0 ? (
              <ThemeArrow icon="chevron-left" label={`${t("compose.previousTheme")}: ${themeName(covers[themeIndex - 1])}`} light={cover.light} onPress={() => stepTheme(-1)} />
            ) : null}
            {themeIndex < covers.length - 1 ? (
              <ThemeArrow icon="chevron-right" label={`${t("compose.nextTheme")}: ${themeName(covers[themeIndex + 1])}`} light={cover.light} onPress={() => stepTheme(1)} />
            ) : null}
          </View>
          <View style={styles.messageRow}>
            <TextInput
              value={draft.welcomeMessage}
              onChangeText={(welcomeMessage) => updateDraft({ welcomeMessage })}
              placeholder={t("compose.messagePlaceholder")}
              placeholderTextColor={tokens.textMuted}
              style={[styles.messageInput, { color: tokens.textPrimary }]}
              multiline
              maxLength={WELCOME_MAX}
              accessibilityLabel={t("editEventForm.welcomeMessageLabel")}
            />
            <View style={styles.messageFooter}>
              <Text style={[styles.counter, { color: tokens.textMuted }]}>
                {draft.welcomeMessage.length} / {WELCOME_MAX}
              </Text>
              <AiWriteButton
                kind="welcome"
                value={draft.welcomeMessage}
                onChange={(welcomeMessage) => updateDraft({ welcomeMessage })}
                // Short on purpose: it sits under the name on the invitation.
                maxChars={AI_MESSAGE_MAX}
                context={{
                  type: draft.type,
                  name: draft.name,
                  date: draft.date,
                  location: draft.location,
                  time: spontaneous || venue ? draft.startTime : undefined,
                  theme: draft.coverTheme !== null ? t(`coverTheme.names.${draft.coverTheme}`) : undefined,
                }}
              />
            </View>
          </View>
        </View>

        {/* What doesn't fit on the card. */}
        <DateTimeField
          label={t("editEventForm.dateLabel")}
          mode="date"
          value={parseIsoDate(draft.date)}
          displayValue={draft.date.trim().length === 0 ? t("editEventForm.selectDate") : formatEventDate(draft.date)}
          onChange={(selected) => {
            const date = toIsoDate(selected);
            // An end date before the new start falls back to "same day".
            const endDate = draft.endDate !== null && draft.endDate.trim().length > 0 && draft.endDate < date ? "" : draft.endDate;
            updateDraft({ date, endDate });
            setError(null);
          }}
          minimumDate={todayAtLocalMidnight()}
        />
        {hasEndDate(draft.type) ? (
          <EndDateField
            startDate={draft.date}
            value={draft.endDate}
            onChange={(endDate) => {
              updateDraft({ endDate });
              setError(null);
            }}
          />
        ) : null}
        {spontaneous || venue ? (
          <DateTimeField
            label={t("spontaneous.wizard.timeLabel")}
            mode="time"
            value={parseTimeString(draft.startTime.trim().length > 0 ? draft.startTime : "21:00")}
            displayValue={draft.startTime.trim().length > 0 ? draft.startTime : t("spontaneous.wizard.timePlaceholder")}
            onChange={(selected) => updateDraft({ startTime: toTimeString(selected) })}
          />
        ) : null}
        {spontaneous ? (
          <DateTimeField
            label={t("spontaneous.wizard.replyByLabel")}
            mode="date"
            value={parseIsoDate(draft.replyBy.trim().length > 0 ? draft.replyBy : draft.date)}
            displayValue={draft.replyBy.trim().length === 0 ? t("spontaneous.wizard.replyByNone") : formatEventDate(draft.replyBy)}
            onChange={(selected) => {
              updateDraft({ replyBy: toIsoDate(selected) });
              setError(null);
            }}
            minimumDate={todayAtLocalMidnight()}
            hint={t("spontaneous.wizard.replyByHint")}
          />
        ) : null}
        {error !== null ? <Text style={[styles.error, { color: tokens.destructive }]}>{error}</Text> : null}
        <LocationField
          label={t("editEventForm.locationLabel")}
          value={draft.location}
          onChangeText={(location) => updateDraft({ location })}
          placeholder={t("createWizard.locationPlaceholder")}
          onPick={onPickLocation}
        />
        {spontaneous ? (
          <Field
            label={t("spontaneous.wizard.spotLimitLabel")}
            value={draft.spotLimit}
            onChangeText={(spotLimit) => updateDraft({ spotLimit: spotLimit.replace(/[^0-9]/g, "") })}
            placeholder={t("spontaneous.wizard.spotLimitPlaceholder")}
            keyboardType="numeric"
            hint={t("spontaneous.wizard.spotLimitHint")}
          />
        ) : null}
        <Button label={t("createWizard.continue")} disabled={!canContinue} onPress={handleContinue} />
      </Screen>
    </KeyboardAvoidingView>
  );
}

/** See-through arrow on the cover's edge; gone at the first and last theme. */
function ThemeArrow({
  icon,
  label,
  light,
  onPress,
}: {
  icon: "chevron-left" | "chevron-right";
  label: string;
  light: boolean;
  onPress: () => void;
}) {
  return (
    <TouchableOpacity
      onPress={onPress}
      activeOpacity={0.6}
      hitSlop={8}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={[
        styles.arrow,
        icon === "chevron-left" ? styles.arrowLeft : styles.arrowRight,
        { backgroundColor: light ? "rgba(255,255,255,0.4)" : "rgba(255,255,255,0.16)" },
      ]}
    >
      <Feather name={icon} size={20} color={light ? ON_LIGHT_COVER : ON_COVER} />
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  fill: {
    flex: 1,
  },
  content: {
    gap: spacing.lg,
  },
  card: {
    borderRadius: themeRadius.xl,
    borderWidth: 1,
    overflow: "hidden",
  },
  cover: {
    minHeight: 260,
    justifyContent: "space-between",
  },
  coverText: {
    padding: spacing.lg,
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
  nameRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    borderBottomWidth: 1.5,
    paddingBottom: 4,
    marginBottom: 4,
  },
  nameInput: {
    flex: 1,
    fontSize: 32,
    lineHeight: 38,
    padding: 0,
  },
  when: {
    fontFamily: typeface.bodyMedium,
    fontSize: 14,
  },
  messageRow: {
    padding: spacing.lg,
    gap: spacing.sm,
  },
  messageInput: {
    fontFamily: typeface.body,
    fontSize: 16,
    lineHeight: 23,
    minHeight: 48,
    padding: 0,
    textAlignVertical: "top",
  },
  messageFooter: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  counter: {
    fontFamily: typeface.body,
    fontSize: 12,
  },
  whenBox: {
    gap: 4,
  },
  // Fixed from the top, clear of a title that wraps onto more lines.
  arrow: {
    position: "absolute",
    top: 92,
    width: 36,
    height: 36,
    borderRadius: themeRadius.pill,
    alignItems: "center",
    justifyContent: "center",
  },
  arrowLeft: {
    left: 10,
  },
  arrowRight: {
    right: 10,
  },
  error: {
    fontSize: 13,
    paddingHorizontal: spacing.xs,
  },
});
