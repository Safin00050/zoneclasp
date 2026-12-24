import type { NextConfig } from "next";

const primusRuntimeFiles = [
  "./node_modules/@primuslabs/zktls-core-sdk/dist/**/*",
  "./node_modules/@primuslabs/zktls-core-sdk/package.json",
];

const nextConfig: NextConfig = {
  serverExternalPackages: [
    "@electric-sql/pglite",
    "@primuslabs/zktls-core-sdk",
    "pg",
  ],
  outputFileTracingIncludes: {
    "/api/attest": primusRuntimeFiles,
    "/api/verify": primusRuntimeFiles,
  },
};

export default nextConfig;
