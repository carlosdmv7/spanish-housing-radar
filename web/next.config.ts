import type { NextConfig } from "next";

// GitHub Pages serves the site from a sub-folder; Cloudflare from the root.
const basePath = process.env.BASE_PATH ?? "";

const config: NextConfig = {
  output: "export",
  trailingSlash: true,
  basePath,
  env: { NEXT_PUBLIC_BASE_PATH: basePath },
};

export default config;
