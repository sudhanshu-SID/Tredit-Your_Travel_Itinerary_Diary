import forms from '@tailwindcss/forms'
import containerQueries from '@tailwindcss/container-queries'

/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  darkMode: "class",
  theme: {
    extend: {
      colors: {
        background: "#f8f5ed",
        primary: "#205344",
        "primary-container": "#143e34",
        "primary-fixed": "#e0eade",
        secondary: "#9e421c",
        "secondary-container": "#b14d23",
        tertiary: "#6f4d22",
        "tertiary-container": "#875f28",
        surface: "#f8f5ed",
        "surface-container-low": "#efeee4",
        "surface-container": "#e9e8dc",
        "surface-container-high": "#dfdfd2",
        "surface-container-highest": "#d7d8cb",
        "surface-container-lowest": "#ffffff",
        "surface-dim": "#c9ccbf",
        "on-surface": "#152c25",
        "on-surface-variant": "#526057",
        "on-primary": "#ffffff",
        "on-secondary": "#ffffff",
        "on-tertiary": "#ffffff",
        "outline": "#67736b",
        "outline-variant": "#b9bfb2",
        "error": "#ba1a1a",
        "on-error-container": "#93000a", // from the HTML snippet shown earlier
      },
      fontFamily: {
        display: ['DM Sans', 'sans-serif'],
        headline: ['DM Sans', 'sans-serif'],
        body: ['DM Sans', 'sans-serif'],
        serif: ['Crimson Pro', 'serif'],
      },
      borderRadius: {
        sm: '0.5rem',
        md: '1rem',
        lg: '2rem',
        xl: '3rem',
        full: '9999px',
      },
      boxShadow: {
        ambient: '0 8px 40px rgba(25, 28, 29, 0.06)',
        'ambient-lg': '0 12px 60px rgba(25, 28, 29, 0.08)',
      },
      transitionProperty: {
        smooth: 'all 0.3s cubic-bezier(0.4, 0, 0.2, 1)',
        bounce: 'all 0.5s cubic-bezier(0.34, 1.56, 0.64, 1)',
      }
    },
  },
  plugins: [
    forms,
    containerQueries
  ],
}
