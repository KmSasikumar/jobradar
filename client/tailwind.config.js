/** @type {import('tailwindcss').Config} */
// Design language (from the JobRadar design reference, 11 Nov 2026):
// DM Sans body + Space Grotesk display, sage/teal accent #0E6E6B on pale
// green-grey #F1F3EF. The stone/emerald/slate/indigo scales below are
// remapped to that palette so the existing class names keep working — the
// whole app re-skins from this one file. Semantic scales (rose, amber,
// sky, violet, purple) are left untouched.
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        display: ['"Space Grotesk"', 'system-ui', 'sans-serif'],
        sans: ['"DM Sans"', 'system-ui', 'sans-serif'],
      },
      colors: {
        stone: {
          50: '#F1F3EF',
          100: '#F8FAF7',
          200: '#E3E8E2',
          300: '#D2D9D2',
          400: '#8A9A92',
          500: '#5C6F67',
          600: '#4A5A54',
          700: '#2E403A',
          800: '#2E403A',
          900: '#101C18',
        },
        emerald: {
          50: '#E5F0ED',
          100: '#E5F0ED',
          200: '#C4DDD8',
          300: '#7FB5AE',
          400: '#3D938B',
          500: '#0E6E6B',
          600: '#0E6E6B',
          700: '#0B5B58',
          800: '#095654',
          900: '#074543',
        },
        slate: {
          50: '#F8FAF7',
          100: '#F8FAF7',
          200: '#E3E8E2',
          300: '#D2D9D2',
          400: '#8A9A92',
          500: '#5C6F67',
          600: '#4A5A54',
          700: '#2E403A',
          800: '#2E403A',
          900: '#101C18',
        },
        indigo: {
          50: '#E5F0ED',
          100: '#D6E8E3',
          200: '#C4DDD8',
          300: '#7FB5AE',
          400: '#3D938B',
          500: '#0E6E6B',
          600: '#0E6E6B',
          700: '#0B5B58',
        },
      },
    },
  },
  plugins: [],
};
