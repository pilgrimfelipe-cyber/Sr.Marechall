import { useColorScheme } from 'react-native';
import colors from '@/constants/colors';
import { useAppOptional } from '@/context/AppContext';

/**
 * Returns the design tokens for the current color scheme.
 *
 * The returned object contains all color tokens for the active palette
 * plus scheme-independent values like `radius`.
 *
 * New accounts start with the premium dark palette. The user can choose
 * light mode or follow the device setting from the appearance preferences.
 */
export function useColors() {
  const systemScheme = useColorScheme();
  const app = useAppOptional();
  const profile = app?.profile;
  const mode = profile?.themeMode ?? 'dark';
  const scheme = mode === 'system' ? systemScheme : mode;
  const palette = scheme === 'light' ? colors.light : colors.dark;
  const accent = {
    violet: scheme === 'light' ? '#6C47FF' : '#7C5CFF',
    blue: scheme === 'light' ? '#3278E5' : '#589BFF',
    cyan: scheme === 'light' ? '#007EAA' : '#00C4FF',
    pink: scheme === 'light' ? '#C244A9' : '#F078D8',
  }[profile?.accentColor ?? 'violet'];
  return {
    ...palette,
    primary: accent,
    tint: accent,
    accent,
    secondaryForeground: accent,
    radius: colors.radius,
  };
}
