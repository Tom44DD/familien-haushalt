// src/app/immobilien/layout.tsx
import type { Metadata, Viewport } from "next";
import { redirect } from "next/navigation";
import { ImmoNav } from "@/components/immo/ImmoNav";
import { getVerifiedImmoSession } from "@/lib/immoAuth";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  manifest: "/immobilien/manifest.webmanifest",
  icons: {
    icon: [
      { url: "/immo-favicon-32.png", sizes: "32x32", type: "image/png" },
      { url: "/immo-icon-192.png", sizes: "192x192", type: "image/png" },
    ],
    apple: [
      { url: "/immo-apple-touch-icon.png", sizes: "180x180", type: "image/png" },
    ],
  },
  appleWebApp: {
    capable: true,
    title: "Immo WE 14",
    statusBarStyle: "black-translucent",
  },
};

export const viewport: Viewport = {
  themeColor: "#0B0F17",
};

export default async function ImmobilienProtectedLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await getVerifiedImmoSession();
  if (!session) {
    redirect("/immobilien/login");
  }

  return (
    <div className="min-h-screen bg-[#0B0F17] text-slate-100">
      <div className="pointer-events-none fixed inset-x-0 top-0 h-72 bg-[radial-gradient(ellipse_at_top,rgba(250,204,21,0.14),transparent_65%)]" />

      <ImmoNav userEmail={session.email ?? undefined} />

      <main className="relative mx-auto max-w-6xl space-y-8 px-6 py-8">
        {children}
      </main>
    </div>
  );
}