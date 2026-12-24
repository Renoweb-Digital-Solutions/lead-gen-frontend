"use client";

import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ShieldCheck, Target, Sparkles, ChevronDown } from "lucide-react";
import TagInput from "../inputs/TagInput";
import Toggle from "../inputs/Toggle";
import ToggleGroup from "../inputs/ToggleGroup";

/**
 * Component: InstagramFiltersPanel
 *
 * WHAT IT DOES:
 * Presets plus two collapsible sections (Lead quality, Target matching) for the
 * Instagram pipeline. The backend (services/instagram_filters.py,
 * services/instagram_ai.py) applies them after profile enrichment. A collapsed
 * section summarises its settings as chips so the form stays short.
 *
 * PROPS RECEIVED:
 * - `filters` (Object): current settings, shaped like DEFAULT_INSTAGRAM_FILTERS.
 * - `onChange` (Function): called with a partial patch of the settings.
 */

// # Defaults favour real, active accounts without being so strict that small
// # niche audiences return nothing. Mirrors the backend InstagramFilters model.
export const DEFAULT_INSTAGRAM_FILTERS = {
  min_posts: 10,
  min_followers: 100,
  max_followers: null,
  exclude_private: true,
  require_bio: true,
  hide_bots: true,
  keywords: [],
  keyword_mode: "any",
  use_ai: true,
  ideal_lead: "",
};

// # One click fills every filter; editing any value afterwards shows "Custom".
export const INSTAGRAM_PRESETS = [
  {
    id: "founders",
    label: "Founders & operators",
    filters: {
      min_posts: 10, min_followers: 300, max_followers: 100000,
      exclude_private: true, require_bio: true, hide_bots: true,
      keywords: ["founder", "co-founder", "CEO", "owner"], keyword_mode: "any", use_ai: true,
      ideal_lead: "Founders, CEOs or owners of a company or startup",
    },
  },
  {
    id: "creators",
    label: "Creators",
    filters: {
      min_posts: 30, min_followers: 1000, max_followers: null,
      exclude_private: true, require_bio: true, hide_bots: true,
      keywords: ["creator", "influencer", "UGC", "content creator"], keyword_mode: "any", use_ai: true,
      ideal_lead: "Content creators or influencers who post regularly and take brand deals",
    },
  },
  {
    id: "local",
    label: "Local businesses",
    filters: {
      min_posts: 10, min_followers: 100, max_followers: 50000,
      exclude_private: true, require_bio: true, hide_bots: true,
      keywords: [], keyword_mode: "any", use_ai: true,
      ideal_lead: "A local business such as a shop, salon, clinic, gym, restaurant or studio",
    },
  },
  {
    id: "everyone",
    label: "Everyone (no filters)",
    filters: {
      min_posts: 0, min_followers: 0, max_followers: null,
      exclude_private: false, require_bio: false, hide_bots: false,
      keywords: [], keyword_mode: "any", use_ai: true, ideal_lead: "",
    },
  },
];

const MATCH_MODES = [
  { label: "Any keyword", value: "any" },
  { label: "All keywords", value: "all" },
];

const inputClass =
  "w-full px-3.5 py-2.5 text-sm bg-surface border border-border rounded-xl focus:outline-none focus:border-brand-sky focus:ring-4 focus:ring-brand-sky/10 transition-all hover:border-brand-sky/40 text-brand-dark font-medium placeholder:text-gray-400";

const compact = (n) => (n >= 1000 ? `${+(n / 1000).toFixed(1)}k` : String(n));

function sameFilters(a, b) {
  return Object.keys(DEFAULT_INSTAGRAM_FILTERS).every((key) =>
    Array.isArray(a[key]) ? JSON.stringify(a[key]) === JSON.stringify(b[key]) : a[key] === b[key]
  );
}

export function activePresetId(filters) {
  return INSTAGRAM_PRESETS.find((p) => sameFilters(filters, { ...DEFAULT_INSTAGRAM_FILTERS, ...p.filters }))?.id || null;
}

function NumberField({ label, hint, value, onChange, placeholder, allowEmpty = false }) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="text-[12px] font-semibold text-gray-500">{label}</span>
      <input
        type="number"
        min={0}
        inputMode="numeric"
        value={value === null || value === undefined ? "" : value}
        placeholder={placeholder}
        onChange={(e) => {
          const raw = e.target.value;
          if (raw === "") {
            onChange(allowEmpty ? null : 0);
            return;
          }
          const num = Math.max(0, Math.floor(Number(raw)));
          if (Number.isFinite(num)) onChange(num);
        }}
        className={inputClass}
      />
      {hint && <span className="text-[11px] text-gray-400">{hint}</span>}
    </label>
  );
}

function Section({ icon: Icon, iconClass, title, chips, chipClass, open, onToggle, children }) {
  return (
    <section className="bg-surface border border-border rounded-2xl overflow-hidden shadow-sm">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className="w-full flex items-center gap-3 px-5 py-4 text-left hover:bg-[var(--rw-surface-hover)]/40 transition-colors"
      >
        <span className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${iconClass}`}>
          <Icon className="w-4 h-4" />
        </span>
        <span className="font-bold text-[15px] text-brand-dark shrink-0">{title}</span>
        <span className="flex-1 flex flex-wrap justify-end gap-1.5 min-w-0">
          {!open && chips.map((chip) => (
            <span key={chip} className={`text-[12px] font-semibold rounded-full px-2.5 py-1 ${chipClass}`}>{chip}</span>
          ))}
        </span>
        <ChevronDown className={`w-4 h-4 text-gray-400 shrink-0 transition-transform duration-200 ${open ? "rotate-180" : ""}`} />
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="overflow-hidden"
          >
            <div className="px-5 pb-5 pt-1">{children}</div>
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
}

export default function InstagramFiltersPanel({ filters, onChange }) {
  const [openQuality, setOpenQuality] = useState(true);
  const [openTarget, setOpenTarget] = useState(true);
  const set = (key) => (value) => onChange({ [key]: value });
  const presetId = activePresetId(filters);
  const hasTarget = filters.keywords.length > 0 || filters.ideal_lead.trim().length > 0;
  const followerRangeInvalid =
    filters.max_followers !== null && filters.max_followers < filters.min_followers;

  const qualityChips = [
    filters.min_posts ? `${filters.min_posts}+ posts` : null,
    filters.max_followers !== null
      ? `${compact(filters.min_followers)}–${compact(filters.max_followers)} followers`
      : filters.min_followers ? `${compact(filters.min_followers)}+ followers` : null,
    filters.exclude_private ? "Public only" : null,
    filters.require_bio ? "Bio required" : null,
    filters.hide_bots ? "Bots hidden" : null,
  ].filter(Boolean);
  const targetChips = hasTarget
    ? [...filters.keywords.slice(0, 3), filters.keywords.length > 3 ? `+${filters.keywords.length - 3}` : null,
       filters.ideal_lead.trim() && filters.use_ai ? "Description" : null, filters.use_ai ? "AI on" : "AI off"].filter(Boolean)
    : ["Any profile"];

  return (
    <div className="flex flex-col gap-4">
      {/* ── Presets ──────────────────────────────────────────── */}
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[12px] font-bold text-gray-500 mr-1">Start from</span>
        {INSTAGRAM_PRESETS.map((preset) => {
          const active = preset.id === presetId;
          return (
            <button
              key={preset.id}
              type="button"
              aria-pressed={active}
              onClick={() => onChange({ ...DEFAULT_INSTAGRAM_FILTERS, ...preset.filters })}
              className={`px-3.5 py-1.5 rounded-full text-[13px] font-semibold border transition-colors ${
                active
                  ? "bg-brand-blue border-brand-blue text-white"
                  : "bg-surface border-border text-gray-600 hover:border-brand-sky/50"
              }`}
            >
              {preset.label}
            </button>
          );
        })}
        {!presetId && (
          <span className="px-3 py-1.5 rounded-full text-[12px] font-semibold text-gray-500 border border-dashed border-border">Custom</span>
        )}
      </div>

      {/* ── Lead quality ─────────────────────────────────────── */}
      <Section
        icon={ShieldCheck}
        iconClass="bg-amber-500/10 text-amber-600"
        title="Lead quality"
        chips={qualityChips.length ? qualityChips : ["No limits"]}
        chipClass="bg-[var(--rw-surface-hover)] text-gray-600"
        open={openQuality}
        onToggle={() => setOpenQuality(!openQuality)}
      >
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <NumberField label="Min posts" value={filters.min_posts} onChange={set("min_posts")} />
          <NumberField label="Min followers" value={filters.min_followers} onChange={set("min_followers")} />
          <NumberField
            label="Max followers"
            value={filters.max_followers}
            onChange={set("max_followers")}
            placeholder="No limit"
            allowEmpty
            hint="Skips celebrity accounts"
          />
        </div>
        {followerRangeInvalid && (
          <p className="text-[12px] text-red-600 mt-2 mb-0">Max followers must be at least the minimum.</p>
        )}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-x-4 mt-4 px-4 py-2 bg-[var(--rw-surface-hover)]/50 rounded-xl border border-border">
          <Toggle label="Skip private" hint="Their posts are hidden" checked={filters.exclude_private} onChange={set("exclude_private")} />
          <Toggle label="Require a bio" hint="Empty bios rarely convert" checked={filters.require_bio} onChange={set("require_bio")} />
          <Toggle label="Hide likely bots" hint="Follow-farms, spam, empty" checked={filters.hide_bots} onChange={set("hide_bots")} />
        </div>
      </Section>

      {/* ── Target matching ──────────────────────────────────── */}
      <Section
        icon={Target}
        iconClass="bg-purple-500/10 text-purple-600"
        title="Target matching"
        chips={targetChips}
        chipClass="bg-purple-500/10 text-purple-700"
        open={openTarget}
        onToggle={() => setOpenTarget(!openTarget)}
      >
        <div className="flex flex-col gap-4">
          <TagInput
            label="Keywords"
            hint="Searched in bio, name, category, website and comments"
            tags={filters.keywords}
            onChange={set("keywords")}
            placeholder="e.g. founder, SaaS, CEO... press Enter"
          />
          {filters.keywords.length > 1 && (
            <ToggleGroup label="Profile must match" options={MATCH_MODES} value={filters.keyword_mode} onChange={set("keyword_mode")} />
          )}
          <label className="flex flex-col gap-1.5">
            <span className="text-[12px] font-semibold text-gray-500">
              Describe your ideal lead <span className="font-medium text-gray-400">(optional)</span>
            </span>
            <textarea
              value={filters.ideal_lead}
              onChange={(e) => set("ideal_lead")(e.target.value.slice(0, 500))}
              rows={2}
              placeholder="e.g. Founders or CEOs of early-stage B2B software companies"
              className={`${inputClass} resize-none`}
            />
          </label>
          <div className="px-4 py-2 bg-purple-500/[0.04] rounded-xl border border-purple-500/15">
            <Toggle
              label="AI matching"
              hint="Finds profiles that don't use your exact words"
              checked={filters.use_ai}
              onChange={set("use_ai")}
            />
            <p className="flex items-start gap-1.5 text-[12px] text-gray-500 pb-2 m-0">
              <Sparkles className="w-3.5 h-3.5 text-purple-500 shrink-0 mt-0.5" />
              {!hasTarget
                ? "Add keywords or a description to keep only matching profiles. Leave empty to keep every profile that passes Lead quality."
                : filters.use_ai
                  ? "Exact keyword hits pass instantly; AI checks the rest, so \u201cCEO building B2B software\u201d still counts as founder + SaaS."
                  : filters.keywords.length > 0
                    ? "Only profiles containing your keywords will be delivered. The description is used by AI matching only."
                    : "The description is used by AI matching only. Turn AI on or add keywords to filter by target."}
            </p>
          </div>
        </div>
      </Section>
    </div>
  );
}
