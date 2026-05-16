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
          50:  '#fff7ed',
          100: '#ffedd5',
          200: '#fed7aa',
          300: '#fdba74',
          400: '#fb923c',
          500: '#f97316', // primary orange
          600: '#ea580c',
          700: '#c2410c',
          800: '#9a3412',
          900: '#7c2d12',
        },
        // Dark theme surfaces
        surface: {
          50:  '#f8fafc',
          100: '#f1f5f9',
          900: '#0f1117',
          800: '#1a1d27',
          700: '#22263a',
          600: '#2d3248',
          500: '#383d56',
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
          from: { boxShadow: '0 0 10px rgba(249, 115, 22, 0.3)' },
          to:   { boxShadow: '0 0 25px rgba(249, 115, 22, 0.6)' },
        },
      },
      backgroundImage: {
        'grid-pattern': `
          linear-gradient(rgba(249,115,22,0.05) 1px, transparent 1px),
          linear-gradient(90deg, rgba(249,115,22,0.05) 1px, transparent 1px)
        `,
        'hero-gradient': 'linear-gradient(135deg, #0f1117 0%, #1a1d27 50%, #0f1117 100%)',
      },
      backgroundSize: {
        'grid': '40px 40px',
      },
      boxShadow: {
        'brand':   '0 0 20px rgba(249, 115, 22, 0.25)',
        'card':    '0 4px 24px rgba(0, 0, 0, 0.4)',
        'inner-brand': 'inset 0 1px 0 rgba(249, 115, 22, 0.1)',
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
