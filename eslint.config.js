import js from "@eslint/js";
import vue from "eslint-plugin-vue";
import globals from "globals";
import tseslint from "typescript-eslint";

const ETHERS = {
  name: "ethers",
  message: "Only shared/chain and a feature's chain/ folder import ethers.",
};
const DEEP_FEATURE = {
  group: ["@/features/*/*", "@/features/*/*/**"],
  message: "Import another feature through its index.ts (@/features/<name>).",
};
const FROM_SHARED = {
  group: ["@/features", "@/features/**", "@/app", "@/app/**"],
  message: "shared/ imports nothing from features/ or app/.",
};
const FOREIGN_REPOSITORY = {
  group: ["../*/*.repository.ts"],
  message: "Call the other module's service, never its repository.",
};
const SQL_DRIVER = { name: "pg", message: "Only db/ and *.repository.ts talk to PostgreSQL." };
const APPLICATIONS = {
  group: ["@group4/api", "@group4/api/**", "@group4/web", "@group4/web/**", "**/apps/**"],
  message: "packages/shared has no dependency on either application.",
};

const NO_PROCESS_ENV = {
  selector: "MemberExpression[object.name='process'][property.name='env']",
  message: "Only config/ reads process.env.",
};
const NO_IMPORT_META_ENV = {
  selector: "MemberExpression[object.type='MetaProperty'][property.name='env']",
  message: "Only shared/config reads import.meta.env.",
};

const restrict = (paths, patterns) => ["error", { paths, patterns }];

export default tseslint.config(
  {
    ignores: [
      "**/node_modules/**",
      "**/dist/**",
      "**/dist-*/**",
      "**/.local/**",
      "packages/contracts/artifacts/**",
      "packages/contracts/cache/**",
      "packages/contracts/types/**",
      "packages/shared/src/abi/**",
      "apps/web/src/assets/**",
      "apps/web/public/**",
      "reference/**",
      "source_materials/**",
      "docs/**",
      // editor and assistant tooling
      ".github/**",
      ".claude/**",
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.strict,
  ...vue.configs["flat/recommended"],
  {
    languageOptions: {
      ecmaVersion: 2024,
      sourceType: "module",
      globals: { ...globals.node },
    },
    rules: {
      "@typescript-eslint/no-explicit-any": "error",
      "@typescript-eslint/no-non-null-assertion": "error",
      "@typescript-eslint/consistent-type-imports": [
        "error",
        { fixStyle: "separate-type-imports" },
      ],
      "@typescript-eslint/no-unused-vars": [
        "error",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_" },
      ],
      // error classes may be empty
      "@typescript-eslint/no-extraneous-class": "off",
      eqeqeq: ["error", "always"],
      "no-console": "off",
    },
  },

  // vue sfcs, formatting left to prettier
  {
    files: ["apps/web/**/*.vue"],
    languageOptions: {
      parserOptions: { parser: tseslint.parser },
      globals: { ...globals.browser },
    },
    rules: {
      "vue/block-lang": ["error", { script: { lang: "ts" } }],
      "vue/component-api-style": ["error", ["script-setup"]],
      "vue/multi-word-component-names": "off",
      // optional props default to undefined
      "vue/require-default-prop": "off",
      "vue/max-attributes-per-line": "off",
      "vue/singleline-html-element-content-newline": "off",
      "vue/multiline-html-element-content-newline": "off",
      "vue/html-self-closing": "off",
      "vue/html-indent": "off",
      "vue/html-closing-bracket-newline": "off",
      "vue/first-attribute-linebreak": "off",
      "vue/attributes-order": "off",
    },
  },
  {
    files: ["apps/web/src/**/*.ts"],
    languageOptions: { globals: { ...globals.browser } },
  },

  // web boundaries, later blocks override so each lists all
  {
    files: ["apps/web/src/**/*.{ts,vue}"],
    rules: {
      "no-restricted-imports": restrict([ETHERS], []),
      "no-restricted-syntax": ["error", NO_IMPORT_META_ENV, NO_PROCESS_ENV],
    },
  },
  {
    files: ["apps/web/src/features/**/*.{ts,vue}"],
    rules: { "no-restricted-imports": restrict([ETHERS], [DEEP_FEATURE]) },
  },
  {
    files: ["apps/web/src/features/*/chain/**/*.ts"],
    rules: { "no-restricted-imports": restrict([], [DEEP_FEATURE]) },
  },
  {
    files: ["apps/web/src/shared/**/*.{ts,vue}"],
    rules: { "no-restricted-imports": restrict([ETHERS], [FROM_SHARED]) },
  },
  {
    files: ["apps/web/src/shared/chain/**/*.ts"],
    rules: { "no-restricted-imports": restrict([], [FROM_SHARED]) },
  },
  {
    files: ["apps/web/src/shared/config/**/*.ts"],
    rules: { "no-restricted-syntax": "off" },
  },

  // api boundaries
  {
    files: ["apps/api/src/**/*.ts"],
    rules: {
      "no-restricted-imports": restrict([SQL_DRIVER], []),
      "no-restricted-syntax": ["error", NO_PROCESS_ENV],
    },
  },
  {
    files: ["apps/api/src/modules/*/*.ts"],
    rules: { "no-restricted-imports": restrict([SQL_DRIVER], [FOREIGN_REPOSITORY]) },
  },
  {
    files: ["apps/api/src/db/**/*.ts", "apps/api/src/**/*.repository.ts"],
    rules: { "no-restricted-imports": "off" },
  },
  {
    files: ["apps/api/src/config/**/*.ts"],
    rules: { "no-restricted-syntax": "off" },
  },

  // shared package stands alone
  {
    files: ["packages/shared/**/*.ts"],
    rules: {
      "no-restricted-imports": restrict([], [APPLICATIONS]),
      "no-restricted-syntax": ["error", NO_PROCESS_ENV],
    },
  },

  // tests assert before non-null use
  {
    files: ["**/tests/**/*.ts", "**/test/**/*.ts", "**/*.test.ts"],
    rules: { "@typescript-eslint/no-non-null-assertion": "off" },
  },
);
