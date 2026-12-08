import js from "@eslint/js";
import globals from "globals";
import tseslint from "typescript-eslint";
import angular from "angular-eslint";
import prettier from "eslint-config-prettier";

export default tseslint.config(
  { ignores: ["dist", "node_modules", ".angular", ".impeccable/**", "public/sw.js"] },
  {
    files: ["**/*.ts", "**/*.js"],
    extends: [js.configs.recommended, ...tseslint.configs.recommended],
    languageOptions: { globals: globals.browser },
    rules: {
      "@typescript-eslint/no-explicit-any": "error",
      "@typescript-eslint/consistent-type-imports": "error",
    },
  },
  {
    files: ["src/**/*.ts"],
    extends: [...angular.configs.tsRecommended],
    processor: angular.processInlineTemplates,
    rules: {
      "@angular-eslint/directive-selector": [
        "error",
        { type: "attribute", prefix: "app", style: "camelCase" },
      ],
      // Los componentes usan selector de atributo (`section[appHome]`) para no añadir
      // elementos envolventes que cambien el DOM y los estilos.
      "@angular-eslint/component-selector": "off",
    },
  },
  {
    files: ["src/**/*.html"],
    extends: [
      ...angular.configs.templateRecommended,
      ...angular.configs.templateAccessibility,
    ],
    rules: {
      // El botón de cerrar de cada <dialog> lleva autofocus a propósito: es la forma
      // recomendada de colocar el foco al abrir una ventana modal.
      "@angular-eslint/template/no-autofocus": "off",
    },
  },
  prettier,
);
