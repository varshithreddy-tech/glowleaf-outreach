import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["imapflow", "mailparser", "nodemailer", "exceljs"],
  outputFileTracingIncludes: { "/api/**": ["./db/schema.sql"] },
  poweredByHeader: false,
};

export default nextConfig;
