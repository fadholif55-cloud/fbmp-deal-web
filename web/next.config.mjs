/** @type {import('next').NextConfig} */
const nextConfig = {
  // Proyek ini tidak memakai ESLint; jangan gagalkan build karenanya
  eslint: { ignoreDuringBuilds: true },
  poweredByHeader: false,
};

export default nextConfig;
