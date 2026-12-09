/**
 * Pure-JS A4 Landscape PDF generator for VISROSLOT Monthly Statements.
 * Downloads a real .pdf file directly without relying on browser Print dialogs.
 * Embeds the store logo (if uploaded) in the header and "Powered by VISROSLOT" + logo at the bottom.
 */

export interface StatementRow {
  date: string;
  time: string;
  customer: string;
  phone: string;
  service: string;
  status: string;
  amount: number;
}

function pdfEscape(text: string): string {
  return String(text || "")
    .replace(/[^\x20-\x7E]/g, " ")
    .replace(/\\/g, "\\\\")
    .replace(/\(/g, "\\(")
    .replace(/\)/g, "\\)");
}

async function loadImageAsJpegBytes(
  url: string,
  size = 128
): Promise<{ bytes: Uint8Array; width: number; height: number } | null> {
  try {
    const img = new Image();
    img.crossOrigin = "anonymous";
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error("Image load failed"));
      img.src = url;
    });
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, size, size);
    ctx.drawImage(img, 0, 0, size, size);
    const dataUrl = canvas.toDataURL("image/jpeg", 0.9);
    const base64 = dataUrl.split(",")[1];
    const bin = atob(base64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) {
      bytes[i] = bin.charCodeAt(i);
    }
    return { bytes, width: size, height: size };
  } catch {
    return null;
  }
}

export async function downloadMonthlyStatementPdf(params: {
  businessName: string;
  month: string;
  rows: StatementRow[];
  totalRevenue: number;
  completedCount: number;
  logoUrl?: string;
}) {
  if (typeof window === "undefined") return;

  const { businessName, month, rows, totalRevenue, completedCount, logoUrl } = params;
  const pageWidth = 842;
  const pageHeight = 595;
  const margin = 36;
  const lineHeight = 16;

  const [storeImg, visroImg] = await Promise.all([
    logoUrl ? loadImageAsJpegBytes(logoUrl, 128) : Promise.resolve(null),
    loadImageAsJpegBytes("/assets/visroslot-circle-logo.png", 96),
  ]);

  const lines: string[] = [];
  const addText = (x: number, y: number, size: number, text: string, bold = false) => {
    lines.push(
      `BT /${bold ? "F2" : "F1"} ${size} Tf ${x} ${y} Td (${pdfEscape(text)}) Tj ET`
    );
  };

  let headerX = margin;
  if (storeImg) {
    lines.push(`q 36 0 0 36 ${margin} ${pageHeight - 58} cm /ImStore Do Q`);
    headerX = margin + 46;
  }

  let y = pageHeight - 38;
  addText(headerX, y, 16, `${businessName || "VISROSLOT"} - Monthly Statement (${month})`, true);
  y -= 18;
  addText(
    headerX,
    y,
    10,
    `Total Bookings: ${rows.length}   |   Completed: ${completedCount}   |   Total Completed Revenue: Rs. ${totalRevenue.toLocaleString("en-IN")}`
  );
  y -= 14;
  lines.push(`0.8 w ${margin} ${y} m ${pageWidth - margin} ${y} l S`);
  y -= 18;

  // Table header
  addText(margin, y, 9, "Date", true);
  addText(margin + 78, y, 9, "Time", true);
  addText(margin + 142, y, 9, "Customer", true);
  addText(margin + 290, y, 9, "Phone", true);
  addText(margin + 390, y, 9, "Service", true);
  addText(margin + 560, y, 9, "Status", true);
  addText(margin + 665, y, 9, "Amount (Rs.)", true);
  y -= 8;
  lines.push(`0.5 w ${margin} ${y} m ${pageWidth - margin} ${y} l S`);
  y -= 14;

  const maxRows = 24;
  const visibleRows = rows.slice(0, maxRows);
  for (const r of visibleRows) {
    addText(margin, y, 9, (r.date || "").slice(0, 10));
    addText(margin + 78, y, 9, (r.time || "").slice(0, 8));
    addText(margin + 142, y, 9, (r.customer || "").slice(0, 24));
    addText(margin + 290, y, 9, (r.phone || "").slice(0, 15));
    addText(margin + 390, y, 9, (r.service || "").slice(0, 28));
    addText(margin + 560, y, 9, (r.status || "").slice(0, 12));
    addText(margin + 665, y, 9, `Rs. ${(Number(r.amount) || 0).toLocaleString("en-IN")}`);
    y -= lineHeight;
  }

  if (rows.length > maxRows) {
    addText(margin, y, 9, `...and ${rows.length - maxRows} more appointments (see Excel/CSV for full list)`);
    y -= lineHeight;
  }

  y -= 6;
  lines.push(`0.8 w ${margin} ${y} m ${pageWidth - margin} ${y} l S`);
  y -= 18;
  addText(
    margin,
    y,
    11,
    `TOTAL COMPLETED REVENUE: Rs. ${totalRevenue.toLocaleString("en-IN")}`,
    true
  );

  // Footer: Powered by VISROSLOT + logo
  const footerY = 24;
  if (visroImg) {
    lines.push(`q 18 0 0 18 ${margin} ${footerY - 4} cm /ImVisro Do Q`);
    addText(margin + 24, footerY, 9, "Powered by VISROSLOT (visroslot.com)", true);
  } else {
    addText(margin, footerY, 9, "Powered by VISROSLOT (visroslot.com)", true);
  }

  const streamContent = lines.join("\n");

  const xObjects: string[] = [];
  const binaryParts: { header: string; bytes: Uint8Array; footer: string }[] = [];
  let nextObjId = 7;

  if (storeImg) {
    const id = nextObjId++;
    xObjects.push(`/ImStore ${id} 0 R`);
    binaryParts.push({
      header: `${id} 0 obj << /Type /XObject /Subtype /Image /Width ${storeImg.width} /Height ${storeImg.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${storeImg.bytes.length} >> stream\n`,
      bytes: storeImg.bytes,
      footer: `\nendstream endobj\n`,
    });
  }
  if (visroImg) {
    const id = nextObjId++;
    xObjects.push(`/ImVisro ${id} 0 R`);
    binaryParts.push({
      header: `${id} 0 obj << /Type /XObject /Subtype /Image /Width ${visroImg.width} /Height ${visroImg.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${visroImg.bytes.length} >> stream\n`,
      bytes: visroImg.bytes,
      footer: `\nendstream endobj\n`,
    });
  }

  const xObjDict = xObjects.length > 0 ? ` /XObject << ${xObjects.join(" ")} >>` : "";

  const textObjects: string[] = [
    "1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n",
    "2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj\n",
    `3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageWidth} ${pageHeight}] /Contents 4 0 R /Resources << /Font << /F1 5 0 R /F2 6 0 R >>${xObjDict} >> >> endobj\n`,
    `4 0 obj << /Length ${streamContent.length} >> stream\n${streamContent}\nendstream endobj\n`,
    "5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj\n",
    "6 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >> endobj\n",
  ];

  const enc = new TextEncoder();
  const chunks: Uint8Array[] = [];
  const offsets: number[] = [0];
  let byteLen = 0;

  const pushStr = (s: string) => {
    const b = enc.encode(s);
    chunks.push(b);
    byteLen += b.length;
  };

  pushStr("%PDF-1.4\n");
  for (const obj of textObjects) {
    offsets.push(byteLen);
    pushStr(obj);
  }
  for (const part of binaryParts) {
    offsets.push(byteLen);
    pushStr(part.header);
    chunks.push(part.bytes);
    byteLen += part.bytes.length;
    pushStr(part.footer);
  }

  const xrefOffset = byteLen;
  const totalObjs = textObjects.length + binaryParts.length;
  let xref = `xref\n0 ${totalObjs + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= totalObjs; i++) {
    xref += String(offsets[i]).padStart(10, "0") + " 00000 n \n";
  }
  xref += `trailer << /Size ${totalObjs + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;
  pushStr(xref);

  const blob = new Blob(chunks as BlobPart[], { type: "application/pdf" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `visroslot-monthly-statement-${month}.pdf`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
