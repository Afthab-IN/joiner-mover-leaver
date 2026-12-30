import { sha256 } from './sha256';
import type { AuditDraft, AuditEvent } from './types';

export const GENESIS = '0'.repeat(64);

/** The exact text that is hashed for an event. Field order is fixed so hashes are reproducible. */
export function canonical(e: Omit<AuditEvent, 'hash'>): string {
  return JSON.stringify([e.seq, e.at, e.actor, e.caseId, e.personId, e.action, e.detail, e.prevHash]);
}

/**
 * Appends events to an append-only log. Each event carries the hash of the one before it, so
 * editing, removing or reordering any past event breaks every hash after it.
 */
export function seal(log: readonly AuditEvent[], drafts: readonly AuditDraft[]): AuditEvent[] {
  const out: AuditEvent[] = [];
  let prev = log[log.length - 1];
  for (const d of drafts) {
    const base = { ...d, seq: prev ? prev.seq + 1 : 1, prevHash: prev ? prev.hash : GENESIS };
    const sealed: AuditEvent = { ...base, hash: sha256(canonical(base)) };
    out.push(sealed);
    prev = sealed;
  }
  return out;
}

export type ChainCheck =
  { ok: true; count: number } | { ok: false; count: number; brokenAt: number; reason: string };

/** Recomputes the chain. Reports the first event whose link or content does not match. */
export function verifyChain(log: readonly AuditEvent[]): ChainCheck {
  let prev = GENESIS;
  let expectedSeq = 1;
  for (const e of log) {
    if (e.seq !== expectedSeq) {
      return {
        ok: false,
        count: log.length,
        brokenAt: e.seq,
        reason: `Expected event #${expectedSeq}, found #${e.seq}`,
      };
    }
    if (e.prevHash !== prev) {
      return {
        ok: false,
        count: log.length,
        brokenAt: e.seq,
        reason: 'Link to the previous event does not match',
      };
    }
    const { hash: _h, ...rest } = e;
    if (sha256(canonical(rest)) !== e.hash) {
      return {
        ok: false,
        count: log.length,
        brokenAt: e.seq,
        reason: 'Event content was changed after it was written',
      };
    }
    prev = e.hash;
    expectedSeq++;
  }
  return { ok: true, count: log.length };
}

export function eventsFor(
  log: readonly AuditEvent[],
  filter: { caseId?: string; personId?: string },
): AuditEvent[] {
  return log.filter(
    (e) =>
      (!filter.caseId || e.caseId === filter.caseId) && (!filter.personId || e.personId === filter.personId),
  );
}
