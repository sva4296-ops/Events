import Feather from '@expo/vector-icons/Feather';
import { router } from 'expo-router';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import Constants from 'expo-constants';
import { ActivityIndicator, Linking, StyleSheet, Text, TouchableOpacity, View } from 'react-native';

import { showActionSheet, showDialog } from '@/components/ActionSheet';
import { BackButton } from '@/components/BackButton';
import { ListGroup, ListRow } from '@/components/ListGroup';
import { Screen } from '@/components/Screen';
import { useAuth } from '@/hooks/useAuth';
import { GeneratedAvatar } from '@/components/GeneratedAvatar';
import { useSpace } from '@/hooks/useSpace';
import { useTheme } from '@/hooks/useTheme';
import { THEME_IDS, THEMES } from '@/utils/themeTokens';
import { useUserProfile } from '@/hooks/useUserProfile';
import { formatPhoneDisplay } from '@/utils/countryCodes';
import { processAvatarPhoto } from '@/utils/imageProcessing';
import { syncPushLocale } from '@/utils/pushNotifications';
import { reportSupabaseError } from '@/utils/reportError';
import { spacing } from '@/utils/theme';
import { typography } from '@/utils/themeTokens';
import { INVITE_SITE_URL } from '@/utils/whatsappInvite';
import { setLanguage, SUPPORTED_LANGUAGES, type SupportedLanguage } from '@/utils/i18n';

const LANGUAGE_LABEL_KEY: Record<SupportedLanguage, string> = {
  en: 'profile.languageEnglish',
  ro: 'profile.languageRomanian',
};

/** Account, language, theme, help, sign out. The /profile screen, and Home's More tab (`tab`, no back; `venueGroup` = the venue's own rows). */
export function Profile({ tab = false, venueGroup }: { tab?: boolean; venueGroup?: ReactNode }) {
  const { t, i18n } = useTranslation();
  const { user, signOut, deleteAccount } = useAuth();
  const { displayName, avatarUrl, avatarCacheKey, uploadAvatar } = useUserProfile();
  const { space, agency } = useSpace();
  const { tokens, themeId, setThemeId } = useTheme();
  const activeLanguage = i18n.language;
  const contact = user?.email ?? user?.phone ?? null;
  const phoneDisplay = user?.phone != null ? formatPhoneDisplay(user.phone) : null;

  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [deletingAccount, setDeletingAccount] = useState(false);
  const runDeleteAccount = async () => {
    setDeletingAccount(true);
    const error = await deleteAccount();
    if (error !== null) {
      setDeletingAccount(false);
      showDialog({ title: t('profile.deleteAccountFailed'), message: error });
    }
    // On success AuthGate sees the session drop and routes to /auth.
  };

  const confirmDeleteAccount = () => {
    showDialog({
      title: t('profile.deleteAccountTitle'),
      message: t('profile.deleteAccountMessage'),
      buttons: [
        { label: t('common.cancel'), style: 'cancel' },
        { label: t('profile.deleteAccountConfirm'), style: 'destructive', onPress: () => void runDeleteAccount() },
      ],
    });
  };

  const pickAndUploadAvatar = async (source: 'camera' | 'library') => {
    const permission =
      source === 'camera'
        ? await ImagePicker.requestCameraPermissionsAsync()
        : await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) return;

    const pickerOptions: ImagePicker.ImagePickerOptions = {
      mediaTypes: ['images'],
      quality: 0.8,
      allowsEditing: true,
      aspect: [1, 1],
    };
    const result =
      source === 'camera'
        ? await ImagePicker.launchCameraAsync(pickerOptions)
        : await ImagePicker.launchImageLibraryAsync(pickerOptions);
    const asset = result.assets?.[0];
    if (result.canceled || asset === undefined) return;

    setUploadingAvatar(true);
    try {
      const processedUri = await processAvatarPhoto({
        uri: asset.uri,
        width: asset.width ?? 0,
        height: asset.height ?? 0,
      });
      await uploadAvatar(processedUri);
    } catch (err) {
      reportSupabaseError(err);
    } finally {
      setUploadingAvatar(false);
    }
  };

  const chooseAvatarSource = () => {
    showActionSheet({
      title: t('profile.changePhoto'),
      actions: [
        { label: t('profile.takePhoto'), icon: 'camera', onPress: () => void pickAndUploadAvatar('camera') },
        { label: t('profile.chooseFromLibrary'), icon: 'image', onPress: () => void pickAndUploadAvatar('library') },
      ],
    });
  };

  const initials = (displayName ?? '')
    .split(' ')
    .map((part) => part.trim().charAt(0))
    .join('')
    .slice(0, 2)
    .toUpperCase();

  const chooseLanguage = () => {
    showActionSheet({
      title: t('profile.language'),
      actions: SUPPORTED_LANGUAGES.map((language) => ({
        label: t(LANGUAGE_LABEL_KEY[language]),
        icon: 'globe' as const,
        selected: activeLanguage === language,
        onPress: () =>
          void setLanguage(language).then(() => (user !== null ? syncPushLocale(user.id) : undefined)),
      })),
    });
  };

  const chooseTheme = () => {
    showActionSheet({
      title: t('profile.theme'),
      actions: THEME_IDS.map((id) => ({
        label: t(`profile.themes.${id}`),
        icon: THEMES[id].mode === 'dark' ? ('moon' as const) : ('sun' as const),
        selected: themeId === id,
        onPress: () => setThemeId(id),
      })),
    });
  };

  const languageLabel = SUPPORTED_LANGUAGES.includes(activeLanguage as SupportedLanguage)
    ? t(LANGUAGE_LABEL_KEY[activeLanguage as SupportedLanguage])
    : activeLanguage;

  return (
    <Screen bottomSafeArea={!tab} contentStyle={styles.content}>
      <View style={styles.header}>
        {tab ? null : <BackButton />}
        <Text style={[styles.title, { color: tokens.textPrimary }]}>{t(tab ? 'spaces.tabs.more' : 'profile.title')}</Text>
      </View>

      <View style={styles.identity}>
        <TouchableOpacity
          onPress={chooseAvatarSource}
          disabled={uploadingAvatar}
          activeOpacity={0.75}
          accessibilityRole="button"
          accessibilityLabel={t('profile.changePhoto')}
        >
          {avatarUrl !== null ? (
            <Image source={{ uri: avatarUrl, cacheKey: avatarCacheKey ?? undefined }} cachePolicy="disk" style={styles.avatar} />
          ) : (
            <GeneratedAvatar seed={user?.id ?? initials} size={72} />
          )}
          {uploadingAvatar ? (
            <View style={[styles.avatar, styles.avatarOverlay]}>
              <ActivityIndicator color="#FFFFFF" size="small" />
            </View>
          ) : (
            <View style={[styles.avatarBadge, { backgroundColor: tokens.accentFill, borderColor: tokens.surface }]}>
              <Feather name="camera" size={12} color={tokens.onAccent} />
            </View>
          )}
        </TouchableOpacity>
        <View style={styles.info}>
          <Text style={[styles.name, { color: tokens.textPrimary }]} numberOfLines={1}>
            {displayName ?? contact ?? t('profile.title')}
          </Text>
          {phoneDisplay !== null ? (
            <Text style={[styles.meta, { color: tokens.textSecondary }]}>{phoneDisplay}</Text>
          ) : null}
        </View>
      </View>

      {venueGroup ??
        /* Only in the business space; adding a company starts from Home's switcher. */
        (space !== 'personal' && agency !== null ? (
        <ListGroup title={t('profile.groupEvents')}>
          <ListRow
            icon="briefcase"
            label={t('spaces.business')}
            value={agency.companyName}
            onPress={() => router.push('/agency-signup')}
          />
          {agency.kind === 'venue' ? (
            <ListRow icon="users" label={t('venue.subscribers.title')} onPress={() => router.push('/venue-subscribers')} />
          ) : null}
        </ListGroup>
        ) : null)}

      <ListGroup title={t('profile.groupAccount')}>
        <ListRow icon="user" label={t('profile.personalData')} onPress={() => router.push('/edit-profile')} />
        <ListRow icon="globe" label={t('profile.language')} value={languageLabel} onPress={chooseLanguage} />
        <ListRow icon="moon" label={t('profile.theme')} value={t(`profile.themes.${themeId}`)} onPress={chooseTheme} />
        <ListRow icon="bell" label={t('profile.notifications')} onPress={() => router.push('/notifications')} />
        <ListRow icon="bookmark" label={t('venue.mySubscriptions.title')} onPress={() => router.push('/my-venues')} />
      </ListGroup>

      <ListGroup title={t('profile.groupHelp')}>
        <ListRow
          icon="file-text"
          label={t('profile.terms')}
          onPress={() => void Linking.openURL(`${INVITE_SITE_URL}/termeni`)}
        />
        <ListRow icon="info" label={t('profile.version')} value={Constants.expoConfig?.version ?? ''} />
      </ListGroup>

      {user !== null ? (
        <ListGroup>
          <ListRow icon="log-out" label={t('profile.signOut')} trailing={null} onPress={() => void signOut()} />
          <ListRow
            icon="trash-2"
            label={t('profile.deleteAccount')}
            destructive
            trailing={deletingAccount ? <ActivityIndicator color={tokens.destructive} size="small" /> : null}
            onPress={deletingAccount ? undefined : confirmDeleteAccount}
          />
        </ListGroup>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: {
    gap: 22,
    paddingHorizontal: 20,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingTop: spacing.lg,
  },
  title: {
    ...typography.title1,
    fontSize: 30,
    lineHeight: 36,
    flex: 1,
  },
  identity: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
  },
  avatar: {
    width: 72,
    height: 72,
    borderRadius: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarInitials: {
    color: '#FFFFFF',
    fontSize: 26,
    fontWeight: '600',
  },
  avatarOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    backgroundColor: 'rgba(0,0,0,0.4)',
  },
  avatarBadge: {
    position: 'absolute',
    bottom: 0,
    right: 0,
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  info: {
    flex: 1,
    gap: 4,
  },
  name: {
    ...typography.title2,
  },
  meta: {
    fontSize: 14,
  },
});
