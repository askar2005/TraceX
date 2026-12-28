/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        canvas: '#0A0A07',
        sidebar: '#111310',
        surface: {
          DEFAULT: '#171A17',
          elevated: '#1D211D',
          hover: '#252A25',
          inset: '#121411',
          alert: '#221616',
        },
        border: {
          DEFAULT: '#303630',
          subtle: '#232823',
        },
        ink: {
          primary: '#F1F3EE',
          secondary: '#9CA3AA',
          muted: '#818982',
        },
        olive: {
          DEFAULT: '#A6B497',
          muted: '#77816B',
          deep: '#242A20',
        },
        slateaccent: '#61738B',
        risk: {
          critical: '#EF7777',
          high: '#E59A72',
          medium: '#D8B66A',
          low: '#91B59A',
          info: '#829BB9',
          success: '#8EB69B',
        },
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'sans-serif'],
        mono: ['JetBrains Mono', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      borderRadius: {
        card: '12px',
        shell: '16px',
      },
    },
  },
  plugins: [],
}
