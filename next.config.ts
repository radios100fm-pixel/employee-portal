import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The hours report PDF is drawn on the server: pdfkit reads its own data files, and the Hebrew font and station logos are read from disk.
  serverExternalPackages: ["pdfkit"],
  outputFileTracingIncludes: { "/**": ["./src/assets/fonts/*.ttf", "./public/logos/*"] },
};

export default nextConfig;
