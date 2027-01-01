import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Enable standalone output for Docker deployment
  output: 'standalone',
  
  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'images.unsplash.com',
      },
      {
        protocol: 'https',
        hostname: 'res.cloudinary.com',
      },
    ],
  },
  devIndicators: false,

  // Turbopack config (Next.js 16 default bundler)
  // react-pdf's PDFViewer is a client component — no canvas SSR issue under Turbopack
  turbopack: {},

  // react-pdf needs canvas aliased for webpack builds (e.g. next build without turbopack)
  webpack: (config) => {
    config.resolve.alias.canvas = false;
    return config;
  },
  
  // Proxy API requests to backend
  // Development: localhost:8000
  // Production: Set NEXT_PUBLIC_API_URL in Vercel environment variables
  async rewrites() {
    const apiUrl = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000';

    if (process.env.NODE_ENV === 'development') {
      console.log('🔧 Rewrites config loaded! API URL:', apiUrl);
    }

    return {
      // Routes evaluated BEFORE Next.js pages. If matched, they never reach
      // the page router — so we MUST NOT intercept Next.js internal routes.
      beforeFiles: [],

      // After page-router lookup (so /api/auth/* is handled by Next.js first):
      afterFiles: [
        {
          // Proxy everything under /api/v1/* to FastAPI.
          // /api/auth/* is intentionally NOT included — those stay in Next.js
          // for NextAuth (Google OAuth, session management).
          source: '/api/v1/:path*',
          destination: `${apiUrl}/api/v1/:path*`,
        },
      ],
      fallback: [],
    };
  },

  async redirects() {
    return [
      {
        source: '/admin/login',
        destination: '/login',
        permanent: true,
      },
    ];
  },

  async headers() {
    const privateNoIndex = [{ key: 'X-Robots-Tag', value: 'noindex, nofollow' }];
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
        ],
      },
      {
        source: '/llms.txt',
        headers: [
          { key: 'Content-Type', value: 'text/plain; charset=utf-8' },
          { key: 'Cache-Control', value: 'public, max-age=3600, s-maxage=86400' },
        ],
      },
      {
        source: '/llms-full.txt',
        headers: [
          { key: 'Content-Type', value: 'text/plain; charset=utf-8' },
          { key: 'Cache-Control', value: 'public, max-age=3600, s-maxage=86400' },
        ],
      },
      { source: '/dashboard/:path*', headers: privateNoIndex },
      { source: '/admin/:path*', headers: privateNoIndex },
      { source: '/alumni/:path*', headers: privateNoIndex },
      { source: '/login', headers: privateNoIndex },
      { source: '/register', headers: privateNoIndex },
      { source: '/reset-password', headers: privateNoIndex },
      { source: '/verify-email', headers: privateNoIndex },
    ];
  },
};

export default nextConfig;
