"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AnimatePresence,
  MotionConfig,
  motion,
  useReducedMotion,
} from "framer-motion";
import {
  Activity,
  Bot,
  CalendarDays,
  ChartNoAxesCombined,
  ChevronRight,
  LayoutDashboard,
  LogOut,
  Mail,
  MessageCircleHeart,
  MessageSquare,
  Moon,
  RefreshCw,
  ShieldCheck,
  Sun,
  Tag,
  Users,
} from "lucide-react";
import { useSessionState } from "../hooks/useSessionState";
import {
  apiSuspendUser,
  apiUnsuspendUser,
  fetchAdminTickets,
  fetchAdminUsersAndRuns,
} from "../lib/api";
import CouponManager from "./CouponManager";
import AccountActionDialog from "./AccountActionDialog";
import AdminOverview from "./AdminOverview";
import AgentAccounts from "./AgentAccounts";
import BehaviourDashboard from "./BehaviourDashboard";
import EmailStudio from "./EmailStudio";
import FeedbackInbox from "./FeedbackInbox";
import TicketManager from "./TicketManager";
import UsersDirectory from "./UsersDirectory";
import { date } from "./adminFormat";
import styles from "./admin.module.css";

const VIEWS = [
  {
    id: "overview",
    label: "Overview",
    title: "Platform overview",
    description:
      "Track customer activity, service outcomes, and account operations.",
    icon: LayoutDashboard,
  },
  {
    id: "users",
    label: "Customers",
    title: "Customer directory",
    description:
      "Find accounts, understand their usage, and manage access from one place.",
    icon: Users,
  },
  {
    id: "agents",
    label: "Agent accounts",
    title: "Agent operations",
    description:
      "Clearly identified service accounts, permitted tools, and recorded API activity.",
    icon: Bot,
  },
  {
    id: "coupons",
    label: "Coupons",
    title: "Coupon management",
    description: "Create and manage promotional discounts and affiliate codes.",
    icon: Tag,
  },
  {
    id: "tickets",
    label: "Support",
    title: "Support inbox",
    description:
      "Review requests, manage ticket status, and follow through on customer issues.",
    icon: MessageSquare,
  },
  {
    id: "feedback",
    label: "Feedback",
    title: "Customer feedback",
    description:
      "Customer sentiment, product ideas, and useful signals from the people using Simpleads.",
    icon: MessageCircleHeart,
  },
  {
    id: "analytics",
    label: "Behavior analytics",
    title: "Customer behavior",
    description:
      "Explore tool adoption, search settings, customer actions, and where the journey stops.",
    icon: ChartNoAxesCombined,
  },
];

function ErrorNotice({ message, onRetry }) {
  return (
    <div className={styles.error} role="alert">
      <span>{message}</span>
      <button className={styles.textButton} onClick={onRetry}>
        <RefreshCw size={13} />
        Try again
      </button>
    </div>
  );
}

export default function AdminDashboard() {
  const router = useRouter();
  const reduceMotion = useReducedMotion();
  const [isDark, setIsDark] = useSessionState("renoweb-theme-dark", false);
  const [authorized, setAuthorized] = useState(false);
  const [activeTab, setActiveTab] = useState("overview");
  const [users, setUsers] = useState([]);
  const [agents, setAgents] = useState([]);
  const [tickets, setTickets] = useState([]);
  const [directoryLoaded, setDirectoryLoaded] = useState(false);
  const [ticketsLoaded, setTicketsLoaded] = useState(false);
  const [agentsAvailable, setAgentsAvailable] = useState(false);
  const [directoryError, setDirectoryError] = useState("");
  const [ticketError, setTicketError] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const [refreshVersion, setRefreshVersion] = useState(0);
  const [emailStudio, setEmailStudio] = useState(null);
  const [selectedUser, setSelectedUser] = useState(null);
  const [accountBusy, setAccountBusy] = useState(false);
  const [accountError, setAccountError] = useState("");
  const requestBusy = useRef(false);
  const currentRequest = useRef(null);
  const requestFollowup = useRef(false);
  const reload = useRef(null);
  const view = VIEWS.find((item) => item.id === activeTab);
  const openTickets = tickets.filter(
    (ticket) => !ticket.archived && ticket.status !== "closed",
  ).length;

  useEffect(() => {
    // # This client check controls navigation only. Every admin API independently
    // # verifies the signed session and role; an agent key cannot enter this flow.
    try {
      const token = localStorage.getItem("renoweb_jwt");
      const encoded = token
        ?.split(".")[1]
        ?.replace(/-/g, "+")
        .replace(/_/g, "/");
      const claims = JSON.parse(atob(encoded || ""));
      if (
        claims.is_admin !== true ||
        !claims.exp ||
        claims.exp * 1000 <= Date.now()
      )
        throw new Error("Session expired");
      setAuthorized(true);
    } catch {
      router.replace("/admin/login");
    }
  }, [router]);

  const loadData = useCallback(async () => {
    // # Separate results prevent a support outage from hiding the directory (or
    // # vice versa). Failed refreshes preserve the last good data with an alert.
    if (requestBusy.current) {
      // # Coalesce overlapping refreshes. A confirmed account/ticket mutation
      // # during an older read still gets a fresh server read immediately after.
      requestFollowup.current = true;
      return;
    }
    if (!localStorage.getItem("renoweb_jwt")) {
      router.replace("/admin/login");
      return;
    }
    requestBusy.current = true;
    setRefreshing(true);
    const controller = new AbortController();
    currentRequest.current = controller;
    const timeout = window.setTimeout(() => controller.abort(), 20000);
    try {
      const [directory, support] = await Promise.allSettled([
        fetchAdminUsersAndRuns(controller.signal),
        fetchAdminTickets(controller.signal),
      ]);
      if (
        [directory, support].some(
          (result) =>
            result.status === "rejected" &&
            [401, 403].includes(result.reason?.status),
        )
      ) {
        setAuthorized(false);
        router.replace("/admin/login");
        return;
      }
      if (directory.status === "fulfilled") {
        setUsers(directory.value.users || []);
        setAgents(
          Array.isArray(directory.value.agents) ? directory.value.agents : [],
        );
        setAgentsAvailable(Array.isArray(directory.value.agents));
        setDirectoryLoaded(true);
        setDirectoryError("");
      } else {
        setDirectoryError(
          directory.reason?.name === "AbortError"
            ? "The account directory took too long to respond. Please retry."
            : directory.reason?.message || "Account details are unavailable.",
        );
      }
      if (support.status === "fulfilled") {
        setTickets(support.value.tickets || []);
        setTicketsLoaded(true);
        setTicketError("");
      } else {
        setTicketError(
          support.reason?.name === "AbortError"
            ? "Support details took too long to respond. Please retry."
            : support.reason?.message || "Support details are unavailable.",
        );
      }
      setRefreshVersion((value) => value + 1);
    } finally {
      window.clearTimeout(timeout);
      currentRequest.current = null;
      requestBusy.current = false;
      setRefreshing(false);
      if (requestFollowup.current) {
        requestFollowup.current = false;
        window.setTimeout(() => reload.current?.(), 0);
      }
    }
  }, [router]);

  useEffect(() => {
    reload.current = loadData;
    return () => {
      reload.current = null;
    };
  }, [loadData]);

  useEffect(() => {
    if (!authorized) return;
    const initial = window.setTimeout(loadData, 0);
    const refresh = () => {
      if (document.visibilityState === "visible") loadData();
    };
    const interval = window.setInterval(refresh, 30000);
    window.addEventListener("focus", refresh);
    return () => {
      window.clearTimeout(initial);
      window.clearInterval(interval);
      window.removeEventListener("focus", refresh);
      currentRequest.current?.abort();
    };
  }, [authorized, loadData]);

  const logout = () => {
    localStorage.removeItem("renoweb_jwt");
    router.push("/admin/login");
  };

  const confirmAccountAction = async (reason) => {
    if (!selectedUser || accountBusy) return;
    setAccountBusy(true);
    setAccountError("");
    try {
      if (selectedUser.is_suspended) await apiUnsuspendUser(selectedUser._id);
      else await apiSuspendUser(selectedUser._id, reason);
      setSelectedUser(null);
      // # Reflect the confirmed mutation immediately, then refresh server truth.
      setUsers((previous) =>
        previous.map((user) =>
          user._id === selectedUser._id
            ? { ...user, is_suspended: !selectedUser.is_suspended }
            : user,
        ),
      );
      loadData();
    } catch (failure) {
      setAccountError(
        failure.message || "Account access could not be updated.",
      );
    } finally {
      setAccountBusy(false);
    }
  };

  if (!authorized)
    return (
      <div className={styles.boot}>
        <ShieldCheck size={26} aria-label="Checking administrator session" />
      </div>
    );

  return (
    <MotionConfig reducedMotion="user">
      <div
        className={styles.shell}
        data-theme={isDark ? "dark" : "light"}
        style={{ colorScheme: isDark ? "dark" : "light" }}
      >
        <aside className={styles.sidebar}>
          <div className={styles.brand}>
            <span className={styles.brandMark}>s</span>
            <div>
              <strong>
                simpleads<span style={{ color: "#7794ff" }}>.</span>
              </strong>
              <small>Administration</small>
            </div>
          </div>
          <div className={styles.workspace}>
            <div className={styles.workspaceIcon}>
              <Activity size={15} />
            </div>
            <div>
              <strong>Platform workspace</strong>
              <span>Customer & service operations</span>
            </div>
          </div>
          <p className={styles.navLabel}>Workspace</p>
          <nav className={styles.nav} aria-label="Administration views">
            {VIEWS.map(({ id, label, icon: Icon }) => {
              const count =
                id === "users" && directoryLoaded && !directoryError
                  ? users.filter((user) => !user.is_admin).length
                  : id === "agents" && agentsAvailable && !directoryError
                    ? agents.length
                    : id === "tickets" && ticketsLoaded && !ticketError
                      ? openTickets
                      : null;
              return (
                <button
                  key={id}
                  className={styles.navButton}
                  onClick={() => setActiveTab(id)}
                  aria-current={activeTab === id ? "page" : undefined}
                >
                  {activeTab === id && (
                    <motion.div
                      className={styles.navActive}
                      layoutId="admin-navigation"
                      transition={
                        reduceMotion
                          ? { duration: 0 }
                          : { type: "spring", stiffness: 430, damping: 35 }
                      }
                    />
                  )}
                  <Icon size={17} />
                  <span>{label}</span>
                  {count !== null && (
                    <span className={styles.navBadge}>{count}</span>
                  )}
                </button>
              );
            })}
          </nav>
          <div className={styles.sidebarFoot}>
            <div className={styles.adminIdentity}>
              <span className={styles.adminAvatar}>
                <ShieldCheck size={17} />
              </span>
              <div>
                <strong>Administrator</strong>
                <small>Restricted workspace</small>
              </div>
            </div>
            <button className={styles.logout} onClick={logout}>
              <LogOut size={15} />
              Sign out
            </button>
          </div>
        </aside>

        <main className={styles.main}>
          <div className={styles.topbar}>
            <div className={styles.breadcrumb}>
              <span>Workspace</span>
              <ChevronRight size={12} />
              <strong>{view.label}</strong>
            </div>
            <div className={styles.topActions}>
              <button
                className={styles.primaryButton}
                onClick={() => setEmailStudio({})}
                title="Open email studio"
              >
                <Mail size={14} />
                <span className={styles.buttonLabel}>Email studio</span>
              </button>
              <button
                className={styles.iconButton}
                onClick={() => setIsDark(!isDark)}
                aria-label={`Switch to ${isDark ? "light" : "dark"} theme`}
                aria-pressed={isDark}
              >
                {isDark ? <Sun size={16} /> : <Moon size={16} />}
              </button>
              <button
                className={styles.iconButton}
                onClick={loadData}
                disabled={refreshing}
                aria-label="Refresh platform data"
              >
                <RefreshCw
                  size={15}
                  className={refreshing ? styles.spin : ""}
                />
              </button>
            </div>
          </div>
          <div className={styles.heading}>
            <div>
              <span className={styles.eyebrow}>Simpleads / {view.label}</span>
              <h1 className={styles.title}>{view.title}</h1>
              <p className={styles.subtitle}>{view.description}</p>
            </div>
            <span className={styles.datePill}>
              <CalendarDays size={13} />
              {date(new Date().toISOString())} · IST
            </span>
          </div>

          {/* # The overview has an independent analytics request. Administration
              remains usable even if activity aggregation is temporarily down. */}
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={activeTab}
              initial={reduceMotion ? false : { opacity: 0, y: 9 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: reduceMotion ? 0 : -5 }}
              transition={{ duration: reduceMotion ? 0 : 0.18 }}
              className={styles.stack}
            >
              {activeTab === "overview" && (
                <AdminOverview
                  refreshVersion={refreshVersion}
                  agents={agents}
                  directoryAvailable={
                    directoryLoaded && agentsAvailable && !directoryError
                  }
                  tickets={tickets}
                  ticketsAvailable={ticketsLoaded && !ticketError}
                  onNavigate={setActiveTab}
                />
              )}
              {(activeTab === "users" || activeTab === "agents") &&
                directoryError && (
                  <ErrorNotice message={directoryError} onRetry={loadData} />
                )}
              {activeTab === "users" &&
                (directoryLoaded ? (
                  <UsersDirectory
                    users={users}
                    onEmail={(user) => setEmailStudio({ user })}
                    onAccountAction={(user) => {
                      setAccountError("");
                      setSelectedUser(user);
                    }}
                  />
                ) : (
                  !directoryError && (
                    <div
                      className={styles.skeleton}
                      style={{ height: 450 }}
                      aria-label="Loading account directory"
                    />
                  )
                ))}
              {activeTab === "agents" &&
                (directoryLoaded ? (
                  <AgentAccounts agents={agents} available={agentsAvailable} />
                ) : (
                  !directoryError && (
                    <div
                      className={styles.skeleton}
                      style={{ height: 350 }}
                      aria-label="Loading agent accounts"
                    />
                  )
                ))}
              {activeTab === "tickets" && (
                <>
                  {ticketError && (
                    <ErrorNotice message={ticketError} onRetry={loadData} />
                  )}
                  {ticketsLoaded ? (
                    <div className={styles.embedded}>
                      <TicketManager
                        tickets={tickets}
                        users={users}
                        isDark={isDark}
                        onTicketUpdated={(updated) => {
                          setTickets((previous) =>
                            previous.map((ticket) =>
                              ticket.id === updated.id ? updated : ticket,
                            ),
                          );
                          loadData();
                        }}
                        onFeedback={(user) =>
                          setEmailStudio({ type: "feedback", user })
                        }
                        onRefresh={loadData}
                      />
                    </div>
                  ) : (
                    !ticketError && (
                      <div
                        className={styles.skeleton}
                        style={{ height: 450 }}
                        aria-label="Loading support tickets"
                      />
                    )
                  )}
                </>
              )}
              {/* # Coupons retain their existing editor and API inside the main admin shell. */}
              {activeTab === "coupons" && (
                <CouponManager refreshKey={refreshVersion} />
              )}
              {activeTab === "feedback" && (
                <div className={styles.embedded}>
                  <FeedbackInbox refreshKey={refreshing} />
                </div>
              )}
              {activeTab === "analytics" && (
                <div className={styles.embedded}>
                  <BehaviourDashboard refreshKey={refreshing} />
                </div>
              )}
            </motion.div>
          </AnimatePresence>
        </main>

        {emailStudio && (
          <EmailStudio
            users={users}
            initialUser={emailStudio.user}
            initialType={emailStudio.type || "feedback"}
            onClose={() => setEmailStudio(null)}
            onDelivered={loadData}
          />
        )}
        {selectedUser && (
          <AccountActionDialog
            key={selectedUser._id}
            user={selectedUser}
            busy={accountBusy}
            error={accountError}
            onClose={() => {
              if (!accountBusy) setSelectedUser(null);
            }}
            onConfirm={confirmAccountAction}
          />
        )}
      </div>
    </MotionConfig>
  );
}
