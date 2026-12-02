/**
 * Where the pages find the belun.app API (dns-lookup, grammar-checker, webhook-tester).
 *
 * The production address is a constant on purpose. It used to come from
 * PUBLIC_API_URL in a gitignored .env file: a build from a clean checkout had no
 * such file, the code fell back to http://localhost:3001 and the three tools
 * could not reach the API. A build must never depend on an untracked file;
 * apps/web/scripts/check-api-base.mjs fails the build if that happens again.
 */
export const API_BASE: string = import.meta.env.DEV
  ? "http://localhost:3001"
  : "https://api.belun.app";
