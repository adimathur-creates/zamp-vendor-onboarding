import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Caching is off on purpose: every run changes the data, so pages must always read fresh history.
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
