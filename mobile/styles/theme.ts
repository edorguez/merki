import { useAppearance } from '@/store/appearanceStore';
import { typography } from './typography';

const emberOrange = '#ff3e00';
const darkError = '#FF999C';

const lightColors = {
  artworkBackdrop: '#e5f2e5',
  warmCanvas: '#fbfaf9',
  stoneSurface: '#f2f0ed',
  parchmentCard: '#f8f7f4',
  graphite: '#474645',
  charcoalPrimary: '#343433',
  cameraInk: '#121212',
  midnight: '#121212',
  obsidian: '#000000',
  ash: '#848281',
  fog: '#c6c6c6',
  smoke: '#a7a7a7',
  pepper: '#282624',
  emberOrange,
  alertText: emberOrange,
  meadowGreen: '#00ca48',
  skyBlue: '#0090ff',
  completedBlue: '#1559A3',
  sunburstYellow: '#ffbb26',
  deepAmber: '#d48f00',
  oceanBlue: '#0086fc',
  iceBlue: '#64c6ff',
  spearmint: '#00c978',
  flamingo: '#ff58ae',
  violetPop: '#9f4fff',
  coralRed: '#ff2b3a',
  validGreen: '#00c454',
  white: '#ffffff',
  black: '#000000',

  background: '#fbfaf9',
  surfaceContainerLowest: '#ffffff',
  surfaceContainerLow: '#f8f7f4',
  surfaceContainer: '#f2f0ed',
  surfaceContainerHigh: '#e8e6e3',
  surfaceContainerHighest: '#d4d2cf',
  primary: '#339933',
  onPrimary: '#ffffff',
  primaryPressed: '#287a28',
  primaryContainer: '#e5f2e5',
  onPrimaryContainer: '#1d5c1d',
  primaryText: '#287a28',
  focus: '#339933',
  secondary: '#F4A261',
  secondaryPressed: '#E08B3F',
  onSecondary: '#2A1C0E',
  secondaryContainer: '#FBE8D6',
  onSecondaryContainer: '#7C3E12',
  secondaryText: '#A3521B',
  text: '#474645',
  textSecondary: '#848281',
  onSurface: '#474645',
  onSurfaceVariant: '#848281',
  outline: '#c6c6c6',
  outlineVariant: '#f2f0ed',
  error: '#ff2b3a',
  errorContainer: '#fee2e2',
  warning: '#ffbb26',
  success: '#00ca48',
  successPressed: '#00a83d',
};

const sharedSpacing = {
  fieldGap: 14,
  xxs: 4,
  xs: 8,
  sm: 12,
  md: 16,
  lg: 24,
  xl: 32,
  xxl: 48,
} as const;

const sharedBorderRadius = {
  sm: 6,
  md: 10,
  lg: 12,
  xl: 16,
  full: 9999,
  button: 32,
} as const;

const sharedIconSize = {
  xs: 12,
  sm: 16,
  md: 20,
  lg: 24,
  xl: 28,
  xxl: 36,
  xxxl: 48,
} as const;

const sharedSizes = {
  logo: 20,
  optionIconWidth: 24,
  iconButton: 40,
  circleButton: 50,
  productIcon: 60,
  cartProductTile: 44,
  appBar: 56,
  appBarLogo: 32,
  appBarAction: 48,
  formIcon: 64,
} as const;

const sharedShadows = {
  soft: '0 0 10px rgba(0, 0, 0, 0.08)',
  medium: '0 0 10px rgba(0, 0, 0, 0.4)',
  strong: '0 0 10px black',
} as const;

export const theme = {
  dark: false as boolean,
  colors: lightColors,
  spacing: sharedSpacing,
  typography,
  borderRadius: sharedBorderRadius,
  iconSize: sharedIconSize,
  sizes: sharedSizes,
  shadows: sharedShadows,
} as const;

export type AppTheme = typeof theme;

export const darkTheme: AppTheme = {
  ...theme,
  dark: true,
  colors: {
    ...lightColors,
    artworkBackdrop: '#C9DDC4',
    warmCanvas: '#191816',
    background: '#191816',
    stoneSurface: '#45413C',
    parchmentCard: '#302E2B',
    surfaceContainerLowest: '#272522',
    surfaceContainerLow: '#302E2B',
    surfaceContainer: '#393631',
    surfaceContainerHigh: '#45413C',
    surfaceContainerHighest: '#625D57',
    charcoalPrimary: '#F6F3EF',
    midnight: '#F6F3EF',
    graphite: '#E5E0DA',
    pepper: '#F6F3EF',
    ash: '#C4BFB8',
    fog: '#625D57',
    smoke: '#AFAAA3',
    text: '#F6F3EF',
    textSecondary: '#C4BFB8',
    onSurface: '#F6F3EF',
    onSurfaceVariant: '#C4BFB8',
    outline: '#938C84',
    outlineVariant: '#45413C',
    primaryText: '#8EDD89',
    primaryPressed: '#8EDD89',
    onPrimary: '#091609',
    primaryContainer: '#203D25',
    onPrimaryContainer: '#B9EDB7',
    secondaryContainer: '#4D301E',
    onSecondaryContainer: '#FFE5D0',
    secondaryText: '#FFBE89',
    completedBlue: '#94CBFF',
    error: darkError,
    alertText: darkError,
    errorContainer: '#55232A',
    focus: '#8EDD89',
  },
};

export function useAppTheme(): AppTheme {
  return useAppearance(state => (state.dark ? darkTheme : theme));
}
