/**
 * Sr.Marechal design tokens — Gamer Discipline UI.
 * Paleta escura espacial: fundo #0D1021, cartões #171B34 / #1E2445,
 * roxo vibrante #6C5CE7, ciano neon #00D2FF, esmeralda #10B981,
 * perigo #FF4757 e âmbar #F5B841.
 *
 * As chaves que o app já usa (light/dark/radius e todos os tokens
 * dentro delas) foram mantidas — só os valores mudaram. Os tokens novos
 * da camada gamer (cardElevated, violet, neon, textSecondary, textDim
 * e o objeto `gamer`) foram adicionados sem remover os antigos.
 */

export const gamer = {
  background: '#0D1021',
  card: '#171B34',
  cardElevated: '#1E2445',
  violet: '#6C5CE7',
  cyan: '#00D2FF',
  emerald: '#10B981',
  danger: '#FF4757',
  amber: '#F5B841',
  text: '#FFFFFF',
  textSecondary: '#9BA1C6',
  textDim: '#687099',
} as const;

const colors = {
  light: {
    text: '#0A0814',
    tint: '#6C5CE7',
    background: '#F7F5FF',
    foreground: '#0A0814',
    card: '#FFFFFF',
    cardForeground: '#0A0814',
    primary: '#6C5CE7',
    primaryForeground: '#FFFFFF',
    secondary: '#EDE9FF',
    secondaryForeground: '#3A1FA8',
    muted: '#F0ECFF',
    mutedForeground: '#7A6E99',
    accent: '#00D2FF',
    accentForeground: '#FFFFFF',
    destructive: '#FF4757',
    destructiveForeground: '#FFFFFF',
    border: '#DDD8FF',
    input: '#DDD8FF',
    success: '#10B981',
    warning: '#F5B841',
    cardElevated: '#EDE9FF',
    violet: '#6C5CE7',
    neon: '#00D2FF',
    textSecondary: '#5B5470',
    textDim: '#9A8FB8',
  },
  dark: {
    text: '#FFFFFF',
    tint: '#6C5CE7',
    background: '#0D1021',
    foreground: '#FFFFFF',
    card: '#171B34',
    cardForeground: '#FFFFFF',
    primary: '#6C5CE7',
    primaryForeground: '#FFFFFF',
    secondary: '#1E2445',
    secondaryForeground: '#9BA1C6',
    muted: '#1E2445',
    mutedForeground: '#9BA1C6',
    accent: '#00D2FF',
    accentForeground: '#0D1021',
    destructive: '#FF4757',
    destructiveForeground: '#FFFFFF',
    border: '#1E2445',
    input: '#1E2445',
    success: '#10B981',
    warning: '#F5B841',
    cardElevated: '#1E2445',
    violet: '#6C5CE7',
    neon: '#00D2FF',
    textSecondary: '#9BA1C6',
    textDim: '#687099',
  },
  gamer,
  radius: 16,
};

export default colors;
