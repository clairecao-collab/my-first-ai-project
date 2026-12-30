import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: "个人记账",
  description: "记录每天的收入和支出，随时查看余额。",
};

export const viewport: Viewport = { themeColor: "#f4f1ea" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="zh-CN">
      <body>{children}</body>
    </html>
  );
}
