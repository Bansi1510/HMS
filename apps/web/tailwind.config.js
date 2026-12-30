const c = (v) => `rgb(var(--${v}) / <alpha-value>)`;
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  darkMode: ['selector', '[data-layout-mode="dark"]'],
  theme: {
    extend: {
      fontFamily: { sans: ['Poppins', 'system-ui', 'sans-serif'] },
      colors: {
        primary: c('primary'),
        secondary: c('secondary'),
        success: c('success'),
        info: c('info'),
        warning: c('warning'),
        danger: c('danger'),
        page: c('page'),
        card: c('card'),
        line: c('line'),
        ink: c('ink'),
        heading: c('heading'),
        muted: c('muted'),
        side: c('side-bg'),
        'side-ink': c('side-ink'),
      },
      boxShadow: { card: '0 1px 2px rgb(56 65 74 / 0.15)', pop: '0 5px 10px rgb(30 32 37 / 0.12)' },
      spacing: { header: '64px' },
    },
  },
  plugins: [],
};
