import { NextResponse } from "next/server";

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const rawNext = searchParams.get("next") || "/app/overview";
  const isSafeRelative =
    rawNext.startsWith("/") && !rawNext.startsWith("//") && !rawNext.includes("\\");
  const safeNext = isSafeRelative ? rawNext : "/app/overview";
  return NextResponse.redirect(`${origin}${safeNext}`);
}
