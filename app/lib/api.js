const BASE_URL = process.env.NEXT_PUBLIC_API_URL;

if (!BASE_URL) {
  console.warn(
    "Warning: NEXT_PUBLIC_API_URL is not defined in the environment variables.",
  );
}

import { EXPORT_FORMATS, clampRunVolume } from "./constants";

/**
 * Helper to automatically attach the Authorization token.
 */
async function fetchWithAuth(endpoint, options = {}) {
  const token =
    typeof window !== "undefined" ? localStorage.getItem("renoweb_jwt") : null;
  const headers = {
    ...options.headers,
  };
  if (token) {
    headers["Authorization"] = `Bearer ${token}`;
  }

  const res = await fetch(`${BASE_URL}${endpoint}`, {
    ...options,
    headers,
  });

  // Auto-logout on token expiration (401 Unauthorized)
  if (res.status === 401 && typeof window !== "undefined") {
    localStorage.removeItem("renoweb_jwt");
    window.location.href = "/";
  }

  return res;
}

// # Preview fixes the date window. Confirmation reuses its UUID so network retries
// # cannot accidentally clear a second, later period of delivery tracking.
export async function previewLeadTrackingReset(days) {
  const response = await fetchWithAuth(
    `/leads/tracking/reset-preview?days=${days}`,
    {
      cache: "no-store",
    },
  );
  const payload = await response.json();
  if (!response.ok)
    throw new Error(payload.detail || "Could not preview lead tracking.");
  return payload;
}

export async function confirmLeadTrackingReset(preview) {
  const response = await fetchWithAuth("/leads/tracking/reset", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      operation_id: preview.operation_id,
      days: preview.days,
      window_end: preview.window_end,
      confirmed: true,
    }),
  });
  const payload = await response.json();
  if (!response.ok) {
    const error = new Error(
      payload.detail || "Could not confirm the reset. Retry this same reset.",
    );
    error.status = response.status;
    throw error;
  }
  return payload;
}

export async function adminEmailApi(path = "/studio", data, method = "POST") {
  const res = await fetchWithAuth(
    `/admin/email${path}`,
    data === undefined
      ? {}
      : {
          method,
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(data),
        },
  );
  if (!res.ok) {
    const payload = await res.json().catch(() => ({}));
    const detail =
      typeof payload.detail === "string"
        ? payload.detail
        : "Please check the email fields and try again.";
    const error = new Error(detail);
    error.status = res.status;
    throw error;
  }
  return res.json();
}

// # Feedback requests use authenticated endpoints and preserve retry/cooldown status codes.
export async function feedbackApi(
  path = "/feedback/eligibility",
  data,
  signal,
) {
  const res = await fetchWithAuth(path, {
    method: data === undefined ? "GET" : "POST",
    cache: "no-store",
    signal,
    ...(data === undefined
      ? {}
      : {
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(data),
        }),
  });
  const payload = await res.json().catch(() => ({}));
  if (!res.ok) {
    const error = new Error(
      typeof payload.detail === "string"
        ? payload.detail
        : "Feedback could not be saved. Please try again.",
    );
    error.status = res.status;
    throw error;
  }
  return payload;
}

// # Identity requests deliberately omit outreach authorization and stored JWTs.
// # Errors retain machine-readable account-switch hints while displaying plain text.
export async function identityApi(path, body, form = false, signal) {
  // # FastAPI owns OTP verification and the mandatory starter-tier signup call.
  // # Only trust-sensitive operations use the same-origin HttpOnly-cookie proxy.
  const useDeviceProxy =
    path === "/google/signin/exchange" || path === "/verify-challenge";
  const res = await fetch(
    useDeviceProxy ? `/api/identity${path}` : `${BASE_URL}/auth${path}`,
    {
      method: "POST",
      headers: {
        "Content-Type": form
          ? "application/x-www-form-urlencoded"
          : "application/json",
      },
      body: form ? new URLSearchParams(body) : JSON.stringify(body),
      cache: "no-store",
      // # Popup cancellation aborts pending status/exchange calls as well as UI timers.
      signal,
    },
  );
  const payload = await res.json().catch(() => ({}));
  if (!res.ok) {
    const detail = payload.detail;
    const error = new Error(
      typeof detail === "string"
        ? detail
        : detail?.message ||
          "We could not complete authentication. Please try again.",
    );
    error.code = detail?.code;
    error.email = detail?.email;
    error.status = res.status;
    throw error;
  }
  return payload;
}

// # FastAPI returns an OTP challenge or a session when APP_ENV=development.
export const apiRequestLoginOtp = (username, password) =>
  identityApi("/request-login-otp", { username, password }, true);
// # Admin requests support legacy email-as-username accounts through a scoped endpoint.
export const apiRequestAdminLoginOtp = (username, password) =>
  identityApi("/admin/request-login-otp", { username, password }, true);
export const apiLogin = apiRequestLoginOtp;
export const apiSignup = (username, email, password) =>
  identityApi("/create-user", { username, email, password });
export const apiVerifyLoginOtp = (
  challenge,
  otp,
  username,
  rememberDevice = false,
) =>
  identityApi("/verify-challenge", {
    challenge_id: challenge.challenge_id,
    browser_secret: challenge.browser_secret,
    otp,
    username,
    remember_device: rememberDevice,
  });
export const apiResendChallenge = (challenge) =>
  identityApi("/resend-challenge", {
    challenge_id: challenge.challenge_id,
    browser_secret: challenge.browser_secret,
  });

export async function apiForgotPassword(email) {
  const res = await fetch(`${BASE_URL}/auth/forgot-password`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username: email }),
  });
  if (!res.ok) {
    const text = await res.text();
    let errorDetail = text;
    try {
      const errData = JSON.parse(text);
      errorDetail = errData.detail || text;
    } catch (e) {}
    throw new Error(errorDetail);
  }
  return res.json();
}

export async function apiVerifyOtp(email, otp) {
  const res = await fetch(`${BASE_URL}/auth/verify-otp`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username: email, otp }),
  });
  if (!res.ok) {
    const text = await res.text();
    let errorDetail = text;
    try {
      const errData = JSON.parse(text);
      errorDetail = errData.detail || text;
    } catch (e) {}
    throw new Error(errorDetail);
  }
  return res.json();
}

export async function apiResetPassword(email, otp, newPassword) {
  const res = await fetch(`${BASE_URL}/auth/reset-password`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username: email, otp, new_password: newPassword }),
  });
  if (!res.ok) {
    const text = await res.text();
    let errorDetail = text;
    try {
      const errData = JSON.parse(text);
      errorDetail = errData.detail || text;
    } catch (e) {}
    throw new Error(errorDetail);
  }
  return res.json();
}

/**
 * Function: checkHealth
 *
 * WHAT IT DOES:
 * Pings the backend health endpoint to ensure the API is running and reachable.
 *
 * WHERE IT IS USED:
 * - e:\WORK\Renoweb\lead-gen\app\components\Header.js (polled every 30s to update connection status)
 *
 * RETURNS: Object containing health status and version info.
 */
export async function checkHealth() {
  const res = await fetch(`${BASE_URL}/health`);
  if (!res.ok) throw new Error("Health check failed");
  return res.json();
}

/**
 * Function: buildRequestBody
 *
 * WHAT IT DOES:
 * Transforms the local frontend `formState` object into the exact JSON schema expected by the backend API.
 * This is a crucial mapping function that bridges the frontend state and the backend API requirements.
 *
 * ARGUMENTS:
 * - `formState` (Object): The complete state tree managed by `useFormState`.
 *
 * RETURNS:
 * - Object: A nested JSON structure with `input`, `filename`, `limit_items`, etc., ready to be sent as the POST request body.
 */
function buildRequestBody(formState, defaultFilename = "summary.csv") {
  return {
    input: {
      // # Cap at the request boundary as well as in the visible controls.
      totalResults: clampRunVolume(formState.totalResults),
      resetSavedProgress: formState.resetProgress,
      emailStatus:
        formState.emailStatus === null ? undefined : formState.emailStatus,
      hasEmail: formState.hasEmail,
      hasPhone: formState.hasPhone,
      personTitleIncludes: formState.personTitleIncludes,
      personTitleExtraIncludes: formState.personTitleExtraIncludes,
      includeSimilarTitles: formState.includeSimilarTitles,
      includeTitleVariants: formState.includeTitleVariants,
      roleMatchMode: formState.roleMatchMode,
      seniorityIncludes: formState.seniorityIncludes,
      personFunctionIncludes: formState.personFunctionIncludes,
      personLocationCountryIncludes: formState.personLocationCountryIncludes,
      personLocationStateIncludes: formState.personLocationStateIncludes,
      personLocationCityIncludes: formState.personLocationCityIncludes,
      companyNameIncludes: formState.companyNameIncludes,
      companyNameMatchMode: formState.companyNameMatchMode,
      companyMatchMode: formState.companyMatchMode,
      companyLocationCountryIncludes: formState.personLocationCountryIncludes, // locked to person location
      companyLocationStateIncludes: formState.personLocationStateIncludes,
      companyLocationCityIncludes: formState.personLocationCityIncludes,
      companyDomainMatchMode: formState.companyDomainMatchMode,
      companyDomainIncludes: formState.companyDomainIncludes,
      companyEmployeeSizeIncludes: formState.companyEmployeeSizeIncludes,
      companyIndustryIncludes: formState.companyIndustryIncludes,
      companyKeywordIncludes: formState.companyKeywordIncludes,
      companyKeywordMode: formState.companyKeywordMode,
      resetProgress: formState.resetProgress,
      dontSaveProgress: formState.dontSaveProgress,
      countOnly: formState.countOnly,
    },
    filename: formState.filename || defaultFilename,
    limit_items: formState.limitItems,
    strict_output_schema: formState.strictOutputSchema,
    jobs_rows: clampRunVolume(formState.jobsRows),
    include_jobs: formState.includeJobs,
    jobs_title: formState.jobsTitle,
    jobs_location: formState.jobsLocation,
    jobs_publishedAt: formState.jobsPublishedAt,
    fail_open_jobs: formState.failOpenJobs,
    company_description: formState.companyDescription,
    relevant_designations: formState.relevantDesignations,
    score_concurrency: formState.scoreConcurrency,
  };
}

/**
 * Function: startPipelineJob
 *
 * WHAT IT DOES:
 * Acts as the primary API caller to start the lead generation pipeline on the backend via the new Async flow.
 * It builds the payload via `buildRequestBody`, and makes a POST request to `/jobs/pipeline/start`.
 *
 * WHERE IT IS USED:
 * - e:\WORK\Renoweb\lead-gen\app\components\steps\ExportStep.js
 */
export async function startPipelineJob(formState) {
  const format = EXPORT_FORMATS.find((f) => f.id === formState.exportFormat);
  if (!format) throw new Error("Unknown export format");

  const body = buildRequestBody(formState, format.defaultFilename);
  // Add format specific fields if backend needs it, or adjust based on API spec.
  // The backend uses PipelineExportRequest

  const res = await fetchWithAuth("/jobs/pipeline/start", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    // # Preserve the credit error code so LeadGenApp can show an actionable wallet state.
    const payload = await res.json().catch(() => ({}));
    const detail = payload.detail;
    const error = new Error(
      res.status === 402
        ? "You do not have enough credits for this run. Please add credits and try again."
        : (typeof detail === "string" ? detail : detail?.message) ||
          "The pipeline could not start. Please try again.",
    );
    error.status = res.status;
    error.code = res.status === 402 ? "INSUFFICIENT_CREDITS" : detail?.code;
    throw error;
  }

  return res.json(); // returns { job_id, ws_url, status_url, cancel_url, downloads }
}

// # LeadGenCredits reads only the authenticated user's wallet through FastAPI.
// # Internal service credentials and arbitrary wallet IDs never enter the browser.
export async function getLeadGenCreditBalance(signal) {
  const res = await fetchWithAuth("/leadgen/credits/balance", {
    cache: "no-store",
    signal,
  });
  const payload = await res.json().catch(() => ({}));
  if (!res.ok) {
    const detail = payload.detail;
    throw new Error(
      (typeof detail === "string" ? detail : detail?.message) ||
        "Credit balance is currently unavailable.",
    );
  }
  // # Missing or invalid totals must appear as unavailable, never as a zero balance.
  if (
    ![
      payload.availableCredits,
      payload.reservedCredits,
      payload.totalCredits,
    ].every(
      (value) =>
        typeof value === "number" && Number.isFinite(value) && value >= 0,
    )
  ) {
    throw new Error("Credit balance is currently unavailable.");
  }
  return payload;
}

/**
 * Function: downloadBlob
 *
 * WHAT IT DOES:
 * Takes a Blob (binary data) received from the API and artificially triggers a browser file download.
 * It creates a temporary URL pointing to the Blob, creates a hidden <a> tag, clicks it, and cleans up.
 *
 * WHERE IT IS USED:
 * - e:\WORK\Renoweb\lead-gen\app\components\LeadGenApp.js (called after `exportLeads` succeeds)
 *
 * ARGUMENTS:
 * - `blob` (Blob): The binary file data to download.
 * - `filename` (String): The name the file should be saved as (e.g. "leads.csv").
 */
export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

// ═══════════════════════════════════════════════════════════
// GOOGLE MAPS API FUNCTIONS
// ═══════════════════════════════════════════════════════════

/**
 * Function: gmapsSearch
 *
 * WHAT IT DOES:
 * Triggers a Google Maps / Google Places search via the Compass actor on the backend.
 * Searches for local businesses matching the given keywords and location.
 *
 * WHERE IT IS USED:
 * - e:\WORK\Renoweb\lead-gen\app\components\gmaps\GmapsView.js
 *
 * ARGUMENTS:
 * - `params` (Object): { keywords: string[], location: string, limit: number }
 *
 * RETURNS: Promise<Object> — The search results from the backend.
 */
export async function gmapsSearch({ keywords, location, limit }) {
  const body = {
    includeWebResults: false,
    language: "en",
    locationQuery: location,
    maxCrawledPlacesPerSearch: limit,
    maximumLeadsEnrichmentRecords: 0,
    scrapeContacts: true,
    scrapeDirectories: false,
    scrapeImageAuthors: false,
    scrapeOrderOnline: false,
    scrapePlaceDetailPage: false,
    scrapeReviewsPersonalData: true,
    scrapeSocialMediaProfiles: {
      facebooks: true,
      instagrams: true,
      tiktoks: false,
      twitters: false,
      youtubes: false,
    },
    scrapeTableReservationProvider: false,
    searchStringsArray: keywords,
    skipClosedPlaces: false,
    verifyLeadsEnrichmentEmails: false,
    searchMatching: "all",
    placeMinimumStars: "",
    website: "allPlaces",
    maxQuestions: 0,
    maxReviews: 0,
    reviewsSort: "newest",
    reviewsFilterString: "",
    reviewsOrigin: "all",
    maxImages: 0,
    allPlacesNoSearchAction: "",
  };

  const res = await fetchWithAuth(`/gmaps/search-job`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`GMaps search failed: ${res.status} — ${text}`);
  }

  return res.json();
}

/**
 * Function: suggestKeywords
 */
export async function suggestKeywords(company_name, company_description) {
  const res = await fetchWithAuth(`/gmaps/suggest-keywords`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ company_name, company_description }),
  });
  if (!res.ok) throw new Error("Failed to suggest keywords");
  return res.json();
}

/**
 * Function: gmapsBulkSearch
 */
export async function gmapsBulkSearch({ keywords, location, limit }) {
  const res = await fetchWithAuth(`/gmaps/bulk-search-job`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      keywords,
      location,
      limit_per_keyword: limit,
    }),
  });
  if (!res.ok) {
    // # Surface insufficient funds and service outages from FastAPI without exposing raw JSON.
    const payload = await res.json().catch(() => ({}));
    const detail = payload.detail;
    throw new Error(
      (typeof detail === "string" ? detail : detail?.message) ||
        "Failed to start Google Maps search. Please try again.",
    );
  }

  return res.json();
}

/**
 * Function: gmapsGetRuns
 *
 * WHAT IT DOES:
 * Fetches the list of all previously saved Google Maps search runs.
 *
 * WHERE IT IS USED:
 * - e:\WORK\Renoweb\lead-gen\app\components\gmaps\GmapsView.js
 *
 * RETURNS: Promise<Array> — List of run objects.
 */
export async function gmapsGetRuns() {
  const res = await fetchWithAuth(`/gmaps/runs`);
  if (!res.ok) throw new Error("Failed to fetch GMaps runs");
  return res.json();
}

/**
 * Function: gmapsGetRun
 *
 * WHAT IT DOES:
 * Fetches the detailed rows/results for a specific Google Maps run by ID.
 *
 * WHERE IT IS USED:
 * - e:\WORK\Renoweb\lead-gen\app\components\gmaps\GmapsView.js
 *
 * ARGUMENTS:
 * - `runId` (String): The ID of the run to fetch.
 *
 * RETURNS: Promise<Object> — Run data including rows.
 */
export async function gmapsGetRun(runId) {
  const res = await fetchWithAuth(`/gmaps/runs/${runId}`);
  if (!res.ok) throw new Error(`Failed to fetch GMaps run ${runId}`);
  return res.json();
}

/**
 * Function: gmapsExportCsv
 *
 * WHAT IT DOES:
 * Downloads the standard CSV export for a specific Google Maps run.
 *
 * WHERE IT IS USED:
 * - e:\WORK\Renoweb\lead-gen\app\components\gmaps\GmapsView.js
 *
 * ARGUMENTS:
 * - `runId` (String): The ID of the run to export.
 *
 * RETURNS: Promise<{ blob: Blob, filename: string }>
 */
export async function gmapsExportCsv(runId) {
  const res = await fetchWithAuth(`/gmaps/runs/${runId}/export.csv`);
  if (!res.ok) throw new Error("Failed to export GMaps CSV");
  return { blob: await res.blob(), filename: `gmaps_${runId}.csv` };
}

// ═══════════════════════════════════════════════════════════
// NEW SCRAPERS API FUNCTIONS (YouTube & B2B)
// ═══════════════════════════════════════════════════════════

// # HTTP status and cancellation remain available if the live socket disconnects.
export async function fetchYoutubeJobStatus(jobId) {
  const res = await fetchWithAuth(`/jobs/${encodeURIComponent(jobId)}/status`);
  if (!res.ok)
    throw new Error(
      "Could not retrieve YouTube search progress. Please try again.",
    );
  return res.json();
}

export async function cancelYoutubeJob(jobId) {
  const res = await fetchWithAuth(`/jobs/${encodeURIComponent(jobId)}/cancel`, {
    method: "POST",
  });
  if (!res.ok)
    throw new Error(
      "Could not cancel the YouTube search. Please try Cancel again.",
    );
  return res.json();
}

export async function fetchYoutubeLeads(params, signal) {
  const res = await fetchWithAuth(`/yt_leads`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(params),
    signal,
  });

  if (!res.ok) {
    let errorDetail = "Failed to fetch YouTube leads";
    try {
      const errData = await res.json();
      errorDetail = errData.detail || errData.error || errorDetail;
    } catch {
      // Fallback if not json
      const text = await res.text();
      if (text) errorDetail = text;
    }
    const err = new Error(errorDetail);
    err.status = res.status;
    throw err;
  }

  return res.json();
}

export async function fetchYoutubeData(jobId) {
  const res = await fetchWithAuth(`/jobs/${jobId}/youtube-data`);

  if (!res.ok) {
    let errorDetail = "Failed to fetch YouTube data";
    try {
      const errData = await res.json();
      errorDetail = errData.detail || errData.error || errorDetail;
    } catch {
      const text = await res.text();
      if (text) errorDetail = text;
    }
    const err = new Error(errorDetail);
    err.status = res.status;
    throw err;
  }

  return res.json();
}

export async function extractInstagramLeads(params, signal) {
  const res = await fetchWithAuth(`/api/v1/extract-leads`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(params),
    signal,
  });

  if (!res.ok) {
    // # Read the response once. Both validation lists and credit-service errors
    // # must remain readable without losing the HTTP status (including 402).
    const body = await res.text();
    let detail = body || "Failed to extract Instagram leads";
    try {
      const payload = JSON.parse(body);
      detail = payload.detail || payload.error || detail;
    } catch {
      // # Plain-text gateway failures remain useful when JSON is unavailable.
    }
    if (Array.isArray(detail)) {
      detail =
        detail
          .map((entry) =>
            String(entry?.msg || "").replace(/^Value error,\s*/, ""),
          )
          .filter(Boolean)
          .join(" ") || "Invalid filter settings.";
    } else if (typeof detail === "object") {
      detail = detail?.message || "Instagram request could not be completed.";
    }
    const error = new Error(detail);
    error.status = res.status;
    throw error;
  }

  return res.json();
}

export async function fetchB2BLeads(params, signal) {
  const res = await fetchWithAuth(`/api/v1/fetch-b2b-leads`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(params),
    signal,
  });

  if (!res.ok) {
    // # Preserve readable insufficient-funds and unconfigured-enrichment errors from FastAPI.
    const payload = await res.json().catch(() => ({}));
    const detail = payload.detail;
    const error = new Error(
      (typeof detail === "string" ? detail : detail?.message) ||
        "Failed to fetch B2B leads. Please try again.",
    );
    error.status = res.status;
    throw error;
  }

  return res.json();
}

// ═══════════════════════════════════════════════════════════
// ADMIN DASHBOARD API FUNCTIONS
// ═══════════════════════════════════════════════════════════

// # Admin login uses the same OTP gate. Backend admin dependencies remain authoritative.
export async function apiAdminLogin(challenge, otp) {
  const data = await apiVerifyLoginOtp(challenge, otp);
  const encoded = data.access_token
    .split(".")[1]
    .replace(/-/g, "+")
    .replace(/_/g, "/");
  const decoded = JSON.parse(atob(encoded));
  if (!decoded.is_admin)
    throw new Error("Only administrators can access this portal.");
  return data;
}

export async function fetchAdminUsersAndRuns(signal) {
  const res = await fetchWithAuth(`/admin/users-runs`, { signal });
  if (!res.ok) {
    const error = new Error("Failed to fetch admin dashboard data");
    error.status = res.status;
    throw error;
  }
  return res.json();
}

export async function fetchAdminOverview(days = 30, signal) {
  // # Overview failures stay independent from account/support administration.
  // # Cancellation follows range changes; unavailable data must never become 0.
  const res = await fetchWithAuth(`/admin/overview?days=${days}`, { signal });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const error = new Error(
      res.status === 404
        ? "The platform overview needs the updated backend. Restart or deploy it, then refresh."
        : typeof data.detail === "string"
          ? data.detail
          : "The platform overview could not be loaded. Refresh and try again.",
    );
    error.status = res.status;
    throw error;
  }
  return data;
}

// ═══════════════════════════════════════════════════════════
// SUPPORT TICKETS API FUNCTIONS
// ═══════════════════════════════════════════════════════════

export async function submitSupportTicket(
  title,
  type,
  description,
  sourcePage,
) {
  const res = await fetchWithAuth(`/tickets/`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ title, type, description, source_page: sourcePage }),
  });
  if (!res.ok) {
    const text = await res.text();
    let errorDetail = text;
    try {
      const errData = JSON.parse(text);
      errorDetail = errData.detail || text;
    } catch (e) {}
    throw new Error(errorDetail);
  }
  return res.json();
}

export async function fetchMyTickets() {
  const res = await fetchWithAuth(`/tickets/me`);
  if (!res.ok) throw new Error("Failed to fetch your tickets");
  return res.json();
}

export async function fetchAdminTickets(signal) {
  const res = await fetchWithAuth(`/admin/tickets`, { signal });
  if (!res.ok) {
    const error = new Error("Failed to fetch platform tickets");
    error.status = res.status;
    throw error;
  }
  return res.json();
}

export async function updateAdminTicket(ticketId, action, payload) {
  // # Ticket operations use existing authenticated requests and never share pipeline handlers.
  const retry = action === "resolution-email/retry";
  const res = await fetchWithAuth(
    `/admin/tickets/${encodeURIComponent(ticketId)}/${action}`,
    {
      method: retry ? "POST" : "PATCH",
      ...(retry
        ? {}
        : {
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload),
          }),
    },
  );
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const error = new Error(
      typeof data.detail === "string"
        ? data.detail
        : "Could not update the ticket. Refresh and try again.",
    );
    error.status = res.status;
    throw error;
  }
  return data;
}

export async function suggestFaqs(query) {
  const res = await fetchWithAuth(`/tickets/suggest-faq`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ query }),
  });
  if (!res.ok) throw new Error("Failed to suggest FAQs");
  return res.json();
}

// ═══════════════════════════════════════════════════════════
// ANALYTICS API FUNCTIONS
// ═══════════════════════════════════════════════════════════

export async function sendAnalyticsEvent(eventName, deviceId, payload = {}) {
  const res = await fetchWithAuth(`/analytics/event`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      event_name: eventName,
      device_id: deviceId,
      payload,
    }),
  });
  if (!res.ok) throw new Error("Failed to send analytics event");
  return res.json();
}

export async function fetchAnalyticsSummary(days = 30, module = "all", signal) {
  // # Reports have independent cancellation and filters; pipeline requests are untouched.
  const res = await fetchWithAuth(
    `/analytics/summary?${new URLSearchParams({ days: String(days), module, version: "2" })}`,
    { signal },
  );
  if (!res.ok) throw new Error("Failed to fetch analytics summary");
  const report = await res.json();
  // # An older backend must show a report error rather than crash the new admin interface.
  if (
    !report.metrics ||
    !Array.isArray(report.modules) ||
    !Array.isArray(report.funnel)
  )
    throw new Error(
      "Customer behaviour reports are not available yet. Please try again shortly.",
    );
  return report;
}

// ═══════════════════════════════════════════════════════════
// INVESTOR DATA PIPELINE API FUNCTIONS
// ═══════════════════════════════════════════════════════════

export async function fetchInvestors(
  target,
  fullEnrichment = true,
  investorLimit = 50,
) {
  const res = await fetchWithAuth(`/investors/enrich`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      target,
      full_enrichment: fullEnrichment,
      investor_limit: investorLimit,
    }),
  });

  if (!res.ok) {
    let errorDetail = "Failed to fetch investor data";
    try {
      const errData = await res.json();
      if (Array.isArray(errData.detail)) {
        errorDetail = errData.detail.map((e) => e.msg).join(", ");
      } else {
        errorDetail = errData.detail || errData.error || errorDetail;
      }
    } catch {
      const text = await res.text();
      if (text) errorDetail = text;
    }
    const err = new Error(errorDetail);
    err.status = res.status;
    throw err;
  }

  return res.json();
}

export async function discoverInvestors(
  companyDescription,
  industry,
  targetAudience,
  investmentStage,
  investorLimit = 10,
) {
  const res = await fetchWithAuth(`/investors/discover`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      company_description: companyDescription,
      industry,
      target_audience: targetAudience,
      investment_stage: investmentStage,
      investor_limit: investorLimit,
    }),
  });

  if (!res.ok) {
    let errorDetail = "Failed to discover investors";
    try {
      const errData = await res.json();
      if (Array.isArray(errData.detail)) {
        errorDetail = errData.detail.map((e) => e.msg).join(", ");
      } else {
        errorDetail = errData.detail || errData.error || errorDetail;
      }
    } catch {
      const text = await res.text();
      if (text) errorDetail = text;
    }
    const err = new Error(errorDetail);
    err.status = res.status;
    throw err;
  }

  return res.json();
}

export async function discoverInvestorsV2(
  companyDescription,
  industry,
  targetAudience,
  investmentStage,
  investorLimit = 10,
  country = null,
) {
  const res = await fetchWithAuth(`/investors_v2/discover`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      company_description: companyDescription,
      industry,
      target_audience: targetAudience,
      investment_stage: investmentStage,
      investor_limit: investorLimit,
      country,
    }),
  });

  if (!res.ok) {
    let errorDetail = "Failed to discover investors";
    try {
      const errData = await res.json();
      if (Array.isArray(errData.detail)) {
        errorDetail = errData.detail.map((e) => e.msg).join(", ");
      } else {
        errorDetail =
          typeof errData.detail === "string"
            ? errData.detail
            : errData.detail?.message || errData.error || errorDetail;
      }
    } catch {
      const text = await res.text();
      if (text) errorDetail = text;
    }
    const err = new Error(errorDetail);
    err.status = res.status;
    throw err;
  }

  return res.json();
}

// # Investor jobs outlive browser requests; FastAPI scopes status to their owner.
export async function fetchInvestorJobStatus(jobId) {
  const res = await fetchWithAuth(
    `/investors_v2/jobs/${encodeURIComponent(jobId)}`,
    { cache: "no-store" },
  );
  if (!res.ok) {
    const error = new Error("Could not retrieve investor discovery progress.");
    error.status = res.status;
    throw error;
  }
  return res.json();
}

export async function cancelInvestorJob(jobId) {
  const res = await fetchWithAuth(
    `/investors_v2/jobs/${encodeURIComponent(jobId)}/cancel`,
    { method: "POST" },
  );
  if (!res.ok) {
    throw new Error("Could not cancel investor discovery. Please retry.");
  }
  return res.json();
}

export async function changePassword(current_password, new_password) {
  const res = await fetchWithAuth(`/auth/change-password`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ current_password, new_password }),
  });
  if (!res.ok) {
    let errorDetail = "Failed to change password";
    try {
      const errData = await res.json();
      errorDetail = errData.detail || errorDetail;
    } catch {}
    throw new Error(errorDetail);
  }
  return res.json();
}

export async function logReportRun(report_type, status) {
  try {
    return await fetchWithAuth(`/reports`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ report_type, status }),
    });
  } catch (err) {
    console.error("Failed to log report run:", err);
  }
}

// # Read the stored email instead of assuming the token's username is an email address.
export async function fetchAccountIdentity() {
  const res = await fetchWithAuth("/auth/me");
  if (!res.ok) throw new Error("Could not load your account identity.");
  return res.json();
}

export async function fetchReportRuns(page = 1, limit = 10) {
  const res = await fetchWithAuth(`/reports?page=${page}&limit=${limit}`);
  if (!res.ok) throw new Error("Failed to fetch reports");
  return res.json();
}

export async function apiSuspendUser(userId, reason) {
  const res = await fetchWithAuth(`/admin/users/${userId}/suspend`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ reason }),
  });
  if (!res.ok) {
    let errorDetail = "Failed to suspend user";
    try {
      const errData = await res.json();
      errorDetail = errData.detail || errorDetail;
    } catch {}
    throw new Error(errorDetail);
  }
  return res.json();
}

export async function apiUnsuspendUser(userId) {
  const res = await fetchWithAuth(`/admin/users/${userId}/unsuspend`, {
    method: "POST",
  });
  if (!res.ok) {
    let errorDetail = "Failed to unsuspend user";
    try {
      const errData = await res.json();
      errorDetail = errData.detail || errorDetail;
    } catch {}
    throw new Error(errorDetail);
  }
  return res.json();
}
