"use client";

import { motion, useReducedMotion } from "framer-motion";
import { Activity, Bot, KeyRound, ShieldCheck } from "lucide-react";
import { date, number, SERVICE_LABELS, status } from "./adminFormat";
import styles from "./admin.module.css";

export default function AgentAccounts({ agents, available }) {
  const reduced = useReducedMotion();
  const active = agents.filter(
    (agent) => agent.enabled && agent.active_key_count > 0,
  ).length;
  const keys = agents.reduce((sum, agent) => sum + agent.active_key_count, 0);
  const runs = agents.reduce((sum, agent) => sum + agent.total_runs, 0);

  // # Keep agent identities visibly separate from humans, with explicit text
  // # badges. These summaries contain status/permissions, never key material.
  if (!available)
    return (
      <div className={styles.error} role="status">
        Agent details are unavailable from this backend. Restart or deploy the
        updated backend, then refresh.
      </div>
    );

  return (
    <div className={styles.stack}>
      <div className={styles.directoryStats}>
        {[
          { label: "Agents with API access", value: active, icon: Bot },
          { label: "Active API keys", value: keys, icon: KeyRound },
          {
            label: "Recorded API runs · all time",
            value: runs,
            icon: Activity,
          },
        ].map(({ label, value, icon: Icon }) => (
          <div className={`${styles.panel} ${styles.smallStat}`} key={label}>
            <span className={styles.metricIcon}>
              <Icon size={17} />
            </span>
            <div>
              <strong>{number(value)}</strong>
              <small>{label}</small>
            </div>
          </div>
        ))}
      </div>
      <div className={styles.agentIntro}>
        <span className={styles.eyebrow}>
          {number(agents.length)} registered service{" "}
          {agents.length === 1 ? "account" : "accounts"}
        </span>
        <span className={styles.badge} data-state="agent">
          <ShieldCheck size={12} />
          API key authentication
        </span>
      </div>
      {!agents.length ? (
        <section className={styles.panel}>
          <div className={styles.empty}>
            <Bot size={27} />
            <p>No agent accounts have been registered yet.</p>
          </div>
        </section>
      ) : (
        <div className={styles.agentGrid}>
          {agents.map((agent, index) => {
            const enabled = agent.enabled && agent.active_key_count > 0;
            const access = !agent.enabled
              ? "Access disabled"
              : enabled
                ? "Access enabled"
                : "Key unavailable";
            return (
              <motion.article
                key={agent.id}
                className={`${styles.panel} ${styles.agentCard}`}
                initial={reduced ? false : { opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{
                  duration: reduced ? 0 : 0.3,
                  delay: reduced ? 0 : index * 0.05,
                }}
              >
                <div className={styles.panelBody}>
                  <div className={styles.agentHead}>
                    <div className={styles.agentName}>
                      <span className={styles.agentIcon}>
                        <Bot size={25} />
                      </span>
                      <div>
                        <h3>{agent.name}</h3>
                        <p>
                          <KeyRound size={12} />
                          API key only{" "}
                          <span className={styles.badge} data-state="agent">
                            Agent
                          </span>
                        </p>
                      </div>
                    </div>
                    <span
                      className={styles.badge}
                      data-state={enabled ? "active" : "suspended"}
                    >
                      <i
                        className={styles.dot}
                        style={{ background: "currentColor" }}
                      />
                      {access}
                    </span>
                  </div>
                  <div className={styles.agentStats}>
                    <div>
                      <strong>{number(agent.max_leads_per_run)}</strong>
                      <span>Leads per run</span>
                    </div>
                    <div>
                      <strong>{number(agent.total_runs)}</strong>
                      <span>Recorded API runs</span>
                    </div>
                    <div>
                      <strong>{number(agent.active_key_count)}</strong>
                      <span>Active keys</span>
                    </div>
                  </div>
                  <span className={styles.eyebrow}>Permitted tools</span>
                  <div className={styles.toolChips}>
                    {agent.services.length ? (
                      agent.services.map((service) => (
                        <span className={styles.badge} key={service}>
                          {SERVICE_LABELS[service] || service}
                        </span>
                      ))
                    ) : (
                      <span className={styles.muted}>
                        No tools available through an active key.
                      </span>
                    )}
                  </div>
                  <dl className={styles.agentMetadata}>
                    <div>
                      <dt>Daily lead limit</dt>
                      <dd>No daily cap</dd>
                    </div>
                    <div>
                      <dt>Account added</dt>
                      <dd>{date(agent.created_at)}</dd>
                    </div>
                    <div>
                      <dt>Key access expires</dt>
                      <dd>{date(agent.key_expires_at)}</dd>
                    </div>
                  </dl>
                  <details className={styles.agentRuns}>
                    <summary>
                      Recent API activity{" "}
                      <span className={styles.muted}>· latest five runs</span>
                    </summary>
                    {!agent.recent_runs.length ? (
                      <div className={styles.empty} style={{ minHeight: 90 }}>
                        No API runs have been started yet.
                      </div>
                    ) : (
                      agent.recent_runs.map((run) => (
                        <div className={styles.agentRun} key={run.id}>
                          <div>
                            <strong>
                              {SERVICE_LABELS[run.service] || run.service}
                            </strong>
                            <small>{date(run.created_at, true)} IST</small>
                          </div>
                          <span className={styles.muted}>
                            {number(run.delivered)} / {number(run.requested)}{" "}
                            leads
                          </span>
                          <span
                            className={styles.badge}
                            data-state={run.status}
                          >
                            {status(run.status)}
                          </span>
                        </div>
                      ))
                    )}
                  </details>
                </div>
              </motion.article>
            );
          })}
        </div>
      )}
    </div>
  );
}
