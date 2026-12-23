import type { NextConfig } from 'next';

const config: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  agentRules: false,
  devIndicators: false,
  // the repository has other lockfiles above this folder
  turbopack: { root: import.meta.dirname },
};
export default config;
