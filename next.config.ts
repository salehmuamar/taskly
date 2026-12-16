import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // A long-running custom server owns Socket.io; standalone keeps `next build`
  // reproducible for container images that run through server.ts.
  output: 'standalone',
  experimental: {
    optimizePackageImports: ['lucide-react', 'recharts'],
  },
  async headers() {
    return [
      {
        // Uploads are treated as downloads and never rendered inline by the
        // browser, which neutralises stored XSS via a crafted file.
        source: '/uploads/:path*',
        headers: [
          { key: 'Content-Disposition', value: 'attachment' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Content-Security-Policy', value: "default-src 'none'; sandbox" },
        ],
      },
    ];
  },
};

export default nextConfig;
