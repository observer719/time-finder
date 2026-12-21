import js from "@eslint/js";
import tseslint from "typescript-eslint";
import globals from "globals";

export default tseslint.config(
  { ignores: ["**/dist/**", "**/node_modules/**", "**/*.d.ts", "apps/server/src/db/migrations/**", "test-results/**", "playwright-report/**"] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    languageOptions: { globals: { ...globals.node, ...globals.browser } },
    rules: {
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_", varsIgnorePattern: "^_" }],
      "@typescript-eslint/no-explicit-any": "off",
      "no-empty": ["error", { allowEmptyCatch: true }],
    },
  },
  // Layers (docs/ARCHITECTURE.md): routes and AI tools go through services, and settings come from config.ts.
  {
    files: ["apps/server/src/routes/**", "apps/server/src/mcp/**", "apps/server/src/middleware/**"],
    rules: {
      "no-restricted-imports": ["error", { patterns: [{ group: ["**/db/*", "drizzle-orm*", "better-sqlite3"], message: "Put database work in a service." }] }],
      "no-restricted-syntax": ["error", { selector: "MemberExpression[object.name='s'][property.name='db']", message: "Put database work in a service." }],
    },
  },
  {
    files: ["apps/server/src/**"],
    ignores: ["apps/server/src/config.ts"],
    rules: { "no-restricted-properties": ["error", { object: "process", property: "env", message: "Add the setting to config.ts." }] },
  },
);
