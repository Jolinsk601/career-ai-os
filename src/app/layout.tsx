import type { ReactNode } from "react";
import type { Metadata } from "next";
import { UserProvider } from "@/contexts/user-context";
import "./globals.css";

export const metadata: Metadata = {
  title: "职引",
  description: "职引 - AI产品经理成长教练",
};

export default function RootLayout({
  children,
}: {
  children: ReactNode;
}) {
  return (
    <html lang="zh-CN" className="h-full antialiased">
      <body className="min-h-full flex flex-col">
        <UserProvider>{children}</UserProvider>
      </body>
    </html>
  );
}
