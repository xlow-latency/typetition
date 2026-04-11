import type { NextConfig } from "next";

/**
 * Extra dev hosts (comma-separated), e.g. `10.0.0.5,mybox.local`
 * @see https://nextjs.org/docs/app/api-reference/config/next-config-js/allowedDevOrigins
 */
const extraDevOrigins =
  process.env.NEXT_DEV_ALLOWED_ORIGINS?.split(",")
    .map((s) => s.trim())
    .filter(Boolean) ?? [];

const nextConfig: NextConfig = {
  reactCompiler: true,
  /**
   * Dev-only: allow cross-origin HMR / `/_next/*` from more hosts than localhost.
   * There is no supported “allow everyone” flag; `*` is invalid. Multi-segment
   * patterns cover common DNS depths and IPv4-style hostnames (e.g. 10.x.x.x).
   */
  allowedDevOrigins: [
    ...extraDevOrigins,
    "*.*",
    "*.*.*",
    "*.*.*.*",
    "*.*.*.*.*",
    "*.*.*.*.*.*",
  ],
};

export default nextConfig;
