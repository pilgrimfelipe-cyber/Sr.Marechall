/**
 * Sr.Marechal design tokens — deep space dark with violet + cyan accents.
 * Both light and dark themes defined; useColors() picks based on device scheme.
 */

const colors = {
  light: {
    text: '#0A0814',
    tint: '#6C47FF',
    background: '#F7F5FF',
    foreground: '#0A0814',
    card: '#FFFFFF',
    cardForeground: '#0A0814',
    primary: '#6C47FF',
    primaryForeground: '#FFFFFF',
    secondary: '#EDE9FF',
    secondaryForeground: '#3A1FA8',
    muted: '#F0ECFF',
    mutedForeground: '#7A6E99',
    accent: '#0096C7',
    accentForeground: '#FFFFFF',
    destructive: '#E03057',
    destructiveForeground: '#FFFFFF',
    border: '#DDD8FF',
    input: '#DDD8FF',
    success: '#06C07A',
    warning: '#F59E0B',
  },
  dark: {
    text: '#EDEEFF',
    tint: '#9D7FFF',
    background: '#07070F',
    foreground: '#EDEEFF',
    card: '#10101C',
    cardForeground: '#EDEEFF',
    primary: '#7C5CFF',
    primaryForeground: '#FFFFFF',
    secondary: '#181828',
    secondaryForeground: '#B0A4FF',
    muted: '#181828',
    mutedForeground: '#6B6B8A',
    accent: '#00C4FF',
    accentForeground: '#07070F',
    destructive: '#FF4B70',
    destructiveForeground: '#FFFFFF',
    border: '#1C1C30',
    input: '#1C1C30',
    success: '#00D47A',
    warning: '#F59E0B',
  },
  radius: 16,
};

export default colors;
