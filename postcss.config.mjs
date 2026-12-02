import { fileURLToPath } from "node:url";

export default {
  plugins: {
    "@tailwindcss/postcss": {},
    [fileURLToPath(new URL("./scripts/postcss/safari-placeholder.cjs", import.meta.url))]: {},
  },
};
