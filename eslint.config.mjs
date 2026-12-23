import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTypescript from "eslint-config-next/typescript";

export default defineConfig([
  ...nextVitals,
  ...nextTypescript,
  globalIgnores([
    "public/pdf.worker.min.mjs",
    ".next/**",
    ".private/**",
    "out/**",
    "next-env.d.ts",
  ]),
]);
