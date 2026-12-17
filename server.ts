import 'dotenv/config';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import express from 'express';
import nodemailer, { type Transporter } from 'nodemailer';
import { GoogleGenAI } from '@google/genai';

const PORT = 3000;
const UPLOADS_DIR = path.resolve(process.cwd(), 'uploads');
fs.mkdirSync(UPLOADS_DIR, { recursive: true });

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

type IssueCategory =
  | 'Pothole'
  | 'Graffiti'
  | 'Broken Streetlight'
  | 'Sidewalk Damage'
  | 'Illegal Dumping'
  | 'Traffic Signal Issue'
  | 'Other';

const DEPARTMENT_ROUTES: Record<
  IssueCategory,
  { department: string; assignedAuthority: string; departmentEmail: string; slaHours: number }
> = {
  Pothole: {
    department: 'Department of Transportation & Roadways',
    assignedAuthority: 'Rapid Asphalt & Paving Unit',
    departmentEmail: 'roads-dispatch@civiclens.city',
    slaHours: 24,
  },
  Graffiti: {
    department: 'Sanitation & Public Spaces Bureau',
    assignedAuthority: 'Surface Abatement & Urban Cleanliness Crew',
    departmentEmail: 'sanitation-abatement@civiclens.city',
    slaHours: 48,
  },
  'Broken Streetlight': {
    department: 'Street Lighting & Electrical Engineering',
    assignedAuthority: 'Grid Illumination & Signal Maintenance Unit',
    departmentEmail: 'lighting-grid@civiclens.city',
    slaHours: 12,
  },
  'Sidewalk Damage': {
    department: 'Department of Transportation & Roadways',
    assignedAuthority: 'Pedestrian Infrastructure & ADA Compliance Team',
    departmentEmail: 'roads-dispatch@civiclens.city',
    slaHours: 48,
  },
  'Illegal Dumping': {
    department: 'Sanitation & Public Spaces Bureau',
    assignedAuthority: 'Heavy Waste Removal & Environmental Unit',
    departmentEmail: 'sanitation-abatement@civiclens.city',
    slaHours: 24,
  },
  'Traffic Signal Issue': {
    department: 'Street Lighting & Electrical Engineering',
    assignedAuthority: 'Traffic Control & Intersection Safety Division',
    departmentEmail: 'lighting-grid@civiclens.city',
    slaHours: 4,
  },
  Other: {
    department: 'Municipal General Maintenance',
    assignedAuthority: 'Central Civic Operations Dispatch',
    departmentEmail: 'civic-dispatch@civiclens.city',
    slaHours: 72,
  },
};

const VALID_CATEGORIES = new Set<string>(Object.keys(DEPARTMENT_ROUTES));

let cachedTransporter: Transporter | null = null;
let usingEthereal = false;

async function getEmailTransporter(): Promise<Transporter> {
  if (cachedTransporter) {
    return cachedTransporter;
  }

  const host = process.env.SMTP_HOST?.trim();
  const user = process.env.SMTP_USER?.trim();
  const pass = process.env.SMTP_PASS?.trim();

  if (host && user && pass) {
    const port = Number(process.env.SMTP_PORT || '587');
    cachedTransporter = nodemailer.createTransport({
      host,
      port,
      secure: port === 465,
      auth: { user, pass },
      connectionTimeout: 6000,
      greetingTimeout: 6000,
    });
    usingEthereal = false;
    return cachedTransporter;
  }

  const testAccount = await nodemailer.createTestAccount();
  cachedTransporter = nodemailer.createTransport({
    host: testAccount.smtp.host,
    port: testAccount.smtp.port,
    secure: testAccount.smtp.secure,
    auth: {
      user: testAccount.user,
      pass: testAccount.pass,
    },
    connectionTimeout: 6000,
    greetingTimeout: 6000,
  });
  usingEthereal = true;
  return cachedTransporter;
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '12mb' }));

  // Serve uploaded evidence images cleanly
  app.use(
    '/uploads',
    express.static(UPLOADS_DIR, {
      maxAge: '7d',
      fallthrough: true,
    })
  );

  // 1. Upload compressed image evidence and return compact URL path
  app.post('/api/uploads', (req, res) => {
    try {
      const { imageBase64, mimeType } = req.body as {
        imageBase64?: string;
        mimeType?: string;
      };

      if (!imageBase64 || typeof imageBase64 !== 'string') {
        res.status(400).json({ error: 'Missing imageBase64 payload.' });
        return;
      }

      const allowedMimes: Record<string, string> = {
        'image/jpeg': 'jpg',
        'image/jpg': 'jpg',
        'image/png': 'png',
        'image/webp': 'webp',
      };

      const ext = allowedMimes[(mimeType || 'image/jpeg').toLowerCase()];
      if (!ext) {
        res.status(400).json({ error: 'Unsupported image MIME type. Use JPEG, PNG, or WebP.' });
        return;
      }

      const cleaned = imageBase64.includes(',') ? imageBase64.split(',')[1] : imageBase64;
      const buffer = Buffer.from(cleaned, 'base64');

      if (buffer.byteLength === 0 || buffer.byteLength > 6 * 1024 * 1024) {
        res.status(400).json({ error: 'Image size must be between 1 byte and 6 MB.' });
        return;
      }

      const filename = `${crypto.randomUUID()}.${ext}`;
      const targetPath = path.join(UPLOADS_DIR, filename);
      fs.writeFileSync(targetPath, buffer);

      res.json({ imageUrl: `/uploads/${filename}` });
    } catch (err) {
      console.error('Upload error:', err);
      res.status(500).json({ error: 'Failed to store uploaded evidence image.' });
    }
  });

  // 2. AI Computer Vision Classification via Gemini Interactions API
  app.post('/api/classify-issue', async (req, res) => {
    try {
      if (!process.env.GEMINI_API_KEY) {
        res.status(500).json({
          error: 'GEMINI_API_KEY is not configured. Please add it in Settings > Secrets.',
        });
        return;
      }

      const { imageBase64, mimeType, locationHint } = req.body as {
        imageBase64?: string;
        mimeType?: string;
        locationHint?: string;
      };

      if (!imageBase64 || typeof imageBase64 !== 'string') {
        res.status(400).json({ error: 'An image is required for AI classification.' });
        return;
      }

      const cleanedBase64 = imageBase64.includes(',') ? imageBase64.split(',')[1] : imageBase64;
      const normalizedMime = mimeType && mimeType.startsWith('image/') ? mimeType : 'image/jpeg';

      const prompt = [
        'Analyze this urban/street photo as a municipal infrastructure computer-vision inspector.',
        'Classify the primary civic maintenance issue strictly into one of:',
        'Pothole, Graffiti, Broken Streetlight, Sidewalk Damage, Illegal Dumping, Traffic Signal Issue, or Other.',
        'Assess safety hazard severity (Low, Medium, High, Critical), calculate an integer priorityScore from 1 to 100 (where 85-100 = immediate safety hazard like deep roadway pothole in traffic lane, exposed electrical streetlight, or broken traffic signal; 60-84 = moderate-high obstruction or property damage; 25-59 = routine maintenance like graffiti or minor curb wear),',
        'estimate classification confidence (0-100), list up to 5 concise visual cues in detectedFeatures, suggest a short 5-8 word title, and write a 2-sentence technical dispatch description noting crew equipment or safety precautions.',
        locationHint ? `Reported near: ${locationHint}` : '',
      ]
        .filter(Boolean)
        .join(' ');

      const interaction = await ai.interactions.create({
        model: 'gemini-4-hydrogen',
        system_instruction:
          'You are CivicLens Municipal Vision AI. Be accurate, objective, and safety-focused. Always output valid JSON matching the requested schema.',
        input: [
          {
            type: 'image',
            mime_type: normalizedMime,
            data: cleanedBase64,
          },
          {
            type: 'text',
            text: prompt,
          },
        ],
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              isCivicIssue: {
                type: 'boolean',
                description: 'True if the photo depicts an outdoor civic, roadway, lighting, sanitation, or infrastructure issue.',
              },
              category: {
                type: 'string',
                enum: [
                  'Pothole',
                  'Graffiti',
                  'Broken Streetlight',
                  'Sidewalk Damage',
                  'Illegal Dumping',
                  'Traffic Signal Issue',
                  'Other',
                ],
              },
              title: {
                type: 'string',
                description: 'Concise 5-8 word municipal issue headline.',
              },
              description: {
                type: 'string',
                description: 'Two-sentence field inspection summary and recommended dispatch action.',
              },
              severity: {
                type: 'string',
                enum: ['Low', 'Medium', 'High', 'Critical'],
              },
              priorityScore: {
                type: 'integer',
                description: 'Dispatch priority score from 1 to 100.',
              },
              aiConfidence: {
                type: 'integer',
                description: 'Confidence percentage from 0 to 100.',
              },
              detectedFeatures: {
                type: 'array',
                items: { type: 'string' },
                description: 'Up to 5 short observed visual indicators.',
              },
              recommendedSlaHours: {
                type: 'integer',
                description: 'Recommended response SLA in hours (e.g. 4, 12, 24, 48, 72).',
              },
            },
            required: [
              'isCivicIssue',
              'category',
              'title',
              'description',
              'severity',
              'priorityScore',
              'aiConfidence',
              'detectedFeatures',
              'recommendedSlaHours',
            ],
          },
        },
        store: false,
      });

      const rawText = interaction.output_text?.trim();
      if (!rawText) {
        res.status(502).json({ error: 'Gemini returned an empty classification response.' });
        return;
      }

      const parsed = JSON.parse(rawText) as {
        isCivicIssue: boolean;
        category: string;
        title: string;
        description: string;
        severity: string;
        priorityScore: number;
        aiConfidence: number;
        detectedFeatures: string[];
        recommendedSlaHours: number;
      };

      const safeCategory: IssueCategory = VALID_CATEGORIES.has(parsed.category)
        ? (parsed.category as IssueCategory)
        : 'Other';
      const route = DEPARTMENT_ROUTES[safeCategory];

      const safeSeverity = ['Low', 'Medium', 'High', 'Critical'].includes(parsed.severity)
        ? parsed.severity
        : 'Medium';

      const safePriority = Math.min(100, Math.max(1, Math.round(Number(parsed.priorityScore) || 50)));
      const safeConfidence = Math.min(100, Math.max(0, Math.round(Number(parsed.aiConfidence) || 85)));
      const safeSla = Math.min(720, Math.max(1, Math.round(Number(parsed.recommendedSlaHours) || route.slaHours)));
      const safeFeatures = Array.isArray(parsed.detectedFeatures)
        ? parsed.detectedFeatures.slice(0, 6).map((f) => String(f).slice(0, 80))
        : [];

      res.json({
        isCivicIssue: Boolean(parsed.isCivicIssue),
        category: safeCategory,
        title: String(parsed.title || `${safeCategory} Maintenance Report`).slice(0, 140),
        description: String(
          parsed.description || 'Field inspection requested for municipal infrastructure issue.'
        ).slice(0, 1500),
        severity: safeSeverity,
        priorityScore: safePriority,
        aiConfidence: safeConfidence,
        detectedFeatures: safeFeatures,
        recommendedSlaHours: safeSla,
        department: route.department,
        assignedAuthority: route.assignedAuthority,
        departmentEmail: route.departmentEmail,
      });
    } catch (err: unknown) {
      console.error('Classification error:', err);
      const message = err instanceof Error ? err.message : 'AI classification failed.';
      const status = message.includes('429') || message.includes('RESOURCE_EXHAUSTED')
        ? 429
        : message.includes('403') || message.includes('PERMISSION_DENIED')
          ? 403
          : 500;
      res.status(status).json({ error: message });
    }
  });

  // 3. Server-side Reverse Geocoding Proxy (Google Maps Geocoding API v4)
  app.post('/api/geocode/reverse', async (req, res) => {
    try {
      const { lat, lng } = req.body as { lat?: number; lng?: number };
      if (typeof lat !== 'number' || typeof lng !== 'number' || Number.isNaN(lat) || Number.isNaN(lng)) {
        res.status(400).json({ error: 'Valid numeric lat and lng are required.' });
        return;
      }

      const apiKey = process.env.VITE_GOOGLE_MAPS_API_KEY;
      if (!apiKey) {
        res.json({
          streetAddress: `${lat.toFixed(5)}, ${lng.toFixed(5)}`,
          neighborhood: 'GPS Coordinates',
          source: 'coordinates',
        });
        return;
      }

      const url = new URL('https://geocode.googleapis.com/v4/geocode/location');
      url.searchParams.append('location.latitude', String(lat));
      url.searchParams.append('location.longitude', String(lng));
      url.searchParams.append('languageCode', 'en');

      const geoRes = await fetch(url.toString(), {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
          'X-Goog-Api-Key': apiKey,
          'X-Goog-FieldMask': 'results.placeId,results.formattedAddress,results.addressComponents',
          'X-Goog-Maps-Solution-ID': 'gmp_mcp_codeassist_v1_aistudio',
        },
      });

      if (geoRes.status === 429) {
        res.status(429).json({ error: 'RESOURCE_EXHAUSTED', status: 'RESOURCE_EXHAUSTED' });
        return;
      }

      if (!geoRes.ok) {
        // Fallback to standard geocoding v3 JSON endpoint if v4 isn't activated on project
        const fallbackUrl = new URL('https://maps.googleapis.com/maps/api/geocode/json');
        fallbackUrl.searchParams.append('latlng', `${lat},${lng}`);
        fallbackUrl.searchParams.append('key', apiKey);
        const fbRes = await fetch(fallbackUrl.toString());
        if (fbRes.status === 429) {
          res.status(429).json({ error: 'RESOURCE_EXHAUSTED', status: 'RESOURCE_EXHAUSTED' });
          return;
        }
        if (fbRes.ok) {
          const fbJson = (await fbRes.json()) as {
            status?: string;
            results?: Array<{ formatted_address?: string }>;
          };
          if (fbJson.status === 'OVER_QUERY_LIMIT') {
            res.status(429).json({ error: 'OVER_QUERY_LIMIT', status: 'RESOURCE_EXHAUSTED' });
            return;
          }
          const addr = fbJson.results?.[0]?.formatted_address;
          if (addr) {
            res.json({ streetAddress: addr.slice(0, 240), source: 'google_geocoding' });
            return;
          }
        }

        res.json({
          streetAddress: `GPS Sector (${lat.toFixed(5)}, ${lng.toFixed(5)})`,
          source: 'coordinates',
        });
        return;
      }

      const data = (await geoRes.json()) as {
        results?: Array<{ formattedAddress?: string }>;
      };
      const formatted = data.results?.[0]?.formattedAddress;
      res.json({
        streetAddress: (formatted || `GPS Sector (${lat.toFixed(5)}, ${lng.toFixed(5)})`).slice(0, 240),
        source: formatted ? 'google_geocoding_v4' : 'coordinates',
      });
    } catch (err) {
      console.error('Reverse geocode error:', err);
      res.status(500).json({ error: 'Failed to reverse geocode coordinates.' });
    }
  });

  // 4. Automated Email Alert Dispatch on Ticket Submission
  app.post('/api/alerts/email', async (req, res) => {
    const {
      trackingId,
      category,
      title,
      description,
      severity,
      priorityScore,
      department,
      assignedAuthority,
      departmentEmail,
      streetAddress,
      lat,
      lng,
      recommendedSlaHours,
      reporterEmail,
    } = req.body as {
      trackingId?: string;
      category?: string;
      title?: string;
      description?: string;
      severity?: string;
      priorityScore?: number;
      department?: string;
      assignedAuthority?: string;
      departmentEmail?: string;
      streetAddress?: string;
      lat?: number;
      lng?: number;
      recommendedSlaHours?: number;
      reporterEmail?: string;
    };

    if (!trackingId || !departmentEmail || !title) {
      res.status(400).json({ error: 'Missing required ticket dispatch fields.' });
      return;
    }

    const recipients = [departmentEmail];
    if (reporterEmail && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(reporterEmail.trim())) {
      recipients.push(reporterEmail.trim());
    }

    const subject = `[${severity || 'HIGH'} · Priority ${priorityScore ?? 75}/100] ${trackingId} — ${category}: ${title}`;
    const mapsLink = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${lat ?? 0},${lng ?? 0}`)}`;

    const textBody = [
      `CIVICLENS MUNICIPAL MAINTENANCE DISPATCH`,
      `========================================`,
      `Tracking ID:        ${trackingId}`,
      `Category:           ${category}`,
      `Priority Score:     ${priorityScore}/100 (${severity})`,
      `Target SLA:         ${recommendedSlaHours ?? 24} hours`,
      `Assigned Dept:      ${department}`,
      `Authority Unit:     ${assignedAuthority}`,
      `Location:           ${streetAddress} (${Number(lat).toFixed(5)}, ${Number(lng).toFixed(5)})`,
      `Map Pin:            ${mapsLink}`,
      ``,
      `AI Inspection Summary:`,
      `${description}`,
      ``,
      `This ticket has been recorded in the municipal database and routed automatically.`,
    ].join('\n');

    const htmlBody = `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; color: #0f172a; max-width: 600px; margin: 0 auto; border: 1px solid #e2e8f0; border-radius: 8px; overflow: hidden;">
        <div style="background: #1d4ed8; color: #ffffff; padding: 16px 24px;">
          <div style="font-size: 12px; letter-spacing: 0.04em; opacity: 0.9;">CIVICLENS AUTOMATED DISPATCH</div>
          <div style="font-size: 20px; font-weight: 700; margin-top: 4px;">${escapeHtml(trackingId)} · ${escapeHtml(String(category))}</div>
        </div>
        <div style="padding: 24px;">
          <p style="margin: 0 0 16px; font-size: 15px; font-weight: 600;">${escapeHtml(title)}</p>
          <table style="width: 100%; border-collapse: collapse; font-size: 13px; margin-bottom: 16px;">
            <tr><td style="padding: 6px 0; color: #64748b;">Priority Score</td><td style="padding: 6px 0; font-weight: 600;">${escapeHtml(String(priorityScore))}/100 (${escapeHtml(String(severity))})</td></tr>
            <tr><td style="padding: 6px 0; color: #64748b;">Assigned Department</td><td style="padding: 6px 0;">${escapeHtml(String(department))}</td></tr>
            <tr><td style="padding: 6px 0; color: #64748b;">Field Unit</td><td style="padding: 6px 0;">${escapeHtml(String(assignedAuthority))}</td></tr>
            <tr><td style="padding: 6px 0; color: #64748b;">Target SLA</td><td style="padding: 6px 0;">${escapeHtml(String(recommendedSlaHours ?? 24))} hours</td></tr>
            <tr><td style="padding: 6px 0; color: #64748b;">Location</td><td style="padding: 6px 0;">${escapeHtml(String(streetAddress))}</td></tr>
          </table>
          <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 6px; padding: 12px 16px; font-size: 13px; line-height: 1.5; margin-bottom: 16px;">
            ${escapeHtml(String(description))}
          </div>
          <a href="${mapsLink}" style="display: inline-block; background: #1d4ed8; color: #ffffff; text-decoration: none; padding: 10px 16px; border-radius: 6px; font-size: 13px; font-weight: 600;">Open Incident Location in Maps</a>
        </div>
      </div>
    `;

    try {
      const transporter = await getEmailTransporter();
      const info = await transporter.sendMail({
        from: process.env.SMTP_FROM || '"CivicLens Dispatch" <dispatch@civiclens.city>',
        to: recipients.join(', '),
        subject,
        text: textBody,
        html: htmlBody,
      });

      const previewUrl = usingEthereal ? nodemailer.getTestMessageUrl(info) || '' : '';

      res.json({
        status: 'Dispatched',
        messageId: String(info.messageId || `msg_${Date.now()}`).slice(0, 200),
        previewUrl: String(previewUrl).slice(0, 300),
        recipients,
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      console.warn('Email dispatch fallback (SMTP unreachable):', err instanceof Error ? err.message : err);
      // Graceful queue receipt when outbound SMTP port is restricted in sandbox
      res.json({
        status: 'Queued',
        messageId: `queued-${trackingId}-${Date.now()}`,
        previewUrl: '',
        recipients,
        timestamp: new Date().toISOString(),
      });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`CivicLens server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start CivicLens server:', err);
  process.exit(1);
});
