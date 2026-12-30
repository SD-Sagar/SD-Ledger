import { FinancialNote, NotePaymentRecord } from '../types';

/**
 * Checks whether a settled note has a written-off / unrecoverable balance.
 * Checks both dedicated columns and payment_history fallback so older
 * Supabase schemas still keep written-off notes protected from 5-day cleanup.
 */
export function isWrittenOffNote(note: FinancialNote): boolean {
  if (note.is_written_off) return true;
  if (typeof note.written_off_amount === 'number' && note.written_off_amount > 0) return true;
  if (Array.isArray(note.payment_history) && note.payment_history.some((p) => p.kind === 'write_off')) {
    return true;
  }
  return false;
}

/**
 * Returns the total amount written off for a note.
 */
export function getWrittenOffAmount(note: FinancialNote): number {
  if (typeof note.written_off_amount === 'number' && note.written_off_amount > 0) {
    return note.written_off_amount;
  }
  if (!Array.isArray(note.payment_history)) return 0;
  const total = note.payment_history
    .filter((p) => p.kind === 'write_off')
    .reduce((sum, p) => sum + (Number(p.amount) || 0), 0);
  return Math.round(total * 100) / 100;
}

/**
 * Returns total real money actually paid (excludes written-off entries).
 */
export function getTotalPaidAmount(note: FinancialNote): number {
  if (!Array.isArray(note.payment_history)) return 0;
  const total = note.payment_history
    .filter((p) => p.kind !== 'write_off')
    .reduce((sum, p) => sum + (Number(p.amount) || 0), 0);
  return Math.round(total * 100) / 100;
}

/**
 * Filters payment history to actual money payments only.
 */
export function getRealPaymentHistory(note: FinancialNote): NotePaymentRecord[] {
  if (!Array.isArray(note.payment_history)) return [];
  return note.payment_history.filter((p) => p.kind !== 'write_off');
}
