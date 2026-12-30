/** Shared domain types. Times are ISO strings in UTC; the whole demo runs on one clock. */

export type Owner = 'IT' | 'HR' | 'Manager';
export type CaseType = 'joiner' | 'mover' | 'leaver';

export type Department =
  | 'Clinical'
  | 'Front Desk'
  | 'Billing & Revenue Cycle'
  | 'Care Coordination'
  | 'HR'
  | 'Finance'
  | 'IT'
  | 'Leadership';

export type SiteId =
  | 'asheville'
  | 'charlotte'
  | 'durham'
  | 'greenville'
  | 'knoxville'
  | 'roanoke'
  | 'chattanooga'
  | 'spartanburg'
  | 'boone'
  | 'remote';

export interface Site {
  id: SiteId;
  name: string;
  state: string;
}

export type EntitlementKind = 'app' | 'group' | 'licence' | 'hardware' | 'training';

/**
 * standard: granted by role template, no approval.
 * elevated: needs the data owner's approval before it is granted.
 * restricted: needs approval and is reported first when left open on a leaver.
 */
export type Sensitivity = 'standard' | 'elevated' | 'restricted';

export interface Entitlement {
  id: string;
  kind: EntitlementKind;
  /** Display name, e.g. "ChartWell EHR". */
  name: string;
  /** Access level within the system, e.g. "Nursing". */
  level?: string;
  /**
   * Entitlements that share a system are levels of the same thing: a person holds at most one of
   * them, and a more specific template replaces the inherited level.
   */
  system?: string;
  sensitivity: Sensitivity;
  /** Who approves elevated or restricted access. */
  approver?: string;
  /** Licence consumed by this entitlement. */
  licenceId?: string;
}

export interface RoleTemplate {
  id: string;
  name: string;
  /** Short label for chips, e.g. "MA". */
  short?: string;
  department?: Department;
  /** True for building-block templates that nobody is hired into directly. */
  abstract?: boolean;
  extends: string[];
  grants: string[];
  excludes: string[];
}

export interface Licence {
  id: string;
  name: string;
  vendor: string;
  /** Cost per seat per month in USD. */
  monthlyCost: number;
  seats: number;
  billing: 'monthly' | 'annual';
  /** Next renewal date (YYYY-MM-DD). Annual seats can only be cut here. */
  renewal: string;
}

export interface Person {
  id: string;
  name: string;
  email: string;
  roleId: string;
  site: SiteId;
  managerId: string | null;
  status: 'pre-start' | 'active' | 'departed';
  startDate: string;
  endDate?: string;
  /** Entitlement ids this person holds right now. */
  grants: string[];
  /** Asset tag of the person's primary device, if any. */
  deviceTag?: string;
}

export interface SlaRule {
  anchor: 'opened' | 'effective';
  /** Hours from the anchor. Negative means before it (e.g. accounts ready before day 1). */
  offsetHours: number;
  clock: 'calendar' | 'business';
}

export interface StepDef {
  id: string;
  title: string;
  owner: Owner;
  dependsOn: string[];
  sla: SlaRule;
  /** Replaces `sla` for involuntary leavers. */
  slaInvoluntary?: SlaRule;
  description: string;
  /** Fixed checklist items that are not entitlements. */
  checklist?: string[];
  /** Approvals happen at this step rather than provisioning. */
  approvals?: boolean;
  /** This step hosts the device migration sub-flow. */
  deviceMigration?: boolean;
  /** Map hint: which branch lane to draw this station on (0 is the trunk). */
  lane?: number;
}

export interface WorkflowDef {
  type: CaseType;
  name: string;
  steps: StepDef[];
}

export type StepStatus = 'todo' | 'in-progress' | 'done' | 'skipped';

export interface Blocker {
  reason: string;
  raisedAt: string;
  raisedBy: string;
}

export interface StepState {
  id: string;
  status: StepStatus;
  startedAt?: string;
  completedAt?: string;
  completedBy?: string;
  skipReason?: string;
  blocker?: Blocker;
  /** One flag per checklist item in the step definition. */
  checked: boolean[];
}

export type ActionStatus = 'awaiting-approval' | 'pending' | 'done' | 'denied';

export interface CaseAction {
  id: string;
  entitlementId: string;
  op: 'grant' | 'revoke';
  stepId: string;
  status: ActionStatus;
  /** Held without being part of the old role (ad hoc grant found during a mover diff). */
  adHoc?: boolean;
  decidedBy?: string;
  decidedAt?: string;
  doneAt?: string;
  doneBy?: string;
}

export const MIGRATION_STAGES = [
  { id: 'backup', label: 'Backup confirmed' },
  { id: 'compat', label: 'Compatibility checks' },
  { id: 'agent', label: 'Management agent installed' },
  { id: 'profile', label: 'Profile sign-in' },
  { id: 'apps', label: 'Apps verified' },
  { id: 'signoff', label: 'User sign-off' },
] as const;

export type MigrationStageId = (typeof MIGRATION_STAGES)[number]['id'];

export interface MigrationStage {
  id: MigrationStageId;
  status: 'pending' | 'done' | 'failed';
  at?: string;
  by?: string;
  note?: string;
}

export interface DeviceMigration {
  fromDevice: string;
  toDevice: string;
  stages: MigrationStage[];
}

export interface Case {
  id: string;
  type: CaseType;
  personId: string;
  openedAt: string;
  /** Start date, move date or last working day (YYYY-MM-DD). */
  effectiveDate: string;
  fromRoleId?: string;
  toRoleId?: string;
  /** Leavers only. Involuntary terminations get a one-hour access cut. */
  termination?: 'voluntary' | 'involuntary';
  steps: StepState[];
  actions: CaseAction[];
  /** What the person held when the case opened. Current access = this plus done grants minus done revokes. */
  baselineGrants: string[];
  /** Site the case applies to (a mover may change site). */
  site: SiteId;
  migration?: DeviceMigration;
  closedAt?: string;
  note?: string;
}

export interface AuditEvent {
  seq: number;
  at: string;
  actor: string;
  caseId: string | null;
  personId: string | null;
  action: string;
  detail: string;
  prevHash: string;
  hash: string;
}

/** An audit event before it is sealed into the hash chain. */
export type AuditDraft = Omit<AuditEvent, 'seq' | 'prevHash' | 'hash'>;
