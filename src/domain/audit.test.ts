import { describe, expect, it } from 'vitest';
import { canonical, eventsFor, GENESIS, seal, verifyChain } from './audit';
import { sha256 } from './sha256';
import type { AuditDraft } from './types';

describe('sha256', () => {
  it('matches the FIPS 180-4 test vectors', () => {
    expect(sha256('')).toBe('e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
    expect(sha256('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
    expect(sha256('abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq')).toBe(
      '248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1',
    );
  });
  it('handles input that crosses a block boundary and non-ASCII text', () => {
    expect(sha256('a'.repeat(64))).toBe('ffe054fe7ae0cb6dc65c3af9b61d5209f439851db43d0ba5997337df154668eb');
    expect(sha256('café')).toBe('850f7dc43910ff890f8879c0ed26fe697c93a067ad93a7d50f466a7028a9bf4e');
  });
});

const draft = (i: number, caseId = 'LV-1'): AuditDraft => ({
  at: `2026-12-30T10:${String(i).padStart(2, '0')}:00.000Z`,
  actor: 'Dana Okafor',
  caseId,
  personId: 'p-1',
  action: 'access.revoked',
  detail: `item ${i}`,
});

describe('seal and verifyChain', () => {
  const log = seal([], [draft(1), draft(2), draft(3, 'JN-2')]);

  it('links each event to the one before, starting from the genesis hash', () => {
    expect(log.map((e) => e.seq)).toEqual([1, 2, 3]);
    expect(log[0]?.prevHash).toBe(GENESIS);
    expect(log[1]?.prevHash).toBe(log[0]?.hash);
    const { hash, ...rest } = log[0]!;
    expect(hash).toBe(sha256(canonical(rest)));
  });

  it('continues an existing chain', () => {
    const more = seal(log, [draft(4)]);
    expect(more[0]?.seq).toBe(4);
    expect(more[0]?.prevHash).toBe(log[2]?.hash);
    expect(verifyChain([...log, ...more])).toEqual({ ok: true, count: 4 });
  });

  it('detects an edited event', () => {
    const tampered = log.map((e) => (e.seq === 2 ? { ...e, detail: 'nothing to see' } : e));
    const r = verifyChain(tampered);
    expect(r.ok).toBe(false);
    expect(!r.ok && r.brokenAt).toBe(2);
    expect(!r.ok && r.reason).toMatch(/changed/);
  });

  it('detects a deleted event', () => {
    const r = verifyChain([log[0]!, log[2]!]);
    expect(!r.ok && r.brokenAt).toBe(3);
  });

  it('detects an event re-hashed after editing, because the next link breaks', () => {
    const e = { ...log[1]!, detail: 'rewritten' };
    const { hash: _h, ...rest } = e;
    const rehashed = { ...e, hash: sha256(canonical(rest)) };
    const r = verifyChain([log[0]!, rehashed, log[2]!]);
    expect(!r.ok && r.brokenAt).toBe(3);
    expect(!r.ok && r.reason).toMatch(/Link/);
  });

  it('filters by case or person', () => {
    expect(eventsFor(log, { caseId: 'JN-2' })).toHaveLength(1);
    expect(eventsFor(log, { personId: 'p-1' })).toHaveLength(3);
  });

  it('accepts an empty log', () => {
    expect(verifyChain([])).toEqual({ ok: true, count: 0 });
  });
});
