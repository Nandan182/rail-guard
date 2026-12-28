import type { Metadata } from 'next';
import './globals.css';
import { ModeProvider } from '@/context/ModeContext';
import Navbar from '@/components/layout/Navbar';
import Sidebar from '@/components/layout/Sidebar';
import AdminKeyModal from '@/components/ui/AdminKeyModal';

export const metadata: Metadata = {
  title: 'RailGuard — Cinematic 3D Track Vibration Telemetry & Condition System',
  description:
    'High-end IoT telemetry dashboard for ESP8266 + MPU6050 vibration analysis, deep baseline calibration, and real-time structural health index.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:ital,wght@0,400;0,500;0,600;0,700;1,400&family=Inter:wght@300;400;500;600;700&family=Sora:wght@300;400;500;600;700;800&display=swap"
          rel="stylesheet"
        />
      </head>
      <body
        className="min-h-screen bg-[#0D0F12] text-[#F1F5F9] flex flex-col antialiased selection:bg-[#A8BCD2] selection:text-[#0D0F12]"
        style={{
          fontFamily: "'Inter', sans-serif",
          // @ts-ignore
          '--font-sora': "'Sora', sans-serif",
          '--font-inter': "'Inter', sans-serif",
          '--font-mono': "'IBM Plex Mono', monospace",
        }}
        suppressHydrationWarning
      >
        {/* Ambient Dramatic Lighting Accents */}
        <div className="fixed inset-0 pointer-events-none z-0 overflow-hidden">
          <div className="absolute -top-40 left-1/2 -translate-x-1/2 w-[900px] h-[450px] bg-gradient-to-b from-[#2457FF]/15 via-[#A8BCD2]/5 to-transparent blur-3xl opacity-70" />
          <div className="absolute top-1/3 -left-48 w-[500px] h-[500px] bg-[#A8BCD2]/5 rounded-full blur-3xl" />
          <div className="absolute -bottom-48 right-0 w-[600px] h-[600px] bg-[#2457FF]/10 rounded-full blur-3xl opacity-60" />
        </div>

        <ModeProvider>
          <div className="relative z-10 flex flex-col min-h-screen">
            <Navbar />
            <div className="flex-1 flex flex-col md:flex-row min-h-[calc(100vh-65px)]">
              <Sidebar />
              <main className="flex-1 p-3 md:p-6 lg:p-8 overflow-x-hidden min-w-0">
                {children}
              </main>
            </div>
            <AdminKeyModal />
          </div>
        </ModeProvider>
      </body>
    </html>
  );
}
