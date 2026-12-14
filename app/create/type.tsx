import { router } from 'expo-router';
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/Button';
import { Header } from '@/components/Header';
import { Screen } from '@/components/Screen';
import { TypeRow } from '@/components/TypeRow';
import { useCancelCreate } from '@/hooks/useCancelCreate';
import { useEventDraft } from '@/hooks/useEventDraft';
import { useSpace } from '@/hooks/useSpace';
import { typesForSpace } from '@/utils/spaces';
import { wizardStep } from '@/utils/spontaneous';

import { spacing } from '@/utils/theme';

export default function PickTypeScreen() {
  const { t } = useTranslation();
  const { draft, updateDraft, resetDraft } = useEventDraft();
  const cancel = useCancelCreate();
  const { space } = useSpace();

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
          onPress={() => router.push('/create/invite')}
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

      <View style={styles.list} accessibilityRole="radiogroup">
        {typesForSpace(space).map((type) => (
          <TypeRow key={type} type={type} selected={draft.type === type} onPress={() => updateDraft({ type })} />
        ))}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  list: {
    gap: spacing.md,
  },
});
