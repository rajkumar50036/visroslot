"use client";

import React, { useState } from "react";
import Link from "next/link";
import { ChevronDown } from "lucide-react";

export default function FAQ() {
  const [openIndex, setOpenIndex] = useState<number | null>(0);

  const faqs: { question: string; answer: React.ReactNode }[] = [
    {
      question: "What is VISROSLOT?",
      answer:
        "VISROSLOT is an online appointment scheduling platform founded by Naitik Sharma for service businesses such as salons, clinics, spas, fitness studios, and consultants. It combines a public booking link, staff calendar synchronization, and customer history in one workspace.",
    },
    {
      question: "Who is the founder of VISROSLOT?",
      answer: (
        <>
          VISROSLOT was founded by Naitik Sharma to help Indian salons, clinics, spas, fitness centres, and independent professionals accept online bookings without technical complexity.{" "}
          <Link
            href="/about#meet-the-founder"
            className="text-[#046A38] dark:text-[#C6A15B] font-medium hover:underline"
          >
            Meet the Founder
          </Link>
        </>
      ),
    },
    {
      question: "How quickly does my booking link go live?",
      answer:
        "Your dedicated booking URL and QR code are generated as soon as you save your business profile, so you can share them immediately on WhatsApp, Instagram, or at your counter.",
    },
    {
      question: "How does staff scheduling avoid double-bookings?",
      answer:
        "VISROSLOT checks each specialist's working hours, break windows, and existing appointments before confirming a booking inside a serialized server transaction.",
    },
    {
      question: "How are customer records kept private under India's DPDP framework?",
      answer:
        "Your customer directory belongs strictly to your business account with tenant isolation, published privacy notices, affirmative consent logging, and a dedicated Privacy Rights Portal (/privacy-requests).",
    },
    {
      question: "How do I reach support?",
      answer:
        "Our team is available by phone at +91 93913 54003, by email at privacy@visroslot.com, and via the support contact page (/contact) for onboarding and account assistance.",
    },
  ];

  return (
    <section
      id="faq"
      className="py-20 sm:py-24 bg-[#FFFFFF] dark:bg-[#0E1513] text-[#202923] dark:text-[#F2F4F2] border-b border-[#E8EDE9] dark:border-[#22322D] transition-colors duration-200"
    >
      <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 space-y-10">
        <div className="text-center space-y-2">
          <p className="text-sm font-medium text-[#046A38] dark:text-[#C6A15B]">
            Questions
          </p>
          <h2 className="font-display text-3xl sm:text-4xl font-semibold tracking-[-0.02em] text-[#202923] dark:text-[#F2F4F2]">
            Frequently asked questions
          </h2>
        </div>

        <div className="divide-y divide-[#E8EDE9] dark:divide-[#22322D] border-t border-b border-[#E8EDE9] dark:border-[#22322D]">
          {faqs.map((faq, index) => {
            const isOpen = openIndex === index;
            return (
              <div key={faq.question}>
                <button
                  type="button"
                  aria-expanded={isOpen}
                  onClick={() => setOpenIndex(isOpen ? null : index)}
                  className="w-full py-5 text-left flex items-center justify-between gap-4 focus:outline-none cursor-pointer"
                >
                  <span className="font-display font-semibold text-base text-[#202923] dark:text-[#F2F4F2]">
                    {faq.question}
                  </span>
                  <ChevronDown
                    className={`w-4 h-4 text-[#66736A] dark:text-[#A6B5AD] shrink-0 transition-transform duration-150 ${
                      isOpen ? "rotate-180" : ""
                    }`}
                  />
                </button>
                <div
                  className={
                    isOpen
                      ? "pb-5 text-[15px] text-[#66736A] dark:text-[#A6B5AD] leading-[1.6]"
                      : "hidden"
                  }
                >
                  {faq.answer}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
