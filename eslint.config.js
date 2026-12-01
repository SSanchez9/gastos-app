import js from "@eslint/js";
import globals from "globals";
import tseslint from "typescript-eslint";
import prettier from "eslint-config-prettier";

export default tseslint.config(
  {
    ignores: [
      "dist",
      "node_modules",
      "design/**",
      // Herramientas de agentes y de la skill de diseño: no forman parte de la app.
      ".agents/**",
      ".claude/**",
      ".codex/**",
      ".github/agents/**",
      ".github/hooks/**",
      ".github/skills/**",
      ".impeccable/**",
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ["**/*.ts"],
    languageOptions: { globals: globals.browser },
    rules: {
      "@typescript-eslint/no-explicit-any": "error",
      "@typescript-eslint/consistent-type-imports": "error",
    },
  },
  prettier,
);
