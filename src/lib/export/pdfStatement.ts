/**
 * Pure-JS A4 Landscape PDF generator for VISROSLOT Monthly Statements.
 * Downloads a real .pdf file directly without relying on browser Print dialogs.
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

export function downloadMonthlyStatementPdf(params: {
  businessName: string;
  month: string;
  rows: StatementRow[];
  totalRevenue: number;
  completedCount: number;
}) {
  if (typeof window === "undefined") return;

  const { businessName, month, rows, totalRevenue, completedCount } = params;
  // A4 Landscape: 842 x 595 pt
  const pageWidth = 842;
  const pageHeight = 595;
  const margin = 36;
  const lineHeight = 16;

  const lines: string[] = [];
  const addText = (x: number, y: number, size: number, text: string, bold = false) => {
    lines.push(
      `BT /${bold ? "F2" : "F1"} ${size} Tf ${x} ${y} Td (${pdfEscape(text)}) Tj ET`
    );
  };

  let y = pageHeight - 42;
  addText(margin, y, 16, `${businessName || "VISROSLOT"} - Monthly Statement (${month})`, true);
  y -= 20;
  addText(
    margin,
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

  const maxRows = 26;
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

  const streamContent = lines.join("\n");
  const objects: string[] = [
    "1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj",
    "2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj",
    `3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageWidth} ${pageHeight}] /Contents 4 0 R /Resources << /Font << /F1 5 0 R /F2 6 0 R >> >> >> endobj`,
    `4 0 obj << /Length ${streamContent.length} >> stream\n${streamContent}\nendstream endobj`,
    "5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj",
    "6 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >> endobj",
  ];

  let pdf = "%PDF-1.4\n";
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(pdf.length);
    pdf += obj + "\n";
  }
  const xrefOffset = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= objects.length; i++) {
    pdf += String(offsets[i]).padStart(10, "0") + " 00000 n \n";
  }
  pdf += `trailer << /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;

  const blob = new Blob([pdf], { type: "application/pdf" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `visroslot-monthly-statement-${month}.pdf`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
