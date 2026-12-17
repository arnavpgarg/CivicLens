export type IssueCategory =
  | 'Pothole'
  | 'Graffiti'
  | 'Broken Streetlight'
  | 'Sidewalk Damage'
  | 'Illegal Dumping'
  | 'Traffic Signal Issue'
  | 'Other';

export type IssueSeverity = 'Low' | 'Medium' | 'High' | 'Critical';

export type TicketStatus = 'Reported' | 'Dispatched' | 'In Progress' | 'Resolved';

export type EmailAlertStatus = 'Pending' | 'Dispatched' | 'Queued' | 'Failed';

export type AppView = 'dashboard' | 'report' | 'status' | 'departments';

// Blueprint validation constants synchronized with firebase-blueprint.json
export const BLUEPRINT_LIMITS = {
  TRACKING_ID_REGEX: /^CL-[0-9]{4}-[A-Z0-9]{4,8}$/,
  SAFE_ID_REGEX: /^[a-zA-Z0-9_-]+$/,
  TITLE_MAX: 140,
  DESCRIPTION_MAX: 1500,
  DEPARTMENT_MAX: 120,
  STREET_ADDRESS_MAX: 240,
  IMAGE_URL_MAX: 300,
  FEATURE_MAX: 80,
  FEATURES_COUNT_MAX: 8,
  EMAIL_MAX: 160,
  DISPLAY_NAME_MAX: 80,
} as const;

export interface DepartmentRoute {
  category: IssueCategory;
  department: string;
  assignedAuthority: string;
  departmentEmail: string;
  defaultSlaHours: number;
  scopeSummary: string;
}

export const DEPARTMENT_DIRECTORY: DepartmentRoute[] = [
  {
    category: 'Pothole',
    department: 'Department of Transportation & Roadways',
    assignedAuthority: 'Rapid Asphalt & Paving Unit',
    departmentEmail: 'roads-dispatch@civiclens.city',
    defaultSlaHours: 24,
    scopeSummary: 'Carriageway cavities, asphalt shearing, sinkholes, and lane-edge structural damage.',
  },
  {
    category: 'Graffiti',
    department: 'Sanitation & Public Spaces Bureau',
    assignedAuthority: 'Surface Abatement & Urban Cleanliness Crew',
    departmentEmail: 'sanitation-abatement@civiclens.city',
    defaultSlaHours: 48,
    scopeSummary: 'Unauthorized spray paint, tagging on municipal walls, transit shelters, and signage.',
  },
  {
    category: 'Broken Streetlight',
    department: 'Street Lighting & Electrical Engineering',
    assignedAuthority: 'Grid Illumination & Signal Maintenance Unit',
    departmentEmail: 'lighting-grid@civiclens.city',
    defaultSlaHours: 12,
    scopeSummary: 'Dark luminaires, knocked poles, exposed wiring, and pedestrian crossing visibility hazards.',
  },
  {
    category: 'Sidewalk Damage',
    department: 'Department of Transportation & Roadways',
    assignedAuthority: 'Pedestrian Infrastructure & ADA Compliance Team',
    departmentEmail: 'roads-dispatch@civiclens.city',
    defaultSlaHours: 48,
    scopeSummary: 'Heaved concrete slabs, trip hazards, cracked curbs, and accessible ramp obstructions.',
  },
  {
    category: 'Illegal Dumping',
    department: 'Sanitation & Public Spaces Bureau',
    assignedAuthority: 'Heavy Waste Removal & Environmental Unit',
    departmentEmail: 'sanitation-abatement@civiclens.city',
    defaultSlaHours: 24,
    scopeSummary: 'Unpermitted bulk debris, construction waste, and alley obstructions.',
  },
  {
    category: 'Traffic Signal Issue',
    department: 'Street Lighting & Electrical Engineering',
    assignedAuthority: 'Traffic Control & Intersection Safety Division',
    departmentEmail: 'lighting-grid@civiclens.city',
    defaultSlaHours: 4,
    scopeSummary: 'Malfunctioning traffic lights, dark pedestrian signals, and damaged control cabinets.',
  },
  {
    category: 'Other',
    department: 'Municipal General Maintenance',
    assignedAuthority: 'Central Civic Operations Dispatch',
    departmentEmail: 'civic-dispatch@civiclens.city',
    defaultSlaHours: 72,
    scopeSummary: 'General municipal infrastructure issues routed for field inspector triage.',
  },
];

export function getDepartmentForCategory(category: IssueCategory): DepartmentRoute {
  return (
    DEPARTMENT_DIRECTORY.find((item) => item.category === category) ??
    DEPARTMENT_DIRECTORY[DEPARTMENT_DIRECTORY.length - 1]
  );
}

export interface ClassificationResult {
  isCivicIssue: boolean;
  category: IssueCategory;
  title: string;
  description: string;
  severity: IssueSeverity;
  priorityScore: number;
  aiConfidence: number;
  detectedFeatures: string[];
  recommendedSlaHours: number;
  department: string;
  assignedAuthority: string;
  departmentEmail: string;
}

export interface CivicTicket {
  id: string;
  trackingId: string;
  visibility: 'public';
  reporterUid: string;
  reporterDisplayName: string;
  category: IssueCategory;
  title: string;
  description: string;
  severity: IssueSeverity;
  priorityScore: number;
  status: TicketStatus;
  department: string;
  assignedAuthority: string;
  departmentEmail: string;
  recommendedSlaHours: number;
  aiConfidence: number;
  detectedFeatures: string[];
  lat: number;
  lng: number;
  streetAddress: string;
  locationAccuracyMeters: number;
  imageUrl: string;
  emailAlertStatus: EmailAlertStatus;
  emailAlertMessageId: string;
  emailAlertPreviewUrl: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface TicketEventItem {
  id: string;
  ticketId: string;
  actorUid: string;
  eventType: 'CREATED' | 'EMAIL_ALERT' | 'STATUS_CHANGE' | 'DEPARTMENT_ROUTED';
  summary: string;
  statusAfter: TicketStatus;
  createdAtMs: number;
}

export interface SubmissionConfirmation {
  trackingId: string;
  ticketId: string;
  category: IssueCategory;
  title: string;
  department: string;
  assignedAuthority: string;
  priorityScore: number;
  severity: IssueSeverity;
  emailAlertStatus: EmailAlertStatus;
  emailAlertPreviewUrl: string;
  departmentEmail: string;
}
