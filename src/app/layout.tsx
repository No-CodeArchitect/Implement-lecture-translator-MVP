import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Lecture Flow", template: "%s · Lecture Flow" },
  description: "영어 강의를 한국어 자막으로 실시간 전달합니다.",
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#f6f5f0" };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="ko">
      <body>{children}</body>
    </html>
  );
}
