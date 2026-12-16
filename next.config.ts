import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  images: {
    unoptimized: true,
  },
  experimental: {
    optimizePackageImports: [
      "@fluentui/react-components",
      "@fluentui/react-icons",
    ],
  },
};

export default nextConfig;
