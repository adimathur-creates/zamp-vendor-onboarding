import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Caching is off on purpose: every run changes the data, so pages must always read fresh history.
  // The server reads test cases, reference data and specimen files from disk, so ship them with every route.
  outputFileTracingIncludes: { "/*": ["./data/reference.json", "./data/cases/**/*.json", "./public/specimens/**/*"] },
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
