import type { Metadata } from "next";
import "./globals.css";
import { Shell } from "./components/shell";

export const metadata: Metadata = {
  title: "Glowleaf Creator Outreach",
  description: "Upload a creator roster; the agent sends offers, negotiates within approved fees and reports back.",
};

// Applies the saved theme (or the OS preference) before first paint, so there is no flash.
const themeInit = `(function(){try{var t=localStorage.getItem("glowleaf.theme");if(t!=="light"&&t!=="dark"){t=window.matchMedia&&window.matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light";}document.documentElement.dataset.theme=t;}catch(e){document.documentElement.dataset.theme="light";}})();`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInit }} />
      </head>
      <body>
        <Shell>{children}</Shell>
      </body>
    </html>
  );
}
