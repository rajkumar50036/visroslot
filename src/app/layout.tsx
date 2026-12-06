import type { Metadata, Viewport } from "next";
import { Inter, Manrope } from "next/font/google";
import "./globals.css";
import { ThemeProvider } from "@/components/theme/ThemeProvider";
import { GlobalDeploySignoutGuard } from "@/components/auth/GlobalDeploySignoutGuard";
import { VisroSlotTracker } from "@/components/analytics/VisroSlotTracker";
import { InAppBrowserBreakout } from "@/components/browser/InAppBrowserBreakout";
import { BrandLaunchSplash } from "@/components/brand/BrandLaunchSplash";
import { PwaRegistrar } from "@/components/pwa/PwaRegistrar";
import { CookieConsentBanner } from "@/components/legal/CookieConsentBanner";
import { NativeAppBridge } from "@/components/pwa/NativeAppBridge";

const inter = Inter({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-inter",
  display: "swap",
});

const manrope = Manrope({
  subsets: ["latin"],
  weight: ["500", "600", "700"],
  variable: "--font-manrope",
  display: "swap",
});

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 5,
};

const APP_URL = process.env.NEXT_PUBLIC_APP_URL || "https://visroslot.com";

export const metadata: Metadata = {
  metadataBase: new URL(APP_URL),
  alternates: {
    canonical: "/",
  },
  title: {
    default: "VISROSLOT — Online Appointment Scheduling & CRM",
    template: "%s | VISROSLOT",
  },
  description:
    "VISROSLOT provides online appointment scheduling, store QR booking links, staff schedule management, and customer CRM for salons, clinics, spas, studios, and consultants in India.",
  authors: [{ name: "Naitik Sharma" }],
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-image-preview": "large",
      "max-snippet": -1,
    },
  },
  openGraph: {
    type: "website",
    locale: "en_IN",
    url: APP_URL,
    siteName: "VISROSLOT",
    title: "VISROSLOT — Online Appointment Scheduling & CRM",
    description:
      "Let your customers book online while you manage appointments, staff schedules, and customer records in one place.",
    images: [
      {
        url: "/assets/visroslot-logo-full.png",
        width: 1200,
        height: 630,
        alt: "VISROSLOT Platform Banner",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "VISROSLOT — Online Appointment Scheduling & CRM",
    description:
      "Online appointment booking, store QR codes, and staff management built for Indian service businesses.",
    images: ["/assets/visroslot-logo-full.png"],
  },
  verification: {
    google:
      process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION ||
      "qj45erdvHFYdJqEha48j-SGOM1Jpyu78nnwptwPBbT4",
  },
  manifest: "/manifest.json",
  icons: {
    icon: [
      { url: "/favicon.ico?v=3" },
      { url: "/favicon.png?v=3", sizes: "32x32", type: "image/png" },
      { url: "/icon-192.png?v=3", sizes: "192x192", type: "image/png" },
      { url: "/assets/visroslot-circle-logo.png", sizes: "1024x1024", type: "image/png" },
    ],
    apple: [
      { url: "/apple-touch-icon.png?v=3", sizes: "180x180", type: "image/png" },
    ],
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="en"
      className={`light scroll-smooth ${inter.variable} ${manrope.variable}`}
    >
      <head>
        {/* Preconnect critical infrastructure */}
        <link rel="preconnect" href="https://firestore.googleapis.com" crossOrigin="anonymous" />
        <link rel="dns-prefetch" href="https://firestore.googleapis.com" />

        {/* Structured Schema.org JSON-LD for Google Search */}
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify({
              "@context": "https://schema.org",
              "@graph": [
                {
                  "@type": "WebSite",
                  "@id": `${APP_URL}/#website`,
                  name: "VISROSLOT",
                  alternateName: ["VisroSlot", "Visro Slot"],
                  url: `${APP_URL}/`,
                  publisher: {
                    "@id": `${APP_URL}/#organization`,
                  },
                },
                {
                  "@type": "Organization",
                  "@id": `${APP_URL}/#organization`,
                  name: "VisroSlot",
                  alternateName: ["VISROSLOT", "Visro Slot"],
                  url: APP_URL,
                  logo: `${APP_URL}/assets/visroslot-circle-logo.png`,
                  founder: {
                    "@type": "Person",
                    name: "Naitik Sharma",
                    jobTitle: "Founder",
                  },
                  founders: [
                    {
                      "@type": "Person",
                      name: "Naitik Sharma",
                      jobTitle: "Founder",
                    },
                  ],
                  sameAs: ["https://www.instagram.com/visroslot"],
                  contactPoint: {
                    "@type": "ContactPoint",
                    telephone: "+91-93913-54003",
                    contactType: "customer support",
                    areaServed: "IN",
                  },
                },
                {
                  "@type": "Person",
                  "@id": `${APP_URL}/#founder`,
                  name: "Naitik Sharma",
                  jobTitle: "Founder of VisroSlot",
                  worksFor: {
                    "@id": `${APP_URL}/#organization`,
                  },
                },
                {
                  "@type": "SoftwareApplication",
                  name: "VisroSlot",
                  alternateName: "Visro Slot",
                  applicationCategory: "BusinessApplication",
                  operatingSystem: "Web",
                  url: APP_URL,
                  description:
                    "VisroSlot, founded by Naitik Sharma, provides online appointment scheduling, QR booking links, staff management, and customer CRM for salons, clinics, spas, studios, and consultants in India.",
                  author: {
                    "@id": `${APP_URL}/#founder`,
                  },
                  creator: {
                    "@id": `${APP_URL}/#founder`,
                  },
                  offers: {
                    "@type": "AggregateOffer",
                    priceCurrency: "INR",
                    lowPrice: "499",
                    highPrice: "999",
                    offerCount: "2",
                  },
                  publisher: {
                    "@id": `${APP_URL}/#organization`,
                  },
                },
              ],
            }),
          }}
        />

        {/* Synchronous Default Light Theme Enforcer */}
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){try{var t=localStorage.getItem('visroslot_theme');if(!t||t==='light'){document.documentElement.classList.add('light');document.documentElement.classList.remove('dark');}else if(t==='dark'){document.documentElement.classList.add('dark');document.documentElement.classList.remove('light');}}catch(e){document.documentElement.classList.add('light');}})();`,
          }}
        />
      </head>
      <body className="antialiased min-h-screen bg-[#FAF9F6] text-[#161B18] dark:bg-[#0E1513] dark:text-[#F2F4F2] font-sans transition-colors duration-200 selection:bg-[#123C30] selection:text-white">
        <ThemeProvider>
          <PwaRegistrar />
          <NativeAppBridge />
          <BrandLaunchSplash />
          <InAppBrowserBreakout />
          <GlobalDeploySignoutGuard />
          <VisroSlotTracker />
          <CookieConsentBanner />
          {children}
        </ThemeProvider>
      </body>
    </html>
  );
}
