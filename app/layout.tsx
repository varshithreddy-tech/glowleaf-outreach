import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Glowleaf Creator Outreach",
  description: "Upload a creator roster; the agent sends offers, negotiates within approved fees and reports back.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <header className="top">
          <a href="/" className="brand">
            <span className="leaf">❋</span> Glowleaf <span className="muted">Creator Outreach</span>
          </a>
        </header>
        <main className="wrap">{children}</main>
      </body>
    </html>
  );
}
