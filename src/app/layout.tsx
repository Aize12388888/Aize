import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "🐱耋",
  description: "会聊天、查网页、读文档、记住偏好的猫猫助手",
  icons: {
    icon: "/cat-avatar.png",
  },
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="zh-CN">
      <body>{children}</body>
    </html>
  );
}

