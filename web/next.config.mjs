/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  turbopack: { root: import.meta.dirname }, // the repo root has its own lockfile
};

export default nextConfig;
