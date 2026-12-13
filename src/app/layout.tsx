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
  title: {
    default: "VISROSLOT – Online Appointment Booking & Business Automation Software",
    template: "%s | VISROSLOT",
  },
  description:
    "VISROSLOT helps local service businesses manage appointments, online bookings, customer scheduling and business operations with an easy-to-use appointment booking platform.",
  authors: [{ name: "Naitik Sharma" }],
  keywords: [
    "Naitik Sharma",
    "Naitik Sharma Founder",
    "Naitik Sharma CEO",
    "VISROSLOT Founder",
    "Founder of VISROSLOT",
    "VISROSLOT CEO",
    "VISROSLOT",
    "Appointment Booking Software",
    "Online Appointment Scheduling Software",
    "Business Automation Software",
    "SaaS Founder India",
  ],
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
    siteName: "VISRO SLOT",
    title: "VISRO SLOT – Online Appointment Booking & Business Management",
    description:
      "Simplify appointment scheduling with VISRO SLOT. Manage bookings, customers, staff, and business operations with an easy online appointment booking platform.",
    images: [
      {
        url: "/assets/visroslot-circle-logo.png",
        width: 512,
        height: 512,
        alt: "VISRO SLOT Logo",
      },
    ],
  },
  twitter: {
    card: "summary",
    title: "VISRO SLOT – Online Appointment Booking & Business Management",
    description:
      "Simplify appointment scheduling with VISRO SLOT. Manage bookings, customers, staff, and business operations with an easy online appointment booking platform.",
    images: ["/assets/visroslot-circle-logo.png"],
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
        <link rel="preconnect" href="https://firestore.googleapis.com" crossOrigin="anonymous" />
        <link rel="preconnect" href="https://identitytoolkit.googleapis.com" crossOrigin="anonymous" />
        <link rel="dns-prefetch" href="https://checkout.razorpay.com" />
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){if(typeof window==="undefined")return;var key="visro_chunk_recover";function recover(){try{if(sessionStorage.getItem(key)==="1")return;sessionStorage.setItem(key,"1");var p=[];if("caches"in window){p.push(caches.keys().then(function(ks){return Promise.all(ks.map(function(k){return caches.delete(k);}));}));}Promise.all(p).finally(function(){window.location.reload();});}catch(e){}}window.addEventListener("error",function(e){var t=e&&e.target;if(t&&(t.tagName==="SCRIPT"||t.tagName==="LINK")){var u=t.src||t.href||"";if(u.indexOf("/_next/static/")!==-1)recover();}},true);window.addEventListener("unhandledrejection",function(e){var m=String((e&&e.reason&&e.reason.message)||e&&e.reason||"");if(m.indexOf("ChunkLoadError")!==-1||m.indexOf("Loading chunk")!==-1)recover();});})();`,
          }}
        />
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
                  name: "VISRO SLOT",
                  alternateName: ["VISROSLOT", "VisroSlot", "Visro Slot"],
                  url: `${APP_URL}/`,
                  publisher: {
                    "@id": `${APP_URL}/#organization`,
                  },
                },
                {
                  "@type": "Organization",
                  "@id": `${APP_URL}/#organization`,
                  name: "VISRO SLOT",
                  alternateName: ["VISROSLOT", "VisroSlot", "Visro Slot"],
                  url: APP_URL,
                  logo: `${APP_URL}/assets/visroslot-circle-logo.png`,
                  founder: {
                    "@id": `${APP_URL}/#founder`,
                  },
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
                  jobTitle: "Founder & CEO of VISROSLOT",
                  url: `${APP_URL}/about`,
                  worksFor: {
                    "@id": `${APP_URL}/#organization`,
                  },
                },
                {
                  "@type": "SoftwareApplication",
                  name: "VISRO SLOT",
                  alternateName: ["VISROSLOT", "VisroSlot", "Visro Slot"],
                  applicationCategory: "BusinessApplication",
                  operatingSystem: "Web, Windows, Android",
                  url: APP_URL,
                  description:
                    "Simplify appointment scheduling with VISRO SLOT. Manage bookings, customers, staff, and business operations with an easy online appointment booking platform.",
                  author: {
                    "@id": `${APP_URL}/#founder`,
                  },
                  creator: {
                    "@id": `${APP_URL}/#founder`,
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
