import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Crosshair,
  Loader2,
  LocateFixed,
  Mail,
  Send,
  Sparkles,
  Upload,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import { CivicMap } from './CivicMap';
import {
  classifyCivicIssue,
  compressImageToDataUrl,
  createCivicTicket,
  dispatchEmailAlert,
  generateTrackingId,
  reverseGeocodeCoords,
  updateTicketEmailReceipt,
  uploadEvidenceImage,
} from '../lib/civicService';
import {
  getDepartmentForCategory,
  type ClassificationResult,
  type IssueCategory,
  type SubmissionConfirmation,
} from '../types/civic';

interface ReportIssueViewProps {
  user: User | null;
  initialCenter: { lat: number; lng: number };
  onSignIn: () => Promise<User | null>;
  onSubmittedRedirect: (confirmation: SubmissionConfirmation) => void;
  onCancel: () => void;
}

const SAMPLE_PHOTOS: Array<{ label: string; path: string; hint: string }> = [
  {
    label: 'Sample Pothole',
    path: '/src/assets/images/civic_pothole_street_1797520822273.jpg',
    hint: '412 Market St & 4th Ave',
  },
  {
    label: 'Sample Graffiti',
    path: '/src/assets/images/civic_graffiti_wall_1797520824003.jpg',
    hint: '790 Civic Underpass',
  },
  {
    label: 'Sample Streetlight',
    path: '/src/assets/images/civic_broken_streetlight_1797520824712.jpg',
    hint: '185 Oakridge Ave & Cedar St',
  },
];

export function ReportIssueView({
  user,
  initialCenter,
  onSignIn,
  onSubmittedRedirect,
  onCancel,
}: ReportIssueViewProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const watchIdRef = useRef<number | null>(null);

  const [previewDataUrl, setPreviewDataUrl] = useState<string>('');
  const [imageMimeType, setImageMimeType] = useState<string>('image/jpeg');
  const [presetAssetPath, setPresetAssetPath] = useState<string | null>(null);

  const [classifying, setClassifying] = useState(false);
  const [classifyError, setClassifyError] = useState<string | null>(null);
  const [classification, setClassification] = useState<ClassificationResult | null>(null);

  const [coords, setCoords] = useState<{ lat: number; lng: number }>(initialCenter);
  const [accuracyMeters, setAccuracyMeters] = useState<number>(18);
  const [streetAddress, setStreetAddress] = useState<string>('Detecting street address...');
  const [locating, setLocating] = useState<boolean>(false);
  const [liveTracking, setLiveTracking] = useState<boolean>(false);
  const [locationError, setLocationError] = useState<string | null>(null);

  const [reporterEmail, setReporterEmail] = useState<string>(user?.email || '');
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  useEffect(() => {
    if (user?.email && !reporterEmail) {
      setReporterEmail(user.email);
    }
  }, [user?.email, reporterEmail]);

  const updateLocationFromCoords = useCallback(
    async (lat: number, lng: number, acc = 15) => {
      setCoords({ lat, lng });
      setAccuracyMeters(Math.round(acc));
      try {
        const res = await reverseGeocodeCoords(lat, lng);
        setStreetAddress(res.streetAddress);
      } catch {
        setStreetAddress(`GPS Sector (${lat.toFixed(5)}, ${lng.toFixed(5)})`);
      }
    },
    []
  );

  const detectCurrentLocation = useCallback(() => {
    if (!navigator.geolocation) {
      setLocationError('Browser geolocation is unavailable. Click the map to set the issue pin.');
      void updateLocationFromCoords(initialCenter.lat, initialCenter.lng, 50);
      return;
    }

    setLocating(true);
    setLocationError(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false);
        void updateLocationFromCoords(
          pos.coords.latitude,
          pos.coords.longitude,
          pos.coords.accuracy || 15
        );
      },
      (err) => {
        setLocating(false);
        setLocationError(
          err.code === 1
            ? 'Location permission denied. Using municipal center — click anywhere on the map to adjust.'
            : 'Unable to lock GPS signal. Click the map to pinpoint the issue location.'
        );
        void updateLocationFromCoords(coords.lat, coords.lng, 40);
      },
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 10000 }
    );
  }, [coords.lat, coords.lng, initialCenter.lat, initialCenter.lng, updateLocationFromCoords]);

  useEffect(() => {
    detectCurrentLocation();
    return () => {
      if (watchIdRef.current !== null && navigator.geolocation) {
        navigator.geolocation.clearWatch(watchIdRef.current);
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const toggleLiveTracking = () => {
    if (!navigator.geolocation) return;
    if (liveTracking && watchIdRef.current !== null) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
      setLiveTracking(false);
      return;
    }

    setLiveTracking(true);
    watchIdRef.current = navigator.geolocation.watchPosition(
      (pos) => {
        void updateLocationFromCoords(
          pos.coords.latitude,
          pos.coords.longitude,
          pos.coords.accuracy || 12
        );
      },
      () => {
        setLiveTracking(false);
      },
      { enableHighAccuracy: true, maximumAge: 5000 }
    );
  };

  const runAiClassification = async (dataUrl: string, mime: string, hint?: string) => {
    setClassifying(true);
    setClassifyError(null);
    try {
      const result = await classifyCivicIssue(dataUrl, mime, hint || streetAddress);
      setClassification(result);
    } catch (err) {
      setClassifyError(
        err instanceof Error ? err.message : 'Unable to classify image with Gemini Vision.'
      );
      setClassification(null);
    } finally {
      setClassifying(false);
    }
  };

  const handleFileSelected = async (file: File) => {
    setPresetAssetPath(null);
    setSubmitError(null);
    try {
      const { dataUrl, mimeType } = await compressImageToDataUrl(file);
      setPreviewDataUrl(dataUrl);
      setImageMimeType(mimeType);
      await runAiClassification(dataUrl, mimeType);
    } catch (err) {
      setClassifyError(err instanceof Error ? err.message : 'Failed to process selected image.');
    }
  };

  const handleUseSamplePhoto = async (sample: (typeof SAMPLE_PHOTOS)[number]) => {
    setSubmitError(null);
    setClassifyError(null);
    setClassifying(true);
    try {
      const resp = await fetch(sample.path);
      const blob = await resp.blob();
      const file = new File([blob], 'sample.jpg', { type: blob.type || 'image/jpeg' });
      const { dataUrl, mimeType } = await compressImageToDataUrl(file);
      setPreviewDataUrl(dataUrl);
      setImageMimeType(mimeType);
      setPresetAssetPath(sample.path);
      await runAiClassification(dataUrl, mimeType, sample.hint);
    } catch (err) {
      setClassifying(false);
      setClassifyError(err instanceof Error ? err.message : 'Failed to load sample image.');
    }
  };

  const handleCategoryOverride = (nextCategory: IssueCategory) => {
    if (!classification) return;
    const route = getDepartmentForCategory(nextCategory);
    setClassification({
      ...classification,
      category: nextCategory,
      department: route.department,
      assignedAuthority: route.assignedAuthority,
      departmentEmail: route.departmentEmail,
      recommendedSlaHours: route.defaultSlaHours,
    });
  };

  const handleSubmitReport = async () => {
    if (!previewDataUrl || !classification) {
      setSubmitError('Please upload an issue photo and wait for AI classification before submitting.');
      return;
    }

    setSubmitting(true);
    setSubmitError(null);

    try {
      let activeUser = user;
      if (!activeUser) {
        activeUser = await onSignIn();
        if (!activeUser) {
          setSubmitting(false);
          setSubmitError('Google Sign-In is required to submit and track maintenance tickets.');
          return;
        }
      }

      const trackingId = generateTrackingId();

      // Upload image to Express server unless using a static sample asset path
      const imageUrl =
        presetAssetPath || (await uploadEvidenceImage(previewDataUrl, imageMimeType));

      // Save ticket immediately to Firestore
      await createCivicTicket({
        trackingId,
        user: activeUser,
        classification,
        lat: coords.lat,
        lng: coords.lng,
        streetAddress,
        locationAccuracyMeters: accuracyMeters,
        imageUrl,
        reporterNotificationEmail: reporterEmail.trim() || undefined,
      });

      // Trigger real email alert dispatch immediately
      const alertReceipt = await dispatchEmailAlert({
        trackingId,
        category: classification.category,
        title: classification.title,
        description: classification.description,
        severity: classification.severity,
        priorityScore: classification.priorityScore,
        department: classification.department,
        assignedAuthority: classification.assignedAuthority,
        departmentEmail: classification.departmentEmail,
        streetAddress,
        lat: coords.lat,
        lng: coords.lng,
        recommendedSlaHours: classification.recommendedSlaHours,
        reporterEmail: reporterEmail.trim() || undefined,
      });

      await updateTicketEmailReceipt({
        ticketId: trackingId,
        actorUid: activeUser.uid,
        emailAlertStatus: alertReceipt.status,
        emailAlertMessageId: alertReceipt.messageId,
        emailAlertPreviewUrl: alertReceipt.previewUrl,
        departmentEmail: classification.departmentEmail,
      });

      onSubmittedRedirect({
        trackingId,
        ticketId: trackingId,
        category: classification.category,
        title: classification.title,
        department: classification.department,
        assignedAuthority: classification.assignedAuthority,
        priorityScore: classification.priorityScore,
        severity: classification.severity,
        emailAlertStatus: alertReceipt.status,
        emailAlertPreviewUrl: alertReceipt.previewUrl,
        departmentEmail: classification.departmentEmail,
      });
    } catch (err) {
      setSubmitError(
        err instanceof Error ? err.message : 'Unable to submit civic report. Please try again.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
            Report & Classify Civic Issue
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Upload street evidence for instant computer-vision classification, live GPS pinning, automatic priority scoring, and department dispatch.
          </p>
        </div>

        <button
          type="button"
          onClick={onCancel}
          className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors self-start whitespace-nowrap"
        >
          Back to Dashboard
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Column: Image Capture + AI Classification */}
        <div className="lg:col-span-7 space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  1. Real-Time Evidence Capture
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Upload a photo or capture directly from your camera for immediate AI inspection.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {SAMPLE_PHOTOS.map((sample) => (
                  <button
                    key={sample.label}
                    type="button"
                    onClick={() => void handleUseSamplePhoto(sample)}
                    disabled={classifying}
                    className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors whitespace-nowrap disabled:opacity-50"
                  >
                    {sample.label}
                  </button>
                ))}
              </div>
            </div>

            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void handleFileSelected(file);
              }}
            />

            {!previewDataUrl ? (
              <div
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  const file = e.dataTransfer.files?.[0];
                  if (file) void handleFileSelected(file);
                }}
                onClick={() => fileInputRef.current?.click()}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') fileInputRef.current?.click();
                }}
                className="border-2 border-dashed border-slate-300 hover:border-blue-700 rounded-xl p-8 text-center cursor-pointer transition-colors bg-slate-50/70"
              >
                <div className="mx-auto w-12 h-12 rounded-full bg-blue-50 text-blue-700 flex items-center justify-center mb-3">
                  <Upload className="w-5 h-5" />
                </div>
                <div className="text-sm font-semibold text-slate-900">
                  Drop an incident photo here, or click to upload / capture
                </div>
                <p className="text-xs text-slate-500 mt-1">
                  Supports potholes, graffiti, broken streetlights, sidewalk damage, and illegal dumping (JPEG, PNG, WebP)
                </p>
                <div className="mt-4 inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-lg whitespace-nowrap">
                  <Camera className="w-3.5 h-3.5" />
                  Select or Capture Photo
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="relative rounded-xl overflow-hidden border border-slate-200 bg-slate-900">
                  <img
                    src={previewDataUrl}
                    alt="Uploaded civic incident evidence"
                    className="w-full max-h-[340px] object-cover"
                  />
                  {classifying && (
                    <div className="absolute inset-0 bg-slate-950/65 backdrop-blur-xs flex flex-col items-center justify-center text-white p-4">
                      <Loader2 className="w-7 h-7 animate-spin mb-2" />
                      <div className="text-sm font-semibold">Running Computer Vision Inspection...</div>
                      <div className="text-xs text-slate-300 mt-1">
                        Identifying issue category, hazard severity, and city department routing
                      </div>
                    </div>
                  )}
                </div>

                <div className="flex items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={classifying}
                    className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap"
                  >
                    Replace Photo
                  </button>
                  <button
                    type="button"
                    onClick={() => void runAiClassification(previewDataUrl, imageMimeType)}
                    disabled={classifying}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg transition-colors whitespace-nowrap"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    Re-run AI Classification
                  </button>
                </div>
              </div>
            )}

            {classifyError && (
              <div className="bg-red-50 border border-red-200 rounded-lg p-3.5 flex items-start gap-2.5 text-xs text-red-800">
                <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                <span>{classifyError}</span>
              </div>
            )}
          </div>

          {/* AI Classification & Auto-Generated Ticket Card */}
          {classification && (
            <div className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
                <div>
                  <div className="flex items-center gap-2 text-xs font-medium text-blue-700">
                    <Sparkles className="w-3.5 h-3.5" />
                    AI Classification & Auto-Ticket Ready
                  </div>
                  <h2 className="text-lg font-semibold text-slate-900 mt-1">
                    {classification.category} · Priority {classification.priorityScore}/100
                  </h2>
                </div>
                <div className="font-mono-tabular text-xs text-slate-600">
                  Confidence {classification.aiConfidence}% · {classification.severity} Severity
                </div>
              </div>

              {!classification.isCivicIssue && (
                <div className="bg-amber-50 border border-amber-200 rounded-lg p-3 text-xs text-amber-900 flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                  <span>
                    The vision model noted this image may not show an outdoor civic infrastructure defect. Verify the category below before dispatching to city crews.
                  </span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="ticket-category" className="block text-xs font-medium text-slate-600 mb-1.5">
                    Issue Category
                  </label>
                  <select
                    id="ticket-category"
                    value={classification.category}
                    onChange={(e) => handleCategoryOverride(e.target.value as IssueCategory)}
                    className="w-full text-sm text-slate-900 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-700"
                  >
                    <option value="Pothole">Pothole</option>
                    <option value="Graffiti">Graffiti</option>
                    <option value="Broken Streetlight">Broken Streetlight</option>
                    <option value="Sidewalk Damage">Sidewalk Damage</option>
                    <option value="Illegal Dumping">Illegal Dumping</option>
                    <option value="Traffic Signal Issue">Traffic Signal Issue</option>
                    <option value="Other">Other</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="ticket-title" className="block text-xs font-medium text-slate-600 mb-1.5">
                    Ticket Headline
                  </label>
                  <input
                    id="ticket-title"
                    type="text"
                    maxLength={140}
                    value={classification.title}
                    onChange={(e) =>
                      setClassification({ ...classification, title: e.target.value })
                    }
                    className="w-full text-sm text-slate-900 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-700"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="ticket-desc" className="block text-xs font-medium text-slate-600 mb-1.5">
                  AI Inspection & Dispatch Notes
                </label>
                <textarea
                  id="ticket-desc"
                  rows={3}
                  maxLength={1500}
                  value={classification.description}
                  onChange={(e) =>
                    setClassification({ ...classification, description: e.target.value })
                  }
                  className="w-full text-sm text-slate-900 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-700"
                />
              </div>

              {classification.detectedFeatures.length > 0 && (
                <div className="text-xs text-slate-600">
                  <span className="font-medium text-slate-800">Observed cues: </span>
                  {classification.detectedFeatures.join(' · ')}
                </div>
              )}

              <div className="border-t border-slate-100 pt-4 grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
                <div>
                  <div className="text-slate-500">Assigned Department</div>
                  <div className="font-semibold text-slate-900 mt-0.5">{classification.department}</div>
                </div>
                <div>
                  <div className="text-slate-500">Local Authority Unit</div>
                  <div className="font-semibold text-slate-900 mt-0.5">
                    {classification.assignedAuthority}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">Target SLA & Alert Email</div>
                  <div className="font-semibold text-slate-900 mt-0.5 font-mono-tabular">
                    {classification.recommendedSlaHours}h · {classification.departmentEmail}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Right Column: Real-Time Location Detection + Submission */}
        <div className="lg:col-span-5 space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  2. Real-Time Location Detection
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Auto-locked via GPS and reverse-geocoded. Click the map to refine the exact spot.
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={detectCurrentLocation}
                  disabled={locating}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap"
                >
                  {locating ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Crosshair className="w-3.5 h-3.5" />
                  )}
                  Detect GPS
                </button>
                <button
                  type="button"
                  onClick={toggleLiveTracking}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                    liveTracking
                      ? 'bg-blue-700 text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  <LocateFixed className="w-3.5 h-3.5" />
                  {liveTracking ? 'Live GPS On' : 'Live Track'}
                </button>
              </div>
            </div>

            {locationError && (
              <div className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                {locationError}
              </div>
            )}

            <CivicMap
              tickets={[]}
              center={coords}
              selectedTicketId={null}
              onSelectTicket={() => {}}
              interactivePickMode
              pickedLocation={coords}
              onPickLocation={(picked) => {
                void updateLocationFromCoords(picked.lat, picked.lng, 8);
              }}
              heightClass="h-[260px]"
            />

            <div className="space-y-3 pt-1">
              <div>
                <label htmlFor="street-address" className="block text-xs font-medium text-slate-600 mb-1">
                  Detected Street Address / Intersection
                </label>
                <input
                  id="street-address"
                  type="text"
                  maxLength={240}
                  value={streetAddress}
                  onChange={(e) => setStreetAddress(e.target.value)}
                  className="w-full text-sm text-slate-900 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-700"
                />
              </div>

              <div className="flex items-center justify-between text-xs text-slate-500 font-mono-tabular">
                <span>
                  Lat {coords.lat.toFixed(5)} · Lng {coords.lng.toFixed(5)}
                </span>
                <span>±{accuracyMeters}m accuracy</span>
              </div>
            </div>
          </div>

          {/* Dispatch & Confirmation Card */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-4">
            <h2 className="text-base font-semibold text-slate-900">
              3. Dispatch & Email Alert
            </h2>

            <div>
              <label htmlFor="reporter-email" className="block text-xs font-medium text-slate-600 mb-1">
                Citizen Confirmation Email (optional)
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                <input
                  id="reporter-email"
                  type="email"
                  maxLength={160}
                  placeholder="you@example.com (receives tracking ID copy)"
                  value={reporterEmail}
                  onChange={(e) => setReporterEmail(e.target.value)}
                  className="w-full text-sm text-slate-900 bg-slate-50 border border-slate-200 rounded-lg pl-9 pr-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-700"
                />
              </div>
              <p className="text-xs text-slate-500 mt-1.5">
                On submission, the ticket is saved immediately, routed to the assigned department, and triggers an automated email alert.
              </p>
            </div>

            {!user && (
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 text-xs text-slate-700 flex items-center justify-between gap-3">
                <span>Sign in with Google to persist tickets & track status updates.</span>
                <button
                  type="button"
                  onClick={() => void onSignIn()}
                  className="px-3 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-md transition-colors whitespace-nowrap shrink-0"
                >
                  Sign In
                </button>
              </div>
            )}

            {submitError && (
              <div className="bg-red-50 border border-red-200 rounded-lg p-3 text-xs text-red-800 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                <span>{submitError}</span>
              </div>
            )}

            <button
              type="button"
              onClick={() => void handleSubmitReport()}
              disabled={submitting || classifying || !classification || !previewDataUrl}
              className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-xl transition-colors disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap"
            >
              {submitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Saving Ticket & Triggering Email Alert...
                </>
              ) : (
                <>
                  <Send className="w-4 h-4" />
                  Submit Report & Dispatch Ticket
                </>
              )}
            </button>

            {classification && !submitting && (
              <div className="flex items-center justify-center gap-1.5 text-xs text-emerald-700">
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Ready to route to {classification.department}</span>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
