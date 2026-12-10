import type { DateRange } from './dates.ts';
import type { LedgerRecords } from './finance.ts';

/**
 * The slice of the ledger that belongs to one project (null = no project,
 * i.e. overheads) or one client. Payments follow their invoice or bill; for a
 * client, only receivables count.
 */
export function recordsWhere(records: LedgerRecords, f: { projectId?: string | null; clientId?: string }): LedgerRecords {
  const invoices = records.invoices.filter(
    (i) => (f.projectId === undefined || (i.projectId ?? null) === f.projectId) && (f.clientId === undefined || i.clientId === f.clientId),
  );
  const forClient = f.clientId !== undefined;
  const bills = forClient ? [] : records.bills.filter((b) => f.projectId === undefined || b.projectId === f.projectId);
  const expenses = forClient ? [] : records.expenses.filter((e) => f.projectId === undefined || e.projectId === f.projectId);
  const parents = new Set([...invoices.map((i) => i.id), ...bills.map((b) => b.id)]);
  const payments = records.payments.filter((p) => parents.has((p.direction === 'in' ? p.invoiceId : p.billId) ?? ''));
  return { invoices, bills, expenses, payments };
}

/** Calendar months (YYYY-MM) touched by a range, oldest first. */
export function monthsInRange(range: DateRange): string[] {
  const months: string[] = [];
  let [y, m] = range.from.split('-').map(Number) as [number, number];
  const end = range.to.slice(0, 7);
  for (let guard = 0; guard < 1200; guard++) {
    const key = `${y}-${String(m).padStart(2, '0')}`;
    if (key > end) break;
    months.push(key);
    m++;
    if (m > 12) {
      m = 1;
      y++;
    }
  }
  return months;
}

export const AGEING_BUCKETS = ['current', 'd1_30', 'd31_60', 'd61_90', 'd90_plus'] as const;
export type AgeingBucket = (typeof AGEING_BUCKETS)[number];

export const AGEING_LABELS: Record<AgeingBucket, string> = {
  current: 'Not yet due',
  d1_30: '1–30 days',
  d31_60: '31–60 days',
  d61_90: '61–90 days',
  d90_plus: 'Over 90 days',
};

export type AgeingRow = Record<AgeingBucket, number> & { id: string; total: number; count: number };

export function ageingBucket(dueDate: string, today: string): AgeingBucket {
  const days = Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${dueDate}T00:00:00Z`)) / 86_400_000);
  if (days <= 0) return 'current';
  if (days <= 30) return 'd1_30';
  if (days <= 60) return 'd31_60';
  if (days <= 90) return 'd61_90';
  return 'd90_plus';
}

const emptyRow = (id: string): AgeingRow => ({ id, current: 0, d1_30: 0, d31_60: 0, d61_90: 0, d90_plus: 0, total: 0, count: 0 });

/**
 * Open balances grouped by party (client or vendor) and by how late they are.
 * `amount` should already be in base currency. Rows are sorted by total, largest first.
 */
export function ageingReport(
  items: readonly { partyId: string; dueDate: string; amount: number }[],
  today: string,
): { rows: AgeingRow[]; total: AgeingRow } {
  const byParty = new Map<string, AgeingRow>();
  const total = emptyRow('total');
  for (const item of items) {
    if (item.amount <= 0) continue;
    const bucket = ageingBucket(item.dueDate, today);
    let row = byParty.get(item.partyId);
    if (!row) byParty.set(item.partyId, (row = emptyRow(item.partyId)));
    for (const r of [row, total]) {
      r[bucket] += item.amount;
      r.total += item.amount;
      r.count++;
    }
  }
  return { rows: [...byParty.values()].sort((a, b) => b.total - a.total || a.id.localeCompare(b.id)), total };
}

/** RFC 4180 CSV. Cells starting with = + - @ are prefixed with ' so spreadsheets don't run them as formulas. */
export function toCsv(rows: readonly (readonly (string | number | null | undefined)[])[]): string {
  const cell = (v: string | number | null | undefined) => {
    if (v === null || v === undefined) return '';
    let s = String(v);
    if (typeof v === 'string' && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
    return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return rows.map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n';
}
