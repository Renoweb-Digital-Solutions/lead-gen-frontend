"use client";

import { useEffect, useId, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import {
  Area,
  AreaChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  Activity,
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  BarChart3,
  Bot,
  ChartNoAxesCombined,
  Clock3,
  Info,
  MessageSquare,
  RefreshCw,
  Users,
  UsersRound,
} from "lucide-react";
import { fetchAdminOverview } from "../lib/api";
import { date, initials, number, shortDate } from "./adminFormat";
import styles from "./admin.module.css";

const METRICS = [
  {
    key: "dau",
    title: "DAU",
    name: "Daily active customers",
    previous: "previous_dau",
    comparison: "vs yesterday · full day",
    icon: Activity,
    help: "Unique customers active today, since midnight India time. Today is still in progress.",
  },
  {
    key: "wau",
    title: "WAU",
    name: "Weekly active customers",
    previous: "previous_wau",
    comparison: "vs previous 7-day window",
    icon: UsersRound,
    help: "Unique customers active over the last 7 calendar days, including today, in India time.",
  },
  {
    key: "mau",
    title: "MAU",
    name: "Monthly active customers",
    previous: "previous_mau",
    comparison: "vs previous 30-day window",
    icon: Users,
    help: "Unique customers active over the last 30 calendar days, including today, in India time.",
  },
  {
    key: "stickiness",
    title: "DAU / MAU",
    name: "Monthly audience active today",
    icon: ChartNoAxesCombined,
    help: "Daily active customers divided by monthly active customers. Unavailable when MAU is zero.",
  },
];
const OUTCOMES = [
  { key: "completed", label: "Completed", color: "#4b6ff5" },
  { key: "empty", label: "Finished · no matches", color: "#55b7ae" },
  { key: "failed", label: "Failed", color: "#ee8494" },
  { key: "cancelled", label: "Cancelled", color: "#d6b171" },
  { key: "running", label: "In progress", color: "#b2a0e5" },
  { key: "unknown", label: "Other outcome", color: "#a9b5c8" },
];
const CHARTS = {
  active_users: "Active customers",
  runs: "Service runs",
  new_users: "New customers",
};

function Empty({ children }) {
  return (
    <div className={styles.empty}>
      <BarChart3 size={25} />
      <p>{children}</p>
    </div>
  );
}

function ChartTip({ active, payload, label }) {
  if (!active || !payload?.length) return null;
  return (
    <div className={styles.chartTooltip}>
      <span>
        {label?.includes?.("-") ? shortDate(label) : payload[0].name || label}
      </span>
      <strong>{number(payload[0].value)}</strong>
    </div>
  );
}

function Metric({ definition, metrics, comparisons, index, reduceMotion }) {
  const { key, icon: Icon } = definition;
  const value = metrics?.[key];
  const previous = metrics?.[definition.previous];
  const change =
    comparisons?.[key] && value !== undefined && previous !== undefined
      ? value - previous
      : null;
  return (
    <motion.article
      className={`${styles.metric} ${key === "mau" ? styles.metricFeatured : ""}`}
      initial={reduceMotion ? false : { opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: reduceMotion ? 0 : index * 0.045, duration: 0.3 }}
      whileHover={reduceMotion ? undefined : { y: -3 }}
    >
      <div className={styles.metricTop}>
        <abbr title={definition.help}>{definition.title}</abbr>
        <span className={styles.metricIcon}>
          <Icon size={16} />
        </span>
      </div>
      <strong className={styles.metricValue}>
        {number(value)}
        {key === "stickiness" && value !== null && value !== undefined
          ? "%"
          : ""}
      </strong>
      <p className={styles.metricName}>{definition.name}</p>
      <div className={styles.metricTrend}>
        {change !== null ? (
          <>
            <b data-negative={change < 0}>
              {change < 0 ? (
                <ArrowDownRight size={12} />
              ) : (
                <ArrowUpRight size={12} />
              )}
              {change > 0 ? "+" : ""}
              {number(change)}
            </b>
            <span>{definition.comparison}</span>
          </>
        ) : (
          <span>
            {key === "stickiness"
              ? "Share of monthly active customers"
              : metrics
                ? "Comparison needs more recorded history"
                : "Report unavailable"}
          </span>
        )}
      </div>
    </motion.article>
  );
}

export default function AdminOverview({
  refreshVersion,
  agents,
  directoryAvailable,
  tickets,
  ticketsAvailable,
  onNavigate,
}) {
  const [days, setDays] = useState(30);
  const [chart, setChart] = useState("active_users");
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  const reduceMotion = useReducedMotion();
  const gradient = `activity-${useId().replace(/:/g, "")}`;

  useEffect(() => {
    // # Analytics owns its request and failure state. A chart outage must not
    // # block support actions, the directory, feedback, or secret-free agents.
    const controller = new AbortController();
    let active = true;
    let timeout;
    const timer = window.setTimeout(async () => {
      setLoading(true);
      setError("");
      timeout = window.setTimeout(() => controller.abort(), 15000);
      try {
        const result = await fetchAdminOverview(days, controller.signal);
        if (active) setData(result);
      } catch (failure) {
        if (active)
          setError(
            failure.name === "AbortError"
              ? "The report took too long to respond. Please retry."
              : failure.message,
          );
      } finally {
        window.clearTimeout(timeout);
        if (active) setLoading(false);
      }
    }, 0);
    return () => {
      active = false;
      window.clearTimeout(timer);
      window.clearTimeout(timeout);
      controller.abort();
    };
  }, [days, refreshVersion, retry]);

  const matching = data?.period.days === days;
  const series = matching ? data.series : [];
  const outcomeRows = matching
    ? OUTCOMES.map((row) => ({ ...row, value: data.outcomes[row.key] })).filter(
        (row) => row.value > 0,
      )
    : [];
  const usage = matching
    ? [...data.tool_usage].sort((a, b) => b.users - a.users || b.runs - a.runs)
    : [];
  const usageMax = Math.max(1, ...usage.map((row) => row.users));
  const activeAgents = agents.filter(
    (agent) => agent.enabled && agent.active_key_count > 0,
  ).length;
  const openTickets = tickets.filter(
    (ticket) => !ticket.archived && ticket.status !== "closed",
  ).length;
  const hasChartData = series.some((row) => row[chart] > 0);

  return (
    <div className={styles.stack} aria-busy={loading}>
      <div className={styles.overviewToolbar}>
        <div className={styles.updated}>
          <span
            className={styles.liveDot}
            style={
              !data || error
                ? { background: "var(--admin-muted)", boxShadow: "none" }
                : undefined
            }
          />
          {data
            ? `${loading ? "Refreshing · last report" : "Last updated"} ${date(data.generated_at, true)} IST`
            : loading
              ? "Loading recorded platform activity"
              : "Activity report unavailable"}
        </div>
        <div
          className={styles.segmented}
          aria-label="Chart and run report period"
        >
          {[7, 30, 60].map((period) => (
            <button
              key={period}
              type="button"
              aria-pressed={days === period}
              onClick={() => setDays(period)}
            >
              {period} days
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div className={styles.error} role="alert">
          <span>
            {error}
            {data
              ? " The last matching report remains available."
              : " Account and support tools remain available."}
          </span>
          <button
            className={styles.textButton}
            onClick={() => setRetry((value) => value + 1)}
          >
            <RefreshCw size={13} />
            Try again
          </button>
        </div>
      )}

      <div className={styles.metricGrid}>
        {METRICS.map((definition, index) =>
          !data && loading ? (
            <div
              key={definition.key}
              className={styles.skeleton}
              aria-label={`Loading ${definition.title}`}
            />
          ) : (
            <Metric
              key={definition.key}
              definition={definition}
              metrics={data?.metrics}
              comparisons={data?.coverage.comparisons_available}
              index={index}
              reduceMotion={reduceMotion}
            />
          ),
        )}
      </div>

      <div className={styles.chartGrid}>
        <section className={styles.panel}>
          <div className={styles.panelHead}>
            <div>
              <h2 className={styles.panelTitle}>Activity over time</h2>
              <p className={styles.panelDescription}>
                Daily customer activity and acquisition · India time
              </p>
            </div>
            <div
              className={styles.segmented}
              aria-label="Activity chart metric"
            >
              {Object.entries(CHARTS).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  aria-pressed={chart === key}
                  onClick={() => setChart(key)}
                >
                  {label === "Active customers"
                    ? "Customers"
                    : label === "Service runs"
                      ? "Runs"
                      : "Signups"}
                </button>
              ))}
            </div>
          </div>
          <div className={styles.panelBody}>
            <div className={styles.chartLegend}>
              <span className={styles.legendDot} />
              {CHARTS[chart]}
              <span className={styles.muted}>
                · Last {days} days, including today
              </span>
            </div>
            {!matching ? (
              <div className={styles.empty}>
                {loading
                  ? "Loading the selected period…"
                  : "The selected period is unavailable."}
              </div>
            ) : !hasChartData ? (
              <Empty>
                No {CHARTS[chart].toLowerCase()} recorded during this period.
              </Empty>
            ) : (
              <div
                className={styles.chart}
                role="img"
                aria-label={`${CHARTS[chart]} per day for the last ${days} days. Hover or focus the chart to inspect values.`}
              >
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart
                    data={series}
                    margin={{ top: 18, right: 8, bottom: 0, left: -22 }}
                    accessibilityLayer
                  >
                    <defs>
                      <linearGradient id={gradient} x1="0" y1="0" x2="0" y2="1">
                        <stop
                          offset="0%"
                          stopColor="#5274fb"
                          stopOpacity={0.22}
                        />
                        <stop
                          offset="100%"
                          stopColor="#5274fb"
                          stopOpacity={0.01}
                        />
                      </linearGradient>
                    </defs>
                    <CartesianGrid
                      vertical={false}
                      stroke="var(--admin-border)"
                      strokeDasharray="4 5"
                    />
                    <XAxis
                      dataKey="date"
                      tickFormatter={shortDate}
                      minTickGap={45}
                      axisLine={false}
                      tickLine={false}
                      tick={{ fill: "var(--admin-muted)", fontSize: 12 }}
                      dy={9}
                    />
                    <YAxis
                      allowDecimals={false}
                      axisLine={false}
                      tickLine={false}
                      tick={{ fill: "var(--admin-muted)", fontSize: 12 }}
                    />
                    <Tooltip
                      content={<ChartTip />}
                      cursor={{
                        stroke: "var(--admin-accent)",
                        strokeDasharray: "3 4",
                        strokeOpacity: 0.35,
                      }}
                    />
                    <Area
                      type="monotone"
                      dataKey={chart}
                      name={CHARTS[chart]}
                      stroke="#5274fb"
                      strokeWidth={2.5}
                      fill={`url(#${gradient})`}
                      activeDot={{
                        r: 5,
                        strokeWidth: 3,
                        stroke: "var(--admin-panel)",
                      }}
                      isAnimationActive={!reduceMotion}
                      animationDuration={450}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>
          <div className={styles.panelFooter}>
            {data
              ? `${number(data.accounts.customers)} registered customers · ${number(data.accounts.new_today)} joined today`
              : "Customer totals will appear when the report loads."}{" "}
            · Admins and agents excluded
          </div>
        </section>

        <section className={styles.panel}>
          <div className={styles.panelHead}>
            <div>
              <h2 className={styles.panelTitle}>Run health</h2>
              <p className={styles.panelDescription}>
                Actual service outcomes · Last {days} days
              </p>
            </div>
            <span className={styles.metricIcon}>
              <Activity size={16} />
            </span>
          </div>
          {!matching || !outcomeRows.length ? (
            <Empty>
              {!matching
                ? loading
                  ? "Loading run outcomes…"
                  : "Run outcomes are unavailable for this period."
                : "No service runs recorded in this period."}
            </Empty>
          ) : (
            <>
              <div className={styles.donut}>
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart accessibilityLayer>
                    <Pie
                      data={outcomeRows}
                      dataKey="value"
                      nameKey="label"
                      innerRadius={62}
                      outerRadius={78}
                      paddingAngle={outcomeRows.length > 1 ? 4 : 0}
                      stroke="none"
                      cornerRadius={4}
                      isAnimationActive={!reduceMotion}
                      animationDuration={450}
                    >
                      {outcomeRows.map((row) => (
                        <Cell key={row.key} fill={row.color} />
                      ))}
                    </Pie>
                    <Tooltip content={<ChartTip />} />
                  </PieChart>
                </ResponsiveContainer>
                <div className={styles.donutCenter}>
                  <strong>
                    {number(data.outcomes.completion_rate)}
                    {data.outcomes.completion_rate !== null ? "%" : ""}
                  </strong>
                  <span>Completion rate</span>
                </div>
              </div>
              <div className={styles.outcomeList}>
                {outcomeRows.map((row) => (
                  <div key={row.key}>
                    <span>
                      <i
                        className={styles.dot}
                        style={{ background: row.color }}
                      />
                      {row.label}
                    </span>
                    <strong>{number(row.value)}</strong>
                  </div>
                ))}
              </div>
            </>
          )}
          <div className={styles.panelFooter}>
            Completed and empty runs ÷ finished runs. In-progress and unknown
            outcomes are excluded from the rate.
          </div>
        </section>
      </div>

      <div className={styles.bottomGrid}>
        <section className={styles.panel}>
          <div className={styles.panelHead}>
            <div>
              <h2 className={styles.panelTitle}>Tool adoption</h2>
              <p className={styles.panelDescription}>
                Unique active customers by tool · Last {days} days
              </p>
            </div>
            <button
              className={styles.textButton}
              onClick={() => onNavigate("analytics")}
            >
              Details <ArrowRight size={12} />
            </button>
          </div>
          <div className={styles.panelBody}>
            {!matching || !usage.some((row) => row.users > 0) ? (
              <Empty>
                {!matching
                  ? loading
                    ? "Loading tool adoption…"
                    : "Tool adoption is unavailable for this period."
                  : "Tool adoption appears after customers use a service."}
              </Empty>
            ) : (
              <div className={styles.usageList}>
                {usage.map((row) => (
                  <div key={row.module}>
                    <div className={styles.usageHead}>
                      <strong>{row.label}</strong>
                      <span>
                        {number(row.users)} customers · {number(row.runs)} runs
                      </span>
                    </div>
                    <div className={styles.usageTrack}>
                      <motion.div
                        className={styles.usageFill}
                        initial={false}
                        animate={{ width: `${(row.users / usageMax) * 100}%` }}
                        transition={{ duration: reduceMotion ? 0 : 0.45 }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>

        <section className={styles.panel}>
          <div className={styles.panelHead}>
            <div>
              <h2 className={styles.panelTitle}>Recently active</h2>
              <p className={styles.panelDescription}>
                Latest recorded activity for each customer
              </p>
            </div>
            <Clock3 size={15} className={styles.muted} />
          </div>
          <div className={styles.panelBody}>
            {!matching || !data.recent_activity.length ? (
              <Empty>
                {!matching
                  ? loading
                    ? "Loading recent activity…"
                    : "Recent activity is unavailable for this period."
                  : "No recent customer activity recorded."}
              </Empty>
            ) : (
              <div className={styles.activityList}>
                {data.recent_activity.map((row) => (
                  <div className={styles.activityItem} key={row.user_id}>
                    <span className={styles.avatar}>
                      {initials(row.username)}
                    </span>
                    <div>
                      <strong>{row.username}</strong>
                      <small>
                        {row.source === "run" ? "Ran" : "Used"} {row.label}
                      </small>
                    </div>
                    <time dateTime={row.at} title={date(row.at, true)}>
                      {date(row.at)}
                    </time>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>

        <section className={styles.panel}>
          <div className={styles.panelHead}>
            <div>
              <h2 className={styles.panelTitle}>Operations</h2>
              <p className={styles.panelDescription}>
                Your platform, at a glance
              </p>
            </div>
          </div>
          <div className={styles.panelBody}>
            <div className={styles.queue}>
              <button
                className={styles.queueButton}
                onClick={() => onNavigate("users")}
              >
                <span className={styles.queueIcon}>
                  <Users size={16} />
                </span>
                <span>
                  <strong>{number(data?.accounts.customers)} customers</strong>
                  <small>
                    {data
                      ? `${number(data.accounts.suspended_customers)} suspended · ${number(data.accounts.admins)} admins`
                      : "Open the customer directory"}
                  </small>
                </span>
                <ArrowRight size={14} />
              </button>
              <button
                className={styles.queueButton}
                onClick={() => onNavigate("agents")}
              >
                <span className={styles.queueIcon}>
                  <Bot size={16} />
                </span>
                <span>
                  <strong>
                    {directoryAvailable ? number(activeAgents) : "—"} active
                    agents
                  </strong>
                  <small>
                    {directoryAvailable
                      ? `${number(agents.length)} registered · API key access`
                      : "Agent details are unavailable"}
                  </small>
                </span>
                <ArrowRight size={14} />
              </button>
              <button
                className={styles.queueButton}
                onClick={() => onNavigate("tickets")}
              >
                <span className={styles.queueIcon}>
                  <MessageSquare size={16} />
                </span>
                <span>
                  <strong>
                    {ticketsAvailable ? number(openTickets) : "—"} open tickets
                  </strong>
                  <small>
                    {ticketsAvailable
                      ? "Unarchived tickets awaiting closure"
                      : "Support details are unavailable"}
                  </small>
                </span>
                <ArrowRight size={14} />
              </button>
            </div>
          </div>
        </section>
      </div>

      <div className={styles.sourceNote}>
        <Info size={14} />
        <details>
          <summary>How to read these numbers</summary>
          <p>
            {data?.coverage.definition ||
              "Activity counts unique customers with recorded interactions or service runs. Admin and agent activity is excluded."}{" "}
            {data?.coverage.windows ||
              "DAU is today, WAU is 7 calendar days, and MAU is 30 calendar days, including today in India time."}{" "}
            Today is partial; the DAU comparison uses the full previous day.{" "}
            {data?.coverage.history_note}{" "}
            {data?.coverage.interaction_tracking_started_at
              ? `Interaction records start ${date(data.coverage.interaction_tracking_started_at)}.`
              : data
                ? "No interaction history has been recorded yet; server run evidence is used where available."
                : "Activity history is unavailable until the report loads."}{" "}
            Changes show absolute customer counts, not percentages.
          </p>
        </details>
      </div>
    </div>
  );
}
