/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        // Semantic canvas — now via CSS variables, keep fallbacks
        canvas: 'var(--canvas)',
        surface: 'var(--surface)',
        stroke: 'var(--stroke)',
        spectrum: {
          blue: '#2a5fff',
          lavender: '#a38cff',
          coral: '#f0a0c0',
          cyan: '#0fc2ee',
          mint: '#10c495',
          green: '#30d66a',
        },
        interactive: {
          focus: 'var(--focus)',
          success: 'var(--success)',
        },
      },
      fontFamily: {
        sans: [
          'Inter',
          '-apple-system',
          'BlinkMacSystemFont',
          'Segoe UI',
          'Roboto',
          'Helvetica Neue',
          'Arial',
          'sans-serif',
        ],
        mono: [
          'ui-monospace',
          'SF Mono',
          'JetBrains Mono',
          'Menlo',
          'Consolas',
          'monospace',
        ],
      },
      keyframes: {
        shimmer: {
          '0%': { transform: 'translateX(-100%)' },
          '100%': { transform: 'translateX(100%)' },
        },
        'grid-drift': {
          '0%': { backgroundPosition: '0 0, 0 0' },
          '100%': { backgroundPosition: '40px 40px, 40px 40px' },
        },
        'ripple-pulse': {
          '0%': { transform: 'scale(0.6)', opacity: '0.22' },
          '80%': { transform: 'scale(2.4)', opacity: '0' },
          '100%': { transform: 'scale(2.4)', opacity: '0' },
        },
        'status-pulse': {
          '0%, 100%': { opacity: '1', boxShadow: '0 0 0 0 currentColor' },
          '50%': { opacity: '0.7', boxShadow: '0 0 8px 1px currentColor' },
        },
        'glow-breathe': {
          '0%, 100%': { opacity: '0.38' },
          '50%': { opacity: '0.62' },
        },
        'fade-in': {
          '0%': { opacity: '0', transform: 'translateY(6px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
        'theme-in': {
          '0%': { opacity: '0', transform: 'scale(0.96)' },
          '100%': { opacity: '1', transform: 'scale(1)' },
        },
      },
      animation: {
        shimmer: 'shimmer 1.6s linear infinite',
        'grid-drift': 'grid-drift 60s linear infinite',
        'ripple-pulse': 'ripple-pulse 7s ease-out infinite',
        'status-pulse': 'status-pulse 2.2s ease-in-out infinite',
        'glow-breathe': 'glow-breathe 8s ease-in-out infinite',
        'fade-in': 'fade-in 0.35s ease-out both',
        'theme-in': 'theme-in 0.25s ease-out both',
      },
    },
  },
  plugins: [],
};
