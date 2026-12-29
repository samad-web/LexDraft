import { Capacitor } from '@capacitor/core';

function cell(v: unknown): string {
  const s = v == null ? '' : String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(headers: string[], rows: ReadonlyArray<ReadonlyArray<unknown>>): string {
  return [headers.map(cell).join(','), ...rows.map((r) => r.map(cell).join(','))].join('\r\n');
}

/** Save a table as CSV: a download on the web, the share sheet in the Android / iPhone app. */
export async function exportCsv(filename: string, headers: string[], rows: ReadonlyArray<ReadonlyArray<unknown>>): Promise<void> {
  const name = filename.endsWith('.csv') ? filename : `${filename}.csv`;
  // BOM so Excel shows ₹ and Indian names correctly.
  const blob = new Blob(['\uFEFF', toCsv(headers, rows)], { type: 'text/csv;charset=utf-8' });
  if (Capacitor.isNativePlatform()) {
    const { shareFile } = await import('@/lib/native');
    await shareFile(blob, name);
    return;
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
