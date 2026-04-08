import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Transpile workspace packages
  transpilePackages: ["@inkstudio/contracts"],
  experimental: {
    // Enable typed routes
    typedRoutes: true,
  },
};

export default nextConfig;
