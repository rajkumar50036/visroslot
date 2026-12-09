import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const formData = await req.formData();
    const filename = String(formData.get("filename") || "statement.pdf").replace(/[^a-zA-Z0-9._-]/g, "_");
    const mimeType = String(formData.get("mimeType") || "application/octet-stream");
    const base64 = String(formData.get("base64") || "");

    if (!base64) {
      return NextResponse.json({ error: "MISSING_DATA" }, { status: 400 });
    }

    const binaryStr = atob(base64);
    const bytes = new Uint8Array(binaryStr.length);
    for (let i = 0; i < binaryStr.length; i++) {
      bytes[i] = binaryStr.charCodeAt(i);
    }

    return new NextResponse(bytes, {
      status: 200,
      headers: {
        "Content-Type": mimeType,
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (err: any) {
    return NextResponse.json({ error: "EXPORT_FAILED", message: err?.message }, { status: 500 });
  }
}
