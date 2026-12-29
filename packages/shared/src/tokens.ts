import type { DesignToken } from './types.js';

/**
 * Default 54-token design system mirroring the observed runtime structure:
 * 20 color, 2 fontFamily, 9 fontSize, 5 fontWeight, 3 lineHeight,
 * 8 spacing, 4 radius, 2 breakpoint (API-only), 1 container (API-only).
 */
export const DEFAULT_DESIGN_TOKENS: DesignToken[] = [
  // color (20)
  { name: '--color-canvas', type: 'color', value: '#f4f6f3' },
  { name: '--color-surface', type: 'color', value: '#ffffff' },
  { name: '--color-surface-muted', type: 'color', value: '#f0f3ee' },
  { name: '--color-border', type: 'color', value: '#dfe5db' },
  { name: '--color-border-strong', type: 'color', value: '#c3cdbd' },
  { name: '--color-text', type: 'color', value: '#16211a' },
  { name: '--color-text-muted', type: 'color', value: '#5d6b60' },
  { name: '--color-primary', type: 'color', value: '#166534' },
  { name: '--color-primary-hover', type: 'color', value: '#14532d' },
  { name: '--color-primary-soft', type: 'color', value: '#e3f0e6' },
  { name: '--color-on-primary', type: 'color', value: '#ffffff' },
  { name: '--color-success', type: 'color', value: '#1c6b3f' },
  { name: '--color-success-soft', type: 'color', value: '#e3f0e6' },
  { name: '--color-danger', type: 'color', value: '#b0362d' },
  { name: '--color-danger-soft', type: 'color', value: '#fbe9e6' },
  { name: '--color-warning', type: 'color', value: '#8a5a07' },
  { name: '--color-warning-soft', type: 'color', value: '#fdf1d8' },
  { name: '--color-chart-income', type: 'color', value: '#2f9e63' },
  { name: '--color-chart-expense', type: 'color', value: '#d1603d' },
  { name: '--color-focus', type: 'color', value: '#166534' },

  // fontFamily (2)
  { name: '--font-body', type: 'fontFamily', value: "'Manrope', system-ui, -apple-system, 'Segoe UI', sans-serif" },
  { name: '--font-display', type: 'fontFamily', value: "'Manrope', system-ui, -apple-system, 'Segoe UI', sans-serif" },

  // fontSize (9)
  { name: '--text-heading-lg', type: 'fontSize', value: '28px' },
  { name: '--text-heading-md', type: 'fontSize', value: '20px' },
  { name: '--text-heading-sm', type: 'fontSize', value: '16px' },
  { name: '--text-body-lg', type: 'fontSize', value: '16px' },
  { name: '--text-body-md', type: 'fontSize', value: '15px' },
  { name: '--text-body-sm', type: 'fontSize', value: '13px' },
  { name: '--text-label-md', type: 'fontSize', value: '13px' },
  { name: '--text-caption', type: 'fontSize', value: '12px' },
  { name: '--text-display', type: 'fontSize', value: '40px' },

  // fontWeight (5)
  { name: '--weight-regular', type: 'fontWeight', value: '400' },
  { name: '--weight-medium', type: 'fontWeight', value: '500' },
  { name: '--weight-semibold', type: 'fontWeight', value: '600' },
  { name: '--weight-bold', type: 'fontWeight', value: '700' },
  { name: '--weight-extrabold', type: 'fontWeight', value: '800' },

  // lineHeight (3)
  { name: '--leading-tight', type: 'lineHeight', value: '1.2' },
  { name: '--leading-normal', type: 'lineHeight', value: '1.5' },
  { name: '--leading-display', type: 'lineHeight', value: '1.1' },

  // spacing (8)
  { name: '--space-1', type: 'spacing', value: '4px' },
  { name: '--space-2', type: 'spacing', value: '8px' },
  { name: '--space-3', type: 'spacing', value: '12px' },
  { name: '--space-4', type: 'spacing', value: '16px' },
  { name: '--space-5', type: 'spacing', value: '20px' },
  { name: '--space-6', type: 'spacing', value: '24px' },
  { name: '--space-8', type: 'spacing', value: '32px' },
  { name: '--space-10', type: 'spacing', value: '40px' },

  // radius (4)
  { name: '--radius-sm', type: 'radius', value: '8px' },
  { name: '--radius-card', type: 'radius', value: '14px' },
  { name: '--radius-lg', type: 'radius', value: '20px' },
  { name: '--radius-pill', type: 'radius', value: '999px' },

  // breakpoint (2, API-only)
  { name: '--breakpoint-tablet', type: 'breakpoint', value: '640px' },
  { name: '--breakpoint-desktop', type: 'breakpoint', value: '1024px' },

  // container (1, API-only)
  { name: '--container-content', type: 'container', value: '1200px' },
];

export const UI_VISIBLE_TOKEN_TYPES = new Set([
  'color',
  'fontFamily',
  'fontSize',
  'fontWeight',
  'lineHeight',
  'spacing',
  'radius',
]);

export function renderTokensCss(tokens: DesignToken[]): string {
  const lines = tokens.map((t) => `  ${t.name}: ${t.value};`);
  return `:root {\n${lines.join('\n')}\n}\nhtml { font-family: var(--font-body, system-ui, sans-serif); }\nbutton, input, select, textarea { font: inherit; }\n`;
}

export function applyTokenDeltas(current: DesignToken[], deltas: DesignToken[]): DesignToken[] {
  const map = new Map(current.map((t) => [t.name, { ...t }]));
  for (const delta of deltas) {
    map.set(delta.name, { ...delta });
  }
  return Array.from(map.values());
}
