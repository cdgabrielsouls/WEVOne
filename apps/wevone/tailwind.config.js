/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        primary: {
          DEFAULT: '#2F6B4F',
          hover: '#265A42',
          tint: '#E8F3EC',
        },
        accent: {
          brown: '#7A5C45',
          'brown-tint': '#F4EEE8',
        },
        neutral: {
          white: '#FFFFFF',
          surface: '#F8F9F7',
          ink: '#1F2937',
          muted: '#6B7280',
        },
        status: {
          success: '#2F6B4F',
          warning: '#B7791F',
          error: '#B54747',
        },
      },
      fontFamily: {
        sans: ['Inter', 'Segoe UI', 'sans-serif'],
      },
      borderRadius: {
        card: '14px',
      },
      boxShadow: {
        soft: '0 12px 34px rgb(31 41 35 / 5%)',
      },
    },
  },
  plugins: [],
}
