import { AdminSelect, AdminDateInput } from "@/components/admin/AdminFormControls";
import { onAdminPageAccess } from "@/lib/services/staffAuth";
import Head from "next/head";
import { useEffect, useState, useCallback, useRef } from "react";
import { useRouter } from "next/router";
import { db } from "@/lib/firebase";
import { collection, onSnapshot } from "firebase/firestore";
import AdminLayout from "@/components/AdminLayout";
import HelixLoader from "@/components/HelixLoader";
import { getStaffMembers } from "@/lib/services/staffService";
import {
  getAllWorkUpdates,
  addAdminFeedbackToWorkUpdate,
} from "@/lib/services/staffEcoService";
import {
  getAllEmployeeTasks,
  createEmployeeTask,
  updateEmployeeTask,
  deleteEmployeeTask,
} from "@/lib/services/employeeTaskService";
import type { StaffMember } from "@/types/staff";
import type {
  DailyWorkUpdate,
  EmployeeTask,
  TaskPriority,
  TaskStatus,
  EcoAttachment,
} from "@/types/staffEcoSystem";
import {
  TASK_STATUS_LABELS,
  TASK_PRIORITY_LABELS,
} from "@/types/staffEcoSystem";
import AttachmentPicker from "@/components/common/AttachmentPicker";
import AttachmentList from "@/components/common/AttachmentList";
import board from "@/components/admin/tasks/TaskBoard.module.css";

const ADMIN_EMAIL = process.env.NEXT_PUBLIC_ADMIN_EMAIL || "hamim.leon@gmail.com";

const TASK_CATEGORIES = [
  "Frontend",
  "Backend",
  "Full Stack",
  "UI/UX Design",
  "Bug Fix",
  "QA Testing",
  "DevOps",
  "Database",
  "General",
];

const getProgressPercent = (value: unknown) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.max(0, Math.min(100, Math.round(parsed))) : 0;
};

// ── Timeline phases: where a task sits relative to now ──
type TaskPhase = "ongoing" | "upcoming" | "overdue" | "completed";
type TimelineFilter = "all" | TaskPhase;

const PHASE_META: Record<TaskPhase, { label: string; tone: string; icon: string }> = {
  ongoing: { label: "Ongoing", tone: "cyan", icon: "play_circle" },
  upcoming: { label: "Upcoming", tone: "indigo", icon: "schedule" },
  overdue: { label: "Overdue", tone: "rose", icon: "warning" },
  completed: { label: "Completed", tone: "emerald", icon: "check_circle" },
};
const TIMELINE_FILTERS: { key: TimelineFilter; label: string }[] = [
  { key: "all", label: "All tasks" },
  { key: "ongoing", label: "Ongoing" },
  { key: "upcoming", label: "Upcoming" },
  { key: "overdue", label: "Overdue" },
  { key: "completed", label: "Completed" },
];
const PHASE_ORDER: Record<TaskPhase, number> = { overdue: 0, ongoing: 1, upcoming: 2, completed: 3 };
const STATUS_TONES: Record<string, string> = {
  todo: "amber",
  in_progress: "sky",
  in_review: "violet",
  completed: "emerald",
  blocked: "rose",
};
const PRIORITY_TONES: Record<string, string> = { urgent: "rose", high: "orange", normal: "sky", low: "slate" };
const QUICK_STATUSES: TaskStatus[] = ["todo", "in_progress", "in_review", "completed"];
const QUICK_STATUS_LABELS: Record<string, string> = {
  todo: "To Do",
  in_progress: "In Progress",
  in_review: "Review",
  completed: "Done",
};
const DAY_MS = 86_400_000;

const toDateTime = (date?: string, time?: string, fallbackTime = "00:00") => {
  if (!date) return null;
  const parsed = new Date(`${date}T${time || fallbackTime}`);
  return Number.isNaN(parsed.getTime()) ? null : parsed.getTime();
};

const getTaskPhase = (task: EmployeeTask, now: number): TaskPhase => {
  if (task.status === "completed") return "completed";
  const start = toDateTime(task.startDate || task.assignedDate, task.startTime, "00:00");
  const due = toDateTime(task.dueDate, task.dueTime, "23:59");
  if (due !== null && due < now) return "overdue";
  if (start !== null && start > now) return "upcoming";
  return "ongoing";
};

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

const getPhaseText = (task: EmployeeTask, phase: TaskPhase, now: number) => {
  if (phase === "completed") return "Completed";
  if (phase === "upcoming") {
    const start = toDateTime(task.startDate || task.assignedDate, task.startTime);
    const days = start ? Math.ceil((start - now) / DAY_MS) : 0;
    return days <= 1 ? "Starts soon" : `Starts in ${plural(days, "day")}`;
  }
  const due = toDateTime(task.dueDate, task.dueTime, "23:59");
  if (due === null) return phase === "overdue" ? "Overdue" : "Ongoing";
  if (phase === "overdue") {
    const days = Math.floor((now - due) / DAY_MS);
    return days < 1 ? "Overdue today" : `Overdue ${plural(days, "day")}`;
  }
  const days = Math.floor((due - now) / DAY_MS);
  return days < 1 ? "Ongoing · due today" : `Ongoing · ${plural(days, "day")} left`;
};

const formatTaskDate = (date?: string) => {
  if (!date) return "—";
  const parsed = new Date(`${date}T00:00`);
  return Number.isNaN(parsed.getTime())
    ? date
    : parsed.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
};

export default function ManageWorkUpdatesPage() {
  const router = useRouter();
  const [authReady, setAuthReady] = useState(false);

  // Active Main Tab: "tasks" | "reports"
  const [activeTab, setActiveTab] = useState<"tasks" | "reports">("tasks");

  // Data lists
  const [staffList, setStaffList] = useState<StaffMember[]>([]);
  const [updates, setUpdates] = useState<DailyWorkUpdate[]>([]);
  const [tasks, setTasks] = useState<EmployeeTask[]>([]);

  // Filters for Tasks
  const [taskStaffFilter, setTaskStaffFilter] = useState<string>("all");
  const [taskStatusFilter, setTaskStatusFilter] = useState<string>("all");
  const [taskPriorityFilter, setTaskPriorityFilter] = useState<string>("all");
  const [taskTimelineFilter, setTaskTimelineFilter] = useState<TimelineFilter>("all");
  const [now, setNow] = useState(() => Date.now());

  // Filters for Daily Reports
  const [selectedStaffId, setSelectedStaffId] = useState<string>("all");
  const [selectedDate, setSelectedDate] = useState<string>("");

  // Feedback modal for Work Reports
  const [activeUpdate, setActiveUpdate] = useState<DailyWorkUpdate | null>(null);
  const [feedbackText, setFeedbackText] = useState("");
  const [isSubmittingFeedback, setIsSubmittingFeedback] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);

  // ── Task Modal State (Add & Edit) ──
  const [showTaskModal, setShowTaskModal] = useState(false);
  const [editingTask, setEditingTask] = useState<EmployeeTask | null>(null);
  const [viewingTaskId, setViewingTaskId] = useState<string | null>(null);
  const [isSubmittingTask, setIsSubmittingTask] = useState(false);
  const [isDeletingTask, setIsDeletingTask] = useState(false);
  const handledRouteTarget = useRef("");

  const [taskForm, setTaskForm] = useState<{
    assignedToStaffId: string;
    title: string;
    description: string;
    category: string;
    priority: TaskPriority;
    startDate: string;
    startTime: string;
    dueDate: string;
    dueTime: string;
    estimatedHours: number;
    status: TaskStatus;
    progressPercent: number;
    adminFeedback: string;
    adminAttachments: EcoAttachment[];
  }>({
    assignedToStaffId: "",
    title: "",
    description: "",
    category: "Frontend",
    priority: "normal",
    startDate: new Date().toISOString().split("T")[0],
    startTime: "09:00",
    dueDate: "",
    dueTime: "18:00",
    estimatedHours: 4,
    status: "todo",
    progressPercent: 0,
    adminFeedback: "",
    adminAttachments: [],
  });

  // Load all data
  const loadData = useCallback(async (forceRefresh = false) => {
    if (forceRefresh) setIsRefreshing(true);
    try {
      const [staff, allUpdates, allTasks] = await Promise.all([
        getStaffMembers(),
        getAllWorkUpdates(),
        getAllEmployeeTasks(),
      ]);
      setStaffList(staff);
      setUpdates(allUpdates);
      setTasks(allTasks);

      // Default first staff for task form if not set
      if (staff.length > 0 && !taskForm.assignedToStaffId) {
        setTaskForm((prev) => ({ ...prev, assignedToStaffId: staff[0].id }));
      }
    } catch (err) {
      console.error("Error loading data in manage-work-updates:", err);
    } finally {
      setIsRefreshing(false);
    }
  }, [taskForm.assignedToStaffId]);

  useEffect(() => {
    const unsub = onAdminPageAccess(router, async (user) => {
      await loadData();
      setAuthReady(true);
    }, () => {
      setAuthReady(false);
    });
    return () => unsub();
  }, [router, loadData]);

  useEffect(() => {
    if (!authReady) return;
    return onSnapshot(
      collection(db, "employee_tasks"),
      (snapshot) => {
        const liveTasks = snapshot.docs
          .map((doc) => doc.data() as EmployeeTask)
          .sort((a, b) => String(b.updatedAt || b.createdAt || "").localeCompare(String(a.updatedAt || a.createdAt || "")));
        setTasks(liveTasks);
      },
      (error) => console.error("Unable to receive live task progress:", error)
    );
  }, [authReady]);

  // Keep timeline phases (ongoing / overdue) fresh while the page stays open.
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  const openTaskView = (taskId: string) => {
    setNow(Date.now());
    setViewingTaskId(taskId);
  };

  const closeTaskView = useCallback(() => {
    setViewingTaskId(null);
    if (typeof router.query.task === "string") {
      const { task: _task, ...rest } = router.query;
      router.replace({ pathname: router.pathname, query: rest }, undefined, { shallow: true, scroll: false });
    }
  }, [router]);

  useEffect(() => {
    if (!viewingTaskId) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") closeTaskView(); };
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = previousOverflow;
    };
  }, [viewingTaskId, closeTaskView]);

  // ── Task Actions ──
  const handleOpenCreateTask = (preselectedStaffId?: string) => {
    const today = new Date();
    const startDateStr = today.toISOString().split("T")[0];
    const nextWeek = new Date(today);
    nextWeek.setDate(today.getDate() + 3);
    const dueDateStr = nextWeek.toISOString().split("T")[0];

    const defaultStaff = preselectedStaffId || (staffList[0]?.id || "");
    setEditingTask(null);
    setTaskForm({
      assignedToStaffId: defaultStaff,
      title: "",
      description: "",
      category: "Frontend",
      priority: "normal",
      startDate: startDateStr,
      startTime: "09:00",
      dueDate: dueDateStr,
      dueTime: "18:00",
      estimatedHours: 6,
      status: "todo",
      progressPercent: 0,
      adminFeedback: "",
      adminAttachments: [],
    });
    setShowTaskModal(true);
  };

  const handleOpenEditTask = (task: EmployeeTask) => {
    const todayStr = new Date().toISOString().split("T")[0];
    setEditingTask(task);
    setTaskForm({
      assignedToStaffId: task.assignedToStaffId,
      title: task.title,
      description: task.description || "",
      category: task.category || "General",
      priority: task.priority || "normal",
      startDate: task.startDate || task.assignedDate || todayStr,
      startTime: task.startTime || "09:00",
      dueDate: task.dueDate || "",
      dueTime: task.dueTime || "18:00",
      estimatedHours: task.estimatedHours || 0,
      status: task.status || "todo",
      progressPercent: task.progressPercent || 0,
      adminFeedback: task.adminFeedback || "",
      adminAttachments: task.adminAttachments || [],
    });
    setShowTaskModal(true);
  };

  const handleSaveTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!taskForm.title.trim() || !taskForm.assignedToStaffId || !taskForm.dueDate) return;

    const assignedStaff = staffList.find((s) => s.id === taskForm.assignedToStaffId);
    if (!assignedStaff) return;

    setIsSubmittingTask(true);
    try {
      if (editingTask) {
        // Update existing task
        await updateEmployeeTask(editingTask.id, {
          title: taskForm.title.trim(),
          description: taskForm.description.trim(),
          assignedToStaffId: assignedStaff.id,
          assignedToStaffUid: assignedStaff.uid,
          assignedToName: assignedStaff.name,
          assignedToEmail: assignedStaff.email,
          category: taskForm.category,
          priority: taskForm.priority,
          startDate: taskForm.startDate,
          startTime: taskForm.startTime,
          dueDate: taskForm.dueDate,
          dueTime: taskForm.dueTime,
          estimatedHours: Number(taskForm.estimatedHours) || 0,
          status: taskForm.status,
          progressPercent: Number(taskForm.progressPercent) || 0,
          adminFeedback: taskForm.adminFeedback.trim(),
          adminAttachments: taskForm.adminAttachments,
        });
      } else {
        // Create new task
        await createEmployeeTask({
          title: taskForm.title.trim(),
          description: taskForm.description.trim(),
          assignedToStaffId: assignedStaff.id,
          assignedToStaffUid: assignedStaff.uid,
          assignedToName: assignedStaff.name,
          assignedToEmail: assignedStaff.email,
          priority: taskForm.priority,
          category: taskForm.category,
          startDate: taskForm.startDate,
          startTime: taskForm.startTime,
          dueDate: taskForm.dueDate,
          dueTime: taskForm.dueTime,
          estimatedHours: Number(taskForm.estimatedHours) || 0,
          adminAttachments: taskForm.adminAttachments,
        });
      }

      // Reload tasks list
      const updatedTasks = await getAllEmployeeTasks();
      setTasks(updatedTasks);
      setShowTaskModal(false);
      setEditingTask(null);
    } catch (err) {
      console.error("Failed to save task:", err);
    } finally {
      setIsSubmittingTask(false);
    }
  };

  const handleDeleteTask = async (taskId: string) => {
    if (!confirm("Are you sure you want to permanently remove this task?")) return;
    setIsDeletingTask(true);
    try {
      await deleteEmployeeTask(taskId);
      setTasks((prev) => prev.filter((t) => t.id !== taskId));
      if (viewingTaskId === taskId) setViewingTaskId(null);
      if (editingTask && editingTask.id === taskId) {
        setShowTaskModal(false);
        setEditingTask(null);
      }
    } catch (err) {
      console.error("Failed to delete task:", err);
    } finally {
      setIsDeletingTask(false);
    }
  };

  const handleQuickStatusChange = async (taskId: string, newStatus: TaskStatus) => {
    try {
      await updateEmployeeTask(taskId, {
        status: newStatus,
        progressPercent: newStatus === "completed" ? 100 : undefined,
      });
      setTasks((prev) =>
        prev.map((t) =>
          t.id === taskId
            ? {
                ...t,
                status: newStatus,
                progressPercent: newStatus === "completed" ? 100 : t.progressPercent,
              }
            : t
        )
      );
    } catch (err) {
      console.error("Failed to quick update status:", err);
    }
  };

  // ── Work Report Feedback Actions ──
  const handleOpenFeedback = (item: DailyWorkUpdate) => {
    setActiveUpdate(item);
    setFeedbackText(item.adminFeedback || "");
  };

  useEffect(() => {
    if (!router.isReady) return;
    const requestedTab = typeof router.query.tab === "string" ? router.query.tab : "";
    if (requestedTab === "tasks" || requestedTab === "reports") setActiveTab(requestedTab);
  }, [router.isReady, router.query.tab]);

  useEffect(() => {
    if (!router.isReady) return;
    const taskId = typeof router.query.task === "string" ? router.query.task : "";
    const updateId = typeof router.query.update === "string" ? router.query.update : "";
    const target = taskId ? `task:${taskId}` : updateId ? `update:${updateId}` : "";
    if (!target || handledRouteTarget.current === target) return;

    if (taskId) {
      const task = tasks.find((item) => item.id === taskId);
      if (!task) return;
      setActiveTab("tasks");
      setViewingTaskId(task.id);
    } else {
      const update = updates.find((item) => item.id === updateId);
      if (!update) return;
      setActiveTab("reports");
      handleOpenFeedback(update);
    }
    handledRouteTarget.current = target;
  }, [router.isReady, router.query.task, router.query.update, tasks, updates]);

  const handleSaveFeedback = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeUpdate) return;
    setIsSubmittingFeedback(true);
    try {
      await addAdminFeedbackToWorkUpdate(activeUpdate.id, feedbackText);
      setUpdates((prev) =>
        prev.map((u) =>
          u.id === activeUpdate.id
            ? { ...u, adminFeedback: feedbackText, reviewedByAdmin: true }
            : u
        )
      );
      setActiveUpdate(null);
    } catch (err) {
      console.error("Failed to add feedback:", err);
    } finally {
      setIsSubmittingFeedback(false);
    }
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#07070f] flex items-center justify-center">
        <HelixLoader size={44} color="#a855f7" />
      </div>
    );
  }

  // Filtered Tasks
  const baseFilteredTasks = tasks.filter((task) => {
    if (taskStaffFilter !== "all" && task.assignedToStaffId !== taskStaffFilter) return false;
    if (taskStatusFilter !== "all" && task.status !== taskStatusFilter) return false;
    if (taskPriorityFilter !== "all" && task.priority !== taskPriorityFilter) return false;
    return true;
  });
  const phaseCounts: Record<TimelineFilter, number> = { all: baseFilteredTasks.length, ongoing: 0, upcoming: 0, overdue: 0, completed: 0 };
  baseFilteredTasks.forEach((task) => { phaseCounts[getTaskPhase(task, now)] += 1; });
  const filteredTasks = baseFilteredTasks
    .filter((task) => taskTimelineFilter === "all" || getTaskPhase(task, now) === taskTimelineFilter)
    .sort((a, b) => {
      const byPhase = PHASE_ORDER[getTaskPhase(a, now)] - PHASE_ORDER[getTaskPhase(b, now)];
      if (byPhase !== 0) return byPhase;
      return String(a.dueDate || "9999").localeCompare(String(b.dueDate || "9999"));
    });
  const hasTaskFilters = taskStaffFilter !== "all" || taskStatusFilter !== "all" || taskPriorityFilter !== "all" || taskTimelineFilter !== "all";
  const resetTaskFilters = () => {
    setTaskStaffFilter("all");
    setTaskStatusFilter("all");
    setTaskPriorityFilter("all");
    setTaskTimelineFilter("all");
  };

  // Filtered Daily Updates
  const filteredUpdates = updates.filter((item) => {
    if (selectedStaffId !== "all" && item.staffId !== selectedStaffId) return false;
    if (selectedDate && item.date !== selectedDate) return false;
    return true;
  });

  const totalHoursLogged = updates.reduce((sum, u) => sum + (u.hoursWorked || 0), 0);
  const activeTasksCount = tasks.filter((t) => t.status !== "completed").length;
  const completedTasksCount = tasks.filter((t) => t.status === "completed").length;
  const viewingTask = viewingTaskId ? tasks.find((task) => task.id === viewingTaskId) || null : null;

  return (
    <AdminLayout title="Employee Work Updates & Tasks | Admin">
      <Head>
        <title>Employee Work Updates & Tasks | DevEngine Admin</title>
      </Head>

      <div data-workspace-updates className="min-h-screen bg-[#07070f] p-4 sm:p-6 lg:p-8">
        <main className="max-w-7xl mx-auto space-y-6">
          {/* ── Page Header ── */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-white/[0.08]">
            <div>
              <div className="flex items-center gap-2">
                <span className="w-8 h-8 rounded-xl bg-cyan-500/10 border border-cyan-500/20 text-cyan-400 flex items-center justify-center">
                  <span className="material-symbols-outlined text-[18px]">assignment</span>
                </span>
                <h1 className="text-xl sm:text-2xl font-bold font-['Space_Grotesk'] text-white">
                  Employee Tasks & Work Updates
                </h1>
              </div>
              <p className="text-xs text-gray-400 mt-1">Manage tasks, deadlines, and daily reports.</p>
            </div>

            <div className="flex items-center gap-2.5 flex-wrap">
              <button
                type="button"
                onClick={() => loadData(true)}
                disabled={isRefreshing}
                className="py-2.5 px-3.5 rounded-xl bg-white/[0.04] border border-white/[0.1] hover:bg-white/[0.08] text-gray-300 text-xs font-semibold transition-all flex items-center gap-2 cursor-pointer disabled:opacity-50"
              >
                <svg
                  className={`w-3.5 h-3.5 ${isRefreshing ? "animate-spin text-cyan-400" : ""}`}
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M21.5 2v6h-6M21.34 15.57a10 10 0 1 1-.57-8.38l5.67-5.67" />
                </svg>
                <span>{isRefreshing ? "Syncing..." : "Sync Updates"}</span>
              </button>

              <button
                type="button"
                onClick={() => handleOpenCreateTask()}
                className="py-2.5 px-4 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer shadow-md shadow-cyan-500/20"
              >
                <span className="material-symbols-outlined text-[16px]">add_task</span>
                <span>Assign New Task</span>
              </button>
            </div>
          </div>

          {/* ── Top Metric Capsules ── */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            <div className="p-4 rounded-2xl bg-[#0c0c16] border border-white/[0.08] space-y-1">
              <span className="text-[10px] font-mono text-gray-400 uppercase tracking-wider block">
                Active Sprints
              </span>
              <span className="text-xl font-bold font-mono text-white block">
                {activeTasksCount}
              </span>
              <span className="text-[10px] font-mono text-cyan-400 block">
                {completedTasksCount} Completed
              </span>
            </div>

            <div className="p-4 rounded-2xl bg-[#0c0c16] border border-white/[0.08] space-y-1">
              <span className="text-[10px] font-mono text-gray-400 uppercase tracking-wider block">
                Total Tasks
              </span>
              <span className="text-xl font-bold font-mono text-white block">
                {tasks.length}
              </span>
              <span className="text-[10px] font-mono text-purple-400 block">
                Across {staffList.length} Team Members
              </span>
            </div>

            <div className="p-4 rounded-2xl bg-[#0c0c16] border border-white/[0.08] space-y-1">
              <span className="text-[10px] font-mono text-gray-400 uppercase tracking-wider block">
                Hours Logged
              </span>
              <span className="text-xl font-bold font-mono text-white block">
                {totalHoursLogged}h
              </span>
              <span className="text-[10px] font-mono text-emerald-400 block">
                Verified work logs
              </span>
            </div>

            <div className="p-4 rounded-2xl bg-[#0c0c16] border border-white/[0.08] space-y-1">
              <span className="text-[10px] font-mono text-gray-400 uppercase tracking-wider block">
                Work Reports
              </span>
              <span className="text-xl font-bold font-mono text-white block">
                {updates.length}
              </span>
              <span className="text-[10px] font-mono text-amber-400 block">
                {updates.filter((u) => !u.reviewedByAdmin).length} Pending Review
              </span>
            </div>
          </div>

          {/* ── Navigation Tabs ── */}
          <div className="flex items-center gap-2 border-b border-white/[0.08] pb-1">
            <button
              type="button"
              onClick={() => setActiveTab("tasks")}
              className={`px-4 py-2 rounded-xl text-xs font-semibold transition cursor-pointer flex items-center gap-2 ${
                activeTab === "tasks"
                  ? "bg-white/[0.08] text-white border border-white/[0.12]"
                  : "text-gray-400 hover:text-white hover:bg-white/[0.04]"
              }`}
            >
              <span className="material-symbols-outlined text-[16px] text-cyan-400">task_alt</span>
              <span>Assigned Tasks & Sprints</span>
              <span className="px-2 py-0.2 rounded-full bg-cyan-500/10 text-cyan-300 font-mono text-[10px] border border-cyan-500/20">
                {tasks.length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab("reports")}
              className={`px-4 py-2 rounded-xl text-xs font-semibold transition cursor-pointer flex items-center gap-2 ${
                activeTab === "reports"
                  ? "bg-white/[0.08] text-white border border-white/[0.12]"
                  : "text-gray-400 hover:text-white hover:bg-white/[0.04]"
              }`}
            >
              <span className="material-symbols-outlined text-[16px] text-purple-400">history_edu</span>
              <span>Daily Work Reports</span>
              <span className="px-2 py-0.2 rounded-full bg-purple-500/10 text-purple-300 font-mono text-[10px] border border-purple-500/20">
                {updates.length}
              </span>
            </button>
          </div>

          {/* ═════════════════════════════════════════════════════════════════
              TAB 1: ASSIGNED TASKS & SPRINTS
          ═════════════════════════════════════════════════════════════════ */}
          {activeTab === "tasks" && (
            <div className="space-y-5">
              {/* Timeline + filters */}
              <div className={board.toolbar}>
                <div className={board.segments} role="group" aria-label="Filter tasks by timeline">
                  {TIMELINE_FILTERS.map((f) => (
                    <button
                      key={f.key}
                      type="button"
                      aria-pressed={taskTimelineFilter === f.key}
                      onClick={() => setTaskTimelineFilter(f.key)}
                      data-tone={f.key === "all" ? "all" : PHASE_META[f.key as TaskPhase].tone}
                      className={`${board.segment} ${board.tone}`}
                    >
                      {f.key !== "all" && <span className={board.segmentDot} />}
                      <span>{f.label}</span>
                      <span className={board.segmentCount}>{phaseCounts[f.key]}</span>
                    </button>
                  ))}
                </div>

                <div className={board.filterRow}>
                  <div className={board.filterFields}>
                    <div className={board.filterField}>
                      <span className={board.filterLabel}>Employee</span>
                      <AdminSelect value={taskStaffFilter} onChange={(e) => setTaskStaffFilter(e.target.value)} className="w-full h-10 rounded-xl px-3 text-sm cursor-pointer">
                        <option value="all">All employees ({tasks.length})</option>
                        {staffList.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.name} ({tasks.filter((t) => t.assignedToStaffId === s.id).length})
                          </option>
                        ))}
                      </AdminSelect>
                    </div>
                    <div className={board.filterField}>
                      <span className={board.filterLabel}>Status</span>
                      <AdminSelect value={taskStatusFilter} onChange={(e) => setTaskStatusFilter(e.target.value)} className="w-full h-10 rounded-xl px-3 text-sm cursor-pointer">
                        <option value="all">All statuses</option>
                        {(Object.keys(TASK_STATUS_LABELS) as TaskStatus[]).map((st) => (
                          <option key={st} value={st}>{TASK_STATUS_LABELS[st]}</option>
                        ))}
                      </AdminSelect>
                    </div>
                    <div className={board.filterField}>
                      <span className={board.filterLabel}>Priority</span>
                      <AdminSelect value={taskPriorityFilter} onChange={(e) => setTaskPriorityFilter(e.target.value)} className="w-full h-10 rounded-xl px-3 text-sm cursor-pointer">
                        <option value="all">All priorities</option>
                        <option value="urgent">Urgent</option>
                        <option value="high">High</option>
                        <option value="normal">Normal</option>
                        <option value="low">Low</option>
                      </AdminSelect>
                    </div>
                  </div>
                  <div className={board.filterMeta}>
                    <span>Showing <strong>{filteredTasks.length}</strong> of {tasks.length} tasks</span>
                    {hasTaskFilters && (
                      <button type="button" className={board.resetBtn} onClick={resetTaskFilters}>Reset</button>
                    )}
                  </div>
                </div>
              </div>

              {/* Task Cards Grid */}
              {filteredTasks.length === 0 ? (
                <div className={board.empty}>
                  <span className="material-symbols-outlined">event_busy</span>
                  <p className="text-sm font-medium">No tasks match these filters.</p>
                  <div className="flex flex-wrap justify-center gap-2">
                    {hasTaskFilters && <button type="button" className={board.actionBtn} onClick={resetTaskFilters}>Clear filters</button>}
                    <button
                      type="button"
                      onClick={() => handleOpenCreateTask(taskStaffFilter !== "all" ? taskStaffFilter : undefined)}
                      className={`${board.actionBtn} ${board.actionPrimary}`}
                    >
                      <span className="material-symbols-outlined">add_task</span>
                      Assign task
                    </button>
                  </div>
                </div>
              ) : (
                <div className={board.grid}>
                  {filteredTasks.map((task) => {
                    const progressPercent = getProgressPercent(task.progressPercent);
                    const phase = getTaskPhase(task, now);
                    const phaseMeta = PHASE_META[phase];
                    const statusTone = STATUS_TONES[task.status] || "slate";
                    const priorityTone = PRIORITY_TONES[task.priority] || "sky";

                    return (
                      <article data-task-card key={task.id} data-tone={phaseMeta.tone} className={`${board.card} ${board.tone}`}>
                        <div className={board.cardTop}>
                          <div className={board.chipRow}>
                            <span data-tone={phaseMeta.tone} className={`${board.chip} ${board.tone}`}>
                              <span className={`material-symbols-outlined ${board.chipIcon}`}>{phaseMeta.icon}</span>
                              {getPhaseText(task, phase, now)}
                            </span>
                            <span data-tone={statusTone} className={`${board.chip} ${board.chipDot} ${board.tone} ${task.status === "in_progress" ? board.chipPulse : ""}`}>
                              {TASK_STATUS_LABELS[task.status] || task.status}
                            </span>
                            <span data-tone={priorityTone} className={`${board.chip} ${board.chipUpper} ${board.tone}`}>
                              {task.priority === "urgent" && <span className={`material-symbols-outlined ${board.chipIcon}`}>priority_high</span>}
                              {TASK_PRIORITY_LABELS[task.priority] || task.priority}
                            </span>
                            <span className={`${board.chip} ${board.chipPlain}`}>{task.category || "General"}</span>
                          </div>

                          <div className={board.actions}>
                            <button type="button" onClick={() => openTaskView(task.id)} aria-label={`View ${task.title}`} className={`${board.actionBtn} ${board.actionPrimary}`}>
                              <span className="material-symbols-outlined">visibility</span>
                              <span>View</span>
                            </button>
                            <button type="button" onClick={() => handleOpenEditTask(task)} aria-label={`Edit ${task.title}`} className={`${board.actionBtn} ${board.iconOnly}`}>
                              <span className="material-symbols-outlined">edit</span>
                            </button>
                            <button type="button" onClick={() => handleDeleteTask(task.id)} disabled={isDeletingTask} aria-label={`Delete ${task.title}`} className={`${board.actionBtn} ${board.iconOnly} ${board.actionDanger}`}>
                              <span className="material-symbols-outlined">delete</span>
                            </button>
                          </div>
                        </div>

                        <div className="space-y-2">
                          <h3 className={board.title} onClick={() => openTaskView(task.id)}>{task.title}</h3>
                          {task.description && <p className={board.desc}>{task.description}</p>}
                        </div>

                        <div className={board.metaRow}>
                          <div className={board.metaBox}>
                            <div className={board.person}>
                              <span className={board.avatar}>{(task.assignedToName || "E").charAt(0).toUpperCase()}</span>
                              <span className="min-w-0">
                                <span className={board.metaValue} style={{ marginTop: 0 }}>{task.assignedToName || "Unassigned"}</span>
                                <span className={board.metaSub}>{task.assignedToEmail || "—"}</span>
                              </span>
                            </div>
                          </div>
                          <div className={board.metaBox}>
                            <span className={board.metaLabel}>Starts</span>
                            <span className={board.metaValue}>{formatTaskDate(task.startDate || task.assignedDate)}</span>
                            <span className={board.metaSub}>{task.startTime || "—"}</span>
                          </div>
                          <div className={`${board.metaBox} ${phase === "overdue" ? board.metaOverdue : ""}`}>
                            <span className={board.metaLabel}>Deadline</span>
                            <span className={board.metaValue}>{formatTaskDate(task.dueDate)}</span>
                            <span className={board.metaSub}>{task.dueTime || "—"}</span>
                          </div>
                        </div>

                        <div>
                          <div className={board.progressHead}>
                            <span>Progress</span>
                            <strong>{progressPercent}%</strong>
                          </div>
                          <div className={board.track}>
                            <div className={board.fill} style={{ width: `${progressPercent}%` }} />
                          </div>
                        </div>

                        {task.submissionUrl && (
                          <div className={board.section}>
                            <span className={board.sectionLabel}>Deliverable</span>
                            <a href={task.submissionUrl.startsWith("http") ? task.submissionUrl : `https://${task.submissionUrl}`} target="_blank" rel="noopener noreferrer" className={board.link}>
                              {task.submissionUrl}
                            </a>
                          </div>
                        )}

                        {task.adminAttachments && task.adminAttachments.length > 0 && (
                          <div className={board.section}>
                            <span className={board.sectionLabel}>Task brief attachments</span>
                            <AttachmentList attachments={task.adminAttachments} />
                          </div>
                        )}

                        {task.submissionAttachments && task.submissionAttachments.length > 0 && (
                          <div className={board.section}>
                            <span className={board.sectionLabel}>Employee deliverables</span>
                            <AttachmentList attachments={task.submissionAttachments} />
                          </div>
                        )}

                        <div className={board.statusBar}>
                          <span className={board.sectionLabel}>Change status</span>
                          <div className={board.statusOptions}>
                            {QUICK_STATUSES.map((st) => (
                              <button
                                key={st}
                                type="button"
                                aria-pressed={task.status === st}
                                data-tone={STATUS_TONES[st]}
                                onClick={() => handleQuickStatusChange(task.id, st)}
                                className={`${board.statusOpt} ${board.tone}`}
                              >
                                {QUICK_STATUS_LABELS[st]}
                              </button>
                            ))}
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* ═════════════════════════════════════════════════════════════════
              TAB 2: DAILY WORK REPORTS & LOGS
          ═════════════════════════════════════════════════════════════════ */}
          {activeTab === "reports" && (
            <div className="space-y-4">
              {/* Filters */}
              <div className="p-4 rounded-2xl bg-[#0c0c16] border border-white/[0.08] flex flex-col sm:flex-row items-center justify-between gap-4">
                <div className="flex flex-wrap items-center gap-3 w-full sm:w-auto">
                  <div>
                    <label className="text-[10px] font-mono text-gray-400 uppercase block mb-1">
                      Filter by Employee:
                    </label>
                    <AdminSelect
                      value={selectedStaffId}
                      onChange={(e) => setSelectedStaffId(e.target.value)}
                      className="h-9 bg-black/40 border border-white/[0.1] rounded-xl px-3 text-xs text-white focus:outline-none focus:border-cyan-500 cursor-pointer"
                    >
                      <option value="all" className="bg-[#0e0e1a]">All Employees</option>
                      {staffList.map((s) => (
                        <option key={s.id} value={s.id} className="bg-[#0e0e1a]">
                          {s.name} ({s.staffType})
                        </option>
                      ))}
                    </AdminSelect>
                  </div>

                  <div>
                    <label className="text-[10px] font-mono text-gray-400 uppercase block mb-1">
                      Filter by Date:
                    </label>
                    <AdminDateInput
                      type="date"
                      value={selectedDate}
                      onChange={(e) => setSelectedDate(e.target.value)}
                      className="h-9 bg-black/40 border border-white/[0.1] rounded-xl px-3 text-xs text-white focus:outline-none focus:border-cyan-500 font-mono"
                    />
                  </div>

                  {selectedDate && (
                    <button
                      type="button"
                      onClick={() => setSelectedDate("")}
                      className="mt-5 text-[11px] font-mono text-cyan-400 hover:underline cursor-pointer"
                    >
                      Clear Date
                    </button>
                  )}
                </div>
              </div>

              {/* Updates Feed */}
              <div className="space-y-4">
                {filteredUpdates.length === 0 ? (
                  <div className="p-12 text-center rounded-2xl bg-[#0c0c16] border border-white/[0.08]">
                    <span className="material-symbols-outlined text-4xl text-gray-600 block mb-2">
                      description
                    </span>
                    <p className="text-sm text-gray-400 font-medium">No work updates found matching filters.</p>
                  </div>
                ) : (
                  filteredUpdates.map((item) => (
                    <div
                      key={item.id}
                      className="p-5 sm:p-6 rounded-2xl bg-[#0c0c16] border border-white/[0.08] hover:border-white/[0.15] transition-all space-y-4"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-white/[0.06]">
                        <div className="flex items-center gap-3">
                          <div className="w-10 h-10 rounded-xl bg-cyan-500/10 border border-cyan-500/20 text-cyan-400 flex items-center justify-center font-bold">
                            {item.staffName.charAt(0)}
                          </div>
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="font-semibold text-white text-sm">{item.staffName}</span>
                              <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-white/[0.04] text-gray-400">
                                {item.staffType}
                              </span>
                            </div>
                            <span className="text-[11px] text-gray-500 font-mono">{item.staffEmail}</span>
                          </div>
                        </div>

                        <div className="flex items-center gap-3">
                          <span className="text-xs font-mono font-bold text-white px-2.5 py-1 rounded-lg bg-black/40 border border-white/[0.08]">
                            {item.date}
                          </span>
                          <span className="text-xs font-mono text-cyan-400 px-2.5 py-1 rounded-lg bg-cyan-500/10 border border-cyan-500/20">
                            {item.hoursWorked} hrs
                          </span>
                          <button
                            type="button"
                            onClick={() => handleOpenFeedback(item)}
                            className="py-1.5 px-3 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] text-xs font-medium text-gray-300 hover:text-white flex items-center gap-1.5 transition-colors cursor-pointer"
                          >
                            <span className="material-symbols-outlined text-sm text-cyan-400">chat</span>
                            {item.adminFeedback ? "Edit Feedback" : "Add Feedback"}
                          </button>
                        </div>
                      </div>

                      {/* Tasks Completed */}
                      <div>
                        <span className="text-[10px] font-mono uppercase text-cyan-400 block mb-1 tracking-wider">
                          Tasks Completed
                        </span>
                        <p className="text-xs text-gray-300 whitespace-pre-line leading-relaxed font-mono bg-black/20 p-3 rounded-xl border border-white/[0.03]">
                          {item.tasksCompleted}
                        </p>
                      </div>

                      {/* In progress & Blockers */}
                      {(item.tasksInProgress || item.blockers) && (
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                          {item.tasksInProgress && (
                            <div className="p-3 rounded-xl bg-white/[0.02] border border-white/[0.04]">
                              <span className="text-[10px] font-mono uppercase text-gray-400 block mb-1">
                                In Progress / Next
                              </span>
                              <p className="text-gray-300">{item.tasksInProgress}</p>
                            </div>
                          )}
                          {item.blockers && (
                            <div className="p-3 rounded-xl bg-rose-500/5 border border-rose-500/15">
                              <span className="text-[10px] font-mono uppercase text-rose-400 block mb-1">
                                Blockers Reported
                              </span>
                              <p className="text-rose-200">{item.blockers}</p>
                            </div>
                          )}
                        </div>
                      )}

                      {/* Links */}
                      {item.projectLinks && (
                        <div className="text-xs font-mono">
                          <span className="text-gray-500 text-[10px] uppercase block mb-1">Submitted Links:</span>
                          <a
                            href={item.projectLinks.startsWith("http") ? item.projectLinks : `https://${item.projectLinks}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-cyan-400 hover:underline truncate block"
                          >
                            {item.projectLinks}
                          </a>
                        </div>
                      )}

                      {/* Attached Files */}
                      {item.attachments && item.attachments.length > 0 && (
                        <div>
                          <span className="text-[10px] font-mono uppercase text-cyan-400 block mb-1.5 tracking-wider">
                            Attached Files ({item.attachments.length})
                          </span>
                          <AttachmentList attachments={item.attachments} />
                        </div>
                      )}

                      {/* Existing Admin Feedback */}
                      {item.adminFeedback && (
                        <div className="p-3.5 rounded-xl bg-gradient-to-r from-violet-500/10 to-cyan-500/10 border border-violet-500/20 text-xs text-violet-200">
                          <div className="flex items-center gap-1.5 text-violet-400 font-semibold mb-1">
                            <span className="material-symbols-outlined text-sm">chat</span>
                            Administrator Feedback Given:
                          </div>
                          <p>{item.adminFeedback}</p>
                        </div>
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </main>
      </div>

      {viewingTask && (() => {
        const phase = getTaskPhase(viewingTask, now);
        const phaseMeta = PHASE_META[phase];
        const progress = getProgressPercent(viewingTask.progressPercent);
        return (
          <div className={board.overlay} onClick={(e) => { if (e.target === e.currentTarget) closeTaskView(); }}>
            <section role="dialog" aria-modal="true" aria-labelledby="task-details-title" data-tone={phaseMeta.tone} className={`${board.dialog} ${board.tone}`}>
              <header className={board.dialogHead}>
                <div className={board.dialogHeadRow}>
                  <div className="min-w-0">
                    <div className={board.chipRow}>
                      <span data-tone={phaseMeta.tone} className={`${board.chip} ${board.tone}`}>
                        <span className={`material-symbols-outlined ${board.chipIcon}`}>{phaseMeta.icon}</span>
                        {getPhaseText(viewingTask, phase, now)}
                      </span>
                      <span data-tone={STATUS_TONES[viewingTask.status] || "slate"} className={`${board.chip} ${board.chipDot} ${board.tone} ${viewingTask.status === "in_progress" ? board.chipPulse : ""}`}>
                        {TASK_STATUS_LABELS[viewingTask.status] || viewingTask.status}
                      </span>
                      <span data-tone={PRIORITY_TONES[viewingTask.priority] || "sky"} className={`${board.chip} ${board.chipUpper} ${board.tone}`}>
                        {TASK_PRIORITY_LABELS[viewingTask.priority] || viewingTask.priority} priority
                      </span>
                      <span className={`${board.chip} ${board.chipPlain}`}>{viewingTask.category || "General"}</span>
                    </div>
                    <h2 id="task-details-title" className={board.dialogTitle}>{viewingTask.title}</h2>
                    <p className={board.dialogSub}>Live task details and employee progress.</p>
                  </div>
                  <button type="button" onClick={closeTaskView} aria-label="Close task details" className={board.closeBtn}>
                    <span className="material-symbols-outlined">close</span>
                  </button>
                </div>
              </header>

              <div className={`${board.dialogBody} themed-scroll`}>
                <div className={board.dialogMain}>
                  <div className={board.panel}>
                    <h3 className={board.panelTitle}><span className="material-symbols-outlined">description</span>Task brief</h3>
                    <p className={board.brief}>{viewingTask.description || "No description provided."}</p>
                  </div>

                  {viewingTask.adminAttachments && viewingTask.adminAttachments.length > 0 && (
                    <div className={board.panel}>
                      <h3 className={board.panelTitle}><span className="material-symbols-outlined">attach_file</span>Task brief attachments</h3>
                      <AttachmentList attachments={viewingTask.adminAttachments} />
                    </div>
                  )}

                  {viewingTask.employeeNotes && (
                    <div className={board.panel}>
                      <h3 className={board.panelTitle}><span className="material-symbols-outlined">sticky_note_2</span>Employee notes</h3>
                      <p className={board.brief}>{viewingTask.employeeNotes}</p>
                    </div>
                  )}

                  {viewingTask.submissionUrl && (
                    <div className={board.panel}>
                      <h3 className={board.panelTitle}><span className="material-symbols-outlined">link</span>Submitted deliverable</h3>
                      <a href={viewingTask.submissionUrl.startsWith("http") ? viewingTask.submissionUrl : `https://${viewingTask.submissionUrl}`} target="_blank" rel="noopener noreferrer" className={board.link}>
                        {viewingTask.submissionUrl}
                      </a>
                    </div>
                  )}

                  {viewingTask.submissionAttachments && viewingTask.submissionAttachments.length > 0 && (
                    <div className={board.panel}>
                      <h3 className={board.panelTitle}><span className="material-symbols-outlined">inventory_2</span>Employee deliverables</h3>
                      <AttachmentList attachments={viewingTask.submissionAttachments} />
                    </div>
                  )}

                  {viewingTask.adminFeedback && (
                    <div className={`${board.panel} ${board.feedback}`}>
                      <h3 className={board.panelTitle}><span className="material-symbols-outlined">forum</span>Administrator feedback</h3>
                      <p className={board.brief}>{viewingTask.adminFeedback}</p>
                    </div>
                  )}
                </div>

                <aside className={board.dialogSide}>
                  <div className={board.panel}>
                    <h3 className={board.panelTitle}><span className="material-symbols-outlined">trending_up</span>Progress</h3>
                    <span className={board.bigPercent}>{progress}%</span>
                    <div className={board.track}><div className={board.fill} style={{ width: `${progress}%` }} /></div>
                    <p className="mt-2 text-xs" style={{ color: "var(--devengine-muted)" }}>Updates live as the employee saves progress.</p>
                  </div>

                  <div className={board.panel}>
                    <h3 className={board.panelTitle}><span className="material-symbols-outlined">person</span>Assignee</h3>
                    <div className={board.person}>
                      <span className={board.avatar}>{(viewingTask.assignedToName || "E").charAt(0).toUpperCase()}</span>
                      <span className="min-w-0">
                        <span className={board.metaValue} style={{ marginTop: 0 }}>{viewingTask.assignedToName || "Unassigned"}</span>
                        <span className={board.metaSub}>{viewingTask.assignedToEmail || "—"}</span>
                      </span>
                    </div>
                  </div>

                  <div className={board.panel}>
                    <h3 className={board.panelTitle}><span className="material-symbols-outlined">event</span>Schedule</h3>
                    <dl className={board.factList}>
                      <div className={board.fact}><dt>Starts</dt><dd>{formatTaskDate(viewingTask.startDate || viewingTask.assignedDate)}{viewingTask.startTime ? ` · ${viewingTask.startTime}` : ""}</dd></div>
                      <div className={board.fact}><dt>Deadline</dt><dd style={phase === "overdue" ? { color: "#f43f5e" } : undefined}>{formatTaskDate(viewingTask.dueDate)}{viewingTask.dueTime ? ` · ${viewingTask.dueTime}` : ""}</dd></div>
                      <div className={board.fact}><dt>Hours logged</dt><dd>{viewingTask.actualHours || 0}h</dd></div>
                      <div className={board.fact}><dt>Estimated</dt><dd>{viewingTask.estimatedHours || 0}h</dd></div>
                    </dl>
                  </div>

                  <div className={board.panel}>
                    <h3 className={board.panelTitle}><span className="material-symbols-outlined">swap_horiz</span>Change status</h3>
                    <div className={board.statusOptions}>
                      {QUICK_STATUSES.map((st) => (
                        <button key={st} type="button" aria-pressed={viewingTask.status === st} data-tone={STATUS_TONES[st]} onClick={() => handleQuickStatusChange(viewingTask.id, st)} className={`${board.statusOpt} ${board.tone}`}>
                          {QUICK_STATUS_LABELS[st]}
                        </button>
                      ))}
                    </div>
                  </div>
                </aside>
              </div>

              <footer className={board.dialogFoot}>
                <button type="button" onClick={closeTaskView} className={board.footBtn}>Close</button>
                <button type="button" onClick={() => { closeTaskView(); handleOpenEditTask(viewingTask); }} className={`${board.footBtn} ${board.footPrimary}`}>
                  <span className="material-symbols-outlined" style={{ fontSize: 18 }}>edit</span>Edit task
                </button>
              </footer>
            </section>
          </div>
        );
      })()}

      {/* ═════════════════════════════════════════════════════════════════
          CREATE / EDIT TASK MODAL (POP UP SHEET)
      ═════════════════════════════════════════════════════════════════ */}
      {showTaskModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-in fade-in duration-200">
          <div className="w-full max-w-xl md:max-w-2xl lg:max-w-3xl max-h-[90vh] overflow-y-auto rounded-3xl bg-[#0c0d18] border border-white/[0.12] p-5 sm:p-7 shadow-2xl relative space-y-5 themed-scroll">
            {/* Modal Header */}
            <div className="flex items-center justify-between pb-4 border-b border-white/[0.08]">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-cyan-500/10 border border-cyan-500/30 text-cyan-400 flex items-center justify-center">
                  <span className="material-symbols-outlined text-xl">
                    {editingTask ? "edit_note" : "add_task"}
                  </span>
                </div>
                <div>
                  <h3 className="text-base sm:text-lg font-bold text-white font-['Space_Grotesk']">
                    {editingTask ? "Edit Sprint Task" : "Assign New Sprint Task"}
                  </h3>
                  <p className="text-[11px] text-gray-400 font-mono">
                    {editingTask ? "Update deliverables, progress, and deadlines" : "Assign work deliverable to your team member"}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  setShowTaskModal(false);
                  setEditingTask(null);
                }}
                className="w-8 h-8 rounded-xl bg-white/[0.04] hover:bg-white/[0.1] text-gray-400 hover:text-white flex items-center justify-center transition cursor-pointer"
              >
                <span className="material-symbols-outlined text-base">close</span>
              </button>
            </div>

            {/* Modal Form */}
            <form onSubmit={handleSaveTask} className="space-y-4">
              {/* 1. Assign to Employee */}
              <div>
                <label className="text-[11px] font-mono text-gray-400 uppercase tracking-wider block mb-1.5">
                  Assign To Team Member *
                </label>
                <AdminSelect
                  required
                  value={taskForm.assignedToStaffId}
                  onChange={(e) => setTaskForm({ ...taskForm, assignedToStaffId: e.target.value })}
                  className="w-full h-11 bg-black/50 border border-white/[0.1] rounded-xl px-3.5 text-xs text-white focus:outline-none focus:border-cyan-400 cursor-pointer font-mono"
                >
                  {staffList.map((s) => (
                    <option key={s.id} value={s.id} className="bg-[#0e0e1a]">
                      {s.name} — {s.staffType} ({s.email})
                    </option>
                  ))}
                </AdminSelect>
              </div>

              {/* 2. Task Title */}
              <div>
                <label className="text-[11px] font-mono text-gray-400 uppercase tracking-wider block mb-1.5">
                  Task Title / Sprint Objective *
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Implement user authentication token refresh"
                  value={taskForm.title}
                  onChange={(e) => setTaskForm({ ...taskForm, title: e.target.value })}
                  className="w-full h-11 bg-black/50 border border-white/[0.1] rounded-xl px-3.5 text-xs text-white focus:outline-none focus:border-cyan-400 font-mono placeholder:text-gray-600"
                />
              </div>

              {/* 3. Category & Priority */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-[11px] font-mono text-gray-400 uppercase tracking-wider block mb-1.5">
                    Category
                  </label>
                  <AdminSelect
                    value={taskForm.category}
                    onChange={(e) => setTaskForm({ ...taskForm, category: e.target.value })}
                    className="w-full h-11 bg-black/50 border border-white/[0.1] rounded-xl px-3 text-xs text-white focus:outline-none focus:border-cyan-400 cursor-pointer font-mono"
                  >
                    {TASK_CATEGORIES.map((c) => (
                      <option key={c} value={c} className="bg-[#0e0e1a]">
                        {c}
                      </option>
                    ))}
                  </AdminSelect>
                </div>

                <div>
                  <label className="text-[11px] font-mono text-gray-400 uppercase tracking-wider block mb-1.5">
                    Priority Level
                  </label>
                  <AdminSelect
                    value={taskForm.priority}
                    onChange={(e) => setTaskForm({ ...taskForm, priority: e.target.value as TaskPriority })}
                    className="w-full h-11 bg-black/50 border border-white/[0.1] rounded-xl px-3 text-xs text-white focus:outline-none focus:border-cyan-400 cursor-pointer font-mono"
                  >
                    <option value="low" className="bg-[#0e0e1a]">Low Priority</option>
                    <option value="normal" className="bg-[#0e0e1a]">Normal Priority</option>
                    <option value="high" className="bg-[#0e0e1a]">High Priority</option>
                    <option value="urgent" className="bg-[#0e0e1a]">🚨 Urgent</option>
                  </AdminSelect>
                </div>
              </div>

              {/* 4. Starting Date & Time and Deadline (End Date & Time) */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 p-3.5 sm:p-4 rounded-2xl bg-cyan-500/[0.03] border border-cyan-500/15">
                {/* Starting Schedule */}
                <div className="flex flex-col justify-between space-y-2.5 p-3 rounded-xl bg-white/[0.02] border border-white/[0.06]">
                  <div className="flex items-center gap-1.5 text-cyan-400 text-xs font-semibold">
                    <span className="material-symbols-outlined text-[15px]">play_circle</span>
                    <span>Starting Schedule (Unlocked At)</span>
                  </div>
                  <div className="grid grid-cols-2 gap-2 items-start">
                    <div className="min-w-0">
                      <label className="text-[10px] font-mono text-gray-400 uppercase tracking-wider block mb-1">
                        Start Date *
                      </label>
                      <AdminDateInput
                        type="date"
                        required
                        value={taskForm.startDate}
                        onChange={(e) => setTaskForm({ ...taskForm, startDate: e.target.value })}
                        className="w-full"
                      />
                    </div>
                    <div className="min-w-0">
                      <label className="text-[10px] font-mono text-gray-400 uppercase tracking-wider block mb-1">
                        Start Time
                      </label>
                      <AdminDateInput
                        type="time"
                        value={taskForm.startTime}
                        onChange={(e) => setTaskForm({ ...taskForm, startTime: e.target.value })}
                        className="w-full"
                      />
                    </div>
                  </div>
                  <div className="min-h-[32px] flex items-center">
                    <p className="text-[10px] sm:text-[11px] text-gray-500 leading-snug">
                      Employee will see a countdown timer until this moment.
                    </p>
                  </div>
                </div>

                {/* Deadline Schedule */}
                <div className="flex flex-col justify-between space-y-2.5 p-3 rounded-xl bg-white/[0.02] border border-white/[0.06]">
                  <div className="flex items-center gap-1.5 text-pink-400 text-xs font-semibold">
                    <span className="material-symbols-outlined text-[15px]">event_busy</span>
                    <span>Deadline & End Target</span>
                  </div>
                  <div className="grid grid-cols-2 gap-2 items-start">
                    <div className="min-w-0">
                      <label className="text-[10px] font-mono text-gray-400 uppercase tracking-wider block mb-1">
                        End Date *
                      </label>
                      <AdminDateInput
                        type="date"
                        required
                        value={taskForm.dueDate}
                        onChange={(e) => setTaskForm({ ...taskForm, dueDate: e.target.value })}
                        className="w-full"
                      />
                    </div>
                    <div className="min-w-0">
                      <label className="text-[10px] font-mono text-gray-400 uppercase tracking-wider block mb-1">
                        End Time
                      </label>
                      <AdminDateInput
                        type="time"
                        value={taskForm.dueTime}
                        onChange={(e) => setTaskForm({ ...taskForm, dueTime: e.target.value })}
                        className="w-full"
                      />
                    </div>
                  </div>
                  <div className="min-h-[32px] flex items-center justify-between gap-2 pt-0.5">
                    <span className="text-[10px] sm:text-[11px] text-gray-400 font-mono whitespace-nowrap">
                      Est. Sprints Hours:
                    </span>
                    <div className="flex items-center gap-1.5 flex-shrink-0">
                      <input
                        type="number"
                        min="1"
                        max="120"
                        value={taskForm.estimatedHours}
                        onChange={(e) => setTaskForm({ ...taskForm, estimatedHours: Number(e.target.value) })}
                        className="transparent-input w-16 text-xs text-center font-mono font-bold focus:outline-none focus:border-[#2cecf7]"
                        style={{
                          minHeight: "30px",
                          height: "30px",
                          padding: "0 6px",
                          borderRadius: "8px",
                          background: "var(--admin-control, rgba(0,0,0,0.4))",
                          color: "var(--devengine-text, #2cecf7)",
                          border: "1px solid var(--admin-line, rgba(255,255,255,0.15))",
                        }}
                      />
                      <span className="text-[10px] sm:text-[11px] text-gray-500 font-mono">hrs</span>
                    </div>
                  </div>
                </div>
              </div>

              {/* 5. If editing: Status & Progress slider */}
              {editingTask && (
                <div className="p-3.5 rounded-2xl bg-white/[0.02] border border-white/5 space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="text-[11px] font-mono text-gray-400 uppercase tracking-wider block mb-1.5">
                        Task Progress Status
                      </label>
                      <AdminSelect
                        value={taskForm.status}
                        onChange={(e) => setTaskForm({ ...taskForm, status: e.target.value as TaskStatus })}
                        className="w-full h-10 bg-black/40 border border-white/[0.1] rounded-xl px-3 text-xs text-white focus:outline-none focus:border-cyan-400 font-mono"
                      >
                        <option value="todo" className="bg-[#0e0e1a]">To Do</option>
                        <option value="in_progress" className="bg-[#0e0e1a]">In Progress</option>
                        <option value="in_review" className="bg-[#0e0e1a]">Under Review</option>
                        <option value="completed" className="bg-[#0e0e1a]">Completed</option>
                      </AdminSelect>
                    </div>

                    <div>
                      <div className="flex items-center justify-between text-[11px] font-mono text-gray-400 mb-1.5">
                        <span>Progress %:</span>
                        <span className="text-cyan-300 font-bold">{taskForm.progressPercent}%</span>
                      </div>
                      <input
                        type="range"
                        min="0"
                        max="100"
                        step="5"
                        value={taskForm.progressPercent}
                        onChange={(e) => setTaskForm({ ...taskForm, progressPercent: Number(e.target.value) })}
                        className="w-full accent-cyan-400 cursor-pointer"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="text-[11px] font-mono text-gray-400 uppercase tracking-wider block mb-1.5">
                      Admin Feedback / Notes
                    </label>
                    <input
                      type="text"
                      placeholder="Feedback for the employee"
                      value={taskForm.adminFeedback}
                      onChange={(e) => setTaskForm({ ...taskForm, adminFeedback: e.target.value })}
                      className="w-full h-10 bg-black/40 border border-white/[0.1] rounded-xl px-3 text-xs text-white focus:outline-none focus:border-cyan-400 font-mono"
                    />
                  </div>
                </div>
              )}

              {/* 6. Description / Deliverables */}
              <div>
                <label className="text-[11px] font-mono text-gray-400 uppercase tracking-wider block mb-1.5">
                  Detailed Scope & Deliverables
                </label>
                <textarea
                  rows={3}
                  placeholder="Deliverables and reference links"
                  value={taskForm.description}
                  onChange={(e) => setTaskForm({ ...taskForm, description: e.target.value })}
                  className="w-full bg-black/50 border border-white/[0.1] rounded-xl p-3 text-xs text-white focus:outline-none focus:border-cyan-400 font-mono placeholder:text-gray-600 resize-none leading-relaxed"
                />
              </div>

              {/* Task Attachments Section */}
              <div className="space-y-3 pt-1">
                <AttachmentPicker
                  label="Task Reference Documents / Briefs (Optional)"
                  hint="Specs, briefs, design files (up to 10 MB each, max 5)"
                  folder="task_attachments"
                  prefix={taskForm.assignedToStaffId || "admin"}
                  value={taskForm.adminAttachments}
                  onChange={(adminAttachments) => setTaskForm({ ...taskForm, adminAttachments })}
                />
                {editingTask && editingTask.submissionAttachments && editingTask.submissionAttachments.length > 0 && (
                  <div className="p-3.5 rounded-2xl bg-white/[0.02] border border-white/5 space-y-2">
                    <span className="text-[11px] font-mono text-emerald-400 uppercase tracking-wider block">
                      Employee Deliverables & Attachments ({editingTask.submissionAttachments.length})
                    </span>
                    <AttachmentList attachments={editingTask.submissionAttachments} />
                  </div>
                )}
              </div>

              {/* Modal Footer Actions */}
              <div className="flex items-center justify-between gap-3 pt-3 border-t border-white/[0.08]">
                {editingTask ? (
                  <button
                    type="button"
                    disabled={isDeletingTask}
                    onClick={() => handleDeleteTask(editingTask.id)}
                    className="px-3.5 py-2 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 hover:text-rose-300 border border-rose-500/25 text-xs font-semibold transition cursor-pointer flex items-center gap-1.5 disabled:opacity-50"
                  >
                    <span className="material-symbols-outlined text-[15px]">delete</span>
                    <span>{isDeletingTask ? "Deleting..." : "Delete Task"}</span>
                  </button>
                ) : (
                  <div />
                )}

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setShowTaskModal(false);
                      setEditingTask(null);
                    }}
                    className="px-4 py-2 rounded-xl text-xs text-gray-400 hover:text-white"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isSubmittingTask}
                    className="px-5 py-2.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-bold transition cursor-pointer shadow-md shadow-cyan-500/20 disabled:opacity-50 flex items-center gap-1.5"
                  >
                    <span className="material-symbols-outlined text-[15px]">
                      {editingTask ? "save" : "check"}
                    </span>
                    <span>{isSubmittingTask ? "Saving..." : editingTask ? "Update Task" : "Assign Task"}</span>
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ═════════════════════════════════════════════════════════════════
          FEEDBACK MODAL FOR DAILY REPORTS
      ═════════════════════════════════════════════════════════════════ */}
      {activeUpdate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md">
          <div className="w-full max-w-lg rounded-3xl bg-[#0c0d18] border border-white/[0.12] p-6 shadow-2xl relative">
            <div className="flex items-center justify-between pb-4 border-b border-white/[0.08]">
              <h3 className="text-base font-bold text-white font-['Space_Grotesk']">
                Provide Feedback to {activeUpdate.staffName}
              </h3>
              <button
                type="button"
                onClick={() => setActiveUpdate(null)}
                className="text-gray-400 hover:text-white"
              >
                <span className="material-symbols-outlined text-lg">close</span>
              </button>
            </div>

            <form onSubmit={handleSaveFeedback} className="mt-5 space-y-4">
              <div className="p-3 rounded-xl bg-white/[0.02] border border-white/[0.05] text-xs text-gray-300">
                <span className="text-gray-500 block text-[10px] uppercase font-mono">Report Date:</span>
                <span className="font-mono text-cyan-300">{activeUpdate.date} ({activeUpdate.hoursWorked} hrs)</span>
              </div>

              <div>
                <label className="text-[11px] font-mono text-gray-400 uppercase tracking-wider block mb-1">
                  Administrator Remarks / Review Feedback
                </label>
                <textarea
                  required
                  rows={4}
                  placeholder="Progress notes and next steps"
                  value={feedbackText}
                  onChange={(e) => setFeedbackText(e.target.value)}
                  className="w-full bg-black/40 border border-white/[0.1] rounded-xl p-3 text-sm text-white focus:outline-none focus:border-cyan-500 placeholder:text-gray-600 resize-none font-mono"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-3 border-t border-white/[0.08]">
                <button
                  type="button"
                  onClick={() => setActiveUpdate(null)}
                  className="px-4 py-2 rounded-xl text-xs text-gray-400 hover:text-white"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmittingFeedback}
                  className="px-5 py-2.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-bold transition cursor-pointer disabled:opacity-50"
                >
                  {isSubmittingFeedback ? "Saving..." : "Save Feedback"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </AdminLayout>
  );
}
