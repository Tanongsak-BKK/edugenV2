import type { NextConfig } from "next";
import path from "path";

const nextConfig: NextConfig = {
  output: "standalone",
  turbopack: {
    root: path.join(__dirname, ".."),
  },
  // ที่จำของ npm run dev ค้าง CSS เก่าไว้ข้ามการเปิดใหม่ (เจอ 2 ครั้ง 2026-12-22) → ปิด · มีผลแค่โหมด dev ไม่กระทบ build
  experimental: {
    turbopackFileSystemCacheForDev: false,
  },
};

export default nextConfig;
