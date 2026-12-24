import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'DeepNoema Atoms Studio · Multi-Agent App Builder',
  description:
    'AI-Native 多智能体应用构建平台：Mike 路由调度 + Emma 规划 + Alex 流式编码 + Visual Editor 点选精修 + 内置 Cloud DB 与原子发布。',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="zh-CN">
      <body className="min-h-screen bg-zinc-50 text-zinc-950 antialiased selection:bg-indigo-100 selection:text-indigo-900">
        {children}
      </body>
    </html>
  );
}
