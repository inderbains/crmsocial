/** @type {import('next').NextConfig} */
export default {
  poweredByHeader: false,

  outputFileTracingIncludes: {
    '/api/rv-pdfjs/**': [
      './node_modules/pdfjs-dist/build/pdf.min.mjs',
      './node_modules/pdfjs-dist/build/pdf.worker.min.mjs',
      './node_modules/pdfjs-dist/cmaps/**/*',
      './node_modules/pdfjs-dist/standard_fonts/**/*',
      './node_modules/pdfjs-dist/wasm/**/*',
      './node_modules/pdfjs-dist/iccs/**/*',
    ],
  },

  async headers() {
    return [{ source: '/:path*', headers: [
      { key: 'X-Content-Type-Options', value: 'nosniff' },
      { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
    ] }];
  },

  trailingSlash: true,
  images: { unoptimized: true },
  basePath: process.env.NEXT_PUBLIC_BASE_PATH || '',

  webpack(config) {
    config.module.rules.push({
      test: /pdf\.worker\.min\.mjs$/,
      type: 'asset/resource',
      generator: {
        filename: 'static/media/pdf-worker.[contenthash].js'
      },
    });
    return config;
  },
};
