"use client";

import { useEffect, useState } from "react";

export const EXAMPLE_RANDOM_NAMES = [
  "Ananya Deshmukh",
  "Vikram Kulkarni",
  "Meera Nair",
  "Rohan Malhotra",
  "Kavita Joshi",
  "Arjun Verma",
  "Sneha Iyer",
  "Siddharth Kapoor",
  "Neha Gupta",
  "Aditya Menon",
  "Pooja Chatterjee",
  "Karan Khanna",
] as const;

export const EXAMPLE_RANDOM_STAFF_NAMES = [
  "Dr. Kavita Rao",
  "Rohan Desai",
  "Meera Krishnan",
  "Dr. Aditya Sen",
  "Neha Kulkarni",
  "Vikram Bhatia",
] as const;

// 11-digit example mobile numbers across the website
export const EXAMPLE_11_DIGIT_PHONES = [
  "09876543210",
  "09823415678",
  "09145678231",
  "09765123489",
  "09988776655",
  "09811223344",
  "09654321890",
  "09512346789",
] as const;

export function pickRandomExampleName(): string {
  return EXAMPLE_RANDOM_NAMES[Math.floor(Math.random() * EXAMPLE_RANDOM_NAMES.length)];
}

export function pickRandomStaffExampleName(): string {
  return EXAMPLE_RANDOM_STAFF_NAMES[
    Math.floor(Math.random() * EXAMPLE_RANDOM_STAFF_NAMES.length)
  ];
}

export function pickRandom11DigitPhone(): string {
  return EXAMPLE_11_DIGIT_PHONES[
    Math.floor(Math.random() * EXAMPLE_11_DIGIT_PHONES.length)
  ];
}

export function useRandomExample() {
  const [example, setExample] = useState<{
    name: string;
    staffName: string;
    phone: string;
  }>({
    name: EXAMPLE_RANDOM_NAMES[0],
    staffName: EXAMPLE_RANDOM_STAFF_NAMES[0],
    phone: EXAMPLE_11_DIGIT_PHONES[0],
  });

  useEffect(() => {
    setExample({
      name: pickRandomExampleName(),
      staffName: pickRandomStaffExampleName(),
      phone: pickRandom11DigitPhone(),
    });
  }, []);

  return example;
}
