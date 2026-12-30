import Dexie, { type Table } from 'dexie';
import type { AuditEvent, Case, Person } from '../domain/types';

export interface MetaRow {
  key: string;
  value: string;
}

/** IndexedDB schema. Everything stays in this browser; nothing is sent anywhere. */
export class JmlDb extends Dexie {
  people!: Table<Person, string>;
  cases!: Table<Case, string>;
  audit!: Table<AuditEvent, number>;
  meta!: Table<MetaRow, string>;

  constructor() {
    super('joiner-mover-leaver');
    this.version(1).stores({
      people: 'id, status, roleId, site',
      cases: 'id, type, personId, openedAt',
      audit: 'seq, caseId, personId',
      meta: 'key',
    });
  }
}

export const DATA_VERSION = '1';
