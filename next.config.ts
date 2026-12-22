import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  async headers() {
    return ["/invite/:token", "/login"].map(source => ({
      source,
      headers: [{ key: "Referrer-Policy", value: "no-referrer" }],
    }));
  },
  outputFileTracingRoot: process.cwd(),
  serverExternalPackages: ["@libsql/client", "bcryptjs"],
};

export default nextConfig;
