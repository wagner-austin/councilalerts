import { baseConfig, sharedOverrides } from "../eslint.base.js";

const files = ["src/**/*.ts", "tests/**/*.ts", "scripts/**/*.ts"];

export default [
  { ...baseConfig, files },
  ...sharedOverrides(import.meta.dirname, files),
];
