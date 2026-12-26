/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  turbopack: { root: import.meta.dirname }, // the repo root has its own lockfile
  // Every page is built once per language under /en, /lg and /sw. The address people see never changes:
  // the "lang" cookie picks which copy is served, so all of them stay fast, ready-made files.
  rewrites: async () => ({
    beforeFiles: [],
    afterFiles: ["lg", "sw", "en"].flatMap((lang) => {
      const has = lang === "en" ? undefined : [{ type: "cookie", key: "lang", value: lang }];
      return [
        { source: "/", has, destination: `/${lang}` },
        { source: "/:path((?!_next/|api/|(?:en|lg|sw)(?:/|$)).+)", has, destination: `/${lang}/:path` },
      ];
    }),
    fallback: [],
  }),
};

export default nextConfig;
