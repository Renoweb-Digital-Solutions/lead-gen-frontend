// # Keep dates and labels consistent across the overview, customers and agents.
// # Missing data stays visibly unavailable instead of being presented as zero.
export const SERVICE_LABELS = {
  leads: "LeadGen",
  leadgen: "LeadGen",
  b2b: "B2B scraper",
  b2b_directory: "B2B scraper",
  google_maps: "Google Maps",
  gmaps: "Google Maps",
  gmaps_bulk: "Google Maps",
  investors: "Investor data",
  investor_data: "Investor data",
  investor_discovery: "Investor discovery",
  investor_discovery_v2: "Investor discovery v2",
  instagram: "Instagram",
  youtube: "YouTube (legacy)",
};

// # The older human pipeline uses type=b2b for LeadGen; the agent service=b2b
// # means directory scraping. Keep these two histories correctly distinguished.
export const RUN_LABELS = { ...SERVICE_LABELS, b2b: "LeadGen" };

export function number(value) {
  return value === null || value === undefined
    ? "—"
    : Number(value).toLocaleString("en-IN");
}

export function date(value, includeTime = false) {
  if (!value || Number.isNaN(new Date(value).getTime())) return "Unavailable";
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "numeric",
    month: "short",
    year: "numeric",
    ...(includeTime ? { hour: "2-digit", minute: "2-digit" } : {}),
  }).format(new Date(value));
}

export function shortDate(value) {
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "numeric",
    month: "short",
  }).format(new Date(`${value}T00:00:00+05:30`));
}

export function initials(value = "Customer") {
  const parts = value
    .replace(/[^a-zA-Z0-9 ]/g, " ")
    .trim()
    .split(/\s+/);
  return (
    parts.length > 1
      ? parts[0][0] + parts[parts.length - 1][0]
      : parts[0].slice(0, 2)
  ).toUpperCase();
}

export function status(value) {
  return (
    {
      success: "Completed",
      completed: "Completed",
      empty: "No matches",
      failed: "Failed",
      cancelled: "Cancelled",
      interrupted: "Interrupted",
      running: "Running",
      queued: "Queued",
      submitted: "Submitted · legacy",
    }[value] || "Unknown"
  );
}
