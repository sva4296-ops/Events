import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { KeyboardAvoidingView, Platform, StyleSheet } from 'react-native';

import { showActionSheet } from '@/components/ActionSheet';
import { AgencyFields, validateAgencyFields, type AgencyFieldErrors } from '@/components/AgencyFields';
import { Button } from '@/components/Button';
import { Header } from '@/components/Header';
import { ListGroup, ListRow } from '@/components/ListGroup';
import { Screen } from '@/components/Screen';
import { useAgency } from '@/hooks/useAgency';
import { useSpace } from '@/hooks/useSpace';
import type { AgencyKind } from '@/types/event';
import { reportSupabaseError } from '@/utils/reportError';
import { SPACE_STYLE } from '@/utils/spaces';

/**
 * The account's company (one at most): what it is (venue or planner) and its
 * details. Creating it, from Home's space switcher, the "what do you use it for"
 * question or Profile, switches Home to the business space; an existing company
 * opens pre-filled. `?kind=` preselects the type.
 */
export default function AgencySignupScreen() {
  const { t } = useTranslation();
  const params = useLocalSearchParams<{ kind?: string }>();
  const { agency: current, becomeAgency, updateAgency } = useAgency();
  const { setSpace } = useSpace();
  // Fixed at mount: right after creating, the hook already returns the new one.
  const [agency] = useState(current);
  // No ?kind = the "Agenție" pricing card (plan_features.navigate_to).
  const [kind, setKind] = useState<AgencyKind>(agency?.kind ?? (params.kind === 'venue' ? 'venue' : 'planner'));
  const editing = agency !== null;

  const [companyName, setCompanyName] = useState(agency?.companyName ?? '');
  const [cui, setCui] = useState(agency?.cui ?? '');
  const [registrationNumber, setRegistrationNumber] = useState(agency?.registrationNumber ?? '');
  const [address, setAddress] = useState(agency?.address ?? '');
  const [errors, setErrors] = useState<AgencyFieldErrors>({});
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    const next = validateAgencyFields(companyName, cui, t);
    setErrors(next);
    if (Object.keys(next).length > 0) return;

    setBusy(true);
    try {
      const info = {
        kind,
        companyName: companyName.trim(),
        cui: cui.trim().toUpperCase(),
        registrationNumber: registrationNumber.trim().length > 0 ? registrationNumber.trim() : undefined,
        address: address.trim().length > 0 ? address.trim() : undefined,
      };
      if (agency !== null) {
        await updateAgency(info);
        router.back();
      } else {
        await becomeAgency(info);
        setSpace(kind);
        router.dismissTo('/');
      }
    } catch (err) {
      // Surfaces the real Postgres/Supabase message (e.g. an RLS policy
      // rejection) instead of swallowing it — same convention every other
      // fire-and-forget write in this app uses (see app/add-guest/[id].tsx).
      reportSupabaseError(err);
      setBusy(false);
    }
  };

  return (
    <KeyboardAvoidingView style={styles.fill} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
      <Screen
        footer={
          <Button
            label={
              editing
                ? t('common.saveChanges')
                : busy
                  ? t('agencySignup.creatingButton')
                  : t('agencySignup.createButton')
            }
            disabled={busy}
            onPress={() => void submit()}
          />
        }
      >
        <Header
          title={editing ? t('editProfile.businessSectionLabel') : t(`agencySignup.${kind}Headline`)}
          subtitle={editing ? (kind === 'venue' ? t('agencySignup.editSubtitle') : undefined) : t(`agencySignup.${kind}Subtitle`)}
          showBack
        />

        <ListGroup>
          <ListRow
            icon={SPACE_STYLE[kind].icon}
            label={t('spaces.kind')}
            value={t(`spaces.${kind}Label`)}
            onPress={() =>
              showActionSheet({
                title: t('spaces.kind'),
                actions: (['venue', 'planner'] as const).map((id) => ({
                  label: t(`spaces.${id}Label`),
                  icon: SPACE_STYLE[id].icon,
                  selected: id === kind,
                  onPress: () => setKind(id),
                })),
              })
            }
          />
        </ListGroup>

        <AgencyFields
          companyName={companyName}
          onChangeCompanyName={(value) => {
            setCompanyName(value);
            setErrors((current) => ({ ...current, companyName: undefined }));
          }}
          cui={cui}
          onChangeCui={(value) => {
            setCui(value);
            setErrors((current) => ({ ...current, cui: undefined }));
          }}
          registrationNumber={registrationNumber}
          onChangeRegistrationNumber={setRegistrationNumber}
          address={address}
          onChangeAddress={setAddress}
          errors={errors}
        />
      </Screen>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  fill: {
    flex: 1,
  },
});
