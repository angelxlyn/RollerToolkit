import type { Config } from 'tailwindcss'

export default {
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
        // Neutral greys with a purple tint (overrides Tailwind's blue-ish slate
        // so every existing slate-* class matches the purple theme)
        slate: {
          50:  '#f8f7fb',
          100: '#f1eef6',
          200: '#e3ddee',
          300: '#cbc2dc',
          400: '#a89cc0',
          500: '#7f7299',
          600: '#5d5177',
          700: '#3f3558',
          800: '#2a2240',
          900: '#1a1429',
          950: '#0e0a18',
        },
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
        glow: {
          from: { boxShadow: '0 0 10px rgba(168, 85, 247, 0.3)' },
          to:   { boxShadow: '0 0 25px rgba(168, 85, 247, 0.6)' },
        },
      },
      backgroundImage: {
        'grid-pattern': `
          linear-gradient(rgba(168, 85, 247, 0.05) 1px, transparent 1px),
          linear-gradient(90deg, rgba(168, 85, 247, 0.05) 1px, transparent 1px)
        `,
        'hero-gradient': 'linear-gradient(135deg, #0f0b17 0%, #1a1328 50%, #0f0b17 100%)',
      },
      backgroundSize: {
        'grid': '40px 40px',
      },
      boxShadow: {
        'brand':   '0 0 20px rgba(168, 85, 247, 0.25)',
        'card':    '0 4px 24px rgba(0, 0, 0, 0.4)',
        'inner-brand': 'inset 0 1px 0 rgba(168, 85, 247, 0.1)',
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
