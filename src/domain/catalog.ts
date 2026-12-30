import type { Entitlement, Licence, RoleTemplate, Site, SiteId } from './types';

/** Cedarline Health clinic locations plus the remote revenue-cycle team. */
export const SITES: Site[] = [
  { id: 'asheville', name: 'Asheville', state: 'NC' },
  { id: 'charlotte', name: 'Charlotte', state: 'NC' },
  { id: 'durham', name: 'Durham', state: 'NC' },
  { id: 'greenville', name: 'Greenville', state: 'SC' },
  { id: 'knoxville', name: 'Knoxville', state: 'TN' },
  { id: 'roanoke', name: 'Roanoke', state: 'VA' },
  { id: 'chattanooga', name: 'Chattanooga', state: 'TN' },
  { id: 'spartanburg', name: 'Spartanburg', state: 'SC' },
  { id: 'boone', name: 'Boone', state: 'NC' },
  { id: 'remote', name: 'Remote', state: 'US' },
];

export const siteName = (id: SiteId): string => {
  const s = SITES.find((x) => x.id === id);
  return s ? (s.id === 'remote' ? 'Remote team' : `${s.name}, ${s.state}`) : id;
};

/** Placeholder in templates that resolves to the person's site distribution group. */
export const SITE_GROUP = 'group.site.*';

export const LICENCES: Licence[] = [
  {
    id: 'lic.m365-e3',
    name: 'Microsoft 365 E3',
    vendor: 'Microsoft',
    monthlyCost: 36,
    seats: 112,
    billing: 'annual',
    renewal: '2027-04-01',
  },
  {
    id: 'lic.m365-f3',
    name: 'Microsoft 365 F3',
    vendor: 'Microsoft',
    monthlyCost: 8,
    seats: 64,
    billing: 'annual',
    renewal: '2027-04-01',
  },
  {
    id: 'lic.chartwell',
    name: 'ChartWell EHR named user',
    vendor: 'ChartWell Systems',
    monthlyCost: 145,
    seats: 150,
    billing: 'annual',
    renewal: '2027-07-01',
  },
  {
    id: 'lic.ledgerline',
    name: 'LedgerLine RCM seat',
    vendor: 'Northgate Billing Services',
    monthlyCost: 89,
    seats: 60,
    billing: 'monthly',
    renewal: '2027-01-01',
  },
  {
    id: 'lic.relay',
    name: 'Relay Voice extension',
    vendor: 'Relay Voice',
    monthlyCost: 22,
    seats: 156,
    billing: 'monthly',
    renewal: '2027-01-01',
  },
  {
    id: 'lic.harbor',
    name: 'Harbor CRM seat',
    vendor: 'Harbor CRM',
    monthlyCost: 55,
    seats: 18,
    billing: 'monthly',
    renewal: '2027-01-01',
  },
  {
    id: 'lic.lockbox',
    name: 'Lockbox Vault user',
    vendor: 'Lockbox',
    monthlyCost: 6,
    seats: 170,
    billing: 'annual',
    renewal: '2027-09-01',
  },
];

const e = (x: Entitlement): Entitlement => x;

export const ENTITLEMENTS: Entitlement[] = [
  // Identity and productivity
  e({
    id: 'app.m365.e3',
    kind: 'licence',
    name: 'Microsoft 365',
    level: 'E3 (desktop apps, mailbox)',
    system: 'm365',
    sensitivity: 'standard',
    licenceId: 'lic.m365-e3',
  }),
  e({
    id: 'app.m365.f3',
    kind: 'licence',
    name: 'Microsoft 365',
    level: 'F3 (frontline, web apps)',
    system: 'm365',
    sensitivity: 'standard',
    licenceId: 'lic.m365-f3',
  }),
  e({
    id: 'app.lockbox',
    kind: 'app',
    name: 'Lockbox Vault',
    level: 'User vault',
    sensitivity: 'standard',
    licenceId: 'lic.lockbox',
  }),
  e({
    id: 'app.lockbox.shared-it',
    kind: 'app',
    name: 'Lockbox Vault',
    level: 'IT shared vault',
    sensitivity: 'restricted',
    approver: 'IT Manager',
  }),
  e({ id: 'group.all-staff', kind: 'group', name: 'All staff', sensitivity: 'standard' }),
  e({
    id: 'group.vpn',
    kind: 'group',
    name: 'Mesh VPN users',
    sensitivity: 'elevated',
    approver: 'IT Manager',
  }),

  // ChartWell EHR levels (one per person)
  e({
    id: 'app.chartwell.read',
    kind: 'app',
    name: 'ChartWell EHR',
    level: 'Chart read only',
    system: 'chartwell',
    sensitivity: 'elevated',
    approver: 'Privacy Officer',
    licenceId: 'lic.chartwell',
  }),
  e({
    id: 'app.chartwell.ma',
    kind: 'app',
    name: 'ChartWell EHR',
    level: 'Medical assistant (rooming, vitals)',
    system: 'chartwell',
    sensitivity: 'elevated',
    approver: 'Clinical Director',
    licenceId: 'lic.chartwell',
  }),
  e({
    id: 'app.chartwell.nursing',
    kind: 'app',
    name: 'ChartWell EHR',
    level: 'Nursing (orders, medication admin)',
    system: 'chartwell',
    sensitivity: 'restricted',
    approver: 'Clinical Director',
    licenceId: 'lic.chartwell',
  }),
  e({
    id: 'app.chartwell.provider',
    kind: 'app',
    name: 'ChartWell EHR',
    level: 'Provider (prescribing, signing)',
    system: 'chartwell',
    sensitivity: 'restricted',
    approver: 'Chief Medical Officer',
    licenceId: 'lic.chartwell',
  }),
  e({
    id: 'app.chartwell.frontdesk',
    kind: 'app',
    name: 'ChartWell EHR',
    level: 'Scheduling and registration',
    system: 'chartwell',
    sensitivity: 'standard',
    licenceId: 'lic.chartwell',
  }),
  e({
    id: 'app.chartwell.billing',
    kind: 'app',
    name: 'ChartWell EHR',
    level: 'Billing read and charge review',
    system: 'chartwell',
    sensitivity: 'elevated',
    approver: 'Revenue Cycle Director',
    licenceId: 'lic.chartwell',
  }),
  e({
    id: 'app.chartwell.care',
    kind: 'app',
    name: 'ChartWell EHR',
    level: 'Care management',
    system: 'chartwell',
    sensitivity: 'elevated',
    approver: 'Clinical Director',
    licenceId: 'lic.chartwell',
  }),
  e({
    id: 'app.chartwell.reports',
    kind: 'app',
    name: 'ChartWell EHR',
    level: 'Clinic manager (reports, schedule admin)',
    system: 'chartwell',
    sensitivity: 'restricted',
    approver: 'Privacy Officer',
    licenceId: 'lic.chartwell',
  }),

  // Billing
  e({
    id: 'app.ledgerline.biller',
    kind: 'app',
    name: 'LedgerLine RCM',
    level: 'Biller (claims, denials)',
    system: 'ledgerline',
    sensitivity: 'elevated',
    approver: 'Revenue Cycle Director',
    licenceId: 'lic.ledgerline',
  }),
  e({
    id: 'app.ledgerline.view',
    kind: 'app',
    name: 'LedgerLine RCM',
    level: 'Patient balance lookup',
    system: 'ledgerline',
    sensitivity: 'standard',
    licenceId: 'lic.ledgerline',
  }),
  e({
    id: 'app.clearinghouse',
    kind: 'app',
    name: 'Pinecrest Claims Portal',
    level: 'Submitter',
    sensitivity: 'restricted',
    approver: 'Finance Director',
  }),
  e({
    id: 'app.payment-terminal',
    kind: 'app',
    name: 'Card terminal operator',
    sensitivity: 'elevated',
    approver: 'Finance Director',
  }),

  // Communication and care
  e({
    id: 'app.relay',
    kind: 'app',
    name: 'Relay Voice',
    level: 'Desk extension',
    system: 'relay',
    sensitivity: 'standard',
    licenceId: 'lic.relay',
  }),
  e({
    id: 'app.relay.queue',
    kind: 'app',
    name: 'Relay Voice',
    level: 'Call queue agent',
    system: 'relay',
    sensitivity: 'standard',
    licenceId: 'lic.relay',
  }),
  e({
    id: 'app.harbor',
    kind: 'app',
    name: 'Harbor CRM',
    level: 'Care outreach',
    sensitivity: 'elevated',
    approver: 'Care Coordination Lead',
    licenceId: 'lic.harbor',
  }),
  e({
    id: 'app.efax',
    kind: 'app',
    name: 'Referral e-fax inbox',
    sensitivity: 'elevated',
    approver: 'Privacy Officer',
  }),
  e({
    id: 'app.hris',
    kind: 'app',
    name: 'Cedarline HR portal',
    level: 'Employee',
    system: 'hris',
    sensitivity: 'standard',
  }),
  e({
    id: 'app.hris.manager',
    kind: 'app',
    name: 'Cedarline HR portal',
    level: 'Manager (approvals, timesheets)',
    system: 'hris',
    sensitivity: 'elevated',
    approver: 'HR Director',
  }),
  e({
    id: 'app.hris.admin',
    kind: 'app',
    name: 'Cedarline HR portal',
    level: 'HR administrator',
    system: 'hris',
    sensitivity: 'restricted',
    approver: 'HR Director',
  }),
  e({
    id: 'app.finance-ledger',
    kind: 'app',
    name: 'General ledger',
    level: 'Analyst',
    sensitivity: 'restricted',
    approver: 'Finance Director',
  }),
  e({
    id: 'app.mdm-console',
    kind: 'app',
    name: 'Fleetwise MDM console',
    level: 'Administrator',
    sensitivity: 'restricted',
    approver: 'IT Manager',
  }),

  // Groups
  e({ id: 'group.clinical', kind: 'group', name: 'Clinical staff', sensitivity: 'standard' }),
  e({ id: 'group.front-desk', kind: 'group', name: 'Front desk', sensitivity: 'standard' }),
  e({ id: 'group.billing', kind: 'group', name: 'Revenue cycle', sensitivity: 'standard' }),
  e({ id: 'group.care', kind: 'group', name: 'Care coordination', sensitivity: 'standard' }),
  e({ id: 'group.managers', kind: 'group', name: 'People managers', sensitivity: 'standard' }),
  e({ id: 'group.hr', kind: 'group', name: 'HR team', sensitivity: 'elevated', approver: 'HR Director' }),
  e({
    id: 'group.finance',
    kind: 'group',
    name: 'Finance team',
    sensitivity: 'elevated',
    approver: 'Finance Director',
  }),
  e({
    id: 'group.it-admins',
    kind: 'group',
    name: 'IT administrators',
    sensitivity: 'restricted',
    approver: 'IT Manager',
  }),
  e({ id: 'group.leadership', kind: 'group', name: 'Leadership', sensitivity: 'elevated', approver: 'CEO' }),

  // Hardware
  e({
    id: 'hw.shared-workstation',
    kind: 'hardware',
    name: 'Shared exam-room workstation login',
    sensitivity: 'standard',
  }),
  e({
    id: 'hw.clinical-laptop',
    kind: 'hardware',
    name: 'Clinical laptop (Windows 11)',
    sensitivity: 'standard',
  }),
  e({ id: 'hw.tablet', kind: 'hardware', name: 'Rugged tablet', sensitivity: 'standard' }),
  e({
    id: 'hw.frontdesk-pc',
    kind: 'hardware',
    name: 'Front desk PC, scanner, headset',
    sensitivity: 'standard',
  }),
  e({
    id: 'hw.laptop',
    kind: 'hardware',
    name: 'Laptop with dock and dual monitors',
    sensitivity: 'standard',
  }),
  e({ id: 'hw.macbook', kind: 'hardware', name: 'MacBook Pro', sensitivity: 'standard' }),
  e({ id: 'hw.phone', kind: 'hardware', name: 'Managed iPhone', sensitivity: 'standard' }),
  e({ id: 'hw.headset', kind: 'hardware', name: 'Softphone headset', sensitivity: 'standard' }),
  e({ id: 'hw.badge', kind: 'hardware', name: 'Door badge and ID card', sensitivity: 'standard' }),

  // Training
  e({ id: 'trn.hipaa', kind: 'training', name: 'HIPAA privacy and security', sensitivity: 'standard' }),
  e({
    id: 'trn.phishing',
    kind: 'training',
    name: 'Security awareness and phishing',
    sensitivity: 'standard',
  }),
  e({
    id: 'trn.chartwell-clinical',
    kind: 'training',
    name: 'ChartWell clinical workflows',
    sensitivity: 'standard',
  }),
  e({
    id: 'trn.chartwell-frontdesk',
    kind: 'training',
    name: 'ChartWell scheduling',
    sensitivity: 'standard',
  }),
  e({ id: 'trn.coding', kind: 'training', name: 'Coding and compliance refresher', sensitivity: 'standard' }),
  e({ id: 'trn.pci', kind: 'training', name: 'Card payment handling', sensitivity: 'standard' }),
  e({ id: 'trn.manager', kind: 'training', name: 'Managing people at Cedarline', sensitivity: 'standard' }),
  e({ id: 'trn.privileged', kind: 'training', name: 'Privileged access handling', sensitivity: 'standard' }),
];

const SITE_GROUPS: Entitlement[] = SITES.map((s) => ({
  id: `group.site.${s.id}`,
  kind: 'group',
  name: s.id === 'remote' ? 'Remote team distribution list' : `${s.name} clinic distribution list`,
  sensitivity: 'standard',
}));

export type Catalog = ReadonlyMap<string, Entitlement>;

export const CATALOG: Catalog = new Map([...ENTITLEMENTS, ...SITE_GROUPS].map((x) => [x.id, x]));

export function entitlement(catalog: Catalog, id: string): Entitlement {
  return catalog.get(id) ?? { id, kind: 'app', name: id, sensitivity: 'standard' };
}

export function entitlementLabel(ent: Entitlement): string {
  return ent.level ? `${ent.name}: ${ent.level}` : ent.name;
}

/**
 * Role templates. Abstract templates are building blocks; job roles extend them. A more specific
 * template replaces an inherited level of the same system (nurse replaces chart read with nursing).
 */
export const ROLE_TEMPLATES: RoleTemplate[] = [
  {
    id: 'base',
    name: 'Every Cedarline employee',
    abstract: true,
    extends: [],
    grants: [
      'app.m365.e3',
      'app.lockbox',
      'group.all-staff',
      SITE_GROUP,
      'app.hris',
      'hw.badge',
      'trn.hipaa',
      'trn.phishing',
    ],
    excludes: [],
  },
  {
    id: 'frontline',
    name: 'Frontline (shared devices)',
    abstract: true,
    extends: ['base'],
    grants: ['app.m365.f3'],
    excludes: [],
  },
  {
    id: 'clinical',
    name: 'Clinical department',
    abstract: true,
    department: 'Clinical',
    extends: ['base'],
    grants: ['group.clinical', 'app.chartwell.read', 'app.relay', 'trn.chartwell-clinical'],
    excludes: [],
  },
  {
    id: 'ma',
    name: 'Medical assistant',
    short: 'MA',
    department: 'Clinical',
    extends: ['clinical', 'frontline'],
    grants: ['app.chartwell.ma', 'hw.shared-workstation'],
    excludes: [],
  },
  {
    id: 'nurse',
    name: 'Registered nurse',
    short: 'RN',
    department: 'Clinical',
    extends: ['clinical'],
    grants: ['app.chartwell.nursing', 'hw.clinical-laptop', 'hw.tablet', 'app.efax'],
    excludes: [],
  },
  {
    id: 'provider',
    name: 'Physician or APP',
    short: 'MD',
    department: 'Clinical',
    extends: ['clinical'],
    grants: ['app.chartwell.provider', 'hw.clinical-laptop', 'hw.phone', 'app.efax', 'group.vpn'],
    excludes: [],
  },
  {
    id: 'front-desk',
    name: 'Front desk coordinator',
    short: 'FD',
    department: 'Front Desk',
    extends: ['frontline'],
    grants: [
      'group.front-desk',
      'app.chartwell.frontdesk',
      'app.relay.queue',
      'app.payment-terminal',
      'app.ledgerline.view',
      'hw.frontdesk-pc',
      'trn.chartwell-frontdesk',
      'trn.pci',
    ],
    excludes: [],
  },
  {
    id: 'biller',
    name: 'Medical biller',
    short: 'BL',
    department: 'Billing & Revenue Cycle',
    extends: ['base'],
    grants: [
      'group.billing',
      'app.ledgerline.biller',
      'app.chartwell.billing',
      'app.clearinghouse',
      'app.relay',
      'group.vpn',
      'hw.laptop',
      'hw.headset',
      'trn.coding',
    ],
    excludes: [],
  },
  {
    id: 'care-coordinator',
    name: 'Care coordinator',
    short: 'CC',
    department: 'Care Coordination',
    extends: ['base'],
    grants: [
      'group.care',
      'app.chartwell.care',
      'app.harbor',
      'app.efax',
      'app.relay.queue',
      'hw.laptop',
      'hw.headset',
      'trn.chartwell-clinical',
    ],
    excludes: [],
  },
  {
    id: 'manager',
    name: 'Clinic manager',
    short: 'MGR',
    department: 'Clinical',
    extends: ['clinical'],
    grants: [
      'group.managers',
      'app.chartwell.reports',
      'app.hris.manager',
      'app.ledgerline.view',
      'hw.laptop',
      'hw.phone',
      'group.vpn',
      'trn.manager',
    ],
    excludes: ['trn.chartwell-clinical'],
  },
  {
    id: 'hr-generalist',
    name: 'HR generalist',
    short: 'HR',
    department: 'HR',
    extends: ['base'],
    grants: ['group.hr', 'app.hris.admin', 'hw.laptop', 'app.relay'],
    excludes: [],
  },
  {
    id: 'finance-analyst',
    name: 'Finance analyst',
    short: 'FIN',
    department: 'Finance',
    extends: ['base'],
    grants: ['group.finance', 'app.finance-ledger', 'app.ledgerline.view', 'hw.laptop', 'group.vpn'],
    excludes: [],
  },
  {
    id: 'it-technician',
    name: 'IT support technician',
    short: 'IT',
    department: 'IT',
    extends: ['base'],
    grants: [
      'group.it-admins',
      'app.mdm-console',
      'app.lockbox.shared-it',
      'hw.macbook',
      'hw.phone',
      'group.vpn',
      'trn.privileged',
    ],
    excludes: [],
  },
  {
    id: 'executive',
    name: 'Executive',
    short: 'EX',
    department: 'Leadership',
    extends: ['base'],
    grants: ['group.leadership', 'group.managers', 'app.hris.manager', 'hw.macbook', 'hw.phone', 'group.vpn'],
    excludes: [],
  },
];

export const JOB_ROLES = ROLE_TEMPLATES.filter((t) => !t.abstract);

export function roleName(id: string | undefined): string {
  if (!id) return 'Unknown role';
  return ROLE_TEMPLATES.find((t) => t.id === id)?.name ?? id;
}
