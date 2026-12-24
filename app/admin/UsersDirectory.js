"use client";

import { Fragment, useMemo, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
  Activity,
  Ban,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Mail,
  Search,
  ShieldCheck,
  Unlock,
  Users,
} from "lucide-react";
import { date, initials, number, RUN_LABELS, status } from "./adminFormat";
import styles from "./admin.module.css";

function Runs({ user }) {
  const [page, setPage] = useState(1);
  const runs = user.runs || [];
  const pages = Math.max(1, Math.ceil(runs.length / 5));
  const current = Math.min(page, pages);
  return (
    <div className={styles.runDetails}>
      <div>
        <div className={styles.runsHeading}>
          Recorded run history for {user.username}
        </div>
        {!runs.length ? (
          <div className={styles.empty}>
            No service runs recorded for this account yet.
          </div>
        ) : (
          <>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>Service</th>
                  <th>Outcome</th>
                  <th>Started · IST</th>
                </tr>
              </thead>
              <tbody>
                {runs
                  .slice((current - 1) * 5, current * 5)
                  .map((run, index) => (
                    <tr key={run._id || index}>
                      <td>
                        {RUN_LABELS[run.type] ||
                          run.type?.replaceAll("_", " ") ||
                          "Unknown"}
                      </td>
                      <td>
                        <span className={styles.badge} data-state={run.status}>
                          {status(run.status)}
                        </span>
                      </td>
                      <td className={styles.muted}>
                        {date(run.created_at, true)}
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
            {pages > 1 && (
              <div className={styles.pagination}>
                <span>{number(runs.length)} recorded runs</span>
                <div>
                  <button
                    className={styles.iconButton}
                    onClick={() => setPage(current - 1)}
                    disabled={current === 1}
                    aria-label="Previous run page"
                  >
                    <ChevronLeft size={14} />
                  </button>
                  <span>
                    {current} / {pages}
                  </span>
                  <button
                    className={styles.iconButton}
                    onClick={() => setPage(current + 1)}
                    disabled={current === pages}
                    aria-label="Next run page"
                  >
                    <ChevronRight size={14} />
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

export default function UsersDirectory({ users, onEmail, onAccountAction }) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("all");
  const [sort, setSort] = useState("newest");
  const [page, setPage] = useState(1);
  const [expanded, setExpanded] = useState(null);
  const reduced = useReducedMotion();
  const customers = users.filter((user) => !user.is_admin);
  const suspended = customers.filter((user) => user.is_suspended).length;
  const runCount = customers.reduce(
    (sum, user) => sum + (user.runs?.length || 0),
    0,
  );
  const filtered = useMemo(() => {
    // # Filters inspect only account metadata already authorized for this admin.
    // # Agent identities remain in their own view and never enter human actions.
    const needle = query.trim().toLowerCase();
    const list = users.filter(
      (user) =>
        `${user.username} ${user.email || ""}`.toLowerCase().includes(needle) &&
        (filter === "all" ||
          (filter === "customers" && !user.is_admin) ||
          (filter === "admins" && user.is_admin) ||
          (filter === "suspended" && user.is_suspended)),
    );
    const byName = (a, b) => (a.username || "").localeCompare(b.username || "");
    const joined = (user) => new Date(user.created_at || 0).getTime() || 0;
    const sorts = {
      newest: (a, b) => joined(b) - joined(a),
      oldest: (a, b) => joined(a) - joined(b),
      name: byName,
      runs: (a, b) =>
        (b.runs?.length || 0) - (a.runs?.length || 0) || byName(a, b),
    };
    return list.sort(sorts[sort]);
  }, [users, query, filter, sort]);
  const pages = Math.max(1, Math.ceil(filtered.length / 10));
  const current = Math.min(page, pages);
  const visible = filtered.slice((current - 1) * 10, current * 10);

  return (
    <div className={styles.stack}>
      <div className={styles.directoryStats}>
        {[
          {
            value: customers.length,
            label: "Registered customers",
            icon: Users,
          },
          {
            value: suspended,
            label: "Suspended customer accounts",
            icon: ShieldCheck,
          },
          {
            value: runCount,
            label: "Recorded customer runs · all time",
            icon: Activity,
          },
        ].map(({ value, label, icon: Icon }) => (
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
      <section className={styles.panel} aria-label="Human account directory">
        <div className={styles.directoryTools}>
          <label className={styles.search}>
            <Search size={16} />
            <span className={styles.srOnly}>Search username or email</span>
            <input
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setPage(1);
              }}
              placeholder="Find a customer or email…"
            />
          </label>
          <div className={styles.filters}>
            <label>
              <span className={styles.srOnly}>Account filter</span>
              <select
                className={styles.select}
                value={filter}
                onChange={(event) => {
                  setFilter(event.target.value);
                  setPage(1);
                }}
              >
                <option value="all">All human accounts</option>
                <option value="customers">Customers</option>
                <option value="admins">Administrators</option>
                <option value="suspended">Suspended</option>
              </select>
            </label>
            <label>
              <span className={styles.srOnly}>Sort accounts</span>
              <select
                className={styles.select}
                value={sort}
                onChange={(event) => {
                  setSort(event.target.value);
                  setPage(1);
                }}
              >
                <option value="newest">Newest first</option>
                <option value="oldest">Oldest first</option>
                <option value="runs">Most runs</option>
                <option value="name">Name A–Z</option>
              </select>
            </label>
            <span className={styles.badge}>
              {number(filtered.length)} accounts
            </span>
          </div>
        </div>
        <div className={styles.tableWrap}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th>Account</th>
                <th>Access</th>
                <th>Joined · IST</th>
                <th>Service runs</th>
                <th style={{ textAlign: "right" }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {!visible.length ? (
                <tr>
                  <td colSpan={5}>
                    <div className={styles.empty}>
                      <Search size={23} />
                      <p>
                        {query || filter !== "all"
                          ? "No accounts match these filters."
                          : "No human accounts have been registered yet."}
                      </p>
                    </div>
                  </td>
                </tr>
              ) : (
                visible.map((user) => {
                  const isExpanded = expanded === user._id;
                  return (
                    <Fragment key={user._id}>
                      <tr>
                        <td>
                          <div className={styles.userIdentity}>
                            <span className={styles.avatar}>
                              {initials(user.username)}
                            </span>
                            <div>
                              <strong>
                                {user.username}{" "}
                                {user.is_admin && (
                                  <span
                                    className={styles.badge}
                                    data-state="admin"
                                  >
                                    Admin
                                  </span>
                                )}
                              </strong>
                              <small title={user.email || undefined}>
                                {user.email || "No email address"}
                              </small>
                            </div>
                          </div>
                        </td>
                        <td>
                          <span
                            className={styles.badge}
                            data-state={
                              user.is_suspended ? "suspended" : "active"
                            }
                          >
                            <span
                              className={styles.dot}
                              style={{ background: "currentColor" }}
                            />
                            {user.is_suspended ? "Suspended" : "Enabled"}
                          </span>
                        </td>
                        <td className={styles.muted}>
                          {date(user.created_at)}
                        </td>
                        <td>
                          <strong>{number(user.runs?.length || 0)}</strong>
                          <small
                            className={styles.muted}
                            style={{ display: "block", marginTop: 3 }}
                          >
                            {user.runs?.length
                              ? `Last: ${date(user.runs[0].created_at)}`
                              : "No recorded runs"}
                          </small>
                        </td>
                        <td>
                          <div className={styles.rowActions}>
                            <button
                              className={styles.iconButton}
                              onClick={() => onEmail(user)}
                              disabled={!user.email}
                              title={
                                user.email
                                  ? `Email ${user.username}`
                                  : "No email address"
                              }
                              aria-label={`Email ${user.username}`}
                            >
                              <Mail size={14} />
                            </button>
                            <button
                              className={styles.iconButton}
                              data-danger={!user.is_suspended}
                              onClick={() => onAccountAction(user)}
                              disabled={user.is_admin}
                              title={
                                user.is_admin
                                  ? "Administrator access cannot be suspended here"
                                  : user.is_suspended
                                    ? "Restore account access"
                                    : "Suspend account access"
                              }
                              aria-label={`${user.is_suspended ? "Restore" : "Suspend"} ${user.username}`}
                            >
                              {user.is_suspended ? (
                                <Unlock size={14} />
                              ) : (
                                <Ban size={14} />
                              )}
                            </button>
                            <button
                              className={styles.button}
                              onClick={() =>
                                setExpanded(isExpanded ? null : user._id)
                              }
                              aria-expanded={isExpanded}
                              aria-controls={`runs-${user._id}`}
                            >
                              Runs{" "}
                              <motion.span
                                style={{ display: "inline-flex" }}
                                animate={{ rotate: isExpanded ? 180 : 0 }}
                                transition={{ duration: reduced ? 0 : 0.2 }}
                              >
                                <ChevronDown size={13} />
                              </motion.span>
                            </button>
                          </div>
                        </td>
                      </tr>
                      <AnimatePresence initial={false}>
                        {isExpanded && (
                          <tr id={`runs-${user._id}`}>
                            <td
                              colSpan={5}
                              style={{
                                padding: "0 20px 18px",
                                background: "var(--admin-soft)",
                              }}
                            >
                              <motion.div
                                initial={
                                  reduced ? false : { height: 0, opacity: 0 }
                                }
                                animate={{ height: "auto", opacity: 1 }}
                                exit={{ height: 0, opacity: 0 }}
                                transition={{ duration: reduced ? 0 : 0.22 }}
                                style={{ overflow: "hidden" }}
                              >
                                <Runs user={user} />
                              </motion.div>
                            </td>
                          </tr>
                        )}
                      </AnimatePresence>
                    </Fragment>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
        <div className={styles.pagination}>
          <span>
            {filtered.length
              ? `Showing ${(current - 1) * 10 + 1}–${Math.min(current * 10, filtered.length)} of ${number(filtered.length)} accounts`
              : "0 matching accounts"}
          </span>
          <div>
            <button
              className={styles.iconButton}
              onClick={() => setPage(current - 1)}
              disabled={current === 1}
              aria-label="Previous account page"
            >
              <ChevronLeft size={15} />
            </button>
            <span>
              Page {current} of {pages}
            </span>
            <button
              className={styles.iconButton}
              onClick={() => setPage(current + 1)}
              disabled={current === pages}
              aria-label="Next account page"
            >
              <ChevronRight size={15} />
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
