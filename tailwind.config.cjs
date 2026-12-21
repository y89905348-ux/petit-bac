/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', '-apple-system', 'BlinkMacSystemFont', 'Segoe UI', 'Roboto', 'sans-serif']
      },
      colors: {
        surface: {
          950: '#09090b',
          900: '#111114',
          800: '#18181c',
          700: '#27272c'
        }
      }
    }
  },
  plugins: []
};
