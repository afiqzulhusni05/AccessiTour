// The team's API (FastAPI + PostgreSQL): its raw calls and shapes. api.ts adapts them for the screens.
import { AREAS } from "./regions";
import { ApiError } from "./api";
import type { EmergencyCard, GenderPreference, GuideProfileIn, Mobility, TripPreferences } from "./types";

const TEAM = (import.meta.env.VITE_TEAM_API_URL ?? "https://accessitour-api.onrender.com/api/v1").replace(/\/$/, "");

async function call<T>(method: string, path: string, token: string | null, body?: unknown): Promise<T> {
  const headers: Record<string, string> = {};
  const form = body instanceof FormData; // file uploads: the browser sets the multipart Content-Type itself
  if (body && !form) headers["Content-Type"] = "application/json";
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${TEAM}${path}`, { method, headers, body: form ? body : body ? JSON.stringify(body) : undefined });
  if (res.status === 204) return undefined as T; // deleted: no body
  if (!res.ok) {
    const body = await res.json().catch(() => null);
    // 405: the server doesn't have this action yet (an older deployment); the screens show their own message
    throw new ApiError(res.status, res.status !== 405 && typeof body?.detail === "string" ? body.detail : "");
  }
  return res.json();
}

// ---------- accounts

/** Always answers the same, whether or not the email has an account. */
export const forgotPassword = (email: string) => call<{ ok: boolean }>("POST", "/auth/forgot-password", null, { email });
export const resetPassword = (token: string, newPassword: string) =>
  call<{ ok: boolean }>("POST", "/auth/reset-password", null, { token, new_password: newPassword });

export interface TeamUser {
  id: number; email: string; full_name: string; role: "TOURIST" | "GUIDE"; created_at: string;
  photo_url?: string | null; // e.g. "/users/3/photo?v=…", relative to the API root; null = no photo
}
export const me = (token: string) => call<TeamUser>("GET", "/users/me", token);
/** Changes your own name (PATCH /users/me; not on the team API until feature/edit-name-backend is merged). */
export const updateMe = (token: string, fullName: string) => call<TeamUser>("PATCH", "/users/me", token, { full_name: fullName });

// ---------- profile photos
export function uploadPhoto(token: string, photo: Blob) {
  const form = new FormData();
  form.append("file", photo, "photo.jpg");
  return call<TeamUser>("PUT", "/users/me/photo", token, form);
}
export const deletePhoto = (token: string) => call<TeamUser>("DELETE", "/users/me/photo", token);
/** A photo needs the sign-in token, so it's fetched here rather than by an <img src>. */
export async function photoBlob(token: string, path: string): Promise<Blob> {
  const res = await fetch(`${TEAM}${path}`, { headers: { Authorization: `Bearer ${token}` } });
  if (!res.ok) throw new ApiError(res.status);
  return res.blob();
}

export const register = (email: string, password: string, fullName: string, role: "tourist" | "guide") =>
  call<unknown>("POST", "/auth/register", null, { email, password, full_name: fullName, role: role.toUpperCase() });

export const login = (email: string, password: string) =>
  call<{ access_token: string }>("POST", "/auth/login", null, { email, password }).then((r) => r.access_token);

// ---------- tourist profile

const MOBILITY_OUT: Record<Mobility, string> = { normal: "NORMAL", slow: "SLOW_WALK", wheelchair: "WHEELCHAIR" };
const MOBILITY_IN: Record<string, Mobility> = { NORMAL: "normal", SLOW_WALK: "slow", WHEELCHAIR: "wheelchair" };
const GENDER_OUT: Record<GenderPreference, string> = { any: "NO_PREFERENCE", female: "FEMALE", male: "MALE" };
const GENDER_IN: Record<string, GenderPreference> = { NO_PREFERENCE: "any", FEMALE: "female", MALE: "male" };

interface TeamTourist {
  preferred_language: string;
  languages: string[];
  mobility_level: string;
  dietary: string[];
  [other: string]: unknown; // nationality, emergency info, ... kept as they are when we save
}

/** The parts of the saved preferences that live in the team API. null when the tourist has no profile there yet. */
export async function getTouristPrefs(token: string): Promise<Pick<TripPreferences, "languages" | "mobility" | "dietary" | "gender_preference"> | null> {
  try {
    const p = await call<TeamTourist>("GET", "/tourists/me", token);
    return {
      languages: p.languages?.length ? p.languages : [p.preferred_language],
      mobility: MOBILITY_IN[p.mobility_level] ?? "normal",
      dietary: (p.dietary ?? []).map((d) => d.toLowerCase()),
      gender_preference: GENDER_IN[String(p.gender_preference)] ?? "any",
    };
  } catch (e) {
    if (e instanceof ApiError && e.status === 404) return null;
    throw e;
  }
}

export async function saveTouristPrefs(token: string, prefs: TripPreferences): Promise<void> {
  // The profile holds more than this app edits (nationality, emergency card, ...): read it first and keep the rest.
  let current: Record<string, unknown> = {};
  try {
    current = await call<TeamTourist>("GET", "/tourists/me", token);
  } catch (e) {
    if (!(e instanceof ApiError && e.status === 404)) throw e;
  }
  const { id: _id, user_id: _user, ...keep } = current;
  await call("PUT", "/tourists/me", token, {
    ...keep,
    preferred_language: prefs.languages[0],
    languages: prefs.languages,
    mobility_level: MOBILITY_OUT[prefs.mobility],
    dietary: prefs.dietary.map((d) => d.toUpperCase()),
    ...(prefs.gender_preference ? { gender_preference: GENDER_OUT[prefs.gender_preference] } : {}),
  });
}

// ---------- emergency card (part of the tourist profile; the team API never shows it to guides)

interface TeamEmergencyInfo { blood_type: string | null; emergency_contact_name: string | null; emergency_contact_phone: string | null; medical_notes: string | null }
const EMPTY_CARD: EmergencyCard = { blood_type: "", contact_name: "", contact_phone: "", medical_notes: "" };

/** The tourist's emergency card; empty when they haven't filled it in (or have no profile yet). */
export async function getEmergencyCard(token: string): Promise<EmergencyCard> {
  try {
    const e = (await call<TeamTourist & { emergency?: TeamEmergencyInfo }>("GET", "/tourists/me", token)).emergency;
    return {
      blood_type: e?.blood_type ?? "", contact_name: e?.emergency_contact_name ?? "",
      contact_phone: e?.emergency_contact_phone ?? "", medical_notes: e?.medical_notes ?? "",
    };
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) return EMPTY_CARD;
    throw err;
  }
}

/** Saves the card, keeping the rest of the profile. The profile needs a language, so a new one starts with English. */
export async function saveEmergencyCard(token: string, card: EmergencyCard): Promise<EmergencyCard> {
  let current: Record<string, unknown> = { preferred_language: "en", languages: ["en"] };
  try {
    current = await call<TeamTourist>("GET", "/tourists/me", token);
  } catch (e) {
    if (!(e instanceof ApiError && e.status === 404)) throw e;
  }
  const { id: _id, user_id: _user, ...keep } = current;
  const blank = (x: string) => x.trim() || null;
  await call("PUT", "/tourists/me", token, {
    ...keep,
    emergency: {
      blood_type: blank(card.blood_type), emergency_contact_name: blank(card.contact_name),
      emergency_contact_phone: blank(card.contact_phone), medical_notes: blank(card.medical_notes),
    },
  });
  return card;
}

// ---------- guide profile

const ACCESS_OUT: Record<string, string> = { elderly_support: "SENIOR_SUPPORT" };
const ACCESS_IN: Record<string, string> = { SENIOR_SUPPORT: "elderly_support" };

interface TeamGuide {
  gender: "MALE" | "FEMALE";
  description: string | null;
  languages: string[];
  regions: string[];
  attributes: string[];
  accessibility_experience: string[];
  transport_options: string[];
  max_group_size: number;
  verified: boolean;
  services: { service_type: string; daily_rate: number | null; hourly_rate: number | null; min_hours: number | null; max_hours: number | null }[];
}

export interface TeamGuideProfile extends GuideProfileIn {
  verified: boolean;
}

/** The signed-in guide's profile, or null when they haven't created one yet. */
export async function getGuideProfile(token: string): Promise<TeamGuideProfile | null> {
  try {
    const g = await call<TeamGuide>("GET", "/guides/me", token);
    return {
      gender: g.gender, bio: g.description ?? "", languages: g.languages,
      regions: g.regions.map((r) => r.toLowerCase()),
      interests: g.attributes.map((a) => a.toLowerCase()),
      access_tags: g.accessibility_experience.map((a) => ACCESS_IN[a] ?? a.toLowerCase()),
      daily_rate: g.services.find((s) => s.service_type === "FULL_DAY")?.daily_rate ?? 0,
      verified: g.verified,
    };
  } catch (e) {
    if (e instanceof ApiError && e.status === 404) return null;
    throw e;
  }
}

export async function saveGuideProfile(token: string, p: GuideProfileIn): Promise<void> {
  let current: Partial<TeamGuide> = {};
  try {
    current = await call<TeamGuide>("GET", "/guides/me", token);
  } catch (e) {
    if (!(e instanceof ApiError && e.status === 404)) throw e;
  }
  await call("PUT", "/guides/me", token, {
    gender: p.gender, description: p.bio || null, languages: p.languages,
    regions: p.regions.map((r) => r.toUpperCase()),
    attributes: p.interests.map((a) => a.toUpperCase()),
    accessibility_experience: p.access_tags.map((a) => ACCESS_OUT[a] ?? a.toUpperCase()),
    // not edited in this app: keep what the team API already has
    transport_options: current.transport_options ?? [],
    max_group_size: current.max_group_size ?? 4,
  });
  // The day rate is a "FULL_DAY" service. Hourly ("MICRO") services aren't edited here, so they are kept.
  const others = (current.services ?? []).filter((s) => s.service_type !== "FULL_DAY");
  const services = p.daily_rate > 0 ? [...others, { service_type: "FULL_DAY", daily_rate: p.daily_rate }] : others;
  await call("PUT", "/guides/me/services", token, { services });
}


// ---------- trips, matching and bookings
// A trip has one segment per city (or per day of short sessions). Matching reads the tourist profile above
// for languages and mobility, and the segment for dates, interests ("attributes") and budget.

export const TEAM_REGIONS = AREAS.map((a) => a.id); // the regions the team API accepts (Korea's 17 areas)
export const MAX_SEGMENT_DAYS = 14; // the team API's limit for one segment
export const MAX_SEGMENTS = 10; // ...and for segments in one trip

export interface TeamSegmentIn {
  region: string; // SEOUL | BUSAN | JEJU
  service_type: "FULL_DAY" | "MICRO";
  start_date: string;
  end_date: string;
  group_size: number;
  attributes: string[];
  budget: number | null; // the guide's whole fee for the segment, in won
  start_time?: string | null; // MICRO only: HH:MM
  end_time?: string | null;
}
export interface TeamSegment extends TeamSegmentIn {
  id: number;
  position: number;
  start_time: string | null;
  end_time: string | null;
}
export interface TeamTrip { id: number; title: string | null; start_date: string; end_date: string; created_at: string; segments: TeamSegment[] }

export interface TeamGuideSummary {
  id: number;
  full_name: string;
  photo_url?: string | null; // the guide's profile photo (see photoBlob); null = none
  gender: string;
  languages: string[];
  regions: string[];
  attributes: string[];
  accessibility_experience: string[];
  verified: boolean;
  rating_average: number;
  rating_count: number;
}
/** One scoring factor, with the team matcher's own explanation (English). */
export interface TeamFactor { factor: string; weight: number; score: number; points: number; reason: string }
export interface TeamMatch { guide: TeamGuideSummary; total_score: number; estimated_price: number; breakdown: TeamFactor[] }
export interface TeamSegmentMatches {
  segment: TeamSegment;
  total: number;
  items: TeamMatch[];
  excluded: { guide_id: number; full_name: string; reason: string }[];
}

export type TeamBookingStatus =
  | "REQUESTED" | "ACCEPTED" | "DECLINED" | "ITINERARY_DRAFT" | "IN_REVIEW" | "CONFIRMED" | "COMPLETED" | "CANCELLED";
export interface TeamBooking {
  id: number;
  status: TeamBookingStatus;
  trip_id: number;
  segment_id: number;
  region: string;
  service_type: string;
  start_date: string;
  end_date: string;
  start_time: string | null; // short sessions only
  end_time: string | null;
  group_size: number;
  total_price: number;
  paid_at?: string | null; // set by the demo payment
  guide: TeamGuideSummary;
  tourist: { id: number; full_name: string; preferred_language: string; mobility_level: string; photo_url?: string | null };
  created_at: string;
}

export const createTrip = (token: string, segments: TeamSegmentIn[], title: string | null = null) =>
  call<TeamTrip>("POST", "/trips", token, { segments, title });
/** Deletes a trip with its segments and finished bookings. Refused (409) while a booking is still active. */
export const deleteTrip = (token: string, id: number) => call<void>("DELETE", `/trips/${id}`, token);
export const listTrips = (token: string) => call<TeamTrip[]>("GET", "/trips", token);
export const getTrip = (token: string, id: number) => call<TeamTrip>("GET", `/trips/${id}`, token);
export const tripMatches = (token: string, id: number) =>
  call<{ trip_id: number; segments: TeamSegmentMatches[] }>("GET", `/trips/${id}/matches`, token);

export const createBooking = (token: string, segmentId: number, guideId: number) =>
  call<TeamBooking>("POST", "/bookings", token, { segment_id: segmentId, guide_id: guideId });
export interface TeamCoverageOption { guide: TeamGuideSummary; total_score: number; price: number }
export interface TeamCoverageBlock { start_date: string; end_date: string; days: number; options: TeamCoverageOption[] }
export interface TeamCoveragePlan { segment_id: number; single_guide: boolean; blocks: TeamCoverageBlock[]; uncovered_days: string[]; total_price: number }

export const coveragePlan = (token: string, segmentId: number) =>
  call<TeamCoveragePlan>("GET", `/trips/segments/${segmentId}/coverage-plan`, token);
/** One guide for some days of a stay. */
export interface TeamLegOption {
  guide: TeamGuideSummary; start_date: string; end_date: string; days: number; total_score: number; price: number;
}
/** The suggested guide for those days, and others free on the same days. */
export interface TeamConnectingLeg extends TeamLegOption { alternatives: TeamLegOption[] }
export interface TeamConnectingPlan {
  changes: number; legs: TeamConnectingLeg[];
  uncovered_days: string[]; average_score: number; total_price: number;
}
/** Ways to share a long stay between guides when nobody is free on every day. */
export const connectingOptions = (token: string, segmentId: number) =>
  call<{ segment_id: number; options: TeamConnectingPlan[] }>("GET", `/trips/segments/${segmentId}/connecting-options`, token);
export const createPartBooking = (token: string, segmentId: number, guideId: number, startDate: string, endDate: string) =>
  call<TeamBooking>("POST", "/bookings", token, { segment_id: segmentId, guide_id: guideId, start_date: startDate, end_date: endDate });
export async function myBookings(token: string): Promise<TeamBooking[]> {
  try {
    return await call<TeamBooking[]>("GET", "/bookings/me", token);
  } catch (e) {
    if (e instanceof ApiError && e.status === 400) return []; // no profile yet, so nothing booked
    throw e;
  }
}
/** Deletes a cancelled or declined booking, for both the tourist and the guide. */
export const deleteBooking = (token: string, id: number) => call<void>("DELETE", `/bookings/${id}`, token);
/** DEMO payment: records the booking as paid. No payment provider is involved and nothing is charged. */
export const payBooking = (token: string, id: number) => call<TeamBooking>("POST", `/bookings/${id}/pay`, token);
export const bookingAction = (token: string, id: number, action: "accept" | "decline" | "cancel" | "complete") =>
  call<TeamBooking>("POST", `/bookings/${id}/${action}`, token);

export const MOBILITY_FROM_TEAM = MOBILITY_IN;
export const toTeamMobility = (m: Mobility) => MOBILITY_OUT[m];

// ---------- one guide's full public profile (any signed-in user may look)

export interface TeamGuideDetail {
  id: number;
  full_name: string;
  gender: "MALE" | "FEMALE";
  description: string | null;
  languages: string[];
  regions: string[];
  attributes: string[];
  accessibility_experience: string[];
  transport_options: string[];
  max_group_size: number;
  verified: boolean;
  rating_average: number;
  rating_count: number;
  services: { service_type: string; daily_rate: number | null; hourly_rate: number | null; min_hours: number | null; max_hours: number | null }[];
}
export const guideDetail = (token: string, guideId: number) => call<TeamGuideDetail>("GET", `/guides/${guideId}`, token);
/** The app's id for a team accessibility-experience value, for the `tag.*` labels. */
export const accessTag = (a: string) => ACCESS_IN[a] ?? a.toLowerCase();

// ---------- guide availability: the times a guide can be booked. Matching only offers guides who are free.

export interface TeamSlot { date: string; start_time: string; end_time: string } // times as HH:MM[:SS]
/** Another guide's free times between two dates (any signed-in user may look). */
export const guideAvailability = (token: string, guideId: number, from: string, to: string) =>
  call<TeamSlot[]>("GET", `/guides/${guideId}/availability?from=${from}&to=${to}`, token);
export const getAvailability = (token: string) => call<TeamSlot[]>("GET", "/guides/me/availability", token);
/** Replaces every upcoming slot with `slots` (the team API keeps past ones). */
export const saveAvailability = (token: string, slots: TeamSlot[]) =>
  call<TeamSlot[]>("PUT", "/guides/me/availability", token, { slots });


// ---------- itineraries: one per accepted booking, shared by its tourist and guide

export type TeamProgress = "UPCOMING" | "ON_THE_WAY" | "VISITED" | "SKIPPED";
export type TeamTransport = "TRANSIT" | "WALK" | "CAR" | "BICYCLE";
export interface TeamItemIn {
  date: string;
  start_time: string;
  end_time: string;
  place_name: string;
  activity: string | null;
  latitude: number | null;
  longitude: number | null;
  transport: TeamTransport | null;
  meal: "LUNCH" | "DINNER" | null;
}
export interface TeamItem extends TeamItemIn {
  id: number;
  edited_by: "AI" | "TOURIST" | "GUIDE";
  progress: TeamProgress;
  needs_accessibility_check: boolean;
}
export interface TeamComment { id: number; item_id: number | null; author: "TOURIST" | "GUIDE"; author_name: string; body: string; created_at: string }
export interface TeamItinerary {
  id: number;
  booking_id: number;
  booking_status: TeamBookingStatus;
  paid_at?: string | null; // missing on servers older than feature/pay-to-confirm-backend
  trip_id: number;
  region: string;
  start_date: string;
  end_date: string;
  group_size: number;
  tourist: TeamBooking["tourist"];
  guide: TeamGuideSummary;
  you_are: "TOURIST" | "GUIDE";
  accessibility_review: boolean;
  approved_by_tourist: boolean;
  approved_by_guide: boolean;
  items: TeamItem[];
  comments: TeamComment[];
  created_at?: string; // the AI draft is written in the background just after this
}
export interface TeamItinerarySummary {
  id: number; booking_id: number; trip_id: number; region: string; start_date: string; end_date: string;
  tourist_name: string; guide_name: string; stops: number; approved_by_tourist: boolean; approved_by_guide: boolean;
}

const IT = "/itineraries";
export const listItineraries = (token: string) => call<TeamItinerarySummary[]>("GET", IT, token);
/** The itinerary for an accepted booking, created (empty) the first time either side opens it. */
export const openItinerary = (token: string, bookingId: number) => call<TeamItinerary>("POST", IT, token, { booking_id: bookingId });
export const getItinerary = (token: string, id: number) => call<TeamItinerary>("GET", `${IT}/${id}`, token);
export const addItem = (token: string, id: number, item: TeamItemIn) => call<TeamItinerary>("POST", `${IT}/${id}/items`, token, item);
export const updateItem = (token: string, id: number, itemId: number, changes: Partial<TeamItemIn>) =>
  call<TeamItinerary>("PATCH", `${IT}/${id}/items/${itemId}`, token, changes);
export const deleteItem = (token: string, id: number, itemId: number) => call<TeamItinerary>("DELETE", `${IT}/${id}/items/${itemId}`, token);
export const setProgress = (token: string, id: number, itemId: number, progress: TeamProgress) =>
  call<TeamItinerary>("PUT", `${IT}/${id}/items/${itemId}/progress`, token, { progress });
export const checkItem = (token: string, id: number, itemId: number) => call<TeamItinerary>("POST", `${IT}/${id}/items/${itemId}/check`, token);
export const addComment = (token: string, id: number, body: string, itemId: number | null) =>
  call<TeamItinerary>("POST", `${IT}/${id}/comments`, token, { body, item_id: itemId });
/** Asks the AI again for a first draft of an itinerary that still has no stops (they appear a little later). */
export const requestAiDraft = (token: string, id: number) => call<TeamItinerary>("POST", `${IT}/${id}/ai-draft`, token);
export const approve = (token: string, id: number) => call<TeamItinerary>("POST", `${IT}/${id}/approve`, token);
/** The stops' descriptions in `language` (stop id -> text); nothing is saved. Needs feature/translate-itinerary-backend. */
export const translateItinerary = (token: string, id: number, language: string) =>
  call<{ language: string; items: Record<string, string>; names?: Record<string, string> }>("POST", `${IT}/${id}/translate`, token, { language });

// ---------- help near a point (restrooms, restaurants, emergency hospitals)

export interface TeamRestroom {
  id: number; name: string; address: string | null; address_en: string | null; latitude: number; longitude: number;
  distance_m: number; opening_hours: string | null; phone: string | null;
  accessible_toilets: number; child_toilets: number; has_nursing_room: boolean;
}
export interface TeamRestaurant {
  content_id: string | null; name: string; cuisine: string; address: string | null; phone: string | null;
  latitude: number; longitude: number; distance_m: number | null; image_url: string | null; thumbnail_url: string | null;
}
export interface TeamHospital {
  hpid: string | null; name: string; kind: string | null; address: string | null; phone: string | null;
  latitude: number; longitude: number; distance_m: number | null;
}
export interface TeamEmergency { emergency_number: string; tourist_helpline: string; hospitals: TeamHospital[] }

const near = (lat: number, lng: number) => `lat=${lat.toFixed(6)}&lng=${lng.toFixed(6)}`;
export const nearbyRestrooms = (token: string, lat: number, lng: number, accessibleOnly: boolean) =>
  call<TeamRestroom[]>("GET", `/places/restrooms?${near(lat, lng)}&radius_m=1500&limit=15${accessibleOnly ? "&accessible_only=true" : ""}`, token);
export const nearbyRestaurants = (token: string, lat: number, lng: number) =>
  call<TeamRestaurant[]>("GET", `/places/restaurants?${near(lat, lng)}&radius_m=1500&limit=15`, token);
export interface TeamSight {
  content_id: string | null; name: string; kind: string; address: string | null; phone: string | null;
  latitude: number; longitude: number; distance_m: number | null; image_url: string | null; thumbnail_url: string | null;
}
/** Tourist attractions and cultural sites from TourAPI, closest first. */
export const nearbySights = (token: string, lat: number, lng: number, radiusM: number, limit = 15) =>
  call<TeamSight[]>("GET", `/places/sights?${near(lat, lng)}&radius_m=${radiusM}&limit=${limit}`, token);
/** No sign-in needed: nobody should have to log in during an emergency. */
export const nearbyHospitals = (lat: number, lng: number) =>
  call<TeamEmergency>("GET", `/emergency/hospitals?${near(lat, lng)}&limit=5`, null);

// ---------- Quick help: prayer places (Kakao Map) and "Translate my sentence into Korean"

export interface TeamPrayerPlace {
  name: string; kind: "Mosque" | "Prayer room"; address: string | null; phone: string | null;
  latitude: number; longitude: number; distance_m: number; kakao_url: string | null;
}
/** Mosques and Muslim prayer rooms within 20 km, closest first. */
export const nearbyPrayerPlaces = (token: string, lat: number, lng: number) =>
  call<TeamPrayerPlace[]>("GET", `/places/prayer?${near(lat, lng)}&limit=5`, token);
export interface TeamTranslation { korean: string; meaning: string; action: "sos" | null }
export const translateToKorean = (token: string, text: string, language: "en" | "ms" | "ko") =>
  call<TeamTranslation>("POST", "/assistant/translate", token, { text, language });

// ---------- AI assistant (chat; no longer shown in the app, kept for the API)

export interface TeamPlaceCard {
  kind: "restroom" | "restaurant" | "hospital"; name: string; distance_m: number | null;
  latitude: number; longitude: number; detail: string | null; phone: string | null;
}
export interface TeamAssistantReply { reply: string; korean_phrase: string | null; action: "sos" | null; places: TeamPlaceCard[] }
export interface TeamAssistantAsk {
  message: string; language: "en" | "ms" | "ko"; itinerary_id?: number; lat?: number; lng?: number;
  image_base64?: string; history?: { role: "traveller" | "assistant"; content: string }[];
}
export const askAssistant = (token: string, body: TeamAssistantAsk) =>
  call<TeamAssistantReply>("POST", "/assistant/chat", token, body);
