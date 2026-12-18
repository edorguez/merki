import type { TextStyle } from 'react-native';

// Omit fontFamily so each platform uses its native system font and fallback glyphs.
export const typography = {
  caption: { fontSize: 12, lineHeight: 16, fontWeight: '400', letterSpacing: 0 },
  label: { fontSize: 13, lineHeight: 18, fontWeight: '500', letterSpacing: 0 },
  body: { fontSize: 14, lineHeight: 20, fontWeight: '400', letterSpacing: 0 },
  action: { fontSize: 14, lineHeight: 20, fontWeight: '600', letterSpacing: 0 },
  title: { fontSize: 16, lineHeight: 22, fontWeight: '600', letterSpacing: -0.2 },
  screen: { fontSize: 18, lineHeight: 24, fontWeight: '600', letterSpacing: -0.2 },
  display: { fontSize: 22, lineHeight: 28, fontWeight: '700', letterSpacing: -0.3 },
} as const satisfies Record<string, TextStyle>;
