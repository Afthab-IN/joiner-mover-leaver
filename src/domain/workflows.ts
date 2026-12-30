import type { CaseType, EntitlementKind, SlaRule, WorkflowDef } from './types';

const opened = (offsetHours: number, clock: SlaRule['clock'] = 'business'): SlaRule => ({
  anchor: 'opened',
  offsetHours,
  clock,
});
const effective = (offsetHours: number, clock: SlaRule['clock'] = 'business'): SlaRule => ({
  anchor: 'effective',
  offsetHours,
  clock,
});

/** Business days expressed in business hours. */
const bd = (days: number) => days * 9;

export const JOINER: WorkflowDef = {
  type: 'joiner',
  name: 'Joiner line',
  steps: [
    {
      id: 'hr-confirm',
      title: 'HR confirms hire',
      owner: 'HR',
      dependsOn: [],
      sla: opened(bd(1)),
      description: 'Signed offer, start date, role, site and manager confirmed in the HR portal.',
      checklist: ['Offer signed', 'Background check cleared', 'Start date and site confirmed'],
    },
    {
      id: 'approvals',
      lane: -1,
      title: 'Data owner approvals',
      owner: 'Manager',
      dependsOn: ['hr-confirm'],
      sla: effective(-bd(4)),
      description: 'Elevated and restricted access in the role template is approved by each data owner.',
      approvals: true,
    },
    {
      id: 'identity',
      title: 'Account and mailbox',
      owner: 'IT',
      dependsOn: ['hr-confirm'],
      sla: effective(-bd(3)),
      description: 'Directory account, mailbox and MFA registration link created.',
      checklist: ['Directory account created', 'Mailbox provisioned', 'MFA enrolment link issued'],
    },
    {
      id: 'licences',
      title: 'Assign licences',
      owner: 'IT',
      dependsOn: ['identity'],
      sla: effective(-bd(2)),
      description: 'Seats assigned from the pool. A freed seat from a leaver is used before buying one.',
    },
    {
      id: 'app-access',
      lane: -1,
      title: 'Provision role access',
      owner: 'IT',
      dependsOn: ['identity', 'approvals'],
      sla: effective(-bd(1)),
      description: 'Applications and groups from the role template. Approved items only.',
    },
    {
      id: 'device-prep',
      lane: 1,
      title: 'Device prep',
      owner: 'IT',
      dependsOn: ['identity'],
      sla: effective(-bd(1)),
      description: 'Device enrolled in MDM, encrypted, patched, assigned to the person.',
      checklist: ['Enrolled in MDM', 'Disk encryption verified', 'Asset tag recorded'],
    },
    {
      id: 'training',
      lane: -2,
      title: 'Assign training',
      owner: 'HR',
      dependsOn: ['hr-confirm'],
      sla: effective(bd(5)),
      description: 'HIPAA, security awareness and role training assigned; due in the first week.',
    },
    {
      id: 'welcome-kit',
      lane: 2,
      title: 'Welcome kit',
      owner: 'Manager',
      dependsOn: ['hr-confirm'],
      sla: effective(-bd(1)),
      description: 'Day-1 schedule, buddy, parking and site access sent to the new starter.',
      checklist: ['Day-1 schedule sent', 'Buddy assigned', 'Badge ordered'],
    },
    {
      id: 'day-one',
      title: 'Day-1 checklist',
      owner: 'IT',
      dependsOn: ['licences', 'app-access', 'device-prep', 'welcome-kit'],
      sla: effective(4),
      description: 'First sign-in, MFA enrolled, password vault set up, device handed over.',
      checklist: ['First sign-in done', 'MFA enrolled', 'Password vault set up', 'Device handed over'],
    },
    {
      id: 'manager-confirm',
      title: 'Manager confirms ready',
      owner: 'Manager',
      dependsOn: ['day-one', 'training'],
      sla: effective(bd(5)),
      description: 'Manager confirms the starter can do the job with the access they have.',
    },
  ],
};

export const MOVER: WorkflowDef = {
  type: 'mover',
  name: 'Mover line',
  steps: [
    {
      id: 'hr-confirm',
      title: 'HR confirms change',
      owner: 'HR',
      dependsOn: [],
      sla: opened(bd(1)),
      description: 'New role, site, manager and effective date confirmed.',
      checklist: ['New role confirmed', 'Effective date confirmed', 'Both managers informed'],
    },
    {
      id: 'diff-review',
      title: 'Access diff review',
      owner: 'IT',
      dependsOn: ['hr-confirm'],
      sla: opened(bd(2)),
      description: 'Old role compared with new role: what to add, remove and keep. Ad hoc grants flagged.',
      checklist: ['Diff checked against the person', 'Ad hoc grants reviewed with old manager'],
    },
    {
      id: 'approvals',
      title: 'New access approvals',
      owner: 'Manager',
      dependsOn: ['diff-review'],
      sla: effective(-bd(1)),
      description: 'Data owners approve each elevated or restricted item being added.',
      approvals: true,
    },
    {
      id: 'grant',
      title: 'Grant new access',
      owner: 'IT',
      dependsOn: ['approvals'],
      sla: effective(4),
      description: 'Approved additions provisioned for the first day in the new role.',
    },
    {
      id: 'remove',
      lane: 1,
      title: 'Remove old access',
      owner: 'IT',
      dependsOn: ['diff-review'],
      sla: effective(bd(5)),
      description: 'Access the new role does not need is removed. Late removal is privilege creep.',
    },
    {
      id: 'device-migration',
      lane: -1,
      title: 'Device migration',
      owner: 'IT',
      dependsOn: ['diff-review'],
      sla: effective(bd(3)),
      description: 'Moves the person to the device their new role uses, tracked stage by stage.',
      deviceMigration: true,
    },
    {
      id: 'training',
      lane: 2,
      title: 'Role training',
      owner: 'HR',
      dependsOn: ['hr-confirm'],
      sla: effective(bd(10)),
      description: 'Training required by the new role assigned.',
    },
    {
      id: 'manager-attest',
      title: 'Manager attests access',
      owner: 'Manager',
      dependsOn: ['grant', 'remove', 'device-migration', 'training'],
      sla: effective(bd(10)),
      description: 'New manager confirms the access is right for the role. Closes the case.',
    },
  ],
};

export const LEAVER: WorkflowDef = {
  type: 'leaver',
  name: 'Leaver line',
  steps: [
    {
      id: 'hr-notice',
      title: 'HR confirms exit',
      owner: 'HR',
      dependsOn: [],
      sla: opened(bd(1)),
      slaInvoluntary: opened(0.5, 'calendar'),
      description: 'Last working day and termination type confirmed.',
      checklist: ['Last day confirmed', 'Termination type recorded'],
    },
    {
      id: 'access-cut',
      title: 'Same-day access cut',
      owner: 'IT',
      dependsOn: ['hr-notice'],
      sla: effective(9, 'calendar'),
      slaInvoluntary: opened(1, 'calendar'),
      description: 'Sign-in disabled at the end of the last day (within one hour for involuntary exits).',
      checklist: [
        'Sign-in disabled',
        'Sessions and tokens revoked',
        'MFA methods removed',
        'VPN key revoked',
      ],
    },
    {
      id: 'revoke-apps',
      title: 'Revoke app access',
      owner: 'IT',
      dependsOn: ['access-cut'],
      sla: effective(bd(1) + 9),
      slaInvoluntary: opened(bd(1)),
      description: 'Every application and group held is removed, starting with restricted access.',
    },
    {
      id: 'mailbox',
      lane: -1,
      title: 'Mailbox delegation',
      owner: 'IT',
      dependsOn: ['access-cut'],
      sla: effective(bd(1) + 9),
      description: 'Mailbox converted to shared, delegated to the manager, auto-reply set.',
      checklist: ['Converted to shared mailbox', 'Manager delegated', 'Auto-reply set'],
    },
    {
      id: 'data-handover',
      lane: 1,
      title: 'Data handover',
      owner: 'Manager',
      dependsOn: ['access-cut'],
      sla: effective(bd(3) + 9),
      description: 'Files, shared drives and open work handed to the manager or a named colleague.',
      checklist: ['Files transferred', 'Open work reassigned'],
    },
    {
      id: 'device-collect',
      lane: 2,
      title: 'Device collection',
      owner: 'Manager',
      dependsOn: ['hr-notice'],
      sla: effective(bd(2) + 9),
      description: 'Laptop, phone, badge and accessories returned and checked in.',
    },
    {
      id: 'licence-reclaim',
      title: 'Licence reclaim',
      owner: 'IT',
      dependsOn: ['revoke-apps', 'mailbox'],
      sla: effective(bd(3) + 9),
      description: 'Seats returned to the pool so the next joiner uses them instead of a new purchase.',
    },
    {
      id: 'device-wipe',
      lane: 1,
      title: 'Wipe and re-image',
      owner: 'IT',
      dependsOn: ['device-collect', 'data-handover'],
      sla: effective(bd(5) + 9),
      description: 'Only after the data handover, so nothing is lost. Wipe certificate recorded.',
      checklist: ['Data handover confirmed', 'Wipe certificate recorded'],
    },
    {
      id: 'final-check',
      title: 'Final checklist',
      owner: 'HR',
      dependsOn: ['licence-reclaim', 'device-wipe'],
      sla: effective(bd(7) + 9),
      description: 'HR confirms nothing is left open. Closes the case.',
      checklist: ['Final pay confirmed', 'Exit interview offered', 'No access left open'],
    },
  ],
};

export const WORKFLOWS: Record<CaseType, WorkflowDef> = { joiner: JOINER, mover: MOVER, leaver: LEAVER };

/** Which step an entitlement action is carried out at. */
export function actionStep(type: CaseType, op: 'grant' | 'revoke', kind: EntitlementKind): string {
  if (type === 'joiner') {
    if (kind === 'licence') return 'licences';
    if (kind === 'hardware') return 'device-prep';
    if (kind === 'training') return 'training';
    return 'app-access';
  }
  if (type === 'mover') {
    if (kind === 'training') return 'training';
    if (kind === 'hardware') return 'device-migration';
    return op === 'grant' ? 'grant' : 'remove';
  }
  if (kind === 'hardware') return 'device-collect';
  if (kind === 'licence') return 'licence-reclaim';
  return 'revoke-apps';
}

export const LINE_LABEL: Record<CaseType, string> = { joiner: 'Joiner', mover: 'Mover', leaver: 'Leaver' };
