import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Transpile workspace packages
  transpilePackages: ["@inkstudio/contracts"],
  typedRoutes: true,
  async rewrites() {
    const origin = process.env["API_ORIGIN"] ?? "http://localhost:8787";
    return [
      {
        source: "/api/:path*",
        destination: `${origin}/:path*`,
      },
    ];
  },
};

export default nextConfig;
