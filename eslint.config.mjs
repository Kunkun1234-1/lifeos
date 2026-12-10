import { dirname } from "path";
import { fileURLToPath } from "url";
import { FlatCompat } from "@eslint/eslintrc";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const compat = new FlatCompat({
  baseDirectory: __dirname,
});

const eslintConfig = [
  ...compat.extends("next/core-web-vitals", "next/typescript"),
  { files: ["apps/desktop/**/*.cjs", "scripts/**/*.cjs", "scripts/pet-rig/**/*.js"], rules: { "@typescript-eslint/no-require-imports": "off" } },
  {
    ignores: [
      "node_modules/**",
      ".next/**",
      "**/.next/**",
      "out/**",
      "build/**",
      "dist/**",
      "apps/api/dist/**",
      "apps/mobile/ios/**",
      "public/vditor/**",
      "3D归档/**",
      "2D素材库/**",
      "next-env.d.ts",
      "**/next-env.d.ts",
    ],
  },
];

export default eslintConfig;
