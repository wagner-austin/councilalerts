import { baseConfig, sharedOverrides } from "../eslint.base.js";

const files = ["src/**/*.ts", "tests/**/*.ts"];

export default [
  {
    ...baseConfig,
    files,
  },
  ...sharedOverrides(import.meta.dirname, files),
  {

    files: ["src/mcp.ts"],
    rules: {
      "@typescript-eslint/no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              regex: "\\.(?:test|spec)(?:\\.[cm]?[jt]sx?)?$",
              message:
                "Do not import a .test or .spec file — extract shared helpers to a non-test module instead.",
            },
          ],
        },
      ],
    },
  },
];
