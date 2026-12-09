import { NextResponse } from "next/server";

export async function GET() {
  return NextResponse.json(
    {
      apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY || "",
      authDomain: "visroslot.com",
      projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || "visroslot",
      storageBucket:
        process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET ||
        "visroslot.firebasestorage.app",
    },
    {
      status: 200,
      headers: {
        "Cache-Control": "public, max-age=300",
      },
    }
  );
}
