import Feather from '@expo/vector-icons/Feather';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';

import { Eyebrow, SpCard } from '@/components/spontaneous/parts';
import type { useSpontaneous } from '@/hooks/useSpontaneous';
import { useTheme } from '@/hooks/useTheme';
import type { EventPoll } from '@/types/spontaneous';
import { haptics } from '@/utils/haptics';

/** One group vote: tap an option to vote, tap another to change it. On Acasă and Plan. */
export function PollCard({ poll, owner, hook }: { poll: EventPoll; owner: boolean; hook: ReturnType<typeof useSpontaneous> }) {
  const { t } = useTranslation();
  const { tokens } = useTheme();
  const votes = hook.content?.pollVotes.filter((v) => v.pollId === poll.id) ?? [];
  const myVote = hook.myPollVote(poll.id);

  return (
    <SpCard>
      <Eyebrow>{t('spontaneous.poll.eyebrow')}</Eyebrow>
      <View style={styles.head}>
        <Text style={[styles.question, { color: tokens.textPrimary }]}>{poll.question}</Text>
        {owner ? (
          <TouchableOpacity
            onPress={() => router.push({ pathname: '/poll/[id]', params: { id: poll.eventId, pollId: poll.id } })}
            accessibilityRole="button"
            accessibilityLabel={t('spontaneous.poll.edit')}
            hitSlop={10}
          >
            <Feather name="edit-2" size={17} color={tokens.textSecondary} />
          </TouchableOpacity>
        ) : null}
      </View>
      {poll.options.map((option) => {
        const count = votes.filter((v) => v.optionId === option.id).length;
        const mine = myVote === option.id;
        return (
          <TouchableOpacity
            key={option.id}
            onPress={() => {
              if (mine) return;
              haptics.tap();
              hook.vote(poll.id, option.id);
            }}
            activeOpacity={0.8}
            accessibilityRole="radio"
            accessibilityState={{ checked: mine }}
            accessibilityLabel={`${option.label}, ${count}`}
            style={[styles.option, { borderColor: mine ? tokens.accentPrimary : tokens.border, borderWidth: mine ? 2 : 1 }]}
          >
            <View
              style={[
                styles.fill,
                {
                  backgroundColor: tokens.accentTint,
                  width: `${votes.length > 0 ? Math.round((count / votes.length) * 100) : 0}%`,
                },
              ]}
            />
            <Text style={[styles.label, { color: tokens.textPrimary }]}>{option.label}</Text>
            <Text style={[styles.count, { color: tokens.textPrimary }]}>{count}</Text>
          </TouchableOpacity>
        );
      })}
      <Text style={[styles.hint, { color: tokens.textSecondary }]}>
        {myVote !== null ? t('spontaneous.poll.voted') : t('spontaneous.poll.hint')}
      </Text>
    </SpCard>
  );
}

const styles = StyleSheet.create({
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  question: {
    flex: 1,
    fontSize: 16,
    fontWeight: '700',
  },
  option: {
    minHeight: 46,
    borderRadius: 14,
    overflow: 'hidden',
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
  },
  fill: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
  },
  label: {
    flex: 1,
    fontSize: 15,
  },
  count: {
    fontSize: 15,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  hint: {
    fontSize: 12,
  },
});
