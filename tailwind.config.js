/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        triple: {
          50: '#EFF6FF',
          100: '#DBEAFE',
          500: '#368FFF',
          600: '#1D74F5',
          mint: '#26CEC2'
        }
      },
      fontFamily: {
        sans: [
          'Pretendard',
          '-apple-system',
          'BlinkMacSystemFont',
          '"Apple SD Gothic Neo"',
          '"Malgun Gothic"',
          'sans-serif'
        ]
      }
    }
  },
  plugins: []
};
