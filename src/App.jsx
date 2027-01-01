// src/App.jsx
import { useState, useEffect, useLayoutEffect, useRef, useCallback } from 'react';
import CalendarHeader from './components/CalendarHeader';
import Sidebar from './components/Sidebar';
import CalendarGrid from './components/CalendarGrid';
import MotivationSlider from './components/MotivationSlider';
import TaskForm from './components/TaskForm';
import TaskList from './components/TaskList';
import DayView from './components/DayView';
import YearView from './components/YearView';
import MonthView from './components/MonthView';
import DayDetailPanel from './components/DayDetailPanel';
import TaskCreationCard from './components/TaskCreationCard';
import CalendarConflictModal from './components/CalendarConflictModal';
import './components/CalendarConflictModal.css';
import CreateSheet from './components/CreateSheet';
import { useLayoutMode, getLayoutMode } from './hooks/useLayoutMode';
import { CalendarZoomProvider } from './hooks/useCalendarPinchZoom';
import useDrawerEdgeSwipe from './hooks/useDrawerEdgeSwipe';
import { useAuth } from './context/AuthContext';
import { sortEventsByDeadline, sortTasks } from './utils/taskSorter';
import { isItemScheduled, isSameDate, sameCalendarItemId, startOfDay } from './utils/calendarItems';
import {
  clearConflictChoice,
  clearLocalTasks,
  fetchCloudItems,
  isUuid,
  loadSavedLocalTasks,
  newItemId,
  readConflictChoice,
  rememberConflictChoice,
  replaceCloudWithLocal,
  saveLocalTasks,
  uploadLocalItems,
} from './lib/items';
import { applyQueue, enqueue, flushQueue, pendingCount, readCache, readQueue, syncCalendar, writeCache } from './lib/sync';
import { isOffline, isTransientError, onReconnect } from './lib/network';
import { storage } from './lib/storage';
import { showAlert, showConfirm } from './lib/dialog';
import { haptic } from './lib/haptics';
import { useSettings } from './lib/settings';
import { syncReminders } from './lib/reminders';
import { reportError } from './lib/crashReporting';
import { SCREENSHOT_MODE } from './lib/platform';
import { registerBackHandler } from './lib/androidBack';
import { screenshotScene } from './lib/screenshotMode';
import './index.css';

const OFFLINE_LOAD_MESSAGE = "You're offline. Connect to the internet to load your calendar.";

const formatTime = (totalMinutes) => {
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
};

const formatDate = (date) => {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

const AUTO_SCHEDULE_EXTRA_DAYS = 60;

function parseHm(value) {
  if (typeof value !== 'string' || !value.includes(':')) return null;
  const [h, m] = value.split(':').map(Number);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return null;
  return h * 60 + m;
}

function deadlineKeyOf(task) {
  if (typeof task?.deadline === 'string' && task.deadline.includes('-')) return task.deadline;
  if (task?.deadline instanceof Date && !Number.isNaN(task.deadline.getTime())) return formatDate(task.deadline);
  return '';
}

function dateFromKey(key) {
  const [year, month, day] = key.split('-').map(Number);
  return new Date(year, month - 1, day);
}

function endFromDuration(deadlineStr, startTime, durationMinutes) {
  const startDate = dateFromKey(deadlineStr);
  const startMinutes = parseHm(startTime) ?? 0;
  const endTotal = startMinutes + Math.max(1, durationMinutes);
  const extraDays = Math.floor(endTotal / (24 * 60));
  const endClock = endTotal % (24 * 60);
  const endDate = new Date(startDate);
  endDate.setDate(endDate.getDate() + extraDays);
  return {
    endTime: formatTime(endClock),
    endDeadline: extraDays > 0 ? formatDate(endDate) : null,
  };
}

function intervalsOnDate(items, dateStr, ignoreId) {
  const day = dateFromKey(dateStr).getTime();
  const slots = [];
  items.forEach((item) => {
    if (!item?.startTime || !item?.endTime || item.id === ignoreId) return;
    const startKey = deadlineKeyOf(item);
    if (!startKey) return;
    const startDay = dateFromKey(startKey).getTime();
    const endKey = typeof item.endDeadline === 'string' && item.endDeadline ? item.endDeadline : null;
    let endDay = endKey ? dateFromKey(endKey).getTime() : startDay;
    const startMinutes = parseHm(item.startTime);
    const endMinutes = parseHm(item.endTime);
    if (startMinutes == null || endMinutes == null) return;
    if (!endKey && endMinutes <= startMinutes) endDay = startDay + 24 * 60 * 60 * 1000;
    if (day < startDay || day > endDay) return;
    if (day === startDay && day === endDay && endMinutes > startMinutes) {
      slots.push({ start: startMinutes, end: endMinutes });
    } else if (day === startDay) {
      slots.push({ start: startMinutes, end: 24 * 60 });
    } else if (day === endDay) {
      if (endMinutes > 0) slots.push({ start: 0, end: endMinutes });
    } else {
      slots.push({ start: 0, end: 24 * 60 });
    }
  });
  return slots;
}

const ITEM_ACTION_SELECTOR = [
  '.task-complete-btn',
  '.task-delete-btn',
  '.task-edit-btn',
  '.task-actions-dropdown-trigger',
  '.task-actions-dropdown-menu',
  '.task-actions-dropdown-submenu',
  '.day-agenda-row-actions',
].join(', ');

const ITEM_SELECTION_SELECTOR = [
  '.calendar-time-block',
  '.day-time-block',
  '.day-agenda-row',
  '.mcg-chip',
  '.day-detail-item',
  '.task-list-item',
  '[data-task-id]',
].join(', ');

function isItemSelectionTarget(target) {
  if (!(target instanceof Element)) return false;
  if (target.closest(ITEM_ACTION_SELECTOR)) return false;
  return Boolean(target.closest(ITEM_SELECTION_SELECTOR));
}

const DASHBOARD_LIST_TITLES = {
  tasks: 'Task List',
  events: 'Event List',
  incomplete: 'Incomplete List',
  completed: 'Complete List',
};

function matchesDashboardFilter(item, filter) {
  const isTask = item.type === 'task';
  const isDone = item.status === 'completed';
  switch (filter) {
    case 'tasks':
      return isTask;
    case 'events':
      return item.type === 'event';
    case 'incomplete':
      return isTask && !isDone;
    case 'completed':
      return isTask && isDone;
    default:
      return isTask;
  }
}

const App = () => {
  const { user, loading: authLoading, signOut } = useAuth();
  const userId = user?.id ?? null;
  const userIdRef = useRef(userId);
  userIdRef.current = userId;

  const [tasks, setTasks] = useState([]);
  const tasksRef = useRef([]);
  tasksRef.current = tasks;
  const [hydratedUserId, setHydratedUserId] = useState(undefined);
  const [loadFailed, setLoadFailed] = useState(false);
  const loadFailedRef = useRef(false);
  loadFailedRef.current = loadFailed;
  const [hydrateAttempt, setHydrateAttempt] = useState(0);
  const [syncError, setSyncError] = useState('');
  const [conflict, setConflict] = useState(null);
  const [conflictBusy, setConflictBusy] = useState(false);
  const [offline, setOffline] = useState(false);
  const [pending, setPending] = useState(0);
  const [loadOffline, setLoadOffline] = useState(false);
  const hydratedRef = useRef(undefined);
  const editSeqRef = useRef(0);
  const resyncingRef = useRef(false);
  const { reminders: remindersOn } = useSettings();
  const tasksReady = !authLoading && hydratedUserId === userId;
  const { isCompact, isDrawerChrome, isCoarse } = useLayoutMode();
  const [motivation, setMotivation] = useState(3);
  const [viewMode, setViewMode] = useState(() => {
    const scene = SCREENSHOT_MODE ? screenshotScene() : '';
    if (scene === 'week' || scene === 'month' || scene === 'day') return scene;
    if (scene === 'create') return 'day';
    if (scene === 'calendar' && getLayoutMode() !== 'compact') return 'day';
    return getLayoutMode() === 'compact' ? 'day' : 'week';
  });
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerPresent, setDrawerPresent] = useState(false);
  const [drawerShown, setDrawerShown] = useState(false);
  const [drawerDragging, setDrawerDragging] = useState(false);
  const drawerOverlayRef = useRef(null);
  const drawerPanelRef = useRef(null);
  const [pinTodayToken] = useState(0);
  const [freezeAgendaToken, setFreezeAgendaToken] = useState(0);
  const [selectedDashboardButton, setSelectedDashboardButton] = useState(null);
  const [drawerSection, setDrawerSection] = useState('agenda');
  
  // Calendar navigation state - shared between CalendarGrid and Sidebar
  const [centerDay, setCenterDay] = useState(() => {
    const now = new Date();
    now.setHours(0,0,0,0);
    return now;
  });

  // Navigation transition state
  const [isNavigating, setIsNavigating] = useState(false);

  // Highlighting state for sidebar items
  const [highlightedItem, setHighlightedItem] = useState(null); // { id, type: 'task' | 'event' }
  const [listFocus, setListFocus] = useState(null); // dashboard list row, including unscheduled items
  const [locateToken, setLocateToken] = useState(0);
  
  // Trigger to clear activeBlockKey in CalendarGrid when Quick Move is used
  const [clearActiveBlockTrigger, setClearActiveBlockTrigger] = useState(0);
  const [isQuickMoving, setIsQuickMoving] = useState(false);
  const [focusNowToken] = useState(0);

  // Search state
  const [searchResults, setSearchResults] = useState(null);

  // Day detail panel for year/month views
  const [panelDate, setPanelDate] = useState(null);

  // Edit card state for TaskList
  const [editCardPos, setEditCardPos] = useState(null);
  const [editingTask, setEditingTask] = useState(null);
  const editCardKeyRef = useRef(0);
  const editCardRef = useRef(null);
  const closeEditDatePickerRef = useRef(null);
  const closeEditTimePickerRef = useRef(null);

  const reportSyncError = useCallback((err, message = 'Could not save to your account.') => {
    console.error(err);
    if (isTransientError(err)) {
      setSyncError("You're offline. Check your connection and try again.");
      return;
    }
    reportError(err instanceof Error ? err : new Error(err?.message || message));
    setSyncError(message);
  }, []);

  const replaceTasks = useCallback((next) => {
    tasksRef.current = next;
    setTasks(next);
  }, []);

  const markHydrated = useCallback((id) => {
    hydratedRef.current = id;
    setHydratedUserId(id);
  }, []);

  const resync = useCallback(async () => {
    const id = userIdRef.current;
    if (!id || resyncingRef.current) return;
    if (hydratedRef.current !== id) {
      if (loadFailedRef.current) setHydrateAttempt((n) => n + 1);
      return;
    }
    resyncingRef.current = true;
    const seq = editSeqRef.current;
    try {
      const result = await syncCalendar(id);
      if (userIdRef.current !== id) return;
      setOffline(result.offline);
      setPending(pendingCount(id));
      if (result.rejected.length) reportSyncError(result.rejected[0].error, "Some changes couldn't be saved.");
      // An edit made during the pull is newer than what came back.
      if (!result.offline && seq === editSeqRef.current) replaceTasks(result.items);
      else if (seq !== editSeqRef.current) writeCache(id, tasksRef.current);
    } catch (err) {
      console.error(err);
    } finally {
      resyncingRef.current = false;
    }
  }, [replaceTasks, reportSyncError]);

  useEffect(() => {
    if (authLoading) return undefined;

    let cancelled = false;
    const show = (items) => {
      replaceTasks(items);
      markHydrated(userId);
    };
    const timer = window.setTimeout(async () => {
      if (cancelled) return;
      setSyncError('');
      setLoadFailed(false);
      setLoadOffline(false);
      setOffline(false);
      setPending(pendingCount(userId));
      try {
        if (!userId) {
          setConflict(null);
          show(loadSavedLocalTasks());
          return;
        }

        // Show the saved copy right away when no migration decision is pending.
        const cached = readCache(userId);
        const local = loadSavedLocalTasks();
        const canShowEarly = Boolean(cached) && (local.length === 0 || readConflictChoice(userId) === 'cloud');
        const seq = editSeqRef.current;
        if (canShowEarly) show(applyQueue(cached, readQueue(userId)));

        const result = await syncCalendar(userId);
        if (cancelled) return;
        const cloud = result.items;
        setPending(pendingCount(userId));
        setOffline(result.offline);
        if (result.rejected.length) reportSyncError(result.rejected[0].error, "Some changes couldn't be saved.");
        if (canShowEarly && (result.offline || seq !== editSeqRef.current)) {
          writeCache(userId, tasksRef.current);
          return;
        }
        if (result.offline) {
          show(cloud);
          return;
        }

        if (cloud.length === 0 && local.length > 0) {
          const lockKey = `aridia-empty-upload:${userId}`;
          const now = Date.now();
          let ownsLock = true;
          try {
            const raw = storage.getItem(lockKey);
            const held = raw ? JSON.parse(raw) : null;
            if (held?.at && now - held.at < 20000) ownsLock = false;
            else storage.setItem(lockKey, JSON.stringify({ at: now }));
          } catch {
            ownsLock = true;
          }
          if (!ownsLock) {
            await new Promise((resolve) => window.setTimeout(resolve, 800));
            const latest = await fetchCloudItems(userId);
            if (latest.length) {
              clearLocalTasks();
              if (cancelled) return;
              show(latest);
              return;
            }
          }
          const uploaded = await uploadLocalItems(local, userId);
          // The insert already happened. Clear the device copy even if this
          // load was cancelled, or the next load can upload the same items again.
          clearLocalTasks();
          try { storage.removeItem(lockKey); } catch { /* ignore */ }
          if (cancelled) return;
          show(uploaded);
          return;
        }

        if (local.length > 0 && cloud.length > 0 && readConflictChoice(userId) !== 'cloud') {
          setConflict({ localItems: local, cloudItems: cloud });
          show(cloud);
          return;
        }

        if (local.length > 0 && readConflictChoice(userId) === 'cloud') {
          clearLocalTasks();
        }
        show(cloud);
      } catch (err) {
        if (cancelled) return;
        if (userId) {
          if (hydratedRef.current === userId) {
            reportSyncError(err, "Couldn't refresh your calendar.");
            return;
          }
          console.error(err);
          replaceTasks([]);
          setLoadOffline(isTransientError(err));
          setLoadFailed(true);
          markHydrated(undefined);
        } else {
          reportSyncError(err);
          show(loadSavedLocalTasks());
        }
      }
    }, 0);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [userId, authLoading, reportSyncError, hydrateAttempt, replaceTasks, markHydrated]);

  useEffect(() => {
    if (!userId) return undefined;
    const stop = onReconnect(() => resync());
    const wentOffline = () => setOffline(true);
    window.addEventListener('offline', wentOffline);
    return () => {
      stop();
      window.removeEventListener('offline', wentOffline);
    };
  }, [userId, resync]);

  // The browser can report "online" while the server is unreachable.
  useEffect(() => {
    if (!userId || !(offline || loadFailed)) return undefined;
    const timer = window.setInterval(() => {
      if (!isOffline()) resync();
    }, 30000);
    return () => window.clearInterval(timer);
  }, [userId, offline, loadFailed, resync]);

  useEffect(() => {
    if (tasksReady && userId) writeCache(userId, tasks);
  }, [tasks, tasksReady, userId]);

  useEffect(() => {
    if (!tasksReady) return undefined;
    const timer = window.setTimeout(() => syncReminders(tasks, remindersOn), 500);
    return () => window.clearTimeout(timer);
  }, [tasks, tasksReady, remindersOn]);

  useEffect(() => {
    if (!tasksReady || userId) return;
    if (!saveLocalTasks(tasks)) {
      setSyncError('Could not save your calendar on this device.');
      return;
    }
    if (tasks.length > 0) clearConflictChoice();
  }, [tasks, tasksReady, userId]);

  const writesBlocked = useCallback(() => {
    if (!userIdRef.current) return false;
    if (!loadFailedRef.current && hydratedRef.current === userIdRef.current) return false;
    setSyncError('Your calendar is still loading.');
    return true;
  }, []);

  const commit = useCallback((type, item, next) => {
    replaceTasks(next);
    const id = userIdRef.current;
    if (!id) return;
    editSeqRef.current += 1;
    enqueue(id, type, item);
    writeCache(id, next);
    setPending(pendingCount(id));
    flushQueue(id).then((result) => {
      if (userIdRef.current !== id) return;
      setPending(pendingCount(id));
      setOffline(result.offline);
      if (result.rejected.length) {
        reportSyncError(result.rejected[0].error, "That change couldn't be saved.");
        resync();
      } else if (!result.offline) {
        setSyncError('');
      }
    });
  }, [replaceTasks, reportSyncError, resync]);

  const addTask = useCallback((task) => {
    if (writesBlocked()) return;
    const safeTask = {
      ...task,
      id: isUuid(task.id) ? task.id : newItemId(),
      title: task.title || task.name || 'Untitled',
      energy: Number(task.energy) || 1,
      priority: Number(task.priority) || 1,
      deadline: task.deadline || '',
      time: task.startTime && task.endTime ? `${task.startTime} – ${task.endTime}` : 'Time not set',
      type: task.type || 'task',
      status: 'active',
    };
    haptic.success();
    commit('insert', safeTask, [...tasksRef.current, safeTask]);
  }, [commit, writesBlocked]);

  const deleteTask = useCallback((taskId) => {
    if (writesBlocked()) return;
    haptic.warning();
    commit('delete', { id: taskId }, tasksRef.current.filter((task) => task.id !== taskId));
  }, [commit, writesBlocked]);

  const updateTask = useCallback((taskId, updates) => {
    if (writesBlocked()) return;
    const current = tasksRef.current.find((task) => task.id === taskId);
    if (!current) return;
    const merged = updates.startTime && updates.endTime
      ? { ...current, ...updates, time: `${updates.startTime} – ${updates.endTime}` }
      : { ...current, ...updates };
    commit('update', merged, tasksRef.current.map((task) => (task.id === taskId ? merged : task)));
  }, [commit, writesBlocked]);

  const updateTaskStatus = useCallback((taskId, status) => {
    if (status === 'completed') haptic.success();
    else haptic.tap();
    updateTask(taskId, { status });
  }, [updateTask]);

  const handleKeepCloud = () => {
    clearLocalTasks();
    if (userId) rememberConflictChoice(userId, 'cloud');
    setConflict(null);
  };

  const handleUseLocalCalendar = async () => {
    if (!conflict || !userId) return;
    setConflictBusy(true);
    try {
      const uploaded = await replaceCloudWithLocal(conflict.localItems, userId);
      clearLocalTasks();
      replaceTasks(uploaded);
      setConflict(null);
    } catch (err) {
      reportSyncError(err);
    } finally {
      setConflictBusy(false);
    }
  };

  // Handle edit task from TaskList
  const handleEditTask = useCallback((task) => {
    // Calculate center position
    const cardWidth = 430;
    const cardHeight = 240;
    const centerX = (window.innerWidth - cardWidth) / 2;
    const centerY = (window.innerHeight - cardHeight) / 2;
    
    setEditingTask(task);
    setEditCardPos({
      x: centerX,
      y: centerY,
      flippedX: false,
      flippedY: false,
      isCentered: true
    });
    editCardKeyRef.current += 1;
  }, []);

  const handleAutoSchedule = useCallback(async (incoming) => {
    const task = tasksRef.current.find((item) => item.id === incoming?.id) || incoming;
    if (!task || task.type !== 'task') return;

    const now = new Date();
    const currentMinutes = now.getHours() * 60 + now.getMinutes();
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const todayStr = formatDate(today);
    const deadlineDateStr = deadlineKeyOf(task) || todayStr;
    const deadlineDate = dateFromKey(deadlineDateStr);
    deadlineDate.setHours(0, 0, 0, 0);
    const duration = Math.max(1, Number(task.duration) || 30);
    const items = tasksRef.current;

    const spanFree = (date, startMinutes) => {
      let remaining = duration;
      const cursorDate = new Date(date);
      let cursor = startMinutes;
      let guard = 0;
      const guardLimit = Math.ceil(duration / (24 * 60)) + 2;
      while (remaining > 0 && guard < guardLimit) {
        guard += 1;
        const dateStr = formatDate(cursorDate);
        const take = Math.min(remaining, 24 * 60 - cursor);
        const end = cursor + take;
        const overlaps = intervalsOnDate(items, dateStr, task.id).some(
          (slot) => cursor < slot.end && end > slot.start
        );
        if (overlaps) return false;
        remaining -= take;
        cursor = 0;
        cursorDate.setDate(cursorDate.getDate() + 1);
      }
      return remaining <= 0;
    };

    const findSlotOnDate = (date, startFromMinutes) => {
      const tryAt = (minutes) => {
        if (minutes >= 24 * 60 || !spanFree(date, minutes)) return null;
        const placed = endFromDuration(formatDate(date), formatTime(minutes), duration);
        return {
          startTime: formatTime(minutes),
          endTime: placed.endTime,
          endDeadline: placed.endDeadline,
          dateStr: formatDate(date),
        };
      };
      const roundedStart = Math.floor(startFromMinutes / 15) * 15;
      if (startFromMinutes !== roundedStart) {
        const exact = tryAt(startFromMinutes);
        if (exact) return exact;
      }
      for (let minutes = roundedStart; minutes < 24 * 60; minutes += 15) {
        if (minutes < startFromMinutes) continue;
        const slot = tryAt(minutes);
        if (slot) return slot;
      }
      return null;
    };

    const applySlot = (slot) => {
      updateTask(task.id, {
        startTime: slot.startTime,
        endTime: slot.endTime,
        deadline: slot.dateStr,
        endDeadline: slot.endDeadline,
      });
    };

    let currentCheckDate = new Date(today);
    while (currentCheckDate.getTime() <= deadlineDate.getTime()) {
      const dateStr = formatDate(currentCheckDate);
      const result = findSlotOnDate(currentCheckDate, dateStr === todayStr ? currentMinutes : 0);
      if (result) {
        applySlot(result);
        return;
      }
      currentCheckDate.setDate(currentCheckDate.getDate() + 1);
    }

    const searchEnd = new Date(deadlineDate);
    searchEnd.setDate(searchEnd.getDate() + AUTO_SCHEDULE_EXTRA_DAYS);
    let nearestSlotAfterDeadline = null;
    while (currentCheckDate.getTime() <= searchEnd.getTime()) {
      const dateStr = formatDate(currentCheckDate);
      const result = findSlotOnDate(currentCheckDate, dateStr === todayStr ? currentMinutes : 0);
      if (result) {
        nearestSlotAfterDeadline = result;
        break;
      }
      currentCheckDate.setDate(currentCheckDate.getDate() + 1);
    }

    if (!nearestSlotAfterDeadline) {
      showAlert(`No open time in the ${AUTO_SCHEDULE_EXTRA_DAYS} days after the deadline.`, { title: 'No time available' });
      return;
    }

    const slotDate = dateFromKey(nearestSlotAfterDeadline.dateStr);
    const formattedDate = slotDate.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
    const [startHour, startMinute] = nearestSlotAfterDeadline.startTime.split(':').map(Number);
    const startHour12 = startHour === 0 ? 12 : startHour > 12 ? startHour - 12 : startHour;
    const ampm = startHour >= 12 ? 'PM' : 'AM';
    const formattedTime = `${startHour12}:${String(startMinute).padStart(2, '0')} ${ampm}`;
    const shouldReschedule = await showConfirm(`Task cannot be scheduled by deadline. Nearest available time is ${formattedDate} at ${formattedTime}. Reschedule?`, { title: 'Schedule later?', confirmLabel: 'Reschedule' });
    if (shouldReschedule) applySlot(nearestSlotAfterDeadline);
  }, [updateTask]);

  const centerDayRef = useRef(centerDay);
  centerDayRef.current = centerDay;
  const navigationTimerRef = useRef(null);

  // Smooth navigation function with slide animation.
  // Accepts a Date or an updater so rapid clicks stack on the latest day
  // instead of the day from the last render.
  const smoothNavigateTo = useCallback((targetDate) => {
    const current = centerDayRef.current;
    const resolved = typeof targetDate === 'function' ? targetDate(current) : targetDate;
    const next = startOfDay(resolved);
    if (isSameDate(current, next)) return;

    centerDayRef.current = next;
    setIsNavigating(true);
    setCenterDay(next);

    if (navigationTimerRef.current) clearTimeout(navigationTimerRef.current);
    navigationTimerRef.current = setTimeout(() => {
      navigationTimerRef.current = null;
      setIsNavigating(false);
    }, 400); // Slightly longer for better visual effect
  }, []);

  const navigateMonth = useCallback((targetDate) => {
    const current = centerDayRef.current;
    const resolved = typeof targetDate === 'function' ? targetDate(current) : targetDate;
    const next = startOfDay(resolved);
    if (!isSameDate(current, next)) {
      setFreezeAgendaToken((n) => n + 1);
    }
    smoothNavigateTo(targetDate);
  }, [smoothNavigateTo]);

  const handleSetViewMode = useCallback((mode) => {
    setPanelDate(null);
    setHighlightedItem(null);
    setListFocus(null);
    setViewMode(mode);
  }, []);

  const prefersReducedMotion = () =>
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  useEffect(() => {
    if (!isDrawerChrome || !drawerShown) return undefined;
    const root = drawerPanelRef.current;
    if (!root) return undefined;
    const previouslyFocused = document.activeElement;
    const focusable = () => [...root.querySelectorAll('a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])')];
    const first = focusable()[0];
    if (first instanceof HTMLElement) first.focus();
    const onKey = (event) => {
      if (event.key !== 'Tab') return;
      const items = focusable();
      if (!items.length) return;
      const firstItem = items[0];
      const lastItem = items[items.length - 1];
      if (event.shiftKey && document.activeElement === firstItem) {
        event.preventDefault();
        lastItem.focus();
      } else if (!event.shiftKey && document.activeElement === lastItem) {
        event.preventDefault();
        firstItem.focus();
      }
    };
    root.addEventListener('keydown', onKey);
    return () => {
      root.removeEventListener('keydown', onKey);
      if (previouslyFocused instanceof HTMLElement) previouslyFocused.focus();
    };
  }, [isDrawerChrome, drawerShown, drawerSection]);

  const closeDrawer = useCallback(() => {
    setDrawerOpen(false);
    setDrawerShown(false);
    if (prefersReducedMotion()) setDrawerPresent(false);
  }, []);

  useEffect(() => registerBackHandler(() => {
    if (editCardPos && editingTask) {
      setEditCardPos(null);
      setEditingTask(null);
      return true;
    }
    if (panelDate) {
      setPanelDate(null);
      return true;
    }
    if (drawerOpen) {
      closeDrawer();
      return true;
    }
    if (searchResults) {
      setSearchResults(null);
      return true;
    }
    return false;
  }), [editCardPos, editingTask, panelDate, drawerOpen, searchResults, closeDrawer]);

  const openDrawer = useCallback((section = 'agenda') => {
    setDrawerSection(section === 'tasks' ? 'tasks' : 'agenda');
    setDrawerPresent(true);
    setDrawerOpen(true);
    if (prefersReducedMotion()) setDrawerShown(true);
  }, []);

  const toggleDrawer = useCallback(() => {
    if (drawerOpen && drawerSection === 'tasks') closeDrawer();
    else openDrawer('tasks');
  }, [drawerOpen, drawerSection, closeDrawer, openDrawer]);

  useEffect(() => {
    if (!SCREENSHOT_MODE || !tasksReady) return undefined;
    const scene = screenshotScene();
    const timer = window.setTimeout(() => {
      if (scene === 'tasks') {
        if (isDrawerChrome) openDrawer('tasks');
        else setDragProgress(0.55);
      } else if (scene === 'agenda' && isDrawerChrome) {
        openDrawer('agenda');
      } else if (scene === 'create' && !isCompact) {
        handleEditTask(tasksRef.current[2]);
      }
    }, 300);
    return () => window.clearTimeout(timer);
  }, [tasksReady, isDrawerChrome, isCompact, openDrawer, handleEditTask]);

  const suppressDrawerClickRef = useDrawerEdgeSwipe({
    enabled: isDrawerChrome,
    isOpen: drawerOpen,
    drawerMounted: drawerPresent,
    overlayRef: drawerOverlayRef,
    onPreview: () => {
      setDrawerDragging(true);
      setDrawerPresent(true);
    },
    onCommitOpen: () => {
      openDrawer();
      setDrawerShown(true);
      setDrawerDragging(false);
    },
    onCommitClose: () => {
      setDrawerDragging(false);
      closeDrawer();
    },
    onRevert: () => {
      setDrawerDragging(false);
    },
  });

  const handleDrawerOverlayClick = useCallback(() => {
    if (suppressDrawerClickRef.current) {
      suppressDrawerClickRef.current = false;
      return;
    }
    closeDrawer();
  }, [closeDrawer, suppressDrawerClickRef]);

  useEffect(() => {
    if (!isDrawerChrome) {
      setDrawerOpen(false);
      setDrawerShown(false);
      setDrawerPresent(false);
      setDrawerDragging(false);
    }
  }, [isDrawerChrome]);

  useLayoutEffect(() => {
    if (!isDrawerChrome || !drawerPresent || !drawerOpen || drawerShown) return undefined;
    if (prefersReducedMotion()) {
      setDrawerShown(true);
      return undefined;
    }
    const id = requestAnimationFrame(() => setDrawerShown(true));
    return () => cancelAnimationFrame(id);
  }, [isDrawerChrome, drawerPresent, drawerOpen, drawerShown]);

  useEffect(() => {
    if (drawerOpen || drawerDragging || !drawerPresent || !isDrawerChrome) return undefined;
    const timeout = window.setTimeout(() => setDrawerPresent(false), 360);
    return () => window.clearTimeout(timeout);
  }, [drawerOpen, drawerDragging, drawerPresent, isDrawerChrome]);

  useEffect(() => {
    if (!drawerOpen) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') closeDrawer();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [drawerOpen, closeDrawer]);

  const scrollDrawerSection = useCallback((section, behavior) => {
    const root = drawerOverlayRef.current;
    if (!root) return;
    if (section === 'tasks') {
      const panel = root.querySelector('.dashboard-panel');
      const motivation = panel?.querySelector('[data-drawer-target="motivation"]');
      if (!panel) return;
      const top = motivation
        ? Math.max(0, panel.scrollTop + motivation.getBoundingClientRect().top - panel.getBoundingClientRect().top - 8)
        : 0;
      panel.scrollTo({ top, behavior });
      return;
    }
    const scroller = root.querySelector('[data-agenda-scroll]');
    if (!scroller) return;
    const now = new Date();
    const todayKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    const todayBlock = scroller.querySelector(`[data-date="${todayKey}"]`);
    const top = todayBlock
      ? Math.max(0, scroller.scrollTop + todayBlock.getBoundingClientRect().top - scroller.getBoundingClientRect().top - 8)
      : 0;
    scroller.scrollTo({ top, behavior });
  }, []);

  useLayoutEffect(() => {
    if (!isDrawerChrome || !drawerShown || drawerSection !== 'agenda') return undefined;
    const behavior = prefersReducedMotion() ? 'auto' : 'smooth';
    const id = requestAnimationFrame(() => scrollDrawerSection('agenda', behavior));
    return () => cancelAnimationFrame(id);
  }, [isDrawerChrome, drawerShown, drawerSection, scrollDrawerSection]);

  useLayoutEffect(() => {
    if (!isDrawerChrome || !drawerShown || drawerSection !== 'tasks') return undefined;
    const behavior = prefersReducedMotion() ? 'auto' : 'smooth';
    const id = requestAnimationFrame(() => scrollDrawerSection('tasks', behavior));
    return () => cancelAnimationFrame(id);
  }, [isDrawerChrome, drawerShown, drawerSection, selectedDashboardButton, scrollDrawerSection]);

  const openDayView = useCallback((date) => {
    setPanelDate(null);
    setHighlightedItem(null);
    setListFocus(null);
    setCenterDay(startOfDay(date));
    setViewMode('day');
  }, []);

  const openMonthView = useCallback((date) => {
    setPanelDate(null);
    setHighlightedItem(null);
    setListFocus(null);
    setCenterDay(startOfDay(date));
    setViewMode('month');
  }, []);

  const handleHighlightItem = useCallback((item, meta) => {
    setListFocus(null);
    setHighlightedItem(item);
    if (meta?.locate && viewMode === 'week') setLocateToken((n) => n + 1);
  }, [viewMode]);

  useEffect(() => {
    const handlePointerDown = (e) => {
      if (window.globalDragState?.suppressSelectionClear) {
        window.globalDragState.suppressSelectionClear = false;
        return;
      }
      if (isItemSelectionTarget(e.target)) return;
      setHighlightedItem(null);
      setListFocus(null);
    };
    document.addEventListener('mousedown', handlePointerDown, true);
    return () => document.removeEventListener('mousedown', handlePointerDown, true);
  }, []);

  // Quick move: Move task/event to different date (preserves time)
  const handleQuickMove = useCallback((incoming, target) => {
    const task = tasksRef.current.find((item) => item.id === incoming?.id) || incoming;
    if (!task) return;
    
    // Explicitly clear any highlighting to prevent unwanted highlights
    setHighlightedItem(null);
    setListFocus(null);
    
    // Set flag to indicate Quick Move is in progress (checked during render to prevent flicker)
    setIsQuickMoving(true);
    
    // Clear activeBlockKey immediately to prevent flickering/dimming
    setClearActiveBlockTrigger(prev => prev + 1);

    const now = new Date();
    now.setHours(0, 0, 0, 0);
    
    let targetDate;
    if (target === 'today') {
      targetDate = new Date(now);
    } else if (target === 'tomorrow') {
      targetDate = new Date(now);
      targetDate.setDate(targetDate.getDate() + 1);
    } else if (target === 'nextWeek') {
      targetDate = new Date(now);
      targetDate.setDate(targetDate.getDate() + 7);
    } else {
      return;
    }
    
    const newDeadline = formatDate(targetDate);
    
    // Always preserve time - just update the deadline
    let updates = { deadline: newDeadline };
    
    // Handle cross-day items: update endDeadline if needed (tasks and events)
    const deadlineKey = deadlineKeyOf(task);
    if (task.endDeadline && deadlineKey) {
      const [oldDeadlineYear, oldDeadlineMonth, oldDeadlineDay] = deadlineKey.split('-').map(Number);
      const [oldEndDeadlineYear, oldEndDeadlineMonth, oldEndDeadlineDay] = task.endDeadline.split('-').map(Number);
      const oldDeadlineDate = new Date(oldDeadlineYear, oldDeadlineMonth - 1, oldDeadlineDay);
      const oldEndDeadlineDate = new Date(oldEndDeadlineYear, oldEndDeadlineMonth - 1, oldEndDeadlineDay);
      const daysDiff = Math.round((oldEndDeadlineDate - oldDeadlineDate) / (1000 * 60 * 60 * 24));
      
      const newEndDeadlineDate = new Date(targetDate);
      newEndDeadlineDate.setDate(newEndDeadlineDate.getDate() + daysDiff);
      updates.endDeadline = formatDate(newEndDeadlineDate);
    } else if (task.startTime && task.endTime) {
      // Check if item is cross-day (endTime < startTime)
      const [startHour, startMinute] = task.startTime.split(':').map(Number);
      const [endHour, endMinute] = task.endTime.split(':').map(Number);
      if (endHour < startHour || (endHour === startHour && endMinute <= startMinute)) {
        // Preserve cross-day nature
        const endDeadlineDate = new Date(targetDate);
        endDeadlineDate.setDate(endDeadlineDate.getDate() + 1);
        updates.endDeadline = formatDate(endDeadlineDate);
      } else {
        // Clear endDeadline if no longer cross-day
        updates.endDeadline = null;
      }
    }

    updateTask(task.id, updates);
    
    // Ensure highlighting remains cleared after update
    setHighlightedItem(null);
    setListFocus(null);
    
    // Reset Quick Move flag after update completes
    // Use setTimeout to ensure it happens after render
    setTimeout(() => {
      setIsQuickMoving(false);
    }, 0);
  }, [updateTask]);

  const handleExtendDuration = useCallback((incoming, deltaMinutes) => {
    const task = tasksRef.current.find((item) => item.id === incoming?.id) || incoming;
    if (!task) return;

    if (task.type === 'task') {
      // For tasks, update duration property
      const currentDuration = task.duration || 30;
      const newDuration = currentDuration + deltaMinutes;
      
      // Prevent if duration would be < 1 minute
      if (newDuration < 1) return;
      
      const updates = { duration: newDuration };
      const deadlineKey = deadlineKeyOf(task);
      if (task.startTime && task.endTime && deadlineKey) {
        Object.assign(updates, endFromDuration(deadlineKey, task.startTime, newDuration));
      }
      updateTask(task.id, updates);
    } else if (task.type === 'event') {
      if (!task.startTime || !task.endTime) return;
      const deadlineKey = deadlineKeyOf(task);
      if (!deadlineKey) return;
      const startMinutes = parseHm(task.startTime);
      let endMinutes = parseHm(task.endTime);
      if (startMinutes == null || endMinutes == null) return;
      if (typeof task.endDeadline === 'string' && task.endDeadline) {
        const daysDiff = Math.round((dateFromKey(task.endDeadline) - dateFromKey(deadlineKey)) / (24 * 60 * 60 * 1000));
        endMinutes += Math.max(0, daysDiff) * 24 * 60;
      } else if (endMinutes <= startMinutes) {
        endMinutes += 24 * 60;
      }
      const newDuration = endMinutes - startMinutes + deltaMinutes;
      if (newDuration < 1) return;
      updateTask(task.id, endFromDuration(deadlineKey, task.startTime, newDuration));
    }
  }, [updateTask]);

  // Dismiss edit card on Escape or outside click
  useEffect(() => {
    if (!editCardPos || !editingTask) return;
    
    function handleKey(e) {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        
        // Close any open date picker using the proper method
        if (closeEditDatePickerRef.current) {
          closeEditDatePickerRef.current();
        }
        // Close any open time picker using the proper method
        if (closeEditTimePickerRef.current) {
          closeEditTimePickerRef.current();
        }
        // Close the edit card
        setEditCardPos(null);
        setEditingTask(null);
      }
    }
    
    function handleClick(e) {
      // Only prevent closing if clicking inside the card itself or its pickers
      if (editCardRef.current && editCardRef.current.contains(e.target)) return;
      if (document.querySelector('.aridia-datepicker-popper')?.contains(e.target)) return;
      if (document.querySelector('.custom-time-picker-modal')?.contains(e.target)) return;
      
      // Close any open time picker using the proper method
      if (closeEditTimePickerRef.current) {
        closeEditTimePickerRef.current();
      }
      
      // Close the edit card - this will happen for ANY click outside the card
      setEditCardPos(null);
      setEditingTask(null);
    }
    
    document.addEventListener('keydown', handleKey, true); // Use capture phase
    document.addEventListener('mousedown', handleClick);
    
    return () => {
      document.removeEventListener('keydown', handleKey, true);
      document.removeEventListener('mousedown', handleClick);
    };
  }, [editCardPos, editingTask]);

  const handleSidebarItemClick = (item) => {
    setListFocus(null);
    if (viewMode === 'month') {
      setHighlightedItem({ id: item.id, type: item.type });
      setLocateToken((n) => n + 1);
      const match = tasks.find((task) => sameCalendarItemId(item, task));
      if (match?.deadline) {
        const [year, month, day] = match.deadline.split('-').map(Number);
        const taskDate = new Date(year, month - 1, day);
        taskDate.setHours(0, 0, 0, 0);
        navigateMonth(taskDate);
      }
      return;
    }
    // Toggle highlighting - if clicking the same item, unhighlight it
    if (highlightedItem && highlightedItem.id === item.id && highlightedItem.type === item.type) {
      setHighlightedItem(null);
    } else {
      setHighlightedItem(item);
      if (viewMode === 'week') setLocateToken((n) => n + 1);
      if (isDrawerChrome) closeDrawer();
    }
  };

  const handleLocateListItem = useCallback((item) => {
    if (!item) return;
    const selection = { id: item.id, type: item.type };
    setListFocus(selection);
    if (!isItemScheduled(item)) {
      setHighlightedItem(null);
      return;
    }
    setHighlightedItem(selection);
    setLocateToken((n) => n + 1);
    if (isDrawerChrome) closeDrawer();
  }, [isDrawerChrome, closeDrawer]);

  // Auto-navigate calendar to highlighted task's day when it changes
  // Use a ref to track the last highlighted item ID to only navigate on actual changes
  const lastHighlightedItemIdRef = useRef(null);
  
  useEffect(() => {
    if (highlightedItem) {
      if (window.globalDragState?.suppressHighlightNavigation) {
        window.globalDragState.suppressHighlightNavigation = false;
        lastHighlightedItemIdRef.current = highlightedItem.id;
        return;
      }
      // Only auto-navigate if this is a new highlighted item (not a re-render)
      const isNewHighlight = lastHighlightedItemIdRef.current !== highlightedItem.id;
      
      if (isNewHighlight) {
        lastHighlightedItemIdRef.current = highlightedItem.id;
        if (viewMode === 'week') return;

        // Find the task that was highlighted
        const highlightedTask = tasks.find(task => task.id === highlightedItem.id);
        
        if (highlightedTask && highlightedTask.deadline) {
          // Parse the task's deadline
          const [year, month, day] = highlightedTask.deadline.split('-').map(Number);
          const taskDate = new Date(year, month - 1, day);
          taskDate.setHours(0, 0, 0, 0);
          
          // Navigate to the task's day when it's first highlighted
          smoothNavigateTo(taskDate);
        }
      }
    } else {
      // Clear the ref when highlighting is cleared
      lastHighlightedItemIdRef.current = null;
    }
  }, [highlightedItem, tasks, smoothNavigateTo, viewMode]);
  

  const dashboardItems = tasks.filter((item) =>
    matchesDashboardFilter(item, selectedDashboardButton)
  );
  const sortedTasks = selectedDashboardButton === 'events'
    ? sortEventsByDeadline(dashboardItems)
    : sortTasks(dashboardItems, motivation);
  const dashboardListTitle = DASHBOARD_LIST_TITLES[selectedDashboardButton] ?? 'Task List';

  // Drag state for dashboard handle
  const dragHandleRef = useRef(null);
  const [dragProgress, setDragProgress] = useState(0); // 0 = closed, 1 = fully open
  const [isDraggingDashboard, setIsDraggingDashboard] = useState(false);
  const sidebarBaseWidth = isDrawerChrome ? 0 : 360;
  const SIDEBAR_COLUMN_WIDTH = 340; // matches .sidebar width
  const TIME_COL_WIDTH = 80; // px, matches CalendarGrid

  useEffect(() => {
    const hide = isDrawerChrome || dragProgress > 0;
    document.documentElement.classList.toggle('hide-scrollbars', hide);
    return () => document.documentElement.classList.remove('hide-scrollbars');
  }, [isDrawerChrome, dragProgress]);

  // Calculate the available width for the main layout
  const [mainLayoutWidth, setMainLayoutWidth] = useState(window.innerWidth);
  const mainLayoutRef = useRef();
  useEffect(() => {
    function handleResize() {
      if (mainLayoutRef.current) {
        setMainLayoutWidth(mainLayoutRef.current.offsetWidth);
      } else {
        setMainLayoutWidth(window.innerWidth);
      }
    }
    window.addEventListener('resize', handleResize);
    handleResize();
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  // Comfortable width for the last visible column when dashboard is fully expanded
  const COMFORTABLE_COL_WIDTH = 180; // Adjusted for better spacing with wider sidebar
  // Maximum dashboard width: main layout width - sidebar - time column - comfortable last column width
  const dashboardMaxWidth = isDrawerChrome
    ? 0
    : Math.max(0, mainLayoutWidth - 360 - TIME_COL_WIDTH - COMFORTABLE_COL_WIDTH);
  const dashboardWidth = isDrawerChrome ? 0 : dragProgress * dashboardMaxWidth;
  const dashboardContentWidth = Math.max(0, dashboardMaxWidth + sidebarBaseWidth - SIDEBAR_COLUMN_WIDTH);

  const toggleDashboard = useCallback(() => {
    setDragProgress((prev) => (prev < 1 ? 1 : 0));
  }, []);

  useEffect(() => {
    if (isDrawerChrome) return undefined;
    const viewKeys = { d: 'day', w: 'week', m: 'month', y: 'year' };
    const onKey = (event) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const key = event.key.toLowerCase();
      const viewModeKey = viewKeys[key];
      if (key !== 't' && !viewModeKey) return;
      if (viewModeKey && event.repeat) return;
      const target = event.target;
      if (target instanceof HTMLElement) {
        const tag = target.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable) return;
      }
      event.preventDefault();
      if (key === 't') toggleDashboard();
      else handleSetViewMode(viewModeKey);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [isDrawerChrome, toggleDashboard, handleSetViewMode]);

  // Drag event handlers (with snap). Transitions stay off while the pointer
  // is down so the shell tracks 1:1; mouseup restores the ease for the snap.
  function handleDragStart(e) {
    if (isDrawerChrome) return;
    dragHandleRef.current?.closest('.sidebar-shell')?.classList.add('is-dragging');
    setIsDraggingDashboard(true);
    document.body.style.userSelect = 'none';
    window.addEventListener('pointermove', handleDrag);
    const end = () => {
      window.removeEventListener('pointerup', end);
      window.removeEventListener('pointercancel', end);
      handleDragEnd();
    };
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
    dragHandleRef.current._startX = e.clientX;
    dragHandleRef.current._startProgress = dragProgress;
  }
  function handleDrag(e) {
    if (!dragHandleRef.current) return;
    const dx = e.clientX - dragHandleRef.current._startX;
    const maxDx = dashboardMaxWidth;
    let newProgress = dragHandleRef.current._startProgress + dx / maxDx;
    newProgress = Math.max(0, Math.min(1, newProgress));
    // Snap to max if close
    if (newProgress > 0.95) newProgress = 1;
    setDragProgress(newProgress);
  }
  function handleDragEnd() {
    document.body.style.userSelect = '';
    window.removeEventListener('pointermove', handleDrag);
    dragHandleRef.current?.closest('.sidebar-shell')?.classList.remove('is-dragging');
    setIsDraggingDashboard(false);
    // Snap dragProgress to 0 or 1 if close to ends
    setDragProgress(prev => {
      if (prev < 0.05) return 0;
      if (prev > 0.95) return 1;
      return prev;
    });
  }

  return (
    <>
      <div className="frame-box">
        {(syncError || (offline && tasksReady && userId)) && !loadFailed && (
          <div className={`sync-banner${syncError ? '' : ' is-offline'}`} role="status">
            <span>
              {syncError || (pending > 0
                ? `You're offline. ${pending} ${pending === 1 ? 'change' : 'changes'} will sync when you reconnect.`
                : "You're offline. Changes will sync when you reconnect.")}
            </span>
            {syncError ? (
              <button type="button" className="sync-banner-retry" onClick={() => setSyncError('')}>Dismiss</button>
            ) : (
              <button type="button" className="sync-banner-retry" onClick={resync}>Retry</button>
            )}
          </div>
        )}
        {!tasksReady && (
          <div className="app-loading-mask" role="status">
            {loadFailed ? (
              <div className="app-load-failed">
                <p>{loadOffline ? OFFLINE_LOAD_MESSAGE : 'Could not load your calendar.'}</p>
                <button type="button" className="auth-primary" onClick={() => setHydrateAttempt((n) => n + 1)}>Retry</button>
                <button type="button" className="auth-secondary" onClick={() => signOut()}>Log out</button>
              </div>
            ) : 'Loading calendar…'}
          </div>
        )}
        <div className="app-wrapper">
          <div
            className="main-layout"
            ref={mainLayoutRef}
            style={{ position: 'relative', display: 'flex', flexDirection: 'row', height: '100%', width: '100%', background: '#2e0066' }}
          >
            {/* Sidebar and dashboard area */}
            {(isDrawerChrome ? drawerPresent : true) && (
            <div
              ref={isDrawerChrome ? drawerOverlayRef : undefined}
              className={isDrawerChrome ? `app-drawer-overlay${drawerShown ? ' is-open' : ''}${drawerDragging ? ' is-dragging' : ''}` : `sidebar-shell${isDraggingDashboard ? ' is-dragging' : ''}`}
              onClick={isDrawerChrome ? handleDrawerOverlayClick : undefined}
              style={isDrawerChrome ? undefined : {
                width: sidebarBaseWidth + dashboardWidth,
                '--dashboard-open-width': `${dashboardContentWidth}px`,
              }}
            >
              <div
                ref={isDrawerChrome ? drawerPanelRef : undefined}
                className={isDrawerChrome ? 'app-drawer' : undefined}
                id={isDrawerChrome ? 'drawer-panel' : undefined}
                role={isDrawerChrome && drawerShown ? 'dialog' : undefined}
                aria-modal={isDrawerChrome && drawerShown ? 'true' : undefined}
                aria-label={isDrawerChrome ? 'Calendar drawer' : undefined}
                data-section={isDrawerChrome ? drawerSection : undefined}
                onClick={isDrawerChrome ? (e) => e.stopPropagation() : undefined}
                onTransitionEnd={isDrawerChrome ? (event) => {
                  if (event.target !== event.currentTarget) return;
                  if (event.propertyName !== 'transform') return;
                  if (!drawerOpen) setDrawerPresent(false);
                } : undefined}
                style={isDrawerChrome ? undefined : {
                  width: '100%',
                  height: '100%',
                  display: 'flex',
                  flexDirection: 'row',
                  position: 'relative',
                  background: '#2e0066',
                }}
              >
              {isDrawerChrome && (
                <div className="drawer-section-jumps" role="tablist" aria-label="Agenda and tasks">
                  <button
                    type="button"
                    id="drawer-tab-agenda"
                    role="tab"
                    className={drawerSection === 'agenda' ? 'is-active' : ''}
                    aria-selected={drawerSection === 'agenda'}
                    aria-controls="drawer-panel"
                    onClick={() => {
                      setDrawerSection('agenda');
                      const behavior = prefersReducedMotion() ? 'auto' : 'smooth';
                      requestAnimationFrame(() => scrollDrawerSection('agenda', behavior));
                    }}
                  >
                    Agenda
                  </button>
                  <button
                    type="button"
                    id="drawer-tab-tasks"
                    role="tab"
                    className={drawerSection === 'tasks' ? 'is-active' : ''}
                    aria-selected={drawerSection === 'tasks'}
                    aria-controls="drawer-panel"
                    title="Tasks and motivation"
                    onClick={() => {
                      setDrawerSection('tasks');
                      const behavior = prefersReducedMotion() ? 'auto' : 'smooth';
                      requestAnimationFrame(() => scrollDrawerSection('tasks', behavior));
                    }}
                  >
                    Tasks
                  </button>
                </div>
              )}
              <Sidebar 
          tasks={tasks} 
          onDelete={deleteTask} 
          onUpdateStatus={updateTaskStatus}
          centerDay={centerDay}
          onItemClick={handleSidebarItemClick}
          onAutoSchedule={handleAutoSchedule}
          onQuickMove={handleQuickMove}
          onExtendDuration={handleExtendDuration}
          highlightedItem={highlightedItem}
          onHighlightItem={handleHighlightItem}
          onEdit={handleEditTask}
          searchResults={searchResults}
          allowCalendarDrag={!isDrawerChrome && !isCoarse}
          pinTodayToken={pinTodayToken}
          freezeAgendaToken={freezeAgendaToken}
          viewMode={viewMode}
        />
              {/* Dashboard panel with Aridia Classic */}
              <div
                className="dashboard-panel"
                style={isDrawerChrome ? {
                  width: '100%',
                  minWidth: 0,
                  maxWidth: 'none',
                  background: '#2e0066',
                  color: 'white',
                  overflow: 'auto',
                  display: 'flex',
                  flexDirection: 'column',
                  padding: '2rem 1.5rem',
                  opacity: 1,
                  pointerEvents: 'auto',
                  borderRight: 'none',
                  boxShadow: 'none',
                  borderRadius: '16px',
                } : {
                  pointerEvents: dragProgress > 0 ? 'auto' : 'none',
                }}
              >
                <div
                  className={isDrawerChrome ? undefined : 'dashboard-panel-body'}
                  style={isDrawerChrome
                    ? { width: '100%', minHeight: 'fit-content', flex: '1 1 auto' }
                    : {
                        opacity: dragProgress,
                        transform: `translateX(${(1 - dragProgress) * 12}px)`,
                      }}
                >
                  {/* Dashboard Header */}
                <div style={{ 
                  display: 'flex', 
                  gap: '1rem', 
                  marginBottom: '2rem', 
                  width: '100%',
                  flexWrap: 'wrap'
                }}>
                  <div style={{
                    background: '#2e0066',
                    padding: '1rem 1.5rem',
                    borderRadius: '12px',
                    display: 'flex',
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    flex: '1 1 150px',
                    minWidth: '120px',
                    border: '1px solid #a084e8',
                    overflow: 'hidden'
                  }}>
                    <div style={{
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'flex-start',
                      minWidth: 0,
                      flex: 1,
                      overflow: 'hidden'
                    }}>
                      <h1 style={{ 
                        fontSize: '1.5rem',
                        fontWeight: 700, 
                        color: 'white', 
                        margin: 0,
                        marginBottom: '0.25rem',
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        width: '100%'
                      }}>
                        Dashboard
                      </h1>
                      <span style={{ 
                        fontSize: '0.9rem',
                        color: 'white', 
                        fontWeight: 500,
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        width: '100%'
                      }}>
                        {new Date().toLocaleDateString('en-US', { 
                          month: 'numeric', 
                          day: 'numeric', 
                          year: 'numeric' 
                        })}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Task Summary Cards */}
                <div 
                  style={{ 
                    display: 'flex', 
                    gap: '1rem', 
                    marginBottom: '2rem', 
                    width: '100%',
                    flexWrap: 'wrap'
                  }}
                  onClick={(e) => {
                    // If clicking on the container itself (not a button), dehighlight
                    if (e.target === e.currentTarget) {
                      setSelectedDashboardButton(null);
                    }
                  }}
                >
                  {/* Tasks Card */}
                  <button
                    type="button"
                    aria-pressed={selectedDashboardButton === 'tasks'}
                    style={{
                      background: selectedDashboardButton === 'tasks' 
                        ? 'linear-gradient(135deg, #a084e8 0%, #8b5cf6 100%)' 
                        : '#2e0066',
                      padding: '1rem',
                      borderRadius: '12px',
                      flex: '1 1 150px',
                      minWidth: '120px',
                      display: 'flex',
                      flexDirection: 'row',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '0.5rem',
                      border: selectedDashboardButton === 'tasks' ? 'none' : '1px solid #a084e8',
                      cursor: 'pointer',
                      transition: 'all 0.2s ease',
                      caretColor: 'transparent',
                      font: 'inherit',
                      color: 'inherit'
                    }}
                    onClick={() => setSelectedDashboardButton('tasks')}
                  >
                    <span style={{ 
                      fontSize: '1.5rem', 
                      fontWeight: 700, 
                      color: 'white'
                    }}>
                      {tasks.filter((item) => matchesDashboardFilter(item, 'tasks')).length}
                    </span>
                    <span style={{ 
                      fontSize: '0.9rem', 
                      color: 'white',
                      fontWeight: 500
                    }}>
                      Tasks
                    </span>
                  </button>

                  {/* Events Card */}
                  <button
                    type="button"
                    aria-pressed={selectedDashboardButton === 'events'}
                    style={{
                      background: selectedDashboardButton === 'events' 
                        ? 'linear-gradient(135deg, #a084e8 0%, #8b5cf6 100%)' 
                        : '#2e0066',
                      padding: '1rem',
                      borderRadius: '12px',
                      flex: '1 1 150px',
                      minWidth: '120px',
                      display: 'flex',
                      flexDirection: 'row',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '0.5rem',
                      border: selectedDashboardButton === 'events' ? 'none' : '1px solid #a084e8',
                      cursor: 'pointer',
                      transition: 'all 0.2s ease',
                      caretColor: 'transparent',
                      font: 'inherit',
                      color: 'inherit'
                    }}
                    onClick={() => setSelectedDashboardButton('events')}
                  >
                    <span style={{ 
                      fontSize: '1.5rem', 
                      fontWeight: 700, 
                      color: 'white'
                    }}>
                      {tasks.filter((item) => matchesDashboardFilter(item, 'events')).length}
                    </span>
                    <span style={{ 
                      fontSize: '0.9rem', 
                      color: 'white',
                      fontWeight: 500
                    }}>
                      {tasks.filter((item) => matchesDashboardFilter(item, 'events')).length === 1 ? 'Event' : 'Events'}
                    </span>
                  </button>

                  {/* Incomplete Card */}
                  <button
                    type="button"
                    aria-pressed={selectedDashboardButton === 'incomplete'}
                    style={{
                      background: selectedDashboardButton === 'incomplete' 
                        ? 'linear-gradient(135deg, #a084e8 0%, #8b5cf6 100%)' 
                        : '#2e0066',
                      padding: '1rem',
                      borderRadius: '12px',
                      flex: '1 1 150px',
                      minWidth: '120px',
                      display: 'flex',
                      flexDirection: 'row',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '0.5rem',
                      border: selectedDashboardButton === 'incomplete' ? 'none' : '1px solid #a084e8',
                      cursor: 'pointer',
                      transition: 'all 0.2s ease',
                      caretColor: 'transparent',
                      font: 'inherit',
                      color: 'inherit'
                    }}
                    onClick={() => setSelectedDashboardButton('incomplete')}
                  >
                    <span style={{ 
                      fontSize: '1.5rem', 
                      fontWeight: 700, 
                      color: 'white'
                    }}>
                      {tasks.filter((item) => matchesDashboardFilter(item, 'incomplete')).length}
                    </span>
                    <span style={{ 
                      fontSize: '0.9rem', 
                      color: 'white',
                      fontWeight: 500
                    }}>
                      Incomplete
                    </span>
                  </button>

                  {/* Completed Card */}
                  <button
                    type="button"
                    aria-pressed={selectedDashboardButton === 'completed'}
                    style={{
                      background: selectedDashboardButton === 'completed' 
                        ? 'linear-gradient(135deg, #a084e8 0%, #8b5cf6 100%)' 
                        : '#2e0066',
                      padding: '1rem',
                      borderRadius: '12px',
                      flex: '1 1 150px',
                      minWidth: '120px',
                      display: 'flex',
                      flexDirection: 'row',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '0.5rem',
                      border: selectedDashboardButton === 'completed' ? 'none' : '1px solid #a084e8',
                      cursor: 'pointer',
                      transition: 'all 0.2s ease',
                      caretColor: 'transparent',
                      font: 'inherit',
                      color: 'inherit'
                    }}
                    onClick={() => setSelectedDashboardButton('completed')}
                  >
                    <span style={{ 
                      fontSize: '1.5rem', 
                      fontWeight: 700, 
                      color: 'white'
                    }}>
                      {tasks.filter((item) => matchesDashboardFilter(item, 'completed')).length}
                    </span>
                    <span style={{ 
                      fontSize: '0.9rem', 
                      color: 'white',
                      fontWeight: 500
                    }}>
                      Completed
                    </span>
                  </button>
                </div>

                {/* Aridia Classic Section */}
                <div 
                  style={{ 
                    marginTop: '0.5rem', 
                    width: '100%',
                    padding: '1.5rem',
                    background: '#2e0066',
                    borderRadius: '12px',
                    border: '1px solid #a084e8',
                    cursor: 'default',
                    overflow: 'hidden'
                  }}
                >
                  {(selectedDashboardButton == null || selectedDashboardButton === 'tasks') && (
                    <MotivationSlider motivation={motivation} setMotivation={setMotivation} />
                  )}
                  <TaskList 
                    tasks={sortedTasks}
                    title={dashboardListTitle}
                    onDelete={deleteTask} 
                    onEdit={handleEditTask}
                    onUpdateStatus={updateTaskStatus}
                    onAutoSchedule={handleAutoSchedule}
                    onQuickMove={handleQuickMove}
                    onExtendDuration={handleExtendDuration}
                    onLocateItem={handleLocateListItem}
                    listFocus={listFocus}
                  />
                  <TaskForm addTask={addTask} />
                </div>
                </div>
              </div>
              {!isDrawerChrome && (
              /* Vertical drag line (full height, invisible but interactive) */
              <div
                ref={dragHandleRef}
                className="dashboard-resize-handle"
                onPointerDown={handleDragStart}
                onDoubleClick={() => {
                  setDragProgress(prev => (prev < 1 ? 1 : 0));
                }}
                style={{ left: sidebarBaseWidth + dashboardWidth }}
              />
              )}
              </div>
            </div>
            )}
            {/* Calendar grid area, flush right and expanding left to the drag line */}
            <div className="calendar-wrapper" style={{ 
              flex: 1, 
              alignSelf: 'stretch', 
              marginLeft: 0,
              minWidth: 0,
              borderLeft: 'none'
            }}>
              <CalendarHeader 
                viewMode={viewMode} 
                setViewMode={handleSetViewMode} 
                tasks={tasks}
                onSearch={setSearchResults}
                sidebarWidth={sidebarBaseWidth + dashboardWidth}
                dashboardFullyOpen={!isDrawerChrome && dragProgress === 1}
                onHighlightItem={handleHighlightItem}
                compactChrome={isDrawerChrome}
                isCompact={isCompact}
                onOpenDrawer={toggleDrawer}
                onToggleDashboard={toggleDashboard}
                drawerOpen={drawerOpen}
                tasksDoorOpen={drawerOpen && drawerSection === 'tasks'}
              />
              <CalendarZoomProvider>
              {viewMode === 'week' && (
                <CalendarGrid 
                  onAdd={addTask} 
                  tasks={tasks} 
                  onDelete={deleteTask} 
                  onUpdateStatus={updateTaskStatus} 
                  onUpdateTask={updateTask}
                  centerDay={centerDay}
                  setCenterDay={smoothNavigateTo}
                  highlightedItem={highlightedItem}
                  onHighlightItem={handleHighlightItem}
                  isNavigating={isNavigating}
                  searchResults={searchResults}
                  onAutoSchedule={handleAutoSchedule}
                  onQuickMove={handleQuickMove}
                  onExtendDuration={handleExtendDuration}
                  onEdit={handleEditTask}
                  clearActiveBlockTrigger={clearActiveBlockTrigger}
                  isQuickMoving={isQuickMoving}
                  focusNowToken={focusNowToken}
                  locateToken={locateToken}
                />
              )}
              {viewMode === 'day' && (
                <DayView
                  tasks={tasks}
                  centerDay={centerDay}
                  setCenterDay={smoothNavigateTo}
                  onAdd={addTask}
                  onUpdateTask={updateTask}
                  onDelete={deleteTask}
                  onUpdateStatus={updateTaskStatus}
                  onEdit={handleEditTask}
                  onAutoSchedule={handleAutoSchedule}
                  onQuickMove={handleQuickMove}
                  onExtendDuration={handleExtendDuration}
                  highlightedItem={highlightedItem}
                  onHighlightItem={handleHighlightItem}
                  focusNowToken={focusNowToken}
                  locateToken={locateToken}
                />
              )}
              {(viewMode === 'month' || viewMode === 'year') && (
                <div className="overview-shell">
                  {viewMode === 'year' ? (
                    <YearView
                      centerDay={centerDay}
                      setCenterDay={smoothNavigateTo}
                      tasks={tasks}
                      panelDate={panelDate}
                      onDayClick={isCoarse ? openDayView : setPanelDate}
                      onDayDoubleClick={isCoarse ? undefined : openDayView}
                      onMonthTitleClick={openMonthView}
                      highlightedItem={highlightedItem}
                      locateToken={locateToken}
                    />
                  ) : (
                    <MonthView
                      centerDay={centerDay}
                      setCenterDay={navigateMonth}
                      tasks={tasks}
                      panelDate={panelDate}
                      onDayClick={isCoarse ? openDayView : setPanelDate}
                      onDayDoubleClick={isCoarse ? undefined : openDayView}
                      highlightedItem={highlightedItem}
                      onHighlightItem={handleHighlightItem}
                      compact={isCompact}
                      locateToken={locateToken}
                    />
                  )}
                  {panelDate && (
                    <DayDetailPanel
                      date={panelDate}
                      tasks={tasks}
                      onClose={() => setPanelDate(null)}
                      highlightedItem={highlightedItem}
                      onHighlightItem={handleHighlightItem}
                      onOpenDay={openDayView}
                      asSheet={isDrawerChrome}
                      locateToken={locateToken}
                    />
                  )}
                </div>
              )}
              </CalendarZoomProvider>
            </div>
          </div>
        </div>
      </div>

      {/* Edit Task Creation Card - Centered */}
      {editCardPos && editingTask && (isDrawerChrome ? (
        <CreateSheet
          open
          centered={isDrawerChrome}
          onClose={() => {
            setEditCardPos(null);
            setEditingTask(null);
          }}
        >
          <div ref={editCardRef}>
            <TaskCreationCard
              key={editCardKeyRef.current}
              editingTask={editingTask}
              spreadLayout
              showPlusCircle={false}
              onCancel={() => {
                setEditCardPos(null);
                setEditingTask(null);
              }}
              onUpdate={(task) => {
                if (editingTask && editingTask.id) {
                  const updates = {
                    title: task.name || task.title,
                    description: task.description,
                    deadline: task.deadline,
                    priority: task.priority,
                    energy: task.energy,
                    duration: task.duration,
                    taskType: task.taskType,
                    type: task.type,
                  };
                  if (Object.prototype.hasOwnProperty.call(task, 'endDeadline')) {
                    updates.endDeadline = task.endDeadline ?? null;
                  }
                  if (task.startTime && task.endTime) {
                    updates.startTime = task.startTime;
                    updates.endTime = task.endTime;
                  }
                  updateTask(editingTask.id, updates);
                }
                setEditCardPos(null);
                setEditingTask(null);
              }}
              flippedX={false}
              flippedY={false}
              onDatePickerClose={(closeMethod) => {
                closeEditDatePickerRef.current = closeMethod;
              }}
              onTimePickerClose={(closeMethod) => {
                closeEditTimePickerRef.current = closeMethod;
              }}
            />
          </div>
        </CreateSheet>
      ) : (
        <div
          ref={editCardRef}
          style={{
            position: 'fixed',
            display: 'block',
            left: editCardPos.x,
            top: editCardPos.y,
            zIndex: 1000,
            pointerEvents: 'auto',
          }}
        >
          <TaskCreationCard
            key={editCardKeyRef.current}
            editingTask={editingTask}
            showPlusCircle={false}
            onCancel={() => {
              setEditCardPos(null);
              setEditingTask(null);
            }}
            onUpdate={(task) => {
              if (editingTask && editingTask.id) {
                const updates = {
                  title: task.name || task.title,
                  description: task.description,
                  deadline: task.deadline,
                  priority: task.priority,
                  energy: task.energy,
                  duration: task.duration,
                  taskType: task.taskType,
                  type: task.type,
                };
                if (Object.prototype.hasOwnProperty.call(task, 'endDeadline')) {
                  updates.endDeadline = task.endDeadline ?? null;
                }
                if (task.startTime && task.endTime) {
                  updates.startTime = task.startTime;
                  updates.endTime = task.endTime;
                }
                updateTask(editingTask.id, updates);
              }
              setEditCardPos(null);
              setEditingTask(null);
            }}
            flippedX={false}
            flippedY={false}
            onDatePickerClose={(closeMethod) => {
              closeEditDatePickerRef.current = closeMethod;
            }}
            onTimePickerClose={(closeMethod) => {
              closeEditTimePickerRef.current = closeMethod;
            }}
          />
        </div>
      ))}
      {conflict && (
        <CalendarConflictModal
          localCount={conflict.localItems.length}
          cloudCount={conflict.cloudItems.length}
          onKeepCloud={handleKeepCloud}
          onUseLocal={handleUseLocalCalendar}
          busy={conflictBusy}
        />
      )}
    </>
  );
};

export default App;
