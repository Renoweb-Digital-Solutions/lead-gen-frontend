"use client";

import { useId, useState } from "react";
import {
  ArrowUpRight,
  Briefcase,
  Building2,
  Crosshair,
  Pause,
  Play,
  Users,
  Zap,
} from "lucide-react";
import { JOB_RECENCY_OPTIONS, SENIORITY_OPTIONS } from "../lib/constants";
import styles from "./LiveContextSidebar.module.css";

// # Order mirrors the wizard. Stages describe configuration, never run progress.
const STAGES = [
  { label: "People", icon: Users, hint: "Define who you want to reach." },
  { label: "Company", icon: Building2, hint: "Give your audience an account profile." },
  { label: "Jobs", icon: Briefcase, hint: "Bring hiring activity into the picture." },
  { label: "Scoring", icon: Zap, hint: "Add context to help prioritize prospects." },
];

// # Preserve selected values in the accessible text; CSS limits long previews visually.
function summarize(values, fallback) {
  const items = (values ?? []).filter(Boolean).map(String);
  return items.length ? items.join(", ") : fallback;
}

// # Read only current settings. Audience sizes and scores cannot be inferred from filters.
// # Explicit false contact filters are meaningful and must not collapse into "Any".
function getStageDetails(form) {
  const seniority = (form.seniorityIncludes ?? []).map(
    (value) =>
      SENIORITY_OPTIONS.find((option) => option.value === value)?.label ?? value,
  );
  const location = (prefix) => [
    ...(form[`${prefix}LocationCityIncludes`] ?? []),
    ...(form[`${prefix}LocationStateIncludes`] ?? []),
    ...(form[`${prefix}LocationCountryIncludes`] ?? []),
  ];
  const contact = [
    form.emailStatus ? `${form.emailStatus} email` : null,
    form.hasEmail === true ? "Has email" : form.hasEmail === false ? "No email" : null,
    form.hasPhone === true ? "Has phone" : form.hasPhone === false ? "No phone" : null,
  ].filter(Boolean);
  const recency = JOB_RECENCY_OPTIONS.find(
    (option) => option.value === form.jobsPublishedAt,
  )?.label;

  return [
    [
      [
        "Roles",
        summarize(
          [
            ...(form.personTitleIncludes ?? []),
            ...(form.personTitleExtraIncludes ?? []),
          ],
          "Any role",
        ),
      ],
      ["Functions", summarize(form.personFunctionIncludes, "Any function")],
      ["Seniority", summarize(seniority, "Any level")],
      ["Location", summarize(location("person"), "Any location")],
      ["Contact", summarize(contact, "Any contact details")],
    ],
    [
      ["Industries", summarize(form.companyIndustryIncludes, "Any industry")],
      [
        "Companies",
        summarize(
          [
            ...(form.companyNameIncludes ?? []),
            ...(form.companyDomainIncludes ?? []),
          ],
          "Any company",
        ),
      ],
      ["Keywords", summarize(form.companyKeywordIncludes, "No keywords selected")],
      ["Size", summarize(form.companyEmployeeSizeIncludes, "Any company size")],
      ["Location", summarize(location("company"), "Any location")],
    ],
    form.includeJobs
      ? [
          ["Hiring signals", "Included in your search"],
          ["Job title", form.jobsTitle?.trim() || "Any job title"],
          ["Location", form.jobsLocation?.trim() || "Any location"],
          ["Recency", recency || "No recency selected"],
        ]
      : [["Hiring signals", "Turned off for this search"]],
    [
      [
        "Target roles",
        summarize(form.relevantDesignations, "No scoring roles selected"),
      ],
      [
        "Your context",
        form.companyDescription?.trim() ||
          "Add a company description to guide relevance",
      ],
    ],
  ];
}

export default function LiveContextSidebar({
  formState = {},
  activeStep = 0,
  onStepChange,
}) {
  const [selectedStage, setSelectedStage] = useState(
    Math.min(Math.max(activeStep, 0), 3),
  );
  const [paused, setPaused] = useState(false);
  const titleId = useId();
  const detailsId = useId();
  const stage = STAGES[selectedStage];
  const StageIcon = stage.icon;
  const details = getStageDetails(formState)[selectedStage];
  const resultLimit = Number(formState.totalResults);
  const limitLabel = Number.isFinite(resultLimit) && resultLimit > 0
    ? `Up to ${resultLimit.toLocaleString("en-IN")} leads requested`
    : "Choose your lead limit";

  return (
    <aside className={styles.panel} aria-labelledby={titleId} data-paused={paused}>
      <header className={styles.header}>
        <div>
          <span className={styles.eyebrow}>FROM SIGNAL TO OPPORTUNITY</span>
          <h2 id={titleId}>Your lead flow</h2>
        </div>
        <button
          type="button"
          className={styles.iconButton}
          onClick={() => setPaused((value) => !value)}
          aria-label={paused ? "Play lead flow animation" : "Pause lead flow animation"}
          aria-pressed={paused}
          title={paused ? "Play animation" : "Pause animation"}
        >
          {paused ? <Play size={15} /> : <Pause size={15} />}
        </button>
      </header>

      {/* # Particles symbolize inputs, not individual leads or live activity.
          # CSS controls all motion so pause and reduced-motion settings stop every loop. */}
      <div
        className={styles.diagram}
        role="img"
        aria-label={`Illustrated ${stage.label.toLowerCase()} targeting flow. ${limitLabel}.`}
      >
        <div className={styles.grid} />
        <svg viewBox="0 0 360 300" className={styles.wires} fill="none">
          {[52, 116, 244, 308].map((x, index) => (
            <g key={x} style={{ "--delay": `${index * -0.65}s` }}>
              <path className={styles.wire} d={`M ${x} 48 C ${x} 100, 180 80, 180 146`} />
              <path className={styles.signal} d={`M ${x} 48 C ${x} 100, 180 80, 180 146`} pathLength="100" />
              <circle cx={x} cy="42" r="13" className={styles.source} />
              <circle cx={x} cy="42" r="3" className={styles.sourceDot} />
            </g>
          ))}
          <path className={styles.wire} d="M 180 174 L 180 258" />
          <path className={styles.signal} d="M 180 174 L 180 258" pathLength="100" />
          <circle className={styles.orbit} cx="180" cy="146" r="62" strokeDasharray="3 8" />
          <circle className={styles.pulse} cx="180" cy="146" r="43" />
        </svg>
        <span className={styles.inputLabel}>PEOPLE + CONTEXT + SIGNALS</span>
        <div className={styles.hub}>
          <StageIcon size={26} strokeWidth={1.5} />
          <span>{stage.label}</span>
        </div>
        <div className={styles.output}>
          <Crosshair size={17} />
          <div>
            <strong>Your target audience</strong>
            <span>{limitLabel}</span>
          </div>
        </div>
      </div>

      <p className={styles.intro}>Shape the search. Connect the signals.</p>
      <p className={styles.caption}>Explore a stage to see what goes into your pipeline.</p>

      {/* # Native buttons support keyboard exploration. Preview stays local;
          # only the explicit edit action navigates through the existing wizard. */}
      <div className={styles.stages} role="group" aria-label="Explore pipeline stages">
        {STAGES.map(({ label, icon: Icon }, index) => (
          <button
            key={label}
            type="button"
            className={styles.stage}
            aria-pressed={selectedStage === index}
            aria-controls={detailsId}
            onClick={() => setSelectedStage(index)}
          >
            <Icon size={16} />
            <span>{label}</span>
            <span className={styles.stageNumber}>0{index + 1}</span>
          </button>
        ))}
      </div>

      <section
        id={detailsId}
        className={styles.details}
        aria-label={`${stage.label} search settings`}
      >
        <div className={styles.detailHeading}>
          <h3>{stage.label} in your search</h3>
          {onStepChange && (
            <button
              type="button"
              onClick={() => onStepChange(selectedStage)}
              className={styles.edit}
            >
              Edit <ArrowUpRight size={14} />
            </button>
          )}
        </div>
        <p className={styles.hint}>{stage.hint}</p>
        <dl>
          {details.map(([label, value]) => (
            <div key={label} className={styles.detailRow}>
              <dt>{label}</dt>
              <dd title={value}>
                {value}
              </dd>
            </div>
          ))}
        </dl>
      </section>
      <footer className={styles.footer}>
        Search blueprint · Results appear after you run the pipeline.
      </footer>
    </aside>
  );
}
