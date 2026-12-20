import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // STATIC_EXPORT=1 produces a fully static export (out/) consumed by the
  // Capacitor Android build. The default build stays server-rendered and is
  // served by server.js (Next + Socket.IO on a single port).
  ...(process.env.STATIC_EXPORT === "1" ? { output: "export" as const } : {}),
};

export default nextConfig;
