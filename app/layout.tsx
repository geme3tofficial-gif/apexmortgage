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
  title: {
    default: "Surecrest Bank | Your Trust. Our Commitment.",
    template: "%s | Surecrest Bank",
  },
  description:
    "Bank with confidence through secure, straightforward online banking from Surecrest Bank.",
  icons: {
    icon: "/images/surecrest-monogram.jpg",
    shortcut: "/images/surecrest-monogram.jpg",
    apple: "/images/surecrest-monogram.jpg",
  },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
