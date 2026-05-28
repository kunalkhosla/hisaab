import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  // The SVG sprite at /brand/flourishes.svg is referenced by id (<use href="...#id">).
  // Standalone output copies public/ into the runtime, so no special config needed.
};

export default nextConfig;
