export const FULL_SHA_SOURCE = "[0-9a-f]{40}";

export const FULL_SHA_PATTERN: RegExp = new RegExp(`^${FULL_SHA_SOURCE}$`);

export const REPOSITORY_NAME_PATTERN: RegExp = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;

export const MODEL_TOKEN_PATTERN: RegExp = /^[a-z][a-z0-9]*$/;
