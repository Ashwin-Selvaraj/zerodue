import type { Config } from 'tailwindcss';

/**
 * The ZeroDue palette: warm paper, dark ink, one bottle green, a marigold accent and a vermilion for
 * "overdue". The usual Tailwind names are kept (slate for the neutrals, teal for the green, red for
 * vermilion, amber for marigold) but point at these colours, so every screen picks them up.
 */
const config: Config = {
  content: ['./src/**/*.{ts,tsx}'],
  darkMode: 'media',
  theme: {
    extend: {
      colors: {
        slate: {
          50: '#FBF8F1', // card
          100: '#F5EFE3', // page paper, and body text in dark mode
          200: '#E4DCCB', // hairlines, empty progress track
          300: '#CFC5B0', // input borders
          400: '#A89F8E', // secondary text in dark mode
          500: '#7B7364',
          600: '#5E574B', // secondary text
          700: '#3D3730',
          800: '#35302A', // hairlines and cards in dark mode
          900: '#1E1B16', // ink, and cards in dark mode
          950: '#15130F', // page in dark mode
        },
        teal: {
          50: '#EAF3EE',
          100: '#D3E7DC',
          200: '#A9CFBA',
          300: '#8CC3A6',
          400: '#6FB28F', // green on dark
          500: '#3F8A68',
          600: '#2B6650',
          700: '#1F4D3C', // bottle green
          800: '#173B2E',
          900: '#102A21',
          950: '#0B1D17',
        },
        red: {
          50: '#FBEEEB',
          100: '#F6DDD7',
          200: '#EBBDB2',
          300: '#DE9484',
          400: '#E5806E',
          500: '#D0583F',
          600: '#C2412D',
          700: '#B83A26', // vermilion
          800: '#93301F',
          900: '#6E2418',
          950: '#3F130C',
        },
        amber: {
          100: '#FBEDC8',
          400: '#F0B33A',
          500: '#E39B0B', // marigold
          900: '#6B4300',
        },
      },
      fontFamily: {
        sans: ['var(--font-ui)', 'system-ui', 'sans-serif'],
        serif: ['var(--font-display)', 'Georgia', 'serif'],
      },
      borderRadius: {
        xl: '0.625rem',
        '2xl': '0.75rem',
      },
    },
  },
  plugins: [],
};

export default config;
