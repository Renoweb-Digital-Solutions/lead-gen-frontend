"use client";

import { Activity, Bot, Calendar, KeyRound } from "lucide-react";

const SERVICE_LABELS = {
  leads: "LeadGen",
  google_maps: "Google Maps",
  b2b: "B2B scraper",
  investors: "Investor data",
  instagram: "Instagram",
};

function displayDate(value) {
  if (!value) return "Unavailable";
  return new Date(value).toLocaleDateString(undefined, {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

export default function AgentAccounts({ agents, available }) {
  // # Service accounts have their own presentation so nobody mistakes their
  // # API access for a human login or tries human email/suspension actions.
  return (
    <section
      aria-labelledby="agent-accounts-heading"
      className="border-b border-violet-500/20 bg-violet-500/5 p-6"
    >
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2
            id="agent-accounts-heading"
            className="flex items-center gap-2 text-lg font-semibold text-[var(--rw-text)]"
          >
            <Bot aria-hidden="true" className="h-5 w-5 text-violet-500" />
            Agent accounts
          </h2>
          <p className="mt-1 text-sm text-[var(--rw-text-muted)]">
            Automated accounts that use our tools through API keys.
          </p>
        </div>
        <span className="rounded-full border border-violet-500/20 bg-violet-500/10 px-3 py-1 text-sm font-semibold text-violet-500">
          {available
            ? `${agents.length} ${agents.length === 1 ? "agent" : "agents"}`
            : "Unavailable"}
        </span>
      </div>

      {/* # An older backend omits agents entirely. Explain the missing data
          instead of claiming that the configured service account does not exist. */}
      {!available ? (
        <p role="status" className="text-sm text-[var(--rw-text-muted)]">
          Agent account details are unavailable. Restart or deploy the updated
          backend, then refresh this page.
        </p>
      ) : agents.length === 0 ? (
        <p className="text-sm text-[var(--rw-text-muted)]">
          No agent accounts have been registered.
        </p>
      ) : (
        <div className="grid gap-4 xl:grid-cols-2">
          {agents.map((agent) => {
            const hasAccess = agent.enabled && agent.active_key_count > 0;
            const accessLabel = !agent.enabled
              ? "Access disabled"
              : hasAccess
                ? "Access enabled"
                : "No active key";

            return (
              <article
                key={agent.id}
                className="rounded-xl border border-violet-500/25 bg-[var(--rw-surface)] p-5 shadow-sm"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-violet-500/10 text-violet-500">
                      <Bot aria-hidden="true" className="h-6 w-6" />
                    </div>
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-semibold text-[var(--rw-text)]">
                          {agent.name}
                        </h3>
                        <span className="rounded border border-violet-500/25 bg-violet-500/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-violet-500">
                          Agent
                        </span>
                      </div>
                      <p className="mt-1 flex items-center gap-1.5 text-xs text-[var(--rw-text-muted)]">
                        <KeyRound aria-hidden="true" className="h-3.5 w-3.5" />
                        API key only
                      </p>
                    </div>
                  </div>
                  <span
                    className={`rounded-full px-2.5 py-1 text-xs font-semibold ${
                      hasAccess
                        ? "bg-emerald-500/10 text-emerald-600"
                        : "bg-amber-500/10 text-amber-600"
                    }`}
                  >
                    {accessLabel}
                  </span>
                </div>

                <p className="mt-4 text-sm font-semibold text-[var(--rw-text)]">
                  {agent.max_leads_per_run} leads per run
                  <span className="ml-2 font-normal text-[var(--rw-text-muted)]">
                    No daily cap
                  </span>
                </p>
                <div className="mt-3 flex flex-wrap gap-2" aria-label="Allowed tools">
                  {agent.services.length > 0 ? (
                    agent.services.map((service) => (
                      <span
                        key={service}
                        className="rounded-md border border-[var(--rw-border)] bg-[var(--rw-surface-hover)] px-2 py-1 text-xs font-medium text-[var(--rw-text)]"
                      >
                        {SERVICE_LABELS[service] || service}
                      </span>
                    ))
                  ) : (
                    <span className="text-xs text-[var(--rw-text-muted)]">
                      No tools available through an active key.
                    </span>
                  )}
                </div>

                <div className="mt-4 flex flex-wrap gap-x-5 gap-y-2 border-t border-[var(--rw-border)] pt-3 text-xs text-[var(--rw-text-muted)]">
                  <span className="flex items-center gap-1.5">
                    <Calendar aria-hidden="true" className="h-3.5 w-3.5" />
                    Added {displayDate(agent.created_at)}
                  </span>
                  <span>
                    {agent.active_key_count} active {agent.active_key_count === 1 ? "key" : "keys"}
                  </span>
                  {agent.key_expires_at && (
                    <span>Key access expires {displayDate(agent.key_expires_at)}</span>
                  )}
                </div>

                {/* # Use the canonical agent job history, without exposing leads,
                    provider diagnostics, API secrets, or their stored hashes. */}
                <details className="mt-4 border-t border-[var(--rw-border)] pt-3">
                  <summary className="cursor-pointer text-sm font-medium text-[var(--rw-text)]">
                    <Activity aria-hidden="true" className="mr-1.5 inline h-4 w-4" />
                    {agent.total_runs} {agent.total_runs === 1 ? "run" : "runs"}
                    <span className="ml-2 font-normal text-[var(--rw-text-muted)]">
                      Recent activity
                    </span>
                  </summary>
                  {agent.recent_runs.length === 0 ? (
                    <p className="mt-3 text-sm text-[var(--rw-text-muted)]">
                      No API runs have been started yet.
                    </p>
                  ) : (
                    <ul className="mt-3 space-y-2" aria-label="Latest five agent runs">
                      {agent.recent_runs.map((run) => (
                        <li
                          key={run.id}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[var(--rw-surface-hover)] px-3 py-2 text-xs"
                        >
                          <span className="font-medium text-[var(--rw-text)]">
                            {SERVICE_LABELS[run.service] || run.service}
                          </span>
                          <span className="text-[var(--rw-text-muted)]">
                            {run.delivered}/{run.requested} leads · {displayDate(run.created_at)}
                          </span>
                          <span className="capitalize text-[var(--rw-text)]">
                            {run.status}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </details>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
