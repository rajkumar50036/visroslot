# VisroSlot (`Visro Slot`) — Appointment Booking & Business Management SaaS

**Website:** https://visroslot.pages.dev  
**Founder:** Naitik Sharma  
**Tagline:** *Every slot. Simplified.*

VisroSlot is an online appointment-booking and business-management platform built for service businesses in India—including salons, barbershops, beauty parlours, spas, clinics, physiotherapists, fitness studios, consultants, tutors, and photographers.

---

## Core Capabilities

- **Public Booking Link & Store QR Code (`/book/[slug]`)**: Customers view live available slots, choose services and specialists, and book online without friction. Downloadable store QR codes and instant WhatsApp/app sharing.
- **Business Owner Dashboard (`/app`)**: Time-aware owner greeting, daily appointment calendar, staff schedule management, customer CRM ledger, customer review management, and Razorpay subscription billing.
- **Atomic Slot Conflict Prevention**: Transaction preconditions on Cloud Firestore (`slot_locks`) prevent double-booking under concurrent requests.
- **Super Admin Console & Contact Inbox (`/super-admin`)**: Light-theme operational console with real-time Contact Us inbox (`/super-admin/messages`), audible alerts, user/subscription management, and audit logs.
- **Security & Compliance**: Verified Firebase Auth / HMAC-signed sessions, distributed Cloudflare KV rate limiting (`RATE_LIMIT_KV`), and DPDP Act compliance workflows (`/privacy/requests`).

---

## Technology Stack

- **Frontend**: Next.js 14 (App Router), React 18, TypeScript, Tailwind CSS
- **Hosting & Edge**: Cloudflare Pages + Cloudflare Workers (`@opennextjs/cloudflare`), Cloudflare KV
- **Database & Auth**: Firebase Authentication & Cloud Firestore
- **Payments**: Razorpay Subscriptions & Orders

---

## Key Public URLs

- **Home**: https://visroslot.pages.dev/
- **About & Founder**: https://visroslot.pages.dev/about
- **Features**: https://visroslot.pages.dev/features
- **Pricing**: https://visroslot.pages.dev/pricing
- **Contact Us**: https://visroslot.pages.dev/contact
- **Sitemap**: https://visroslot.pages.dev/sitemap.xml
