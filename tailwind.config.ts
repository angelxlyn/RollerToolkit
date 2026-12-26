import type { Config } from 'tailwindcss'
import { PALETTES, TINTS, cssVar, varScale } from './src/theme/palette'

export default {
  // hover looks only on devices that can hover (a mouse or trackpad): on a phone a tapped button kept its hover look
  // (highlight, a + badge) until something else was tapped
  future: { hoverOnlyWhenSupported: true },
  content: [
    './index.html',
    './src/**/*.{js,ts,jsx,tsx}',
  ],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        // Primary brand colors
        brand: {
          50:  '#faf5ff',
          100: '#f3e8ff',
          200: '#e9d5ff',
          300: '#d8b4fe',
          400: '#c084fc',
          500: '#a855f7', // primary purple
          600: '#9333ea',
          700: '#7e22ce',
          800: '#6b21a8',
          900: '#581c87',
        },
        // Themed colours (see src/theme/palette.ts): these follow the player's chosen theme
        purple:  varScale('c-purple'),
        fuchsia: varScale('c-fuchsia'),
        violet:  varScale('c-violet'),
        slate:   varScale('c-slate'),   // greys, tinted to the theme
        tint:    Object.fromEntries(TINTS.map(h => [h, cssVar(`tint-${h}`)])),   // dark backgrounds: bg-tint-0f0b17 …
        // Colours that never change with the theme (rarity, app and event icon colours): text-fixed-purple-400 …
        fixed: { purple: PALETTES.purple, fuchsia: PALETTES.fuchsia, violet: PALETTES.violet },
        // Dark theme surfaces
        surface: {
          50:  '#f8fafc',
          100: '#f1f5f9',
          900: '#0f0b17',
          800: '#1a1328',
          700: '#251b38',
          600: '#30244a',
          500: '#3c2e5a',
        },
      },
      fontFamily: {
        display: ['Rajdhani', 'sans-serif'],
        body:    ['DM Sans', 'sans-serif'],
        mono:    ['JetBrains Mono', 'monospace'],
      },
      animation: {
        'fade-in':     'fadeIn 0.4s ease-out forwards',
        'slide-up':    'slideUp 0.4s ease-out forwards',
        'slide-in':    'slideIn 0.3s ease-out forwards',
        'pulse-slow':  'pulse 3s ease-in-out infinite',
        'spin-slow':   'spin 8s linear infinite',
        'glow':        'glow 2s ease-in-out infinite alternate',
        // a quick blink on what was tapped (and on where a miner went), since phones show no hover
        'tap-blink':   'tapBlink 0.5s ease-out',
      },
      keyframes: {
        fadeIn: {
          from: { opacity: '0' },
          to:   { opacity: '1' },
        },
        slideUp: {
          from: { opacity: '0', transform: 'translateY(20px)' },
          to:   { opacity: '1', transform: 'translateY(0)' },
        },
        slideIn: {
          from: { opacity: '0', transform: 'translateX(-20px)' },
          to:   { opacity: '1', transform: 'translateX(0)' },
        },
        tapBlink: {
          '0%':   { boxShadow: '0 0 0 0 rgb(var(--c-purple-500) / 0)', filter: 'brightness(1)' },
          '30%':  { boxShadow: '0 0 0 3px rgb(var(--c-purple-500) / 0.8)', filter: 'brightness(1.35)' },
          '100%': { boxShadow: '0 0 0 0 rgb(var(--c-purple-500) / 0)', filter: 'brightness(1)' },
        },
        glow: {
          from: { boxShadow: '0 0 10px rgb(var(--c-purple-500) / 0.3)' },
          to:   { boxShadow: '0 0 25px rgb(var(--c-purple-500) / 0.6)' },
        },
      },
      backgroundImage: {
        'grid-pattern': `
          linear-gradient(rgb(var(--c-purple-500) / 0.05) 1px, transparent 1px),
          linear-gradient(90deg, rgb(var(--c-purple-500) / 0.05) 1px, transparent 1px)
        `,
        'hero-gradient': 'linear-gradient(135deg, rgb(var(--tint-0f0b17)) 0%, rgb(var(--tint-1a1328)) 50%, rgb(var(--tint-0f0b17)) 100%)',
      },
      backgroundSize: {
        'grid': '40px 40px',
      },
      boxShadow: {
        'brand':   '0 0 20px rgb(var(--c-purple-500) / 0.25)',
        'card':    '0 4px 24px rgba(0, 0, 0, 0.4)',
        'inner-brand': 'inset 0 1px 0 rgb(var(--c-purple-500) / 0.1)',
      },
      borderRadius: {
        'xl':  '12px',
        '2xl': '16px',
        '3xl': '24px',
      },
    },
  },
  plugins: [],
} satisfies Config
