/** @type {import('tailwindcss').Config} */
// Paleta tomada del sitio real del cliente (qualitechboston.com):
//   azul  #2EA3F2  → escala `brand`
//   verde #27CB8B  → escala `accent`
// Cambiar estos dos valores es todo lo que hace falta para re-marcar el
// portal para otra sede.
module.exports = {
  content: [
    "./src/**/*.{html,ts}",
    "./node_modules/flowbite/**/*.js"
  ],
  theme: {
    extend: {
      colors: {
        brand: {
          50: "#eff8fe",
          100: "#d9eefd",
          200: "#bbe2fc",
          300: "#8bd1f9",
          400: "#54b8f5",
          500: "#2ea3f2",
          600: "#1a86d9",
          700: "#166bb0",
          800: "#175a91",
          900: "#184c78",
          950: "#10304e"
        },
        accent: {
          50: "#e9fbf3",
          100: "#c9f5e1",
          200: "#97ebc7",
          300: "#5cdaa8",
          400: "#31c48d",
          500: "#27cb8b",
          600: "#12a06d",
          700: "#0f7f58",
          800: "#106548",
          900: "#0e533c"
        }
      },
      fontFamily: {
        sans: ["Inter", "Open Sans", "ui-sans-serif", "system-ui", "sans-serif"]
      }
    }
  },
  plugins: [require("flowbite/plugin")]
};
