import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "ScaleLab — Distributed System Design & C++20 Simulation Studio",
  description: "Visually design distributed architectures and simulate traffic, queueing, caching, load balancing, and failures with a deterministic C++20 discrete-event engine.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="dark" suppressHydrationWarning>
      <body>{children}</body>
    </html>
  );
}
