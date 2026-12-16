import React, { useEffect, useMemo, useState } from 'react';
import {
  AccessibilityInfo,
  Animated,
  Easing,
  Platform,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from 'react-native';

import { cnProps, useKit } from '@/lib/kit';

/** The AI-state loaders, each drawn by hand. */
export type DotLoaderAiVariant =
  | 'thinking'
  | 'searching'
  | 'parsing'
  | 'writing'
  | 'compiling'
  | 'analyzing'
  | 'updating'
  | 'verifying'
  | 'designing'
  | 'recording'
  | 'organizing'
  | 'sorting'
  | 'streaming'
  | 'listening'
  | 'deploying'
  | 'finishing'
  | 'connecting'
  | 'uploading'
  | 'calculating'
  | 'exploring'
  | 'summarizing'
  | 'syncing'
  | 'encrypting'
  | 'loading'
  | 'learning'
  | 'fetching'
  | 'translating'
  | 'saving'
  | 'planning'
  | 'drafting'
  | 'building'
  | 'testing'
  | 'researching'
  | 'exporting'
  | 'importing'
  | 'reasoning'
  | 'debugging'
  | 'generating'
  | 'rendering'
  | 'merging'
  | 'training'
  | 'transcribing'
  | 'optimizing'
  | 'indexing'
  | 'mapping'
  | 'scanning'
  | 'filtering'
  | 'publishing'
  | 'processing'
  | 'downloading';
export type DotLoaderCurve =
  | 'rose-two'
  | 'rose-three'
  | 'rose-four'
  | 'rose-five'
  | 'rose-orbit'
  | 'bloom-five'
  | 'bloom-seven'
  | 'bloom-nine'
  | 'lissajous'
  | 'lissajous-knot'
  | 'lemniscate'
  | 'hypotrochoid'
  | 'epitrochoid'
  | 'cardioid'
  | 'astroid'
  | 'deltoid'
  | 'butterfly'
  | 'trefoil'
  | 'heart'
  | 'spiral';
export type DotLoaderPixel =
  | 'thinking'
  | 'searching'
  | 'writing'
  | 'code'
  | 'asking'
  | 'loading'
  | 'heart'
  | 'check'
  | 'download'
  | 'upload'
  | 'sparkle'
  | 'signal';
export type DotLoaderGrid =
  | 'ripple'
  | 'diagonal'
  | 'rain'
  | 'snake'
  | 'spiral'
  | 'checker'
  | 'scan'
  | 'cross'
  | 'rings';
/** 50 AI states, 20 curve trails (`'lissajous'`), 12 pixel glyphs (`'pixel-heart'`) and 9 grids (`'grid-rain'`). */
export type DotLoaderVariant =
  | DotLoaderAiVariant
  | DotLoaderCurve
  | `pixel-${DotLoaderPixel}`
  | `grid-${DotLoaderGrid}`;
export type DotLoaderSize = 'sm' | 'md' | 'lg' | 'xl';
export type DotLoaderLabelPosition = 'none' | 'right' | 'bottom';

export interface DotLoaderProps {
  /** Which state the dots act out (default 'thinking'). */
  variant?: DotLoaderVariant | undefined;
  /** 'sm' 24 · 'md' 40 · 'lg' 64 · 'xl' 96 — or any number of points. */
  size?: DotLoaderSize | number | undefined;
  /** Dot colour (default: theme foreground). */
  color?: string | undefined;
  /** Highlight dots — the cursor, check, lens, active strand (default: theme accent). */
  accent?: string | undefined;
  /** Speed multiplier: 2 is twice as fast. */
  speed?: number | undefined;
  /** Read by screen readers, and shown when `labelPosition` is set (default: the variant, e.g. "Thinking"). */
  label?: string | undefined;
  /** Show `label` beside or under the dots (default 'none': screen readers only). */
  labelPosition?: DotLoaderLabelPosition | undefined;
  style?: StyleProp<ViewStyle> | undefined;
  /** Tailwind classes on the root (NativeWind / Uniwind). */
  className?: string | undefined;
}

const SIZES: Record<DotLoaderSize, number> = { sm: 24, md: 40, lg: 64, xl: 96 };
/** Samples per loop: enough for a smooth rotation, cheap enough for ~60 dots. */
const STEPS = 48;
const TAU = Math.PI * 2;

/** A dot at time t: position in [-1, 1] (y down), opacity and scale. */
export type DotFrame = readonly [x: number, y: number, o?: number, s?: number];
type Frame = DotFrame;
/** A loader: n dots, each a function of loop time t ∈ [0, 1). `DotMatrix` plays any pattern. */
export interface DotPattern {
  n: number;
  /** One loop, in ms. */
  ms: number;
  at: (i: number, t: number) => Frame;
  hot?: (i: number) => boolean;
  /** Frame shown under Reduce Motion (default 0.6). */
  still?: number;
  /** Dot size multiplier. */
  dot?: number;
  /** Square cells instead of round dots (the pixel glyphs). */
  square?: boolean;
  /** Samples per loop, for fast or sharp motion (default STEPS). */
  steps?: number;
}

type Pattern = DotPattern;

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const wrap = (t: number) => t - Math.floor(t);
/** 0 → 1 → 0 over u ∈ [0, 1]. */
const hump = (u: number) => Math.sin(Math.PI * clamp01(u));
const smooth = (a: number, b: number, u: number) => {
  const x = clamp01((u - a) / (b - a));
  return x * x * (3 - 2 * x);
};
/** Stable pseudo-random in [0, 1) per dot, so scatter layouts never change between renders. */
const rand = (i: number, k = 0) => wrap(Math.sin(i * 12.9898 + k * 78.233) * 43758.5453);
const lerp = (a: number, b: number, u: number) => a + (b - a) * u;

/** Rotates a point around Y by `ay`, then tips it toward the viewer by `ax`. Returns [x, y, z]. */
function rotate(x: number, y: number, z: number, ay: number, ax: number) {
  const x1 = x * Math.cos(ay) + z * Math.sin(ay);
  const z1 = -x * Math.sin(ay) + z * Math.cos(ay);
  return [x1, y * Math.cos(ax) - z1 * Math.sin(ax), y * Math.sin(ax) + z1 * Math.cos(ax)] as const;
}
/** Evenly spread point i of n on a unit sphere (Fibonacci), spun by `a`. */
function sphere(i: number, n: number, a: number) {
  const y = 1 - (2 * (i + 0.5)) / n;
  const r = Math.sqrt(1 - y * y);
  const p = i * 2.39996;
  return rotate(r * Math.cos(p), y, r * Math.sin(p), a, 0.4);
}
/** Near dots bright and big, far dots dim and small: the 3D read. */
const depth = (z: number) => {
  const k = (z + 1) / 2;
  return [0.18 + 0.82 * k, 0.55 + 0.45 * k] as const;
};

const CUBE = (() => {
  const corners = Array.from({ length: 8 }, (_, k) => [
    k & 1 ? 1 : -1,
    k & 2 ? 1 : -1,
    k & 4 ? 1 : -1,
  ]);
  const pts: number[][] = [];
  for (let a = 0; a < 8; a++)
    for (let b = a + 1; b < 8; b++) {
      const A = corners[a]!;
      const B = corners[b]!;
      if (A.filter((v, k) => v !== B[k]).length !== 1) continue;
      for (const f of [0.2, 0.4, 0.6, 0.8]) pts.push(A.map((v, k) => lerp(v, B[k]!, f)));
    }
  return [...pts, ...corners]; // 48 edge dots, then 8 corners (hot)
})();

const PARSE_ROWS = [9, 6, 9, 4];
const PARSE = PARSE_ROWS.flatMap((len, row) =>
  Array.from({ length: len }, (_, col) => [row, col, len] as const)
);
const SORT = [0, 1, 2, 3, 4, 5].flatMap(c =>
  Array.from({ length: c + 1 }, (_, r) => [c, r] as const)
);
const CHECK = [
  [-0.38, 0.02],
  [-0.1, 0.3],
  [0.42, -0.25],
] as const;
/** Point at fraction p along the check mark's two strokes. */
function checkAt(p: number) {
  const [a, b, c] = CHECK;
  const l1 = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const l2 = Math.hypot(c[0] - b[0], c[1] - b[1]);
  const d = p * (l1 + l2);
  return d < l1
    ? [lerp(a[0], b[0], d / l1), lerp(a[1], b[1], d / l1)]
    : [lerp(b[0], c[0], (d - l1) / l2), lerp(b[1], c[1], (d - l1) / l2)];
}
const TRI = [0, 1, 2].map(k => [
  0.78 * Math.cos(-Math.PI / 2 + (TAU * k) / 3),
  0.1 + 0.78 * Math.sin(-Math.PI / 2 + (TAU * k) / 3),
]);

/** A regular polygon's outline, walked at constant speed. */
const polygon = (k: number, rot: number) => (u: number) => {
  const f = u * k;
  const side = Math.floor(f) % k;
  const corner = (j: number) => [
    0.82 * Math.cos(rot + (TAU * j) / k),
    0.82 * Math.sin(rot + (TAU * j) / k),
  ];
  const a = corner(side);
  const b = corner(side + 1);
  return [lerp(a[0]!, b[0]!, f - Math.floor(f)), lerp(a[1]!, b[1]!, f - Math.floor(f))] as const;
};
const SQUARE = polygon(4, -Math.PI / 4);
/** Pyramid for `building`: rows of 5, 4, 3, 2, 1, bottom first. */
const BUILD = [5, 4, 3, 2, 1].flatMap((count, r) =>
  Array.from({ length: count }, (_, c) => [(c - (count - 1) / 2) * 0.34, 0.68 - r * 0.34])
);
/** Neural net for `reasoning`: 3 → 4 → 3 nodes, and every edge between neighbouring layers. */
const NET = [
  [-0.7, -0.5],
  [-0.7, 0],
  [-0.7, 0.5],
  [0, -0.6],
  [0, -0.2],
  [0, 0.2],
  [0, 0.6],
  [0.7, -0.5],
  [0.7, 0],
  [0.7, 0.5],
];
const NET_EDGES = [
  ...[0, 1, 2].flatMap(a => [3, 4, 5, 6].map(b => [a, b] as const)),
  ...[3, 4, 5, 6].flatMap(a => [7, 8, 9].map(b => [a, b] as const)),
];

const AI: Record<DotLoaderAiVariant, Pattern> = {
  /** A globe of dots turning in 3D. */
  thinking: {
    n: 48,
    ms: 5200,
    at: (i, t) => {
      const [x, y, z] = sphere(i, 48, TAU * t);
      return [x * 0.85, y * 0.85, ...depth(z)];
    },
  },
  /** A magnifier circles a dot field, lighting what's under the lens. */
  searching: {
    n: 60,
    ms: 3200,
    hot: i => i >= 49,
    at: (i, t) => {
      const cx = -0.08 + 0.28 * Math.cos(TAU * t);
      const cy = -0.08 + 0.28 * Math.sin(TAU * t);
      if (i < 49) {
        const x = -0.84 + 0.28 * (i % 7);
        const y = -0.84 + 0.28 * Math.floor(i / 7);
        const near = clamp01(1 - Math.hypot(x - cx, y - cy) / 0.42);
        return [x, y, 0.14 + 0.86 * near, 0.7 + 0.5 * near];
      }
      if (i < 57) {
        const a = (TAU * (i - 49)) / 8;
        return [cx + 0.3 * Math.cos(a), cy + 0.3 * Math.sin(a)];
      }
      const r = 0.36 + 0.13 * (i - 57);
      return [cx + r * Math.SQRT1_2, cy + r * Math.SQRT1_2];
    },
  },
  /** Lines of text read left to right by a cursor. */
  parsing: {
    n: PARSE.length + 1,
    ms: 3600,
    hot: i => i === PARSE.length,
    at: (i, t) => {
      const q = clamp01(t * 1.12);
      const fade = 1 - smooth(0.9, 1, t);
      const cell = PARSE[i];
      if (cell) {
        const [row, col, len] = cell;
        const lit = smooth(0, 0.02, q - (row + col / len) / 4);
        return [-0.8 + 0.2 * col, -0.45 + 0.3 * row, 0.15 + 0.85 * lit * fade];
      }
      const row = Math.min(3, Math.floor(q * 4));
      const len = PARSE_ROWS[row]!;
      return [-0.8 + 0.2 * Math.min(len - 1, (q * 4 - row) * len), -0.45 + 0.3 * row, fade, 1.3];
    },
  },
  /** A sine stroke flowing like handwriting. */
  writing: {
    n: 22,
    ms: 1800,
    at: (i, t) => {
      const u = i / 21;
      return [
        -0.9 + 1.8 * u,
        0.32 * Math.sin(TAU * (u * 1.2 - t)),
        0.25 + 0.75 * Math.sin(Math.PI * u),
      ];
    },
  },
  /** A double helix twisting, one strand highlighted. */
  compiling: {
    n: 24,
    ms: 2600,
    hot: i => i >= 12,
    at: (i, t) => {
      const k = i % 12;
      const a = (k / 11) * TAU * 0.9 + TAU * t + (i >= 12 ? Math.PI : 0);
      return [-0.85 + (1.7 * k) / 11, 0.38 * Math.sin(a), ...depth(Math.cos(a))];
    },
  },
  /** A wireframe cube turning, corners highlighted. */
  analyzing: {
    n: CUBE.length,
    ms: 5000,
    hot: i => i >= 48,
    at: (i, t) => {
      const [px, py, pz] = CUBE[i]!;
      const [x, y, z] = rotate(px!, py!, pz!, TAU * t, 0.55);
      return [x * 0.5, y * 0.5, ...depth(z / 1.7)];
    },
  },
  /** A comet runs round a ring of dots. */
  updating: {
    n: 28,
    ms: 1600,
    hot: i => i >= 24,
    at: (i, t) => {
      if (i < 24) {
        const a = (TAU * i) / 24 - Math.PI / 2;
        const tail = clamp01(1 - wrap(t - i / 24) / 0.35);
        return [0.8 * Math.cos(a), 0.8 * Math.sin(a), 0.18 + 0.82 * tail, 0.8 + 0.3 * tail];
      }
      const j = i - 24;
      const a = TAU * (t - j * 0.02) - Math.PI / 2;
      return [0.8 * Math.cos(a), 0.8 * Math.sin(a), 1 - j * 0.22, 1.2 - j * 0.1];
    },
  },
  /** The ring fills, then a check mark draws in. */
  verifying: {
    n: 35,
    ms: 2800,
    still: 0.75,
    hot: i => i >= 28,
    at: (i, t) => {
      const fade = 1 - smooth(0.86, 1, t);
      if (i < 28) {
        const a = (TAU * i) / 28 - Math.PI / 2;
        const lit = smooth((i / 28) * 0.4, (i / 28) * 0.4 + 0.04, t);
        return [0.82 * Math.cos(a), 0.82 * Math.sin(a), 0.15 + 0.85 * lit * fade];
      }
      const j = i - 28;
      const [x, y] = checkAt(j / 6);
      const on = smooth(0.42 + j * 0.035, 0.47 + j * 0.035, t) * fade;
      return [x!, y!, on, on * 1.2];
    },
  },
  /** A glint travels round a triangle. */
  designing: {
    n: 24,
    ms: 2200,
    at: (i, t) => {
      const side = Math.floor(i / 8);
      const f = (i % 8) / 8;
      const A = TRI[side]!;
      const B = TRI[(side + 1) % 3]!;
      const glow = clamp01(1 - wrap(t - i / 24) / 0.3);
      return [lerp(A[0]!, B[0]!, f), lerp(A[1]!, B[1]!, f), 0.25 + 0.75 * glow, 0.8 + 0.5 * glow];
    },
  },
  /** Rays pulse out from a live dot. */
  recording: {
    n: 37,
    ms: 1400,
    dot: 0.9,
    hot: i => i === 36,
    at: (i, t) => {
      if (i === 36) return [0, 0, 1, 2.2 + 0.5 * Math.sin(TAU * t)];
      const a = (TAU * (i % 12)) / 12;
      const k = Math.floor(i / 12);
      const w = 0.5 + 0.5 * Math.sin(TAU * (t - k * 0.18));
      const r = 0.34 + 0.22 * k + 0.07 * w;
      return [r * Math.cos(a), r * Math.sin(a), (0.2 + 0.8 * w) * (1 - k * 0.22), 0.7 + 0.4 * w];
    },
  },
  /** Scattered dots fall into a neat grid, then scatter again. */
  organizing: {
    n: 25,
    ms: 3200,
    still: 0.5,
    hot: i => i === 12,
    at: (i, t) => {
      const e = smooth(0.08, 0.42, t) * (1 - smooth(0.62, 0.96, t));
      const gx = -0.7 + 0.35 * (i % 5);
      const gy = -0.7 + 0.35 * Math.floor(i / 5);
      const sx = (rand(i, 1) * 2 - 1) * 0.85;
      const sy = (rand(i, 2) * 2 - 1) * 0.85;
      return [lerp(sx, gx, e), lerp(sy, gy, e), 0.45 + 0.55 * e];
    },
  },
  /** A rising staircase swept column by column. */
  sorting: {
    n: SORT.length,
    ms: 1800,
    hot: i => SORT[i]![1] === 0,
    at: (i, t) => {
      const [c, r] = SORT[i]!;
      const u = wrap(t - (c / 6) * 0.6);
      const glow = u < 0.3 ? hump(u / 0.3) : 0;
      return [-0.75 + 0.3 * c, 0.75 - 0.3 * r, 0.3 + 0.7 * glow, 0.8 + 0.4 * glow];
    },
  },
  /** Three ribbons drifting, the middle one highlighted. */
  streaming: {
    n: 42,
    ms: 2000,
    hot: i => Math.floor(i / 14) === 1,
    at: (i, t) => {
      const line = Math.floor(i / 14);
      const u = (i % 14) / 13;
      const y = (line - 1) * 0.32 + 0.12 * Math.sin(TAU * (u * 1.1 - t) + line * 0.9);
      return [-0.9 + 1.8 * u, y, 0.25 + 0.75 * Math.sin(Math.PI * u)];
    },
  },
  /** An equalizer: columns of dots rise and fall. */
  listening: {
    n: 45,
    ms: 2400,
    at: (i, t) => {
      const c = i % 9;
      const r = Math.floor(i / 9);
      const h = 0.25 + 0.75 * Math.abs(Math.sin(TAU * t + c * 0.9));
      const on = clamp01(h * 2.6 - Math.abs(r - 2));
      return [-0.8 + 0.2 * c, -0.6 + 0.3 * r, 0.12 + 0.88 * on, 0.75 + 0.35 * on];
    },
  },
  /** Chevrons climb and fade, like a launch. */
  deploying: {
    n: 15,
    ms: 1800,
    hot: i => i < 5,
    at: (i, t) => {
      const c = Math.floor(i / 5);
      const k = i % 5;
      const u = wrap(t + c / 3);
      return [-0.4 + 0.2 * k, 0.65 - 1.3 * u - 0.2 + 0.2 * Math.abs(k - 2), hump(u)];
    },
  },
  /** Ripples spread out from a target. */
  finishing: {
    n: 43,
    ms: 2000,
    hot: i => i === 42,
    at: (i, t) => {
      if (i === 42) return [0, 0, 1, 2 + 0.4 * Math.sin(TAU * t)];
      const ring = i < 8 ? 0 : i < 22 ? 1 : 2;
      const k = ring === 0 ? i : ring === 1 ? i - 8 : i - 22;
      const count = [8, 14, 20][ring]!;
      const r = [0.3, 0.58, 0.86][ring]!;
      const a = (TAU * k) / count;
      const u = wrap(t - ring * 0.18);
      const glow = u < 0.5 ? hump(u / 0.5) : 0;
      return [r * Math.cos(a), r * Math.sin(a), 0.15 + 0.85 * glow, 0.8 + 0.3 * glow];
    },
  },
  /** Two spinning nodes with packets flowing between them. */
  connecting: {
    n: 32,
    ms: 2400,
    hot: i => i >= 28,
    at: (i, t) => {
      if (i < 28) {
        const [x, y, z] = sphere(i % 14, 14, TAU * t * (i < 14 ? 1 : -1));
        return [(i < 14 ? -0.58 : 0.58) + x * 0.3, y * 0.3, ...depth(z)];
      }
      const u = wrap(t * 2 + (i - 28) / 4);
      return [-0.24 + 0.48 * u, 0, hump(u)];
    },
  },
  /** Particles lift off a platform. */
  uploading: {
    n: 26,
    ms: 2200,
    hot: i => i >= 16,
    at: (i, t) => {
      if (i < 16) {
        const a = (TAU * i) / 16;
        return [0.55 * Math.cos(a), 0.62 + 0.14 * Math.sin(a), 0.35 + 0.3 * (Math.sin(a) + 1)];
      }
      const j = i - 16;
      const u = wrap(t + j / 10);
      return [(rand(j, 2) * 2 - 1) * 0.4 * (1 - u * 0.5), 0.55 - 1.35 * u, hump(u), 1 - 0.4 * u];
    },
  },
  /** Dots twinkle on and off at random. */
  calculating: {
    n: 30,
    ms: 2400,
    hot: i => i % 5 === 0,
    at: (i, t) => {
      const r = Math.sqrt(rand(i, 4)) * 0.82;
      const a = rand(i, 5) * TAU;
      const on = Math.pow(Math.max(0, Math.sin(TAU * (t + rand(i, 3)))), 3);
      return [r * Math.cos(a), r * Math.sin(a), 0.15 + 0.85 * on, 0.7 + 0.5 * on];
    },
  },
  /** A rolling terrain in perspective. */
  exploring: {
    n: 45,
    ms: 2800,
    at: (i, t) => {
      const c = i % 9;
      const z = Math.floor(i / 9);
      const x = (-0.8 + 0.2 * c) * (0.62 + 0.1 * z);
      const y = -0.3 + 0.16 * z + 0.12 * Math.sin(TAU * (t + c * 0.11 + z * 0.15));
      return [x, y, 0.25 + 0.17 * z, 0.6 + 0.12 * z];
    },
  },
  /** A loose cloud condenses toward the centre and lets go. */
  summarizing: {
    n: 24,
    ms: 3200,
    hot: i => i % 6 === 0,
    at: (i, t) => {
      const b = 0.5 + 0.5 * Math.cos(TAU * t);
      const r = (0.5 + 0.35 * rand(i, 6)) * (0.4 + 0.6 * b);
      const a = (TAU * i) / 24 + TAU * t;
      return [r * Math.cos(a), r * Math.sin(a), 0.4 + 0.6 * (1 - b * 0.5)];
    },
  },
  /** Two arcs chase each other round, like a sync icon. */
  syncing: {
    n: 18,
    ms: 1600,
    hot: i => i >= 9,
    at: (i, t) => {
      const m = i % 9;
      const a = TAU * t + (i >= 9 ? Math.PI : 0) + ((m - 8) * (Math.PI * 0.75)) / 8;
      return [0.72 * Math.cos(a), 0.72 * Math.sin(a), 0.3 + 0.7 * (m / 8), 0.6 + 0.6 * (m / 8)];
    },
  },
  /** A grid scrambles bit by bit. */
  encrypting: {
    n: 25,
    ms: 2400,
    hot: i => rand(i, 9) > 0.8,
    at: (i, t) => {
      const on = rand(i, Math.floor(wrap(t) * 8) + 1) > 0.55;
      return [-0.7 + 0.35 * (i % 5), -0.7 + 0.35 * Math.floor(i / 5), on ? 1 : 0.16, on ? 1 : 0.8];
    },
  } /** Two rings turning against each other. */,
  loading: {
    n: 24,
    ms: 1600,
    hot: i => i === 23,
    at: (i, t) => {
      if (i < 16) {
        const a = TAU * (i / 16 + t) - Math.PI / 2;
        return [0.8 * Math.cos(a), 0.8 * Math.sin(a), 0.12 + (0.88 * i) / 15];
      }
      const k = i - 16;
      const a = -TAU * (k / 8 + t) - Math.PI / 2;
      return [0.42 * Math.cos(a), 0.42 * Math.sin(a), 0.15 + (0.85 * k) / 7];
    },
  },
  /** A torus of dots rolling in 3D. */
  learning: {
    n: 48,
    ms: 4200,
    at: (i, t) => {
      const u = (TAU * (i % 12)) / 12;
      const v = (TAU * Math.floor(i / 12)) / 4;
      const ring = 0.58 + 0.24 * Math.cos(v);
      const [x, y, z] = rotate(
        ring * Math.cos(u),
        0.24 * Math.sin(v),
        ring * Math.sin(u),
        TAU * t,
        1.05
      );
      return [x, y, ...depth(z / 0.82)];
    },
  },
  /** A small globe with a comet looping round it. */
  fetching: {
    n: 26,
    ms: 1800,
    hot: i => i >= 18,
    at: (i, t) => {
      if (i < 18) {
        const [x, y, z] = sphere(i, 18, TAU * t);
        return [x * 0.4, y * 0.4, ...depth(z)];
      }
      const k = i - 18;
      const a = TAU * t - k * 0.13;
      return [
        0.8 * Math.cos(a),
        0.32 * Math.sin(a),
        (1 - k * 0.11) * (0.4 + 0.3 * (Math.sin(a) + 1)),
        1.1 - k * 0.07,
      ];
    },
  },
  /** A globe with a bright band of latitude sweeping up and down it. */
  translating: {
    n: 54,
    ms: 4800,
    at: (i, t) => {
      const lat = 1 - (2 * (i + 0.5)) / 54;
      const [x, y, z] = sphere(i, 54, TAU * t);
      const band = clamp01(1 - Math.abs(lat - 0.8 * Math.sin(TAU * t * 2)) / 0.3);
      const [o, s] = depth(z);
      return [x * 0.85, y * 0.85, o * (0.3 + 0.7 * band), s * (0.85 + 0.3 * band)];
    },
  },
  /** A globe squeezes down to one bright dot, then opens again. */
  saving: {
    n: 41,
    ms: 2400,
    hot: i => i === 40,
    at: (i, t) => {
      const k = 0.5 + 0.5 * Math.cos(TAU * t);
      if (i === 40) return [0, 0, 1 - k, 0.6 + 1.2 * (1 - k)];
      const [x, y, z] = sphere(i, 40, TAU * t);
      const r = 0.2 + 0.65 * k;
      const [o, s] = depth(z);
      return [x * r, y * r, o * (0.4 + 0.6 * k), s];
    },
  },
  /** A two-armed spiral galaxy turning round its core. */
  planning: {
    n: 29,
    ms: 3600,
    hot: i => i === 28,
    at: (i, t) => {
      if (i === 28) return [0, 0, 1, 1.6];
      const k = i % 14;
      const r = 0.16 + 0.72 * (k / 13);
      const a = Math.floor(i / 14) * Math.PI + k * 0.42 + TAU * t;
      return [r * Math.cos(a), r * Math.sin(a) * 0.62, 0.95 - 0.7 * (k / 13), 1.1 - 0.4 * (k / 13)];
    },
  },
  /** A pen draws a square outline, then it fades out. */
  drafting: {
    n: 29,
    ms: 2800,
    still: 0.75,
    hot: i => i === 28,
    at: (i, t) => {
      const drawn = smooth(0, 0.7, t);
      const fade = 1 - smooth(0.82, 1, t);
      if (i === 28) return [...SQUARE(drawn), fade, 1.5];
      const u = i / 28;
      return [...SQUARE(u), 0.12 + 0.88 * smooth(u - 0.02, u, drawn) * fade];
    },
  },
  /** Dots drop in one by one to stack a pyramid. */
  building: {
    n: 15,
    ms: 3000,
    still: 0.75,
    hot: i => i === 14,
    at: (i, t) => {
      const [x, y] = BUILD[i]!;
      const start = (i / 15) * 0.6;
      const e = smooth(start, start + 0.08, t);
      return [x!, y! - (1 - e) * 0.3, e * (1 - smooth(0.86, 1, t))];
    },
  },
  /** Each cell of a grid flashes as it is checked, then stays lit. */
  testing: {
    n: 16,
    ms: 2600,
    still: 0.7,
    hot: i => i < 4,
    at: (i, t) => {
      const start = (i / 16) * 0.65;
      const flash = clamp01(1 - Math.abs(t - start - 0.03) / 0.05);
      const done = smooth(start, start + 0.04, t) * (1 - smooth(0.85, 1, t));
      return [
        -0.6 + 0.4 * (i % 4),
        -0.6 + 0.4 * Math.floor(i / 4),
        0.15 + 0.6 * done + 0.25 * flash,
        0.85 + 0.6 * flash,
      ];
    },
  },
  /** A lens magnifies a turning globe. */
  researching: {
    n: 48,
    ms: 4400,
    hot: i => i >= 36,
    at: (i, t) => {
      const cx = 0.16;
      const cy = 0.12;
      if (i < 36) {
        const [x, y, z] = sphere(i, 36, TAU * t);
        const near = clamp01(1.3 - Math.hypot(x * 0.7 - cx, y * 0.7 - cy) / 0.34);
        const [o, s] = depth(z);
        return [x * 0.7, y * 0.7, o * (0.35 + 0.65 * near), s * (1 + 0.5 * near)];
      }
      if (i < 46) {
        const a = (TAU * (i - 36)) / 10;
        return [cx + 0.34 * Math.cos(a), cy + 0.34 * Math.sin(a), 1, 0.9];
      }
      const r = 0.44 + 0.14 * (i - 46);
      return [cx + r * Math.SQRT1_2, cy + r * Math.SQRT1_2];
    },
  },
  /** Sparks burst outward from a glowing core. */
  exporting: {
    n: 25,
    ms: 2000,
    hot: i => i % 4 === 0,
    at: (i, t) => {
      if (i === 24) return [0, 0, 1, 1.5 + 0.3 * Math.sin(TAU * t)];
      const u = wrap(t + rand(i, 11));
      const a = rand(i, 12) * TAU;
      const r = 0.12 + 0.8 * u;
      return [r * Math.cos(a), r * Math.sin(a), (1 - u) ** 1.5, 1.2 - 0.6 * u];
    },
  },
  /** Sparks stream inward and feed a core. */
  importing: {
    n: 25,
    ms: 2000,
    hot: i => i === 24,
    at: (i, t) => {
      if (i === 24) return [0, 0, 1, 1.5 + 0.3 * Math.sin(TAU * t)];
      const u = wrap(t + rand(i, 16));
      const a = rand(i, 17) * TAU;
      const r = 0.92 - 0.8 * u;
      return [
        r * Math.cos(a),
        r * Math.sin(a),
        smooth(0, 0.2, u) * (1 - smooth(0.85, 1, u)),
        0.7 + 0.5 * u,
      ];
    },
  },
  /** Signals travel through a small neural network. */
  reasoning: {
    n: 40,
    ms: 2400,
    hot: i => i >= 34,
    at: (i, t) => {
      if (i < 10) {
        const [x, y] = NET[i]!;
        return [x!, y!, 0.55 + 0.45 * Math.max(0, Math.sin(TAU * (t * 2 + rand(i, 18)))), 1.3];
      }
      if (i < 34) {
        const [a, b] = NET_EDGES[i - 10]!;
        return [lerp(NET[a]![0]!, NET[b]![0]!, 0.5), lerp(NET[a]![1]!, NET[b]![1]!, 0.5), 0.2, 0.6];
      }
      const j = i - 34;
      const a = NET[j % 3]!;
      const b = NET[3 + ((j * 3 + 1) % 4)]!;
      const c = NET[7 + ((j * 2) % 3)]!;
      const u = wrap(t + j / 6);
      const [p, q] = u < 0.5 ? [a, b] : [b, c];
      const f = u < 0.5 ? u * 2 : u * 2 - 1;
      return [lerp(p[0]!, q[0]!, f), lerp(p[1]!, q[1]!, f), hump(u), 1.2];
    },
  },
  /** A little bug wiggles its legs and antennae. */
  debugging: {
    n: 33,
    ms: 1400,
    hot: i => i >= 12 && i < 17,
    at: (i, t) => {
      const bob = 0.03 * Math.sin(TAU * t * 2);
      if (i < 12) {
        const a = (TAU * i) / 12;
        return [0.26 * Math.cos(a), 0.08 + 0.34 * Math.sin(a) + bob];
      }
      if (i < 17) {
        const a = (TAU * (i - 12)) / 5;
        return [0.12 * Math.cos(a), -0.4 + 0.12 * Math.sin(a) + bob];
      }
      if (i < 29) {
        const leg = Math.floor((i - 17) / 2);
        const side = leg < 3 ? -1 : 1;
        const row = leg % 3;
        const phi =
          [-0.5, 0, 0.5][row]! +
          0.35 * Math.sin(TAU * t * 2 + (row + (side > 0 ? 1 : 0)) * Math.PI);
        const d = (i - 17) % 2 ? 0.27 : 0.14;
        return [
          side * (0.26 + Math.cos(phi) * d),
          [-0.12, 0.1, 0.32][row]! + Math.sin(phi) * d + bob,
          0.8,
          0.85,
        ];
      }
      const side = i < 31 ? -1 : 1;
      const d = (i - 29) % 2 ? 0.22 : 0.11;
      const phi = -Math.PI / 2 + side * (0.5 + 0.15 * Math.sin(TAU * t * 2));
      return [Math.cos(phi) * d, -0.52 + Math.sin(phi) * d + bob, 0.8, 0.8];
    },
  },
  /** A four-point sparkle breathes, with two small ones twinkling beside it. */
  generating: {
    n: 34,
    ms: 2200,
    hot: i => i >= 24,
    at: (i, t) => {
      if (i < 24) {
        const a = (TAU * i) / 24;
        const k = 0.82 + 0.18 * Math.sin(TAU * t);
        const sweep = 0.5 + 0.5 * Math.cos(a - TAU * t);
        return [0.78 * k * Math.cos(a) ** 3, 0.78 * k * Math.sin(a) ** 3, 0.4 + 0.6 * sweep];
      }
      const j = i - 24;
      const [cx, cy] = j < 5 ? [0.6, -0.6] : [-0.6, 0.6];
      const arm = j % 5;
      const tw = Math.max(0, Math.sin(TAU * (t + (j < 5 ? 0 : 0.5)))) ** 2;
      const off =
        arm === 0
          ? [0, 0]
          : [
              [0.1, 0],
              [-0.1, 0],
              [0, 0.1],
              [0, -0.1],
            ][arm - 1]!;
      return [cx + off[0]! * tw, cy + off[1]! * tw, tw, 0.6 + 0.6 * tw];
    },
  },
  /** A 3×3×3 cube turns while a wave of light passes through its layers. */
  rendering: {
    n: 27,
    ms: 3600,
    hot: i => i === 13,
    at: (i, t) => {
      const gx = (i % 3) - 1;
      const gy = (Math.floor(i / 3) % 3) - 1;
      const gz = Math.floor(i / 9) - 1;
      const [x, y, z] = rotate(gx * 0.5, gy * 0.5, gz * 0.5, TAU * t, 0.5);
      const glow = Math.max(0, Math.cos(TAU * (t * 2 - (gx + 1) / 3))) ** 2;
      const [o, s] = depth(z / 0.87);
      return [x, y, o * (0.35 + 0.65 * glow), s * (0.9 + 0.3 * glow)];
    },
  },
  /** Two rings orbit each other and merge into one. */
  merging: {
    n: 20,
    ms: 2800,
    hot: i => i >= 10,
    at: (i, t) => {
      const side = i < 10 ? 1 : -1;
      const d = 0.42 * (0.5 + 0.5 * Math.cos(TAU * t));
      const A = TAU * t;
      const a = (TAU * (i % 10)) / 10 + TAU * t * 2;
      return [
        side * d * Math.cos(A) + 0.22 * Math.cos(a),
        side * d * Math.sin(A) + 0.22 * Math.sin(a),
        0.85,
      ];
    },
  },
  /** Five bars of dots jitter, then settle on their values. */
  training: {
    n: 30,
    ms: 2600,
    hot: i => i % 5 === 3,
    at: (i, t) => {
      const c = i % 5;
      const r = Math.floor(i / 5);
      const amp = 0.35 * (0.5 + 0.5 * Math.cos(TAU * t));
      const level = [0.35, 0.7, 0.5, 0.9, 0.6][c]! + amp * Math.sin(TAU * t * 3 + c * 1.7);
      const on = clamp01((level - (r + 0.5) / 6) * 8 + 0.5);
      return [-0.72 + 0.36 * c, 0.75 - 0.3 * r, 0.12 + 0.88 * on, 0.8 + 0.3 * on];
    },
  },
  /** Sound on the left turns into lines of text on the right. */
  transcribing: {
    n: 33,
    ms: 3000,
    still: 0.7,
    hot: i => i < 15,
    at: (i, t) => {
      if (i < 15) {
        const c = i % 3;
        const r = Math.floor(i / 3);
        const h = 0.3 + 0.7 * Math.abs(Math.sin(TAU * t * 2 + c * 1.1));
        const on = clamp01(h * 3 - Math.abs(r - 2));
        return [-0.82 + 0.2 * c, -0.6 + 0.3 * r, 0.12 + 0.88 * on];
      }
      const k = i - 15;
      const at = (k / 18) * 0.75;
      const on = smooth(at, at + 0.03, t) * (1 - smooth(0.86, 1, t));
      return [-0.12 + 0.18 * (k % 6), -0.4 + 0.4 * Math.floor(k / 6), 0.12 + 0.88 * on];
    },
  },
  /** A loose cloud of dots tightens into a perfect globe. */
  optimizing: {
    n: 48,
    ms: 3200,
    at: (i, t) => {
      const jit = (rand(i, 13) * 2 - 1) * 0.4 * (0.5 + 0.5 * Math.cos(TAU * t));
      const [x, y, z] = sphere(i, 48, TAU * t);
      const r = 0.76 * (1 + jit);
      return [x * r, y * r, ...depth(z)];
    },
  },
  /** Cards of dots slide forward one after another. */
  indexing: {
    n: 27,
    ms: 2400,
    hot: i => i < 9,
    at: (i, t) => {
      const z = wrap(t + Math.floor(i / 9) / 3);
      const s = 0.5 + 0.5 * z;
      const gx = (i % 3) - 1;
      const gy = (Math.floor(i / 3) % 3) - 1;
      return [(gx - gy) * 0.32 * s, -0.35 + 0.7 * z + (gx + gy) * 0.14 * s, hump(z), 0.6 + 0.5 * z];
    },
  },
  /** A wireframe globe of latitudes and meridians, equator highlighted. */
  mapping: {
    n: 60,
    ms: 5200,
    hot: i => i >= 12 && i < 24,
    at: (i, t) => {
      let p: readonly [number, number, number];
      if (i < 36) {
        const y = [-0.5, 0, 0.5][Math.floor(i / 12)]!;
        const r = Math.sqrt(1 - y * y);
        const a = (TAU * (i % 12)) / 12;
        p = [r * Math.cos(a), y, r * Math.sin(a)];
      } else {
        const m = Math.floor((i - 36) / 8);
        const psi = (TAU * ((i - 36) % 8)) / 8 + Math.PI / 8;
        const phi = (m * Math.PI) / 3;
        p = [Math.cos(psi) * Math.cos(phi), Math.sin(psi), Math.cos(psi) * Math.sin(phi)];
      }
      const [x, y, z] = rotate(p[0], p[1], p[2], TAU * t, 0.35);
      return [x * 0.82, y * 0.82, ...depth(z)];
    },
  },
  /** A scanner beam sweeps a block of dots. */
  scanning: {
    n: 52,
    ms: 2000,
    hot: i => i >= 45,
    at: (i, t) => {
      const bx = 0.78 * Math.sin(TAU * t);
      if (i < 45) {
        const x = -0.8 + 0.2 * (i % 9);
        const near = clamp01(1 - Math.abs(x - bx) / 0.25);
        return [x, -0.6 + 0.3 * Math.floor(i / 9), 0.15 + 0.85 * near, 0.8 + 0.4 * near];
      }
      return [bx, -0.75 + 0.25 * (i - 45), 0.9, 0.9];
    },
  },
  /** Dots fall into a funnel; only some make it through. */
  filtering: {
    n: 22,
    ms: 2400,
    hot: i => i >= 10 && (i - 10) % 3 === 0,
    at: (i, t) => {
      if (i < 10) {
        const side = i < 5 ? -1 : 1;
        const f = (i % 5) / 4;
        return [side * lerp(0.8, 0.12, f), lerp(-0.55, 0.15, f), 0.35, 0.8];
      }
      const j = i - 10;
      const u = wrap(t + j / 12);
      const x = lerp((rand(j, 14) * 2 - 1) * 0.7, 0, smooth(0.15, 0.5, u));
      const fadeIn = smooth(0, 0.1, u);
      const o =
        j % 3 === 0 ? fadeIn * (1 - smooth(0.9, 1, u)) : fadeIn * (1 - smooth(0.45, 0.55, u));
      return [x, -0.85 + 1.7 * u, o];
    },
  },
  /** Arcs broadcast upward from a source, one after another. */
  publishing: {
    n: 22,
    ms: 1800,
    hot: i => i === 21,
    at: (i, t) => {
      if (i === 21) return [0, 0.5, 1, 1.4 + 0.3 * Math.sin(TAU * t)];
      const ring = i < 5 ? 0 : i < 12 ? 1 : 2;
      const k = ring === 0 ? i : ring === 1 ? i - 5 : i - 12;
      const count = [5, 7, 9][ring]!;
      const r = [0.3, 0.55, 0.8][ring]!;
      const a = (-150 + (120 * k) / (count - 1)) * (Math.PI / 180);
      const u = wrap(t - ring * 0.2);
      const g = u < 0.45 ? hump(u / 0.45) : 0;
      return [r * Math.cos(a), 0.5 + r * Math.sin(a), 0.15 + 0.85 * g, 0.8 + 0.3 * g];
    },
  },
  /** A gear turns while its hub spins the other way. */
  processing: {
    n: 38,
    ms: 3000,
    hot: i => i >= 30,
    at: (i, t) => {
      const spin = TAU * t;
      if (i < 18) {
        const a = (TAU * i) / 18 + spin;
        return [0.6 * Math.cos(a), 0.6 * Math.sin(a), 0.8];
      }
      if (i < 30) {
        const a = (TAU * Math.floor((i - 18) / 2)) / 6 + spin;
        const r = (i - 18) % 2 ? 0.9 : 0.76;
        return [r * Math.cos(a), r * Math.sin(a), 0.8];
      }
      const a = (TAU * (i - 30)) / 8 - spin * 2;
      return [0.28 * Math.cos(a), 0.28 * Math.sin(a), 0.4 + (0.6 * (i - 30)) / 7];
    },
  },
  /** Drops fall into a tray. */
  downloading: {
    n: 17,
    ms: 1800,
    hot: i => i >= 9,
    at: (i, t) => {
      if (i < 9) return [-0.6 + 0.15 * i, 0.7, 0.5, 0.9];
      const j = i - 9;
      const u = wrap(t + j / 8);
      return [
        (rand(j, 15) * 2 - 1) * 0.25,
        -0.8 + 1.45 * u,
        smooth(0, 0.1, u) * (1 - smooth(0.85, 1, u)),
      ];
    },
  },
};

type Path = (u: number) => readonly [number, number];
const rose =
  (k: number): Path =>
  u => {
    const a = TAU * u;
    const r = 0.88 * Math.cos(k * a);
    return [r * Math.cos(a), r * Math.sin(a)];
  };
/** A circle carved by a k-fold loop: the trail curls into k small petals as it goes round. */
const bloom =
  (k: number): Path =>
  u => {
    const a = TAU * u;
    return [
      0.6 * Math.cos(a) + 0.28 * Math.cos((1 - k) * a),
      0.6 * Math.sin(a) + 0.28 * Math.sin((1 - k) * a),
    ];
  };
const S = 0.88;
/** Each curve is a closed path u ∈ [0, 1) → [x, y] plus how long one lap takes and how tight the trail is. */
const CURVES: Record<DotLoaderCurve, { path: Path; ms: number; gap?: number }> = {
  'rose-two': { path: rose(2), ms: 3000 },
  'rose-three': { path: rose(3), ms: 2600 },
  'rose-four': { path: rose(4), ms: 3600, gap: 0.008 },
  'rose-five': { path: rose(5), ms: 3000 },
  'rose-orbit': {
    path: u => {
      const a = TAU * u;
      const r = 0.62 + 0.26 * Math.cos(7 * a);
      return [r * Math.cos(a), r * Math.sin(a)];
    },
    ms: 4200,
    gap: 0.008,
  },
  'bloom-five': { path: bloom(5), ms: 3600, gap: 0.008 },
  'bloom-seven': { path: bloom(7), ms: 4200, gap: 0.007 },
  'bloom-nine': { path: bloom(9), ms: 4800, gap: 0.006 },
  lissajous: { path: u => [S * Math.sin(3 * TAU * u), S * Math.sin(2 * TAU * u)], ms: 3200 },
  'lissajous-knot': {
    path: u => [S * Math.sin(3 * TAU * u + Math.PI / 2), S * Math.sin(4 * TAU * u)],
    ms: 4000,
    gap: 0.008,
  },
  lemniscate: {
    path: u => {
      const a = TAU * u;
      const k = 1 + Math.sin(a) ** 2;
      return [(S * Math.cos(a)) / k, (S * Math.sin(a) * Math.cos(a)) / k];
    },
    ms: 2400,
  },
  hypotrochoid: {
    path: u => {
      const a = 3 * TAU * u;
      return [
        ((2 * Math.cos(a) + 5 * Math.cos((2 * a) / 3)) / 7) * S,
        ((2 * Math.sin(a) - 5 * Math.sin((2 * a) / 3)) / 7) * S,
      ];
    },
    ms: 5200,
    gap: 0.005,
  },
  epitrochoid: {
    path: u => {
      const a = TAU * u;
      return [
        ((4 * Math.cos(a) - 3 * Math.cos(4 * a)) / 7) * S,
        ((4 * Math.sin(a) - 3 * Math.sin(4 * a)) / 7) * S,
      ];
    },
    ms: 3600,
    gap: 0.008,
  },
  cardioid: {
    path: u => {
      const a = TAU * u;
      const r = 1 - Math.cos(a);
      const k = S / 1.3;
      return [r * Math.sin(a) * k, -(r * Math.cos(a) + 0.875) * k];
    },
    ms: 2600,
  },
  astroid: { path: u => [S * Math.cos(TAU * u) ** 3, S * Math.sin(TAU * u) ** 3], ms: 2600 },
  deltoid: {
    path: u => {
      const a = TAU * u;
      return [
        ((2 * Math.cos(a) + Math.cos(2 * a)) / 3) * S,
        ((2 * Math.sin(a) - Math.sin(2 * a)) / 3) * S,
      ];
    },
    ms: 2400,
  },
  butterfly: {
    path: u => {
      const a = TAU * u;
      const r = (Math.exp(Math.sin(a)) - 2 * Math.cos(4 * a)) / 4.72;
      return [r * Math.cos(a) * S, -r * Math.sin(a) * S + 0.2];
    },
    ms: 4000,
    gap: 0.008,
  },
  trefoil: {
    path: u => {
      const a = TAU * u;
      return [
        ((Math.sin(a) + 2 * Math.sin(2 * a)) / 3) * S,
        ((Math.cos(a) - 2 * Math.cos(2 * a)) / 3) * S,
      ];
    },
    ms: 3000,
  },
  heart: {
    path: u => {
      const a = TAU * u;
      const y = 13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a);
      return [(16 * Math.sin(a) ** 3) / 18.5, -y / 18.5 - 0.08];
    },
    ms: 2600,
  },
  spiral: {
    path: u => {
      const r = 0.86 * Math.sin(Math.PI * u);
      return [r * Math.cos(3 * TAU * u), r * Math.sin(3 * TAU * u)];
    },
    ms: 3200,
    gap: 0.008,
  },
};

const GUIDE = 40;
const TRAIL = 22;
/** A glowing stroke traces the curve over a faint guide of the whole path; only the stroke moves. */
const trace = ({ path, ms, gap = 0.011 }: { path: Path; ms: number; gap?: number }): Pattern => ({
  n: GUIDE + TRAIL,
  ms,
  dot: 1.1,
  hot: i => i === GUIDE,
  at: (i, t) => {
    if (i < GUIDE) return [...path(i / GUIDE), 0.13, 0.7];
    const k = (i - GUIDE) / TRAIL;
    return [...path(wrap(t - k * TRAIL * gap)), 1 - 0.85 * k, 1.35 - 0.75 * k];
  },
});

/** A 5×5 bitmap: rows separated by "/", digits are brightness 1–9, "." is off. */
const bitmap = (rows: string) => {
  const cells = rows.replace(/\//g, '');
  return (c: number, r: number) => {
    const ch = cells[r * 5 + c] ?? '.';
    return ch === '.' ? 0 : Number(ch) / 9;
  };
};
/** Pixel glyphs: square cells in a 5×5 grid that step through `frames` frames, all in the accent colour. */
const pixel = (
  frames: number,
  ms: number,
  on: (c: number, r: number, f: number) => number,
  still = 0.6
): Pattern => ({
  n: 25,
  ms,
  still,
  dot: 3,
  square: true,
  hot: () => true,
  at: (i, t) => {
    const c = i % 5;
    const r = Math.floor(i / 5);
    return [
      -0.72 + 0.36 * c,
      -0.72 + 0.36 * r,
      on(c, r, Math.min(frames - 1, Math.floor(wrap(t) * frames))),
    ];
  },
});
const frames = (list: string[]) => {
  const maps = list.map(bitmap);
  return (c: number, r: number, f: number) => maps[f]!(c, r);
};
/** Clockwise walk round the 5×5 border, for `pixel-loading`. */
const RIM = [
  ...[0, 1, 2, 3, 4].map(c => [c, 0]),
  ...[1, 2, 3, 4].map(r => [4, r]),
  ...[3, 2, 1, 0].map(c => [c, 4]),
  ...[3, 2, 1].map(r => [0, r]),
];
const WRITE_ROWS = [5, 3, 4];
const CHECK_CELLS = [
  [0, 2],
  [1, 3],
  [2, 2],
  [3, 1],
  [4, 0],
];
const ARROW = ['..9..', '..9..', '9.9.9', '.999.', '..9..'];
const shifted = (rows: string[], offset: number) => (c: number, r: number) => {
  const row = rows[r - offset];
  return row && row[c] !== '.' ? 1 : 0;
};
const PIXELS: Record<DotLoaderPixel, Pattern> = {
  thinking: pixel(
    4,
    1600,
    frames([
      '.6.6./69996/.9.9./69996/.6.6.',
      '..6../..9../69996/..9../..6..',
      '9...9/.6.6./..9../.6.6./9...9',
      '..6../..9../69996/..9../..6..',
    ])
  ),
  searching: pixel(
    4,
    1600,
    frames([
      '999../9.9../999../...7./....5',
      '.999./.9.9./.999./....7/.....',
      '999../9.9../999../...7./....5',
      '...../999../9.9../999../...7.',
    ])
  ),
  writing: pixel(16, 2400, (c, r, f) => {
    if (r % 2) return 0;
    const row = r / 2;
    const len = WRITE_ROWS[row]!;
    const order = WRITE_ROWS.slice(0, row).reduce((s, n) => s + n, 0) + c;
    return c < len && order < f ? (order === f - 1 ? 1 : 0.65) : 0;
  }),
  code: pixel(2, 1000, frames(['9..../.9.../..9../.9.../9..99', '9..../.9.../..9../.9.../9....'])),
  asking: pixel(
    2,
    1200,
    frames(['.999./9...9/..99./...../..9..', '.777./7...7/..77./...../..3..'])
  ),
  loading: pixel(16, 1400, (c, r, f) => {
    const p = RIM.findIndex(([x, y]) => x === c && y === r);
    if (p < 0) return 0;
    return [1, 0.65, 0.4, 0.2][(f - p + 16) % 16] ?? 0;
  }),
  heart: pixel(
    6,
    1300,
    frames([
      '.9.9./99999/99999/.999./..9..',
      '...../.7.7./.777./..7../.....',
      '.9.9./99999/99999/.999./..9..',
      '...../.7.7./.777./..7../.....',
      '...../.7.7./.777./..7../.....',
      '...../.7.7./.777./..7../.....',
    ])
  ),
  check: pixel(
    9,
    1800,
    (c, r, f) => {
      const k = CHECK_CELLS.findIndex(([x, y]) => x === c && y === r);
      return k >= 0 && k < f && f < 8 ? 1 : 0;
    },
    0.7
  ),
  download: pixel(5, 1100, (c, r, f) => shifted(ARROW, f - 2)(c, r)),
  upload: pixel(5, 1100, (c, r, f) => shifted([...ARROW].reverse(), 2 - f)(c, r)),
  sparkle: pixel(
    4,
    1400,
    frames([
      '...../..6../.696./..6../.....',
      '..6../..9../69996/..9../..6..',
      '6...6/..9../.999./..9../6...6',
      '..6../..9../69996/..9../..6..',
    ])
  ),
  signal: pixel(7, 1800, (c, r, f) => (f > c && 4 - r < c + 1 ? 0.5 + 0.1 * c : 0), 0.9),
};

/** 5×5 grid cell i → column, row and position. */
const cell = (i: number) => {
  const c = i % 5;
  const r = Math.floor(i / 5);
  return { c, r, x: -0.7 + 0.35 * c, y: -0.7 + 0.35 * r };
};
/** Visit orders through the grid: a back-and-forth snake and an inward spiral. */
const SNAKE = Array.from({ length: 25 }, (_, i) => {
  const { c, r } = cell(i);
  return r * 5 + (r % 2 ? 4 - c : c);
});
const SPIRAL = (() => {
  const order = new Array<number>(25);
  let [c, r, dc, dr] = [0, 0, 1, 0];
  const seen = new Set<number>();
  for (let k = 0; k < 25; k++) {
    order[r * 5 + c] = k;
    seen.add(r * 5 + c);
    const [nc, nr] = [c + dc, r + dr];
    if (nc < 0 || nc > 4 || nr < 0 || nr > 4 || seen.has(nr * 5 + nc)) [dc, dr] = [-dr, dc];
    [c, r] = [c + dc, r + dr];
  }
  return order;
})();
/** A grid motion maps a cell to its glow (0–1) at time t. */
const lit = (
  glow: (i: number, t: number) => number,
  ms: number,
  opts: Partial<Pattern> = {}
): Pattern => ({
  n: 25,
  ms,
  ...opts,
  at: (i, t) => {
    const g = glow(i, t);
    const { x, y } = cell(i);
    return [x, y, 0.14 + 0.86 * g, 0.7 + 0.45 * g];
  },
});
const GRIDS: Record<DotLoaderGrid, Pattern> = {
  ripple: lit(
    (i, t) => {
      const { x, y } = cell(i);
      return Math.max(0, Math.cos(TAU * (t - Math.hypot(x, y) * 0.55))) ** 2;
    },
    1800,
    { hot: i => i === 12 }
  ),
  diagonal: lit((i, t) => {
    const { c, r } = cell(i);
    return Math.max(0, Math.sin(TAU * (t - (c + r) / 10))) ** 3;
  }, 1600),
  rain: lit((i, t) => {
    const { c, r } = cell(i);
    return clamp01(1 - wrap(t + rand(c, 8) - r / 6) / 0.35);
  }, 1400),
  snake: lit((i, t) => clamp01(1 - wrap(t - SNAKE[i]! / 25) / 0.3), 2400, { hot: i => i === 0 }),
  spiral: lit(
    (i, t) =>
      smooth((SPIRAL[i]! / 25) * 0.45, (SPIRAL[i]! / 25) * 0.45 + 0.04, t) *
      (1 - smooth(0.88, 1, t)),
    3000,
    { hot: i => SPIRAL[i] === 24, still: 0.6 }
  ),
  checker: lit((i, t) => {
    const { c, r } = cell(i);
    const s = smooth(0.2, 0.3, t) - smooth(0.7, 0.8, t);
    return (c + r) % 2 ? s : 1 - s;
  }, 1600),
  scan: lit((i, t) => {
    const { r } = cell(i);
    return Math.max(0, 1 - Math.abs(4.8 * hump(t) - r));
  }, 1800),
  cross: lit(
    (i, t) => {
      const { c, r } = cell(i);
      const s = smooth(0.35, 0.5, t) - smooth(0.85, 1, t);
      const plus = c === 2 || r === 2 ? 1 : 0;
      const x = c === r || c + r === 4 ? 1 : 0;
      return lerp(plus, x, s);
    },
    2200,
    { hot: i => i === 12 }
  ),
  rings: lit(
    (i, t) => {
      const { c, r } = cell(i);
      const ring = Math.max(Math.abs(c - 2), Math.abs(r - 2));
      const u = wrap(t - ring * 0.2);
      return u < 0.4 ? hump(u / 0.4) : 0;
    },
    1600,
    { hot: i => i === 12 }
  ),
};

const PATTERNS = {
  ...AI,
  ...Object.fromEntries((Object.keys(CURVES) as DotLoaderCurve[]).map(c => [c, trace(CURVES[c])])),
  ...Object.fromEntries(
    (Object.keys(PIXELS) as DotLoaderPixel[]).map(p => [`pixel-${p}`, PIXELS[p]])
  ),
  ...Object.fromEntries((Object.keys(GRIDS) as DotLoaderGrid[]).map(g => [`grid-${g}`, GRIDS[g]])),
} as Record<DotLoaderVariant, Pattern>;

export const DOT_LOADER_VARIANTS = Object.keys(PATTERNS) as DotLoaderVariant[];
export const DOT_LOADER_AI_VARIANTS = Object.keys(AI) as DotLoaderAiVariant[];
export const DOT_LOADER_CURVES = Object.keys(CURVES) as DotLoaderCurve[];
export const DOT_LOADER_PIXELS = Object.keys(PIXELS) as DotLoaderPixel[];
export const DOT_LOADER_GRIDS = Object.keys(GRIDS) as DotLoaderGrid[];

function useReduceMotion() {
  const [reduce, setReduce] = useState(false);
  useEffect(() => {
    let alive = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then(r => alive && setReduce(r))
      .catch(() => {});
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduce);
    return () => {
      alive = false;
      sub.remove();
    };
  }, []);
  return reduce;
}

/** Looping value 0 → 1 on the native driver; every dot interpolates the same clock. */
function useLoop(duration: number, running: boolean) {
  const [v] = useState(() => new Animated.Value(0));
  useEffect(() => {
    v.setValue(0);
    if (!running) return;
    // Web has no native driver, and Animated.loop then plays a native-driver timing only once.
    const loop = Animated.loop(
      Animated.timing(v, {
        toValue: 1,
        duration,
        easing: Easing.linear,
        useNativeDriver: Platform.OS !== 'web',
      })
    );
    loop.start();
    return () => loop.stop();
  }, [v, duration, running]);
  return v;
}

type Value = number | Animated.AnimatedInterpolation<number>;

/**
 * Samples a pattern into one interpolation per dot property, all driven by `t` on the native driver.
 * A property that never changes stays a plain number, so static parts cost nothing.
 */
function track(t: Animated.Value, samples: number[]): Value {
  const first = samples[0]!;
  if (samples.every(s => Math.abs(s - first) < 1e-4)) return first;
  return t.interpolate({
    inputRange: samples.map((_, k) => k / (samples.length - 1)),
    outputRange: samples,
  });
}

/** Label whose trailing dots fade in one after another ("Thinking..."), on the same kind of loop as the dots. */
function Ellipsis({
  text,
  reduce,
  style,
}: {
  text: string;
  reduce: boolean;
  style: StyleProp<TextStyle>;
}) {
  const t = useLoop(1400, !reduce);
  const base = text.replace(/(…|\.{1,3})\s*$/, '');
  return (
    <View style={styles.ellipsis}>
      <Text style={style}>{base}</Text>
      {[0, 1, 2].map(k => (
        <Animated.Text
          key={k}
          style={[
            style,
            {
              opacity: reduce
                ? 1
                : t.interpolate({
                    inputRange: [0, 0.15 + k * 0.18, 0.3 + k * 0.18, 0.85, 1],
                    outputRange: [0, 0, 1, 1, 0],
                  }),
            },
          ]}
        >
          .
        </Animated.Text>
      ))}
    </View>
  );
}

/**
 * 91 loaders made of tiny dots: 50 AI states (a turning globe for thinking, a lens over a globe for
 * researching, a bug wiggling for debugging…), 20 glowing curve trails (roses, Lissajous, spirograph),
 * 12 pixel glyphs and 9 grid patterns. Each is one function of time, sampled once and played on the
 * native driver.
 */
export function DotLoader({ variant = 'thinking', label, ...rest }: DotLoaderProps) {
  const name = PATTERNS[variant] ? variant : 'thinking';
  return (
    <DotMatrix
      pattern={PATTERNS[name]}
      label={label ?? name.charAt(0).toUpperCase() + name.slice(1).replace(/-/g, ' ')}
      {...rest}
    />
  );
}

export interface DotMatrixProps extends Omit<DotLoaderProps, 'variant'> {
  pattern: DotPattern;
}

/** Plays any dot pattern: the renderer behind DotLoader, for loaders built on this one (Scene Loader). */
export function DotMatrix({
  pattern,
  size = 'md',
  color,
  accent,
  speed = 1,
  label,
  labelPosition = 'none',
  style,
  className,
}: DotMatrixProps) {
  const { colors, font, radius } = useKit();
  const reduce = useReduceMotion();
  const px = typeof size === 'number' ? size : SIZES[size];
  const t = useLoop(pattern.ms / Math.max(0.1, speed), !reduce);
  const R = (px / 2) * 0.9;
  const d = Math.max(1.5, px * 0.05 * (pattern.dot ?? 1));
  const dotColor = color ?? colors.foreground;
  const hotColor = accent ?? colors.accent;

  const dots = useMemo(
    () =>
      Array.from({ length: pattern.n }, (_, i) => {
        const frames = reduce
          ? [pattern.at(i, pattern.still ?? 0.6)]
          : Array.from({ length: (pattern.steps ?? STEPS) + 1 }, (__, k) =>
              pattern.at(i, k / (pattern.steps ?? STEPS))
            );
        return {
          i,
          hot: pattern.hot?.(i) ?? false,
          x: track(
            t,
            frames.map(f => f[0] * R)
          ),
          y: track(
            t,
            frames.map(f => f[1] * R)
          ),
          o: track(
            t,
            frames.map(f => f[2] ?? 1)
          ),
          s: track(
            t,
            frames.map(f => f[3] ?? 1)
          ),
        };
      }).sort((a, b) => Number(a.hot) - Number(b.hot)), // highlights draw on top
    [pattern, t, R, reduce]
  );

  const body = (
    <View style={{ width: px, height: px }}>
      {dots.map(p => (
        <Animated.View
          key={p.i}
          style={[
            styles.dot,
            {
              width: d,
              height: d,
              borderRadius: pattern.square ? radius.scale(d * 0.2) : d / 2,
              left: px / 2 - d / 2,
              top: px / 2 - d / 2,
              backgroundColor: p.hot ? hotColor : dotColor,
              opacity: p.o,
              transform: [{ translateX: p.x }, { translateY: p.y }, { scale: p.s }],
            },
          ]}
        />
      ))}
    </View>
  );

  const showLabel = labelPosition !== 'none' && !!label;
  return (
    <View
      {...cnProps(className)}
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      accessibilityState={{ busy: true }}
      style={[
        styles.root,
        showLabel && (labelPosition === 'bottom' ? styles.column : styles.row),
        style,
      ]}
    >
      {body}
      {showLabel ? (
        <Ellipsis
          text={label}
          reduce={reduce}
          style={[
            styles.label,
            font.family ? { fontFamily: font.family } : null,
            { color: colors.mutedForeground, fontSize: Math.max(12, Math.min(15, px * 0.2)) },
          ]}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', gap: 10 },
  column: { flexDirection: 'column', gap: 10 },
  dot: { position: 'absolute' },
  label: { fontWeight: '400', letterSpacing: 0.3, flexShrink: 1 },
  ellipsis: { flexDirection: 'row', alignItems: 'baseline', flexShrink: 1 },
});
