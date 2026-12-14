import { router } from 'expo-router';
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/Button';
import { Header } from '@/components/Header';
import { Screen } from '@/components/Screen';
import { TypeTile } from '@/components/TypeTile';
import { useCancelCreate } from '@/hooks/useCancelCreate';
import { useEventDraft } from '@/hooks/useEventDraft';
import { useSpace } from '@/hooks/useSpace';
import { EVENT_TYPES } from '@/utils/eventTypes';
import { wizardStep } from '@/utils/spontaneous';

import { spacing } from '@/utils/theme';

export default function PickTypeScreen() {
  const { t } = useTranslation();
  const { draft, updateDraft, resetDraft } = useEventDraft();
  const cancel = useCancelCreate();
  // Venue nights start from the venue's own space (Home skips this step there);
  // an outing with friends isn't something you organize for a client.
  const { space } = useSpace();
  const types = EVENT_TYPES.filter((type) => type.id !== 'venue' && (space !== 'planner' || type.id !== 'spontaneous'));

  const next = () => router.push(draft.type === 'spontaneous' ? '/create/template' : '/create/invite');

  // This is the wizard's first screen: it unmounts only when the wizard is
  // left (back arrow, Android back, X, or the end of the flow). Start the next
  // event from an empty draft instead of the previous one's text.
  useEffect(() => resetDraft, [resetDraft]);

  return (
    <Screen
      footer={
        <Button
          label={t('createWizard.continue')}
          disabled={draft.type === null}
          onPress={next}
        />
      }
    >
      <Header
        title={t('createWizard.typeTitle')}
        subtitle={t('createWizard.typeSubtitle')}
        showBack
        onClose={cancel}
        flowTitle={t('createWizard.flowTitle')}
        stepLabel={t('createWizard.stepLabel', { step: 1, total: wizardStep(draft.type, 'type').total, name: t('createWizard.stepType') })}
        step={1}
        totalSteps={wizardStep(draft.type, 'type').total}
      />

      <View style={styles.grid}>
        {types.map((type) => (
          <TypeTile
            key={type.id}
            type={type}
            selected={draft.type === type.id}
            onPress={() => updateDraft({ type: type.id })}
          />
        ))}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    rowGap: spacing.lg,
  },
});
