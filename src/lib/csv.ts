// CSV downloads for accounts' own books (the brief swaps an accounting integration for these).

/** Quote a CSV cell. Text starting with = + - @ gets a leading ' so a spreadsheet won't run it as a formula. */
export function csvCell(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) && !/^-?\d+(\.\d+)?$/.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(safe) || safe !== value ? `"${safe.replace(/"/g, '""')}"` : safe;
}

/** A CSV download. BOM so Excel reads UTF-8 (₦, accents); CRLF line ends per RFC 4180. */
export function csvResponse(filename: string, rows: string[][]): Response {
  const csv = "﻿" + rows.map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n";
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
