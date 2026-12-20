import localFont from "next/font/local";
import "./globals.css";

import Providers from "@/lib/Providers";
import Navbar from "@/components/Navbar";

const geistSans = localFont({
  src: "./fonts/GeistVF.woff",
  variable: "--font-geist-sans",
  weight: "100 900",
});
const geistMono = localFont({
  src: "./fonts/GeistMonoVF.woff",
  variable: "--font-geist-mono",
  weight: "100 900",
});

// The theme bootstrap lives in frontend/public/theme-init.js and is served
// same-origin. The production CSP (`script-src 'self'`) blocks inline scripts,
// so the previous inline bootstrap snippet would not run once the CSP is
// enforced (issue #1151). NEXT_PUBLIC_BASE_PATH keeps the URL correct for
// PR preview deployments mounted under a sub-path.
const themeInitSrc = `${process.env.NEXT_PUBLIC_BASE_PATH || ""}/theme-init.js`;

export const metadata = {
  title: "StellarHunts",
  description: "Solve puzzles and claim NFT rewards!",
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <head>
        {/* Blocking, same-origin script: applies the saved theme before paint. */}
        <script src={themeInitSrc} />
      </head>
      <body
        className={`${geistSans.variable} ${geistMono.variable} antialiased`}
      >
        <Providers>
          <Navbar />
          {children}
        </Providers>
      </body>
    </html>
  );
}
