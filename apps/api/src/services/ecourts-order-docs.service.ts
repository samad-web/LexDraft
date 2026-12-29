import { db } from '../db/client';
import { logger } from '../logger';
import type { CaseHistory, CaseOrder, Court } from '../lib/ecourts/types';
import { documentsService } from './documents.service';
import { fetchOrderPdf } from './ecourts.service';

// =============================================================================
// ecourts-order-docs.service
//
// Code review item 10: court orders from eCourts were shown on the eCourts tab
// but never saved into the case's Documents, so they were missing from the
// Documents list, the case tab and the papers the drafting engine reads.
//
// The case history only carries a REFERENCE to each order (CaseOrder.filename
// plus the court codes); the PDF itself comes from display_pdf_new.php with a
// one-shot token, so a stored link would not open later. So each new order is
// downloaded during the sync, with the same eCourts client the "Download" button
// uses (fetchOrderPdf), and stored through documentsService like any upload.
//
// Load on eCourts stays small:
//   - at most MAX_NEW_ORDERS_PER_SYNC downloads per case in a sync the
//     advocate starts, and 1 in the 09:00 / 19:00 batch runs, newest orders
//     first (a case with a long history fills in over a few syncs);
//   - an order is downloaded once: ecourts_order_documents (migration 0139)
//     remembers it, even after the document is deleted, so a re-sync never
//     adds a second copy and a deleted order does not come back;
//   - a failing download is retried on later syncs up to MAX_ORDER_ATTEMPTS
//     times, and the first failure in a sync stops the rest of that sync's
//     downloads (eCourts' PDF endpoint is often down on its own).
// Best-effort: nothing here can fail the sync itself.
// =============================================================================

export const MAX_NEW_ORDERS_PER_SYNC = 3;
export const MAX_ORDER_ATTEMPTS = 3;
const PACE_MS = 700;

export interface OrderToFile {
  /** eCourts' file path for the order - the de-duplication key. */
  key: string;
  kind: 'Final order' | 'Interim order';
  /** YYYY-MM-DD, or null when eCourts gave no usable date. */
  date: string | null;
  order: CaseOrder;
}

/** `2024-01-09`, `09-01-2024` or `20240109` -> `2024-01-09`; anything else null. */
function orderDate(o: CaseOrder): string | null {
  const row = o as Record<string, unknown>;
  const raw = String(row['order_date1f'] || row['order_date1'] || row['order_date'] || '').trim();
  const ymd = /^(\d{4})-(\d{2})-(\d{2})/.exec(raw) ?? /^(\d{4})(\d{2})(\d{2})$/.exec(raw);
  const dmy = /^(\d{2})[-/](\d{2})[-/](\d{4})/.exec(raw);
  const iso = ymd ? `${ymd[1]}-${ymd[2]}-${ymd[3]}` : dmy ? `${dmy[3]}-${dmy[2]}-${dmy[1]}` : null;
  if (!iso || iso < '1900-01-01') return null;
  const d = new Date(`${iso}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(iso) ? iso : null;
}

/** Every order in the history that has a file on eCourts, newest first, once each. */
export function ordersFromHistory(history: Pick<CaseHistory, 'finalOrder' | 'interimOrder'>): OrderToFile[] {
  const seen = new Set<string>();
  const out: OrderToFile[] = [];
  const add = (list: CaseOrder[] | null | undefined, kind: OrderToFile['kind']) => {
    for (const order of list ?? []) {
      const key = String(order?.filename ?? '').trim();
      if (!key || seen.has(key)) continue; // no file on eCourts yet, or listed twice
      seen.add(key);
      out.push({ key, kind, date: orderDate(order), order });
    }
  };
  add(history.finalOrder, 'Final order');
  add(history.interimOrder, 'Interim order');
  return out.sort((a, b) => (b.date ?? '').localeCompare(a.date ?? ''));
}

/** "Interim order dated 09-01-2024" */
export function orderDocumentName(o: OrderToFile): string {
  if (!o.date) return o.kind;
  const [y, m, d] = o.date.split('-');
  return `${o.kind} dated ${d}-${m}-${y}`;
}

export interface FileOrdersInput {
  caseId: string;
  firmId: string;
  cnr: string;
  court: Court;
  caseTitle: string;
  history: Pick<CaseHistory, 'finalOrder' | 'interimOrder'>;
  /** Download at most this many (default MAX_NEW_ORDERS_PER_SYNC). */
  maxNew?: number;
}

export interface FileOrdersDeps {
  fetchPdf: typeof fetchOrderPdf;
  sleep: (ms: number) => Promise<void>;
}

const defaultDeps: FileOrdersDeps = {
  // Looked up on each call, not at load (modules that mock ecourts.service
  // without this export can still import case-sync).
  fetchPdf: (input) => fetchOrderPdf(input),
  sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
};

/** File the case's new eCourts orders into its Documents. Never throws. */
export async function fileNewOrders(
  input: FileOrdersInput,
  deps: FileOrdersDeps = defaultDeps,
): Promise<{ filed: number; failed: number }> {
  const result = { filed: 0, failed: 0 };
  const sql = db();
  if (!sql) return result;
  try {
    const orders = ordersFromHistory(input.history);
    if (orders.length === 0) return result;

    const known = new Map(
      (await sql<Array<{ order_key: string; filed_at: Date | null; attempts: number }>>`
        select order_key, filed_at, attempts from ecourts_order_documents
        where case_id = ${input.caseId}::uuid
      `).map((r) => [r.order_key, r]),
    );
    const todo = orders
      .filter((o) => {
        const k = known.get(o.key);
        return !k || (!k.filed_at && k.attempts < MAX_ORDER_ATTEMPTS);
      })
      .slice(0, Math.max(0, input.maxNew ?? MAX_NEW_ORDERS_PER_SYNC));

    for (let i = 0; i < todo.length; i++) {
      const o = todo[i]!;
      // Claim the order (and count the attempt) before downloading, so a
      // second sync of the same case running at the same time skips it.
      const [claim] = await sql<Array<{ attempts: number }>>`
        insert into ecourts_order_documents (case_id, firm_id, order_key, attempts)
        values (${input.caseId}::uuid, ${input.firmId}::uuid, ${o.key}, 1)
        on conflict (case_id, order_key) do update
          set attempts = ecourts_order_documents.attempts + 1
          where ecourts_order_documents.filed_at is null
            and ecourts_order_documents.attempts < ${MAX_ORDER_ATTEMPTS}
        returning attempts
      `;
      if (!claim) continue;
      if (i > 0) await deps.sleep(PACE_MS);

      let pdf: Awaited<ReturnType<typeof fetchOrderPdf>>;
      try {
        pdf = await deps.fetchPdf({
          cino: input.cnr,
          filename: o.key,
          stateCd: Number(o.order.state_cd),
          distCd: Number(o.order.dist_cd),
          courtCode: Number(o.order.court_code),
          caseNo: String(o.order.caseno ?? ''),
          cCode: Number(o.order.cCode),
          bilingualFlag: o.order.bilingual_flag != null ? String(o.order.bilingual_flag) : undefined,
          court: input.court,
        });
      } catch (err) {
        result.failed += 1;
        await sql`
          update ecourts_order_documents set last_error = ${String((err as Error).message ?? err).slice(0, 300)}
          where case_id = ${input.caseId}::uuid and order_key = ${o.key}
        `;
        logger.warn({ err, caseId: input.caseId, order: o.key }, 'eCourts sync: order PDF not saved, will retry');
        break; // the PDF endpoint is down: leave the rest for the next sync
      }

      const doc = await documentsService.create({
        name: orderDocumentName(o),
        type: 'Court Order',
        case: input.caseTitle,
        caseId: input.caseId,
        updated: 'just now',
        fileName: pdf.suggestedFilename,
        fileMime: 'application/pdf',
        fileSize: pdf.bytes.length,
        fileBase64: pdf.bytes.toString('base64'),
      }, input.firmId);
      const [marked] = await sql<Array<{ order_key: string }>>`
        update ecourts_order_documents
           set document_id = ${doc.id!}::uuid, filed_at = now(), last_error = null
         where case_id = ${input.caseId}::uuid and order_key = ${o.key} and filed_at is null
        returning order_key
      `;
      if (!marked) {
        // Another sync filed it first: drop this copy.
        await documentsService.purge(doc.id!, input.firmId, { binnedOnly: false });
        continue;
      }
      result.filed += 1;
    }
  } catch (err) {
    logger.warn({ err, caseId: input.caseId }, 'eCourts sync: filing orders into Documents failed');
  }
  return result;
}
