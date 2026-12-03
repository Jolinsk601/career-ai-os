import type { Metadata } from "next";
import { UserProvider } from "@/contexts/user-context";
import "./globals.css";

export const metadata: Metadata = {
  title: "职引 AI Career OS",
  description: "职业目标驱动的个人成长操作系统",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="zh-CN" className="h-full antialiased">
      <body className="min-h-full flex flex-col">
        <UserProvider>{children}</UserProvider>
      </body>
    </html>
  );
}
