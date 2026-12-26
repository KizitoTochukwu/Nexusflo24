/** Shared CSV export helpers for the CRM module. */

/**
 * Stops a spreadsheet from treating a cell as a formula. Text starting with
 * =, +, -, @, a tab or a carriage return gets a leading apostrophe; plain
 * numbers and phone numbers (digits and punctuation only) are left as they are.
 */
export const neutraliseFormula = (s: string) =>
  /^[=+\-@\t\r]/.test(s) && !/^[+-]?[\d\s().,-]+$/.test(s) ? `'${s}` : s;

export const csvEscape = (v: unknown) => {
  const raw = v == null ? "" : Array.isArray(v) ? v.join("; ") : String(v);
  const s = neutraliseFormula(raw);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export function buildCsv<T extends Record<string, any>>(
  rows: T[],
  columns: { key: keyof T | string; label?: string | undefined; value?: (row: T) => unknown }[],
) {
  const header = columns.map((c) => csvEscape(c.label ?? String(c.key))).join(",");
  const body = rows.map((r) =>
    columns.map((c) => csvEscape(c.value ? c.value(r) : r[c.key as keyof T])).join(","),
  );
  return [header, ...body].join("\n");
}

export function downloadCsv(filename: string, csv: string) {
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8;" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename.endsWith(".csv") ? filename : `${filename}-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

export function exportRowsToCsv<T extends Record<string, any>>(
  filename: string,
  rows: T[],
  columns: { key: keyof T | string; label?: string | undefined; value?: (row: T) => unknown }[],
) {
  downloadCsv(filename, buildCsv(rows, columns));
}
