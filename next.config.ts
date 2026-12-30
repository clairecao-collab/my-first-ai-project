import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["@electric-sql/pglite"],
  agentRules: false,
  experimental: { agentUpgrade: false },
  turbopack: {
    resolveAlias: { "./identity.dev.js": "./cursor/identity.dev.ts" },
  },
};

export default nextConfig;
