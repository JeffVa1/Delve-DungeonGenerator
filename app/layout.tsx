import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  metadataBase: new URL(
    process.env.VERCEL_PROJECT_PRODUCTION_URL
      ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
      : "http://localhost:3000",
  ),
  title: "MYTHGRID — Personal Dungeon Studio",
  description:
    "Generate, sculpt, connect, and export richly rendered multi-level 3D D&D dungeons from any seed.",
  applicationName: "MYTHGRID",
  icons: {
    icon: [{ url: "/favicon.svg", type: "image/svg+xml" }],
    shortcut: "/favicon.svg",
    apple: "/favicon.svg",
  },
  keywords: [
    "D&D dungeon generator",
    "battle map",
    "dungeon editor",
    "tabletop RPG",
    "procedural map",
  ],
  openGraph: {
    title: "MYTHGRID — Personal Dungeon Studio",
    description:
      "A seed-based 3D dungeon studio with smart walls, biomes, water, elevation, linked levels, and manual editing.",
    type: "website",
    images: [{ url: "/og.png", width: 1586, height: 992, alt: "MYTHGRID 3D dungeon editor" }],
  },
  twitter: {
    card: "summary_large_image",
    title: "MYTHGRID — Personal Dungeon Studio",
    description:
      "Generate and shape atmospheric multi-level 3D D&D dungeons.",
    images: ["/og.png"],
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable}`}
    >
      <body className="antialiased">{children}</body>
    </html>
  );
}
