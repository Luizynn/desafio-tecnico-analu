import type { NextConfig } from 'next'

const nextConfig: NextConfig = {
  // Sem o indicador "N" do Next.js no canto da tela em `npm run dev`.
  devIndicators: false,
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      '*.css': {
        loaders: ['@tailwindcss/turbopack'],
        as: '*.css',
      },
    },
  },
}

export default nextConfig
