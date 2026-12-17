import type { User } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import {
  BLUEPRINT_LIMITS,
  getDepartmentForCategory,
  type CivicTicket,
  type ClassificationResult,
  type EmailAlertStatus,
  type TicketEventItem,
  type TicketStatus,
} from '../types/civic';
import { db, handleFirestoreError, OperationType } from './firebase';

function toMillis(val: unknown): number {
  if (val instanceof Timestamp) {
    return val.toMillis();
  }
  if (val && typeof val === 'object' && 'toMillis' in val && typeof (val as { toMillis: () => number }).toMillis === 'function') {
    return (val as { toMillis: () => number }).toMillis();
  }
  return Date.now();
}

function mapDocToTicket(id: string, data: Record<string, unknown>): CivicTicket {
  return {
    id,
    trackingId: String(data.trackingId || id),
    visibility: 'public',
    reporterUid: String(data.reporterUid || ''),
    reporterDisplayName: String(data.reporterDisplayName || 'Citizen Reporter'),
    category: (data.category as CivicTicket['category']) || 'Other',
    title: String(data.title || 'Civic Issue'),
    description: String(data.description || ''),
    severity: (data.severity as CivicTicket['severity']) || 'Medium',
    priorityScore: Number(data.priorityScore || 50),
    status: (data.status as TicketStatus) || 'Reported',
    department: String(data.department || 'Municipal General Maintenance'),
    assignedAuthority: String(data.assignedAuthority || 'Central Civic Operations Dispatch'),
    departmentEmail: String(data.departmentEmail || 'civic-dispatch@civiclens.city'),
    recommendedSlaHours: Number(data.recommendedSlaHours || 24),
    aiConfidence: Number(data.aiConfidence || 85),
    detectedFeatures: Array.isArray(data.detectedFeatures)
      ? data.detectedFeatures.map((item) => String(item))
      : [],
    lat: Number(data.lat || 0),
    lng: Number(data.lng || 0),
    streetAddress: String(data.streetAddress || ''),
    locationAccuracyMeters: Number(data.locationAccuracyMeters || 15),
    imageUrl: String(data.imageUrl || ''),
    emailAlertStatus: (data.emailAlertStatus as EmailAlertStatus) || 'Pending',
    emailAlertMessageId: String(data.emailAlertMessageId || ''),
    emailAlertPreviewUrl: String(data.emailAlertPreviewUrl || ''),
    createdAtMs: toMillis(data.createdAt),
    updatedAtMs: toMillis(data.updatedAt),
  };
}

export function generateTrackingId(): string {
  const year = new Date().getFullYear();
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let suffix = '';
  for (let i = 0; i < 6; i++) {
    suffix += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return `CL-${year}-${suffix}`;
}

export async function compressImageToDataUrl(
  file: File,
  maxDimension = 960,
  quality = 0.82
): Promise<{ dataUrl: string; mimeType: string }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read selected image file.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Selected file is not a valid image.'));
      img.onload = () => {
        const scale = Math.min(1, maxDimension / Math.max(img.width, img.height));
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas context unavailable.'));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        const dataUrl = canvas.toDataURL('image/jpeg', quality);
        resolve({ dataUrl, mimeType: 'image/jpeg' });
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export async function uploadEvidenceImage(
  imageBase64: string,
  mimeType: string
): Promise<string> {
  const res = await fetch('/api/uploads', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ imageBase64, mimeType }),
  });
  const data = (await res.json()) as { imageUrl?: string; error?: string };
  if (!res.ok || !data.imageUrl) {
    throw new Error(data.error || 'Failed to upload evidence image.');
  }
  return data.imageUrl;
}

export async function classifyCivicIssue(
  imageBase64: string,
  mimeType: string,
  locationHint?: string
): Promise<ClassificationResult> {
  const res = await fetch('/api/classify-issue', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ imageBase64, mimeType, locationHint }),
  });
  const data = (await res.json()) as ClassificationResult & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || 'AI classification failed.');
  }
  return data;
}

export async function reverseGeocodeCoords(
  lat: number,
  lng: number
): Promise<{ streetAddress: string; source: string }> {
  const res = await fetch('/api/geocode/reverse', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ lat, lng }),
  });
  const data = (await res.json()) as {
    streetAddress?: string;
    source?: string;
    error?: string;
    status?: string;
  };
  if (res.status === 429 || data.status === 'RESOURCE_EXHAUSTED') {
    window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
    return {
      streetAddress: `GPS Sector (${lat.toFixed(5)}, ${lng.toFixed(5)})`,
      source: 'coordinates',
    };
  }
  if (!res.ok) {
    throw new Error(data.error || 'Reverse geocoding failed.');
  }
  return {
    streetAddress: data.streetAddress || `${lat.toFixed(5)}, ${lng.toFixed(5)}`,
    source: data.source || 'coordinates',
  };
}

export async function dispatchEmailAlert(payload: {
  trackingId: string;
  category: string;
  title: string;
  description: string;
  severity: string;
  priorityScore: number;
  department: string;
  assignedAuthority: string;
  departmentEmail: string;
  streetAddress: string;
  lat: number;
  lng: number;
  recommendedSlaHours: number;
  reporterEmail?: string;
}): Promise<{
  status: EmailAlertStatus;
  messageId: string;
  previewUrl: string;
}> {
  const res = await fetch('/api/alerts/email', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = (await res.json()) as {
    status?: EmailAlertStatus;
    messageId?: string;
    previewUrl?: string;
    error?: string;
  };
  if (!res.ok) {
    return {
      status: 'Failed',
      messageId: '',
      previewUrl: '',
    };
  }
  return {
    status: data.status || 'Dispatched',
    messageId: String(data.messageId || '').slice(0, 200),
    previewUrl: String(data.previewUrl || '').slice(0, 300),
  };
}

export function subscribePublicTickets(
  onData: (tickets: CivicTicket[]) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const path = 'tickets';
  const q = query(
    collection(db, path),
    where('visibility', '==', 'public'),
    limit(60)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs
        .map((docSnap) => mapDocToTicket(docSnap.id, docSnap.data() as Record<string, unknown>))
        .sort((a, b) => b.createdAtMs - a.createdAtMs);
      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export async function createCivicTicket(params: {
  trackingId: string;
  user: User;
  classification: ClassificationResult;
  lat: number;
  lng: number;
  streetAddress: string;
  locationAccuracyMeters: number;
  imageUrl: string;
  reporterNotificationEmail?: string;
}): Promise<void> {
  const {
    trackingId,
    user,
    classification,
    lat,
    lng,
    streetAddress,
    locationAccuracyMeters,
    imageUrl,
    reporterNotificationEmail,
  } = params;

  if (!BLUEPRINT_LIMITS.TRACKING_ID_REGEX.test(trackingId)) {
    throw new Error('Generated tracking ID failed format validation.');
  }

  const sanitizedDisplayName = (user.displayName || user.email?.split('@')[0] || 'Citizen Reporter')
    .trim()
    .slice(0, BLUEPRINT_LIMITS.DISPLAY_NAME_MAX) || 'Citizen Reporter';

  const sanitizedFeatures = classification.detectedFeatures
    .slice(0, BLUEPRINT_LIMITS.FEATURES_COUNT_MAX)
    .map((f) => f.trim().slice(0, BLUEPRINT_LIMITS.FEATURE_MAX))
    .filter(Boolean);

  const rawTitle = classification.title.trim();
  const safeTitle = (rawTitle.length >= 3 ? rawTitle : `${classification.category} Issue`).slice(
    0,
    BLUEPRINT_LIMITS.TITLE_MAX
  );
  const rawDesc = classification.description.trim();
  const safeDesc = (
    rawDesc.length >= 5 ? rawDesc : 'Municipal maintenance inspection requested.'
  ).slice(0, BLUEPRINT_LIMITS.DESCRIPTION_MAX);
  const rawAddr = streetAddress.trim();
  const safeAddr = (
    rawAddr.length >= 3 ? rawAddr : `${lat.toFixed(5)}, ${lng.toFixed(5)}`
  ).slice(0, BLUEPRINT_LIMITS.STREET_ADDRESS_MAX);

  const ticketDoc = {
    trackingId,
    visibility: 'public',
    reporterUid: user.uid,
    reporterDisplayName: sanitizedDisplayName,
    category: classification.category,
    title: safeTitle,
    description: safeDesc,
    severity: classification.severity,
    priorityScore: Math.min(100, Math.max(1, Math.round(classification.priorityScore))),
    status: 'Reported',
    department: classification.department.slice(0, BLUEPRINT_LIMITS.DEPARTMENT_MAX),
    assignedAuthority: classification.assignedAuthority.slice(0, BLUEPRINT_LIMITS.DEPARTMENT_MAX),
    departmentEmail: classification.departmentEmail.slice(0, BLUEPRINT_LIMITS.DEPARTMENT_MAX),
    recommendedSlaHours: Math.min(720, Math.max(1, Math.round(classification.recommendedSlaHours))),
    aiConfidence: Math.min(100, Math.max(0, Math.round(classification.aiConfidence))),
    detectedFeatures: sanitizedFeatures,
    lat: Math.min(90, Math.max(-90, Number(lat))),
    lng: Math.min(180, Math.max(-180, Number(lng))),
    streetAddress: safeAddr,
    locationAccuracyMeters: Math.min(50000, Math.max(0, Number(locationAccuracyMeters) || 15)),
    imageUrl: imageUrl.slice(0, BLUEPRINT_LIMITS.IMAGE_URL_MAX),
    emailAlertStatus: 'Pending',
    emailAlertMessageId: '',
    emailAlertPreviewUrl: '',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  const ticketPath = `tickets/${trackingId}`;
  try {
    await setDoc(doc(db, 'tickets', trackingId), ticketDoc);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, ticketPath);
  }

  const eventId = `ev_${Date.now()}`;
  const eventPath = `tickets/${trackingId}/events/${eventId}`;
  try {
    await setDoc(doc(db, 'tickets', trackingId, 'events', eventId), {
      ticketId: trackingId,
      actorUid: user.uid,
      eventType: 'CREATED',
      summary: `AI classified as ${classification.category} (${classification.priorityScore}/100) and routed to ${classification.department}.`,
      statusAfter: 'Reported',
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, eventPath);
  }

  if (reporterNotificationEmail && reporterNotificationEmail.trim().length >= 3) {
    const privatePath = `users/${user.uid}/private/notifications`;
    try {
      await setDoc(doc(db, 'users', user.uid, 'private', 'notifications'), {
        ownerUid: user.uid,
        notificationEmail: reporterNotificationEmail.trim().slice(0, BLUEPRINT_LIMITS.EMAIL_MAX),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, privatePath);
    }
  }
}

export async function updateTicketEmailReceipt(params: {
  ticketId: string;
  actorUid: string;
  emailAlertStatus: EmailAlertStatus;
  emailAlertMessageId: string;
  emailAlertPreviewUrl: string;
  departmentEmail: string;
}): Promise<void> {
  const {
    ticketId,
    actorUid,
    emailAlertStatus,
    emailAlertMessageId,
    emailAlertPreviewUrl,
    departmentEmail,
  } = params;

  const ticketPath = `tickets/${ticketId}`;
  try {
    await updateDoc(doc(db, 'tickets', ticketId), {
      emailAlertStatus,
      emailAlertMessageId: emailAlertMessageId.slice(0, 200),
      emailAlertPreviewUrl: emailAlertPreviewUrl.slice(0, 300),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, ticketPath);
  }

  const eventId = `ev_email_${Date.now()}`;
  const eventPath = `tickets/${ticketId}/events/${eventId}`;
  try {
    await setDoc(doc(db, 'tickets', ticketId, 'events', eventId), {
      ticketId,
      actorUid,
      eventType: 'EMAIL_ALERT',
      summary: `Email alert (${emailAlertStatus}) sent to ${departmentEmail}.`,
      statusAfter: 'Reported',
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, eventPath);
  }
}

export async function updateTicketStatus(params: {
  ticketId: string;
  actorUid: string;
  nextStatus: TicketStatus;
}): Promise<void> {
  const { ticketId, actorUid, nextStatus } = params;
  const ticketPath = `tickets/${ticketId}`;
  try {
    await updateDoc(doc(db, 'tickets', ticketId), {
      status: nextStatus,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, ticketPath);
  }

  const eventId = `ev_status_${Date.now()}`;
  const eventPath = `tickets/${ticketId}/events/${eventId}`;
  try {
    await setDoc(doc(db, 'tickets', ticketId, 'events', eventId), {
      ticketId,
      actorUid,
      eventType: 'STATUS_CHANGE',
      summary: `Maintenance status updated to ${nextStatus}.`,
      statusAfter: nextStatus,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, eventPath);
  }
}

export async function loadTicketEvents(ticketId: string): Promise<TicketEventItem[]> {
  const path = `tickets/${ticketId}/events`;
  try {
    const snap = await getDocs(query(collection(db, 'tickets', ticketId, 'events'), limit(25)));
    return snap.docs
      .map((d) => {
        const data = d.data() as Record<string, unknown>;
        return {
          id: d.id,
          ticketId: String(data.ticketId || ticketId),
          actorUid: String(data.actorUid || ''),
          eventType: (data.eventType as TicketEventItem['eventType']) || 'CREATED',
          summary: String(data.summary || ''),
          statusAfter: (data.statusAfter as TicketStatus) || 'Reported',
          createdAtMs: toMillis(data.createdAt),
        };
      })
      .sort((a, b) => a.createdAtMs - b.createdAtMs);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function seedSampleIncidents(user: User, center: { lat: number; lng: number }): Promise<number> {
  const year = new Date().getFullYear();
  const samples: Array<{
    trackingId: string;
    category: CivicTicket['category'];
    title: string;
    description: string;
    severity: CivicTicket['severity'];
    priorityScore: number;
    aiConfidence: number;
    detectedFeatures: string[];
    offsetLat: number;
    offsetLng: number;
    streetAddress: string;
    imageUrl: string;
  }> = [
    {
      trackingId: `CL-${year}-ROAD01`,
      category: 'Pothole',
      title: 'Deep Crosswalk Pothole on Transit Corridor',
      description:
        'Severe asphalt cavity with pooling water directly adjacent to pedestrian crosswalk markings. Dispatch cold-patch or hot-mix crew with lane cones.',
      severity: 'Critical',
      priorityScore: 91,
      aiConfidence: 97,
      detectedFeatures: ['Asphalt delamination', 'Standing water cavity', 'Crosswalk encroachment'],
      offsetLat: 0.0042,
      offsetLng: -0.0035,
      streetAddress: '412 Market St & 4th Ave Crosswalk',
      imageUrl: '/src/assets/images/civic_pothole_street_1797520822273.jpg',
    },
    {
      trackingId: `CL-${year}-LITE02`,
      category: 'Broken Streetlight',
      title: 'Tilted Streetlamp Pole with Shattered Housing',
      description:
        'Structurally leaning municipal light standard with broken luminaire glass and exposed base wiring at pedestrian corner. Electrical isolation required.',
      severity: 'High',
      priorityScore: 84,
      aiConfidence: 95,
      detectedFeatures: ['Tilted pole shaft', 'Shattered lamp glass', 'Exposed base cables'],
      offsetLat: -0.0038,
      offsetLng: 0.0046,
      streetAddress: '185 Oakridge Ave & Cedar St',
      imageUrl: '/src/assets/images/civic_broken_streetlight_1797520824712.jpg',
    },
    {
      trackingId: `CL-${year}-GRAF03`,
      category: 'Graffiti',
      title: 'Retaining Wall Spray Graffiti Along Walkway',
      description:
        'Multi-color aerosol tagging spanning concrete overpass retaining wall beside high-foot-traffic sidewalk. Schedule pressure-wash and anti-graffiti sealant.',
      severity: 'Medium',
      priorityScore: 52,
      aiConfidence: 96,
      detectedFeatures: ['Aerosol paint coverage', 'Concrete retaining wall', 'Sidewalk corridor'],
      offsetLat: 0.0019,
      offsetLng: 0.0058,
      streetAddress: '790 Civic Underpass Walkway',
      imageUrl: '/src/assets/images/civic_graffiti_wall_1797520824003.jpg',
    },
  ];

  let created = 0;
  for (const sample of samples) {
    const route = getDepartmentForCategory(sample.category);
    const ticketPath = `tickets/${sample.trackingId}`;
    const docRef = doc(db, 'tickets', sample.trackingId);
    try {
      const existingSnap = await getDoc(docRef);
      if (existingSnap.exists()) {
        continue;
      }
      await setDoc(docRef, {
        trackingId: sample.trackingId,
        visibility: 'public',
        reporterUid: user.uid,
        reporterDisplayName: (user.displayName || 'Civic Inspector').slice(0, 80),
        category: sample.category,
        title: sample.title,
        description: sample.description,
        severity: sample.severity,
        priorityScore: sample.priorityScore,
        status: 'Reported',
        department: route.department,
        assignedAuthority: route.assignedAuthority,
        departmentEmail: route.departmentEmail,
        recommendedSlaHours: route.defaultSlaHours,
        aiConfidence: sample.aiConfidence,
        detectedFeatures: sample.detectedFeatures,
        lat: center.lat + sample.offsetLat,
        lng: center.lng + sample.offsetLng,
        streetAddress: sample.streetAddress,
        locationAccuracyMeters: 12,
        imageUrl: sample.imageUrl,
        emailAlertStatus: 'Dispatched',
        emailAlertMessageId: `seed-${sample.trackingId}`,
        emailAlertPreviewUrl: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      created++;
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, ticketPath);
    }
  }

  return created;
}
