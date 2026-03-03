// ============================================================
// AUTONOMOUS FACTORY — Design System Generator
// Derives a cohesive, distinctive design system from the PRD,
// product name, and target audience. Produces CSS variables,
// typography choices, and component tokens that the Frontend
// Dev Agent uses to ensure visual consistency.
//
// Follows the frontend-design skill: bold aesthetic direction,
// distinctive fonts, no generic AI slop.
// ============================================================

import { PRD } from "../../shared/types";

export interface DesignSystem {
  name: string;
  aesthetic: string;           // e.g. "Dark industrial with sharp accents"
  colorPalette: ColorPalette;
  typography: Typography;
  spacing: SpacingScale;
  tokens: DesignTokens;
  cssVariables: string;        // Full :root { ... } block
  tailwindConfig: string;      // tailwind.config.ts extension
}

export interface ColorPalette {
  background: string;
  surface: string;
  surfaceElevated: string;
  primary: string;
  primaryHover: string;
  secondary: string;
  accent: string;
  text: string;
  textMuted: string;
  textInverse: string;
  border: string;
  borderSubtle: string;
  success: string;
  warning: string;
  error: string;
  info: string;
}

export interface Typography {
  displayFont: string;         // Google Fonts name
  bodyFont: string;
  monoFont: string;
  displayImport: string;       // CSS @import or next/font config
  bodyImport: string;
  scale: {
    xs: string;
    sm: string;
    base: string;
    lg: string;
    xl: string;
    "2xl": string;
    "3xl": string;
    "4xl": string;
    "5xl": string;
  };
}

export interface SpacingScale {
  xs: string;
  sm: string;
  md: string;
  lg: string;
  xl: string;
  "2xl": string;
  "3xl": string;
}

export interface DesignTokens {
  borderRadius: string;
  borderRadiusLg: string;
  borderRadiusFull: string;
  shadowSm: string;
  shadowMd: string;
  shadowLg: string;
  transitionFast: string;
  transitionBase: string;
  transitionSlow: string;
}

// ─── Aesthetic Profiles ──────────────────────────────────────
// Each profile has a distinct, opinionated visual identity.
// Selected based on product signals from the PRD.

type AestheticKey =
  | "dark_technical"
  | "clean_professional"
  | "bold_consumer"
  | "minimal_editorial"
  | "warm_creative"
  | "sharp_fintech";

interface AestheticProfile {
  name: string;
  description: string;
  colors: ColorPalette;
  typography: Pick<Typography, "displayFont" | "bodyFont" | "monoFont">;
  tokens: DesignTokens;
}

const AESTHETIC_PROFILES: Record<AestheticKey, AestheticProfile> = {
  dark_technical: {
    name: "Dark Technical",
    description: "Dark industrial theme with sharp monochromatic accents. For developer tools, dashboards, APIs.",
    colors: {
      background: "#0a0c0f",
      surface: "#13171c",
      surfaceElevated: "#1c2128",
      primary: "#00d4aa",
      primaryHover: "#00f0c2",
      secondary: "#7c8cf8",
      accent: "#ff6b35",
      text: "#e6edf3",
      textMuted: "#7d8590",
      textInverse: "#0a0c0f",
      border: "#30363d",
      borderSubtle: "#21262d",
      success: "#3fb950",
      warning: "#d29922",
      error: "#f85149",
      info: "#58a6ff",
    },
    typography: {
      displayFont: "JetBrains Mono",
      bodyFont: "IBM Plex Sans",
      monoFont: "JetBrains Mono",
    },
    tokens: {
      borderRadius: "4px",
      borderRadiusLg: "8px",
      borderRadiusFull: "9999px",
      shadowSm: "0 1px 3px rgba(0,0,0,0.4)",
      shadowMd: "0 4px 12px rgba(0,0,0,0.5)",
      shadowLg: "0 8px 32px rgba(0,0,0,0.6)",
      transitionFast: "100ms ease",
      transitionBase: "200ms ease",
      transitionSlow: "400ms ease",
    },
  },

  clean_professional: {
    name: "Clean Professional",
    description: "High-contrast light theme with restrained elegance. For B2B SaaS, productivity tools.",
    colors: {
      background: "#ffffff",
      surface: "#f8f9fa",
      surfaceElevated: "#ffffff",
      primary: "#0052cc",
      primaryHover: "#0065ff",
      secondary: "#5243aa",
      accent: "#ff5630",
      text: "#172b4d",
      textMuted: "#6b778c",
      textInverse: "#ffffff",
      border: "#dfe1e6",
      borderSubtle: "#f4f5f7",
      success: "#36b37e",
      warning: "#ff991f",
      error: "#de350b",
      info: "#0065ff",
    },
    typography: {
      displayFont: "Sohne",
      bodyFont: "Inter",
      monoFont: "Fira Code",
    },
    tokens: {
      borderRadius: "3px",
      borderRadiusLg: "6px",
      borderRadiusFull: "9999px",
      shadowSm: "0 1px 2px rgba(9,30,66,0.08)",
      shadowMd: "0 3px 8px rgba(9,30,66,0.12)",
      shadowLg: "0 8px 24px rgba(9,30,66,0.16)",
      transitionFast: "80ms ease-in-out",
      transitionBase: "150ms ease-in-out",
      transitionSlow: "300ms ease-in-out",
    },
  },

  bold_consumer: {
    name: "Bold Consumer",
    description: "Vibrant, high-energy design for consumer apps. Gradient accents, rounded forms, playful personality.",
    colors: {
      background: "#fafafa",
      surface: "#ffffff",
      surfaceElevated: "#ffffff",
      primary: "#7c3aed",
      primaryHover: "#6d28d9",
      secondary: "#ec4899",
      accent: "#f59e0b",
      text: "#111827",
      textMuted: "#6b7280",
      textInverse: "#ffffff",
      border: "#e5e7eb",
      borderSubtle: "#f3f4f6",
      success: "#10b981",
      warning: "#f59e0b",
      error: "#ef4444",
      info: "#3b82f6",
    },
    typography: {
      displayFont: "Cal Sans",
      bodyFont: "DM Sans",
      monoFont: "JetBrains Mono",
    },
    tokens: {
      borderRadius: "12px",
      borderRadiusLg: "16px",
      borderRadiusFull: "9999px",
      shadowSm: "0 1px 3px rgba(0,0,0,0.06), 0 1px 2px rgba(0,0,0,0.04)",
      shadowMd: "0 4px 16px rgba(0,0,0,0.08), 0 2px 8px rgba(0,0,0,0.04)",
      shadowLg: "0 16px 48px rgba(0,0,0,0.12), 0 4px 16px rgba(0,0,0,0.06)",
      transitionFast: "120ms cubic-bezier(0.4, 0, 0.2, 1)",
      transitionBase: "250ms cubic-bezier(0.4, 0, 0.2, 1)",
      transitionSlow: "500ms cubic-bezier(0.4, 0, 0.2, 1)",
    },
  },

  minimal_editorial: {
    name: "Minimal Editorial",
    description: "Typography-led editorial design. Stark, intentional, magazine-quality. For content platforms.",
    colors: {
      background: "#fffef9",
      surface: "#fffef9",
      surfaceElevated: "#ffffff",
      primary: "#1a1a1a",
      primaryHover: "#333333",
      secondary: "#666666",
      accent: "#c41e3a",
      text: "#1a1a1a",
      textMuted: "#999999",
      textInverse: "#fffef9",
      border: "#e8e8e8",
      borderSubtle: "#f2f2f2",
      success: "#2d6a4f",
      warning: "#b5830f",
      error: "#c41e3a",
      info: "#1a3a5c",
    },
    typography: {
      displayFont: "Playfair Display",
      bodyFont: "Lora",
      monoFont: "Source Code Pro",
    },
    tokens: {
      borderRadius: "0px",
      borderRadiusLg: "2px",
      borderRadiusFull: "9999px",
      shadowSm: "none",
      shadowMd: "0 2px 0 #1a1a1a",
      shadowLg: "4px 4px 0 #1a1a1a",
      transitionFast: "80ms linear",
      transitionBase: "160ms linear",
      transitionSlow: "320ms linear",
    },
  },

  warm_creative: {
    name: "Warm Creative",
    description: "Earthy warm tones with organic textures. For creative tools, portfolios, community platforms.",
    colors: {
      background: "#fdf6ee",
      surface: "#fff9f3",
      surfaceElevated: "#ffffff",
      primary: "#c85a0a",
      primaryHover: "#a84809",
      secondary: "#6b5c3e",
      accent: "#2d7d4e",
      text: "#2c1f0e",
      textMuted: "#8c7355",
      textInverse: "#fdf6ee",
      border: "#e8d5bc",
      borderSubtle: "#f2e8d8",
      success: "#2d7d4e",
      warning: "#b8850a",
      error: "#c41e1e",
      info: "#1a5c8c",
    },
    typography: {
      displayFont: "Fraunces",
      bodyFont: "Nunito",
      monoFont: "Source Code Pro",
    },
    tokens: {
      borderRadius: "8px",
      borderRadiusLg: "16px",
      borderRadiusFull: "9999px",
      shadowSm: "0 2px 8px rgba(44,31,14,0.08)",
      shadowMd: "0 4px 16px rgba(44,31,14,0.12)",
      shadowLg: "0 8px 32px rgba(44,31,14,0.16)",
      transitionFast: "150ms ease",
      transitionBase: "280ms ease",
      transitionSlow: "500ms ease",
    },
  },

  sharp_fintech: {
    name: "Sharp Fintech",
    description: "Precise, trustworthy design for financial and data-heavy products. Monochromatic with one strong accent.",
    colors: {
      background: "#f7f8fc",
      surface: "#ffffff",
      surfaceElevated: "#ffffff",
      primary: "#1a2744",
      primaryHover: "#253561",
      secondary: "#4a5568",
      accent: "#00875a",
      text: "#1a2744",
      textMuted: "#718096",
      textInverse: "#ffffff",
      border: "#e2e8f0",
      borderSubtle: "#f0f4f8",
      success: "#00875a",
      warning: "#d69e2e",
      error: "#c53030",
      info: "#2b6cb0",
    },
    typography: {
      displayFont: "Barlow",
      bodyFont: "Barlow",
      monoFont: "Roboto Mono",
    },
    tokens: {
      borderRadius: "4px",
      borderRadiusLg: "6px",
      borderRadiusFull: "9999px",
      shadowSm: "0 1px 2px rgba(26,39,68,0.06)",
      shadowMd: "0 2px 8px rgba(26,39,68,0.08)",
      shadowLg: "0 4px 20px rgba(26,39,68,0.12)",
      transitionFast: "100ms ease",
      transitionBase: "200ms ease",
      transitionSlow: "350ms ease",
    },
  },
};

// ─── Aesthetic selection logic ────────────────────────────────

function selectAesthetic(prd: PRD, productName: string): AestheticKey {
  const text = [
    prd.vision,
    prd.problemStatement,
    prd.proposedSolution,
    productName,
    prd.marketContext.targetMarket,
    ...prd.coreFeatures.map((f) => f.description),
  ].join(" ").toLowerCase();

  // Developer / technical tools
  if (/developer|api|cli|terminal|code|devops|infrastructure|monitoring|dashboard/.test(text)) {
    return "dark_technical";
  }

  // Finance / data / compliance
  if (/financ|payment|banking|invest|trading|compliance|audit|accounting|insurance/.test(text)) {
    return "sharp_fintech";
  }

  // Content / editorial / publishing
  if (/blog|article|news|publish|magazine|editorial|writing|content|journal/.test(text)) {
    return "minimal_editorial";
  }

  // Creative / community / social
  if (/creative|portfolio|art|design|community|social|maker|craft|studio/.test(text)) {
    return "warm_creative";
  }

  // Consumer apps / B2C
  if (/consumer|user|personal|lifestyle|health|fitness|travel|entertainment|game/.test(text)) {
    return "bold_consumer";
  }

  // B2B SaaS default
  return "clean_professional";
}

// ─── Google Fonts imports ─────────────────────────────────────

const FONT_IMPORTS: Record<string, string> = {
  "JetBrains Mono": "https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;500;600;700&display=swap",
  "IBM Plex Sans": "https://fonts.googleapis.com/css2?family=IBM+Plex+Sans:wght@300;400;500;600;700&display=swap",
  "Playfair Display": "https://fonts.googleapis.com/css2?family=Playfair+Display:wght@400;500;600;700;800&display=swap",
  "Lora": "https://fonts.googleapis.com/css2?family=Lora:wght@400;500;600;700&display=swap",
  "Source Code Pro": "https://fonts.googleapis.com/css2?family=Source+Code+Pro:wght@400;500;600&display=swap",
  "Fraunces": "https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,400;9..144,500;9..144,600;9..144,700&display=swap",
  "Nunito": "https://fonts.googleapis.com/css2?family=Nunito:wght@300;400;500;600;700;800&display=swap",
  "Barlow": "https://fonts.googleapis.com/css2?family=Barlow:wght@300;400;500;600;700;800&display=swap",
  "Roboto Mono": "https://fonts.googleapis.com/css2?family=Roboto+Mono:wght@400;500;600&display=swap",
  "DM Sans": "https://fonts.googleapis.com/css2?family=DM+Sans:opsz,wght@9..40,300;9..40,400;9..40,500;9..40,600;9..40,700&display=swap",
  "Cal Sans": "https://fonts.googleapis.com/css2?family=Cal+Sans&display=swap",
  "Fira Code": "https://fonts.googleapis.com/css2?family=Fira+Code:wght@400;500;600&display=swap",
  "Inter": "https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600;700&display=swap",
  "Sohne": "https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600;700&display=swap", // fallback
};

// ─── CSS variable generation ──────────────────────────────────

function buildCSSVariables(profile: AestheticProfile, typography: Typography): string {
  const c = profile.colors;
  const t = profile.tokens;
  const ty = typography;

  return `/* ── ${profile.name} Design System ─────────────────────────── */
:root {
  /* Colors */
  --color-background:      ${c.background};
  --color-surface:         ${c.surface};
  --color-surface-elevated:${c.surfaceElevated};
  --color-primary:         ${c.primary};
  --color-primary-hover:   ${c.primaryHover};
  --color-secondary:       ${c.secondary};
  --color-accent:          ${c.accent};
  --color-text:            ${c.text};
  --color-text-muted:      ${c.textMuted};
  --color-text-inverse:    ${c.textInverse};
  --color-border:          ${c.border};
  --color-border-subtle:   ${c.borderSubtle};
  --color-success:         ${c.success};
  --color-warning:         ${c.warning};
  --color-error:           ${c.error};
  --color-info:            ${c.info};

  /* Typography */
  --font-display:  '${ty.displayFont}', sans-serif;
  --font-body:     '${ty.bodyFont}', sans-serif;
  --font-mono:     '${ty.monoFont}', monospace;

  /* Type Scale */
  --text-xs:   0.75rem;    /* 12px */
  --text-sm:   0.875rem;   /* 14px */
  --text-base: 1rem;       /* 16px */
  --text-lg:   1.125rem;   /* 18px */
  --text-xl:   1.25rem;    /* 20px */
  --text-2xl:  1.5rem;     /* 24px */
  --text-3xl:  1.875rem;   /* 30px */
  --text-4xl:  2.25rem;    /* 36px */
  --text-5xl:  3rem;       /* 48px */

  /* Spacing */
  --space-xs:  4px;
  --space-sm:  8px;
  --space-md:  16px;
  --space-lg:  24px;
  --space-xl:  40px;
  --space-2xl: 64px;
  --space-3xl: 96px;

  /* Borders */
  --radius:      ${t.borderRadius};
  --radius-lg:   ${t.borderRadiusLg};
  --radius-full: ${t.borderRadiusFull};

  /* Shadows */
  --shadow-sm: ${t.shadowSm};
  --shadow-md: ${t.shadowMd};
  --shadow-lg: ${t.shadowLg};

  /* Transitions */
  --transition-fast: ${t.transitionFast};
  --transition-base: ${t.transitionBase};
  --transition-slow: ${t.transitionSlow};
}`;
}

// ─── Tailwind config extension ────────────────────────────────

function buildTailwindConfig(profile: AestheticProfile): string {
  const c = profile.colors;
  const t = profile.tokens;

  return `import type { Config } from 'tailwindcss';

const config: Config = {
  content: [
    './src/pages/**/*.{js,ts,jsx,tsx,mdx}',
    './src/components/**/*.{js,ts,jsx,tsx,mdx}',
    './src/app/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      colors: {
        background: 'var(--color-background)',
        surface: 'var(--color-surface)',
        'surface-elevated': 'var(--color-surface-elevated)',
        primary: {
          DEFAULT: 'var(--color-primary)',
          hover: 'var(--color-primary-hover)',
        },
        secondary: 'var(--color-secondary)',
        accent: 'var(--color-accent)',
        'text-primary': 'var(--color-text)',
        'text-muted': 'var(--color-text-muted)',
        'text-inverse': 'var(--color-text-inverse)',
        border: 'var(--color-border)',
        'border-subtle': 'var(--color-border-subtle)',
        success: 'var(--color-success)',
        warning: 'var(--color-warning)',
        error: 'var(--color-error)',
        info: 'var(--color-info)',
      },
      fontFamily: {
        display: ['var(--font-display)'],
        body: ['var(--font-body)'],
        mono: ['var(--font-mono)'],
        sans: ['var(--font-body)'],
      },
      borderRadius: {
        DEFAULT: '${t.borderRadius}',
        lg: '${t.borderRadiusLg}',
        full: '${t.borderRadiusFull}',
      },
      boxShadow: {
        sm: '${t.shadowSm}',
        DEFAULT: '${t.shadowMd}',
        lg: '${t.shadowLg}',
      },
      transitionDuration: {
        fast: '${t.transitionFast.split("ms")[0]}',
        base: '${t.transitionBase.split("ms")[0]}',
        slow: '${t.transitionSlow.split("ms")[0]}',
      },
      backgroundImage: {
        'gradient-primary': \`linear-gradient(135deg, ${c.primary}, ${c.secondary})\`,
        'gradient-accent': \`linear-gradient(135deg, ${c.accent}, ${c.primary})\`,
      },
    },
  },
  plugins: [],
};

export default config;`;
}

// ─── Main export ─────────────────────────────────────────────

export function generateDesignSystem(prd: PRD, productName: string): DesignSystem {
  const aestheticKey = selectAesthetic(prd, productName);
  const profile = AESTHETIC_PROFILES[aestheticKey];

  const typography: Typography = {
    displayFont: profile.typography.displayFont,
    bodyFont: profile.typography.bodyFont,
    monoFont: profile.typography.monoFont,
    displayImport: FONT_IMPORTS[profile.typography.displayFont] ?? "",
    bodyImport: FONT_IMPORTS[profile.typography.bodyFont] ?? "",
    scale: {
      xs: "0.75rem",
      sm: "0.875rem",
      base: "1rem",
      lg: "1.125rem",
      xl: "1.25rem",
      "2xl": "1.5rem",
      "3xl": "1.875rem",
      "4xl": "2.25rem",
      "5xl": "3rem",
    },
  };

  const spacing: SpacingScale = {
    xs: "4px",
    sm: "8px",
    md: "16px",
    lg: "24px",
    xl: "40px",
    "2xl": "64px",
    "3xl": "96px",
  };

  return {
    name: profile.name,
    aesthetic: profile.description,
    colorPalette: profile.colors,
    typography,
    spacing,
    tokens: profile.tokens,
    cssVariables: buildCSSVariables(profile, typography),
    tailwindConfig: buildTailwindConfig(profile),
  };
}
