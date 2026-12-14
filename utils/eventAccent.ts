import { contrast, mix } from '@/utils/color';
import { getCoverTheme } from '@/utils/coverThemes';
import type { ThemeTokens } from '@/utils/themeTokens';

/**
 * Accent tokens in the event's picked cover theme's color, so buttons,
 * switches, the + button and the active tab match its cover. Background,
 * cards and text stay the app theme's. No picked theme = no override (null):
 * the event looks like the rest of the app. Applied by EventAccentProvider.
 */
type AccentTokens = Pick<ThemeTokens, 'accentPrimary' | 'accentFill' | 'onAccent' | 'accentTint' | 'accentText'>;

const DARK_INK = '#1E1A30';
const WHITE = '#FFFFFF';

/** Text on the fill: whichever of white / dark ink reads better. */
function onFill(fill: string): string {
  return contrast(fill, WHITE) >= contrast(fill, DARK_INK) ? WHITE : DARK_INK;
}

export function eventAccentTokens(
  coverTheme: string | null | undefined,
  base: ThemeTokens,
): (AccentTokens & { tabBar: ThemeTokens['tabBar'] }) | null {
  const theme = getCoverTheme(coverTheme);
  if (theme === null) return null;
  const fill = theme.accent;
  const dark = base.mode === 'dark';
  const accentText = dark ? mix(fill, WHITE, 0.35) : mix(fill, '#000000', 0.35);
  return {
    accentPrimary: fill,
    accentFill: fill,
    onAccent: onFill(fill),
    accentTint: dark ? mix(fill, base.background[0], 0.75) : mix(fill, WHITE, 0.85),
    accentText,
    tabBar: { ...base.tabBar, active: accentText },
  };
}
