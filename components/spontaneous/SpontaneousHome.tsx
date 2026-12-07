import Feather from "@expo/vector-icons/Feather";
import { Image } from "expo-image";
import { router } from "expo-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import Animated from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Button } from "@/components/Button";
import { EventCountdown, EventHero } from "@/components/guest/EventHero";
import { GuestScreen } from "@/components/guest/GuestScreen";
import { PostMomentBar } from "@/components/guest/PostMomentBar";
import { PhotoViewer } from "@/components/PhotoViewer";
import { openGettingStarted } from "@/components/tour/GettingStartedSheet";
import { useTourTarget } from "@/components/tour/Tour";
import { Skeleton } from "@/components/Skeleton";
import {
  Avatar,
  Bar,
  DeletableRow,
  Eyebrow,
  SpCard,
} from "@/components/spontaneous/parts";
import { useEventContent } from "@/hooks/useEventContent";
import { TOUR_TARGETS } from "@/hooks/useGettingStarted";
import { useSpontaneous } from "@/hooks/useSpontaneous";
import { useTheme } from "@/hooks/useTheme";
import type { AppEvent } from "@/types/event";
import type { Moment } from "@/types/guest";
import { daysUntilEvent, isEventFinished } from "@/utils/format";
import { floatingTabBar, gSpace, tabBarBottomInset } from "@/utils/guestTheme";
import { haptics } from "@/utils/haptics";
import { staggerIn } from "@/utils/motion";
import { timeAgo } from "@/utils/relativeTime";
import { formatSpontaneousWhen } from "@/utils/spontaneous";

const MAX_AVATARS = 6;

/**
 * Acasă for a spontaneous event: cover and countdown like every event, who's
 * coming, the group vote, the host's updates (moments without a photo, same
 * table and composer as every other type), then a nudge to the Plan tab.
 */
export function SpontaneousHome({
  event,
  owner,
}: {
  event: AppEvent;
  owner: boolean;
}) {
  const { t } = useTranslation();
  const { tokens } = useTheme();
  const postMomentRef = useTourTarget(TOUR_TARGETS.moment);
  const [viewerMoment, setViewerMoment] = useState<Moment | null>(null);
  const insets = useSafeAreaInsets();
  const { content, myPollVote, vote } = useSpontaneous(event.id);
  const { content: social, deleteMoment } = useEventContent(event.id);
  const days = daysUntilEvent(event.date);
  const tabBarClearance =
    tabBarBottomInset(insets.bottom) +
    floatingTabBar.gap +
    floatingTabBar.height;

  const attendees = content?.attendees ?? [];
  const going = attendees.filter((a) => a.status === "confirmed");
  const maybe = attendees.filter((a) => a.status === "maybe");
  const goingPeople = going.reduce(
    (sum, a) => sum + 1 + (a.plusOne ? 1 : 0),
    0,
  );
  const poll = content?.poll ?? null;
  const totalVotes = content?.pollVotes.length ?? 0;
  const template = event.template ?? "party";
  // Same rule as the tabs layout: Invitați is the organizers' and closes once the night is over.
  const canOpenGuests = owner && !isEventFinished(event);

  return (
    <View style={styles.wrap}>
      <GuestScreen
        contentStyle={
          owner
            ? { paddingBottom: tabBarClearance + gSpace.xxl + 56 }
            : undefined
        }
        transparent
      >
        <EventHero
          event={event}
          canEdit={owner && (days === null || days >= 0)}
          meta={[
            formatSpontaneousWhen(event.date, event.startTime),
            event.location.trim(),
          ]
            .filter((part) => part.length > 0)
            .join(" · ")}
          extraAction={{
            icon: "help-circle",
            label: t("gettingStarted.title"),
            onPress: openGettingStarted,
          }}
        />
        <EventCountdown
          date={event.date}
          story={event}
          scheduleTimes={event.startTime !== null ? [event.startTime] : []}
        />

        {/* Organizers jump to the full list (Invitați); guests only see the faces. */}
        <TouchableOpacity
          disabled={!canOpenGuests}
          onPress={() => router.push(`/guest/${event.id}/invitati`)}
          activeOpacity={0.8}
          accessibilityRole={canOpenGuests ? "button" : undefined}
          accessibilityLabel={
            canOpenGuests ? t("spontaneous.home.openGuests") : undefined
          }
        >
          {content !== null && going.length + maybe.length === 0 ? (
            // Nobody yet: a slim outlined row instead of a card full of zeros.
            <View style={[styles.nobody, { borderColor: tokens.border }]}>
              <Eyebrow right={t("spontaneous.home.nobodyYet")}>
                {t("spontaneous.home.whoComes")}
              </Eyebrow>
            </View>
          ) : (
            <SpCard>
              <Eyebrow
                right={t("spontaneous.home.counts", {
                  yes: goingPeople,
                  maybe: maybe.length,
                })}
              >
                {t("spontaneous.home.whoComes")}
              </Eyebrow>
              {content === null ? (
                <Skeleton height={34} width="70%" radius={17} />
              ) : (
                <View style={styles.avatars}>
                  {[...going, ...maybe]
                    .slice(0, MAX_AVATARS)
                    .map((attendee, index) => (
                      <View
                        key={attendee.guestId}
                        style={index > 0 ? styles.overlap : undefined}
                      >
                        <Avatar name={attendee.name} index={index} />
                      </View>
                    ))}
                  {going.length + maybe.length > MAX_AVATARS ? (
                    <View
                      style={[
                        styles.more,
                        styles.overlap,
                        {
                          backgroundColor: tokens.accentTint,
                          borderColor: tokens.surface,
                        },
                      ]}
                    >
                      <Text
                        style={[styles.moreText, { color: tokens.accentText }]}
                      >
                        +{going.length + maybe.length - MAX_AVATARS}
                      </Text>
                    </View>
                  ) : null}
                </View>
              )}
            </SpCard>
          )}
        </TouchableOpacity>

        {poll !== null ? (
          <SpCard>
            <Eyebrow>{t("spontaneous.poll.eyebrow")}</Eyebrow>
            <View style={styles.pollHead}>
              <Text
                style={[styles.pollQuestion, { color: tokens.textPrimary }]}
              >
                {poll.question}
              </Text>
              {owner ? (
                <TouchableOpacity
                  onPress={() => router.push(`/poll/${event.id}`)}
                  accessibilityRole="button"
                  accessibilityLabel={t("spontaneous.poll.edit")}
                  hitSlop={10}
                >
                  <Feather
                    name="edit-2"
                    size={17}
                    color={tokens.textSecondary}
                  />
                </TouchableOpacity>
              ) : null}
            </View>
            {poll.options.map((option) => {
              const count =
                content?.pollVotes.filter((v) => v.optionId === option.id)
                  .length ?? 0;
              const mine = myPollVote === option.id;
              return (
                <TouchableOpacity
                  key={option.id}
                  onPress={() => {
                    if (mine) return;
                    haptics.tap();
                    vote(option.id);
                  }}
                  activeOpacity={0.8}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: mine }}
                  accessibilityLabel={`${option.label}, ${count}`}
                  style={[
                    styles.option,
                    {
                      borderColor: mine ? tokens.accentPrimary : tokens.border,
                      borderWidth: mine ? 2 : 1,
                    },
                  ]}
                >
                  <View
                    style={[
                      styles.optionFill,
                      {
                        backgroundColor: tokens.accentTint,
                        width: `${totalVotes > 0 ? Math.round((count / totalVotes) * 100) : 0}%`,
                      },
                    ]}
                  />
                  <Text
                    style={[styles.optionLabel, { color: tokens.textPrimary }]}
                  >
                    {option.label}
                  </Text>
                  <Text
                    style={[styles.optionCount, { color: tokens.textPrimary }]}
                  >
                    {count}
                  </Text>
                </TouchableOpacity>
              );
            })}
            <Text style={[styles.hint, { color: tokens.textSecondary }]}>
              {myPollVote !== null
                ? t("spontaneous.poll.voted")
                : t("spontaneous.poll.hint")}
            </Text>
          </SpCard>
        ) : owner ? (
          <SpCard>
            <Eyebrow>{t("spontaneous.poll.eyebrow")}</Eyebrow>
            <Text style={[styles.muted, { color: tokens.textSecondary }]}>
              {t("spontaneous.poll.emptyOwner")}
            </Text>
            <Button
              label={t("spontaneous.poll.create")}
              variant="tonal"
              onPress={() => router.push(`/poll/${event.id}`)}
            />
          </SpCard>
        ) : null}

        <Eyebrow>{t("spontaneous.home.fromHost")}</Eyebrow>
        {social === null ? (
          <Skeleton height={56} radius={18} />
        ) : social.moments.length === 0 ? (
          <Text style={[styles.muted, { color: tokens.textSecondary }]}>
            {owner
              ? t("spontaneous.home.noUpdatesOwner")
              : t("spontaneous.home.noUpdates")}
          </Text>
        ) : (
          social.moments.map((moment, index) => (
            <Animated.View key={moment.id} entering={staggerIn(index)}>
              <DeletableRow
                enabled={owner}
                title={moment.title}
                confirm={{
                  title: t("acasa.deleteMomentTitle"),
                  message: t("acasa.deleteMomentBody", { title: moment.title }),
                }}
                onDelete={() => deleteMoment(moment.id)}
              >
                <View
                  style={[
                    styles.update,
                    {
                      backgroundColor: tokens.surface,
                      borderColor: tokens.border,
                    },
                  ]}
                >
                  <View style={styles.updateRow}>
                    <View
                      style={[
                        styles.updateDot,
                        { backgroundColor: tokens.accentTint },
                      ]}
                    >
                      <Feather
                        name="bell"
                        size={15}
                        color={tokens.accentText}
                      />
                    </View>
                    <View style={styles.updateText}>
                      <Text
                        style={[
                          styles.updateTitle,
                          { color: tokens.textPrimary },
                        ]}
                      >
                        {moment.title}
                      </Text>
                      <Text
                        style={[
                          styles.updateTime,
                          { color: tokens.textSecondary },
                        ]}
                      >
                        {timeAgo(moment.created_at)}
                      </Text>
                    </View>
                  </View>
                  {moment.photo_url.length > 0 ? (
                    <TouchableOpacity
                      activeOpacity={0.85}
                      onPress={() => setViewerMoment(moment)}
                      accessibilityRole="imagebutton"
                      accessibilityLabel={moment.title}
                    >
                      <Image
                        source={{ uri: moment.photo_url }}
                        cachePolicy="disk"
                        contentFit="cover"
                        recyclingKey={moment.id}
                        style={[
                          styles.updatePhoto,
                          { backgroundColor: tokens.surface2 },
                        ]}
                      />
                    </TouchableOpacity>
                  ) : null}
                </View>
              </DeletableRow>
            </Animated.View>
          ))
        )}

        <SpCard
          style={{
            backgroundColor: tokens.accentTint,
            borderColor: tokens.accentTint,
          }}
        >
          <Text style={[styles.ctaText, { color: tokens.textPrimary }]}>
            {t(`spontaneous.templates.${template}.planCta`)}
          </Text>
          <Button
            label={t("spontaneous.home.seePlan")}
            onPress={() => router.push(`/guest/${event.id}/detalii`)}
          />
        </SpCard>

        {content !== null && content.bill !== null ? (
          <SpCard>
            <Eyebrow>{t("spontaneous.bill.eyebrow")}</Eyebrow>
            <Bar
              ratio={
                (attendees.filter((a) => a.billConfirmedAt !== null).length +
                  1) /
                content.bill.peopleCount
              }
            />
            <Button
              label={t("spontaneous.home.seeBill")}
              variant="tonal"
              onPress={() => router.push(`/guest/${event.id}/fond`)}
            />
          </SpCard>
        ) : null}
      </GuestScreen>

      <PhotoViewer
        uri={viewerMoment?.photo_url ?? ""}
        visible={viewerMoment !== null}
        onClose={() => setViewerMoment(null)}
        caption={viewerMoment?.title}
      />

      {owner ? (
        <PostMomentBar
          targetRef={postMomentRef}
          label={t("spontaneous.home.postUpdate")}
          onPress={() => router.push(`/post-moment/${event.id}`)}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    flex: 1,
  },
  muted: {
    fontSize: 14,
    lineHeight: 20,
  },
  nobody: {
    borderWidth: 1,
    borderRadius: 18,
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  avatars: {
    flexDirection: "row",
    alignItems: "center",
  },
  overlap: {
    marginLeft: -8,
  },
  more: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
  },
  moreText: {
    fontSize: 12,
    fontWeight: "700",
  },
  pollHead: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  pollQuestion: {
    flex: 1,
    fontSize: 16,
    fontWeight: "700",
  },
  option: {
    minHeight: 46,
    borderRadius: 14,
    overflow: "hidden",
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 14,
  },
  optionFill: {
    position: "absolute",
    left: 0,
    top: 0,
    bottom: 0,
  },
  optionLabel: {
    flex: 1,
    fontSize: 15,
  },
  optionCount: {
    fontSize: 15,
    fontWeight: "700",
    fontVariant: ["tabular-nums"],
  },
  hint: {
    fontSize: 12,
  },
  update: {
    gap: 12,
    padding: 14,
    borderRadius: 18,
    borderWidth: 1,
  },
  updateRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  updatePhoto: {
    width: "100%",
    height: 196,
    borderRadius: 14,
  },
  updateDot: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: "center",
    justifyContent: "center",
  },
  updateText: {
    flex: 1,
    gap: 2,
  },
  updateTitle: {
    fontSize: 14.5,
  },
  updateTime: {
    fontSize: 12,
  },
  ctaText: {
    fontSize: 15,
    fontWeight: "600",
    textAlign: "center",
    lineHeight: 21,
  },
});
