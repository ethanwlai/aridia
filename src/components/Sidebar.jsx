import { useEffect, useLayoutEffect, useState, useRef, useMemo, useCallback } from 'react';
import styles from './Sidebar.module.css';
import { format, isToday } from 'date-fns';
import Header from './Header';
import AccountMenu from './AccountMenu';
import TaskActionsDropdown from './TaskActionsDropdown';

import { Link } from 'react-router-dom';
import { getItemColor, scrollHighlightedIntoView } from '../utils/calendarItems';
import useWeather from '../hooks/useWeather';
import { formatTemp } from '../lib/weather';
import WeatherAttribution from './WeatherAttribution';

// Utility: Parse YYYY-MM-DD as local date
function parseLocalDate(dateStr) {
  if (!dateStr) return null;
  const [year, month, day] = dateStr.split('-').map(Number);
  return new Date(year, month - 1, day);
}

const NO_TASKS = [];

const SIDEBAR_ACTION_SELECTOR = '.task-delete-btn, .task-complete-btn, .task-edit-btn, .task-actions-dropdown-trigger';

function isSidebarActionTarget(target) {
  return Boolean(target?.closest?.(SIDEBAR_ACTION_SELECTOR));
}

function closeOpenSidebarDropdown() {
  if (window.openDropdownRef && window.openDropdownRef.current) {
    window.openDropdownRef.current.setIsOpen(false);
    window.openDropdownRef.current.setActiveSubmenu(null);
    window.openDropdownRef.current = null;
  }
}

// Helper: check if a task is currently happening
function isTaskCurrent(task) {
  if (!task.startTime || !task.endTime || !task.deadline) return false;
  const now = new Date();
  const [startHour, startMinute] = task.startTime.split(':').map(Number);
  const [endHour, endMinute] = task.endTime.split(':').map(Number);
  const start = parseLocalDate(task.deadline);
  if (!start) return false;
  start.setHours(startHour, startMinute, 0, 0);
  const end = task.endDeadline ? parseLocalDate(task.endDeadline) : new Date(start);
  if (!end) return false;
  if (!task.endDeadline && (endHour < startHour || (endHour === startHour && endMinute <= startMinute))) {
    end.setDate(end.getDate() + 1);
  }
  end.setHours(endHour, endMinute, 0, 0);
  return now >= start && now <= end;
}

const Sidebar = ({ tasks = [], onDelete, onUpdateStatus, centerDay, onItemClick, highlightedItem, onAutoSchedule, onQuickMove, onExtendDuration, onEdit, allowCalendarDrag = true, pinTodayToken = 0, freezeAgendaToken = 0, viewMode = 'week' }) => {
  const { days: weather, loading: weatherLoading, failed: weatherError, enabled: weatherEnabled, units } = useWeather();
  // Override map: undefined = default (open if the day has tasks), true = forced open, false = user-collapsed
  const [expandedDays, setExpandedDays] = useState({});

  // Get all dates to show in sidebar - now shows a range of days instead of just task dates
  const allTaskDates = useMemo(() => {
    // Create a range of days to show (e.g., 30 days before and after the current week)
    const days = [];
    const now = new Date();
    now.setHours(0, 0, 0, 0);
    
    // Start 30 days before today
    const startDate = new Date(now);
    startDate.setDate(now.getDate() - 30);
    
    // End 30 days after today
    const endDate = new Date(now);
    endDate.setDate(now.getDate() + 30);
    
    // Generate all dates in the range
    const currentDate = new Date(startDate);
    while (currentDate <= endDate) {
      days.push(new Date(currentDate));
      currentDate.setDate(currentDate.getDate() + 1);
    }
    
    return days;
  }, []); // No longer depends on tasks since we show all days

  const tasksByDate = useMemo(() => {
    const map = new Map();
    tasks.forEach((task) => {
      if (!task.deadline) return;
      const d = parseLocalDate(task.deadline);
      if (!d) return;
      const key = format(d, 'yyyy-MM-dd');
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(task);
    });
    // Sort tasks/events chronologically
    map.forEach((list) => list.sort((a, b) => {
      // For events, sort by start time
      if (a.type === 'event' && b.type === 'event') {
        return (a.startTime || '').localeCompare(b.startTime || '');
      }
      // For tasks, sort by duration (shorter tasks first)
      if (a.type === 'task' && b.type === 'task') {
        return (a.duration || 0) - (b.duration || 0);
      }
      // Events come before tasks
      if (a.type === 'event' && b.type === 'task') return -1;
      if (a.type === 'task' && b.type === 'event') return 1;
      return 0;
    }));
    return map;
  }, [tasks]);

  const datesWithTasks = useMemo(() => new Set(tasksByDate.keys()), [tasksByDate]);

  // Auto-scroll sidebar to show current calendar days when navigation changes
  const sidebarContentRef = useRef(null);
  const hasSyncedCenterDayRef = useRef(false);
  const suppressCenterScrollRef = useRef(0);
  const agendaScrollSeqRef = useRef(0);
  const viewModeRef = useRef(viewMode);
  viewModeRef.current = viewMode;

  const scrollAgendaToDate = (dateStr) => {
    const container = sidebarContentRef.current;
    if (!container || !dateStr) return;
    const el = container.querySelector(`[data-date="${dateStr}"]`);
    if (!el) return;
    const top = el.getBoundingClientRect().top - container.getBoundingClientRect().top + container.scrollTop;
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    container.scrollTo({ top, behavior: reduceMotion ? 'auto' : 'smooth' });
  };

  const scrollAgendaToToday = () => {
    const container = sidebarContentRef.current;
    if (!container) return;
    const todayStr = format(new Date(), 'yyyy-MM-dd');
    const el = container.querySelector(`[data-date="${todayStr}"]`);
    if (!el) return;
    const top = el.getBoundingClientRect().top - container.getBoundingClientRect().top + container.scrollTop;
    container.scrollTop = top;
  };

  useLayoutEffect(() => {
    if (!pinTodayToken) return;
    scrollAgendaToToday();
    suppressCenterScrollRef.current = pinTodayToken;
  }, [pinTodayToken]);

  useLayoutEffect(() => {
    if (!freezeAgendaToken) return;
    suppressCenterScrollRef.current = freezeAgendaToken;
  }, [freezeAgendaToken]);
  const prevDatesWithTasksRef = useRef(new Set());

  const expandDay = useCallback((dateStr) => {
    if (!dateStr) return;
    setExpandedDays((prev) => (prev[dateStr] === true ? prev : { ...prev, [dateStr]: true }));
  }, []);

  const toggleDayExpanded = useCallback((dateStr, hasTasks) => {
    setExpandedDays((prev) => {
      const currentlyExpanded = hasTasks ? prev[dateStr] !== false : !!prev[dateStr];
      return { ...prev, [dateStr]: !currentlyExpanded };
    });
  }, []);

  // If a date newly gains tasks, drop a collapsed override so it opens by default
  useEffect(() => {
    const prevDates = prevDatesWithTasksRef.current;
    const newlyAdded = [];
    datesWithTasks.forEach((dateStr) => {
      if (!prevDates.has(dateStr)) newlyAdded.push(dateStr);
    });
    if (newlyAdded.length > 0) {
      setExpandedDays((prev) => {
        let next = prev;
        newlyAdded.forEach((dateStr) => {
          if (prev[dateStr] === false) {
            if (next === prev) next = { ...prev };
            delete next[dateStr];
          }
        });
        return next;
      });
    }
    prevDatesWithTasksRef.current = datesWithTasks;
  }, [datesWithTasks]);
  
  useEffect(() => {
    if (suppressCenterScrollRef.current) {
      const token = suppressCenterScrollRef.current;
      queueMicrotask(() => {
        if (suppressCenterScrollRef.current === token) suppressCenterScrollRef.current = 0;
      });
      hasSyncedCenterDayRef.current = true;
      return;
    }
    if (highlightedItem) return;
    // Year navigation moves centerDay by a full year, outside the agenda's
    // rendered range. Read the mode from a ref so switching views does not
    // re-run this effect and scroll on its own.
    if (viewModeRef.current === 'year') return;
    if (sidebarContentRef.current && centerDay) {
      // Calculate the leftmost day of the current calendar week (centerDay - 2)
      const leftmostDay = new Date(centerDay);
      leftmostDay.setDate(centerDay.getDate() - 2);
      const leftmostDayStr = format(leftmostDay, 'yyyy-MM-dd');

      // On later navigation, expand the leftmost calendar day; tasked days already default open
      if (hasSyncedCenterDayRef.current) {
        expandDay(leftmostDayStr);
      } else {
        hasSyncedCenterDayRef.current = true;
      }

      // Scroll only the agenda scroller, after the calendar has painted.
      // A newer navigation invalidates this callback.
      const seq = ++agendaScrollSeqRef.current;
      const frame = requestAnimationFrame(() => {
        if (agendaScrollSeqRef.current !== seq) return;
        scrollAgendaToDate(leftmostDayStr);
      });
      return () => cancelAnimationFrame(frame);
    }
  }, [centerDay, expandDay, highlightedItem]); // Trigger when centerDay changes (navigation)

  // Expand the highlighted task's day, then scroll it into view
  useEffect(() => {
    if (!highlightedItem) return;

    const task = tasks.find((t) => t.id === highlightedItem.id);
    if (task?.deadline) {
      const d = parseLocalDate(task.deadline);
      if (d) {
        expandDay(format(d, 'yyyy-MM-dd'));
      }
    }

    // Wait a frame so the task list can mount after expand
    const frameId = requestAnimationFrame(() => {
      scrollHighlightedIntoView(
        sidebarContentRef.current,
        `[data-task-id="${highlightedItem.id}"]`
      );
    });

    return () => cancelAnimationFrame(frameId);
  }, [highlightedItem, tasks, expandDay, expandedDays]);

  return (
    <div className={styles.sidebar} data-agenda-pane>
      <AccountMenu />
      <Header centerDay={centerDay} />
      <div className={styles.sidebarContent} ref={sidebarContentRef} data-agenda-scroll>
        {allTaskDates.map((date, index) => {
          const isCurrent = isToday(date);
          const label = isCurrent ? 'Today' : format(date, 'EEEE');
          const month = format(date, 'M'); // Changed to numeric month
          const day = format(date, 'd');
          const year = format(date, 'yyyy');

          const dateStr = format(date, 'yyyy-MM-dd');
          const tasksForDay = tasksByDate.get(dateStr) || NO_TASKS;
          const hasTasks = tasksForDay.length > 0;
          const isExpanded = hasTasks ? expandedDays[dateStr] !== false : !!expandedDays[dateStr];

          return (
            <div key={index} className={styles.dayBlock} data-date={dateStr}>
              <div className={styles.dayLabelPillRow}>
                <button
                  type="button"
                  className={`${styles.dayToggle} ${isExpanded ? styles.dayToggleExpanded : ''}`}
                  aria-expanded={isExpanded}
                  aria-label={`${isExpanded ? 'Collapse' : 'Expand'} ${label}, ${format(date, 'MMMM d')}`}
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    toggleDayExpanded(dateStr, hasTasks);
                  }}
                >
                  <svg width="10" height="10" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
                    <polygon points="5,3 11,8 5,13" />
                  </svg>
                </button>
                <div className={styles.dayLabel}>{label}</div>
                <div className={styles.pills}>
                  <span className={styles.pill}>{month}</span>
                  <span className={styles.pill}>{day}</span>
                  <span className={styles.pill}>{year}</span>
                </div>
                {/* Weather info */}
                {(() => {
                  const w = weather[dateStr];
                  
                  if (weatherLoading && !w && isCurrent) {
                    return (
                      <div style={{ display: 'flex', alignItems: 'center', marginLeft: 4, gap: 2 }}>
                        <div style={{ 
                          width: 16, 
                          height: 16, 
                          borderRadius: '50%', 
                          border: '2px solid #fff', 
                          borderTop: '2px solid transparent',
                          animation: 'spin 1s linear infinite'
                        }} />
                        <span style={{ fontWeight: 600, fontSize: '0.7rem', color: '#ccc', textTransform: 'uppercase' }}>Loading...</span>
                      </div>
                    );
                  }
                  
                  if (weatherError && isCurrent) {
                    return (
                      <div style={{ display: 'flex', alignItems: 'center', marginLeft: 4, gap: 2 }}>
                        <span style={{ fontWeight: 600, fontSize: '0.7rem', color: '#ccc', whiteSpace: 'normal', lineHeight: 1.3 }}>Weather isn&apos;t available right now.</span>
                      </div>
                    );
                  }
                  
                  if (w) {
                    return (
                      <div style={{ display: 'flex', alignItems: 'center', marginLeft: 4, gap: 2 }}>
                        <img src={`https://openweathermap.org/img/wn/${w.icon}.png`} alt={w.description} style={{ width: 16, height: 16 }} />
                        <span style={{ fontWeight: 600, fontSize: '0.7rem', color: 'white', textTransform: 'uppercase' }}>{formatTemp(w.high, units)}/{formatTemp(w.low, units)}</span>
                      </div>
                    );
                  }
                  return null;
                })()}
              </div>
              {isExpanded && (
              <div className={styles.tasks}>
                {hasTasks ? (
                  tasksForDay.map((task, i) => {
                    const dotColor = task.taskType ? getItemColor(task) : '#bbb';
                    const isCurrent = isTaskCurrent(task);
                    const statusClass = task.status === 'completed' ? 'completed' : task.status === 'incompleted' ? 'incompleted' : '';
                    return (
                      <div 
                        key={`${task.id}-${i}`} 
                        data-task-id={task.id}
                        className={`${task.type === 'event' ? styles.eventCard : styles.taskCard} ${isCurrent ? styles.currentTask : ''} ${statusClass}`}
                        tabIndex={0}
                        aria-label={task.title || (task.type === 'event' ? 'Event' : 'Task')}
                        draggable={false}
                        onKeyDown={(e) => {
                          if (e.target !== e.currentTarget) return;
                          if (e.key !== 'Enter' && e.key !== ' ') return;
                          e.preventDefault();
                          onItemClick?.({ id: task.id, type: task.type });
                        }}
                        style={{
                          opacity: highlightedItem && highlightedItem.id !== task.id ? 0.3 : 1,
                          transition: 'opacity 0.2s ease',
                          transform: highlightedItem && highlightedItem.id === task.id ? 'scale(1.02)' : 'scale(1)',
                          boxShadow: 'none',
                        }}

                        onClick={(e) => {
                          if (window.globalDragState?.suppressClick) {
                            window.globalDragState.suppressClick = false;
                            return;
                          }
                          if (isSidebarActionTarget(e.target)) return;

                          closeOpenSidebarDropdown();

                          if (onItemClick) {
                            onItemClick({ id: task.id, type: task.type });
                          }
                        }}

                        onMouseDown={(e) => {
                          if (viewMode === 'month') {
                            if (isSidebarActionTarget(e.target)) return;
                            e.stopPropagation();
                            closeOpenSidebarDropdown();
                            onItemClick?.({ id: task.id, type: task.type });
                            return;
                          }
                          if (!allowCalendarDrag) return;
                          // Start custom drag for sidebar tasks and events
                          e.preventDefault();
                          e.stopPropagation();
                          
                          window.globalDragState.currentTask = task;
                          window.globalDragState.startCustomDrag = true;
                          window.globalDragState.startX = e.clientX;
                          window.globalDragState.startY = e.clientY;
                        }}
                        onMouseEnter={(e) => {
                          const deleteBtn = e.currentTarget.querySelector('.task-delete-btn');
                          const completeBtn = e.currentTarget.querySelector('.task-complete-btn');
                          const editBtn = e.currentTarget.querySelector('.task-edit-btn');
                          const dropdownTrigger = e.currentTarget.querySelector('.task-actions-dropdown-trigger');
                          if (deleteBtn) deleteBtn.style.opacity = '1';
                          if (completeBtn) completeBtn.style.opacity = '1';
                          if (editBtn) editBtn.style.opacity = '1';
                          if (dropdownTrigger) dropdownTrigger.style.opacity = '1';
                        }}
                        onMouseLeave={(e) => {
                          const deleteBtn = e.currentTarget.querySelector('.task-delete-btn');
                          const completeBtn = e.currentTarget.querySelector('.task-complete-btn');
                          const editBtn = e.currentTarget.querySelector('.task-edit-btn');
                          const dropdownTrigger = e.currentTarget.querySelector('.task-actions-dropdown-trigger');
                          if (deleteBtn && !deleteBtn.closest('.task-actions-dropdown')) deleteBtn.style.opacity = '0';
                          if (completeBtn && !completeBtn.closest('.task-actions-dropdown')) completeBtn.style.opacity = '0';
                          if (editBtn && !editBtn.closest('.task-actions-dropdown')) editBtn.style.opacity = '0';
                          if (dropdownTrigger && !dropdownTrigger.closest('.task-actions-dropdown')) dropdownTrigger.style.opacity = '0';
                                                 }}
                       >
                         {/* Actions Dropdown - Top Right Corner */}
                         <div style={{
                           position: 'absolute',
                           top: '6px',
                           right: '10px',
                           display: 'flex',
                           alignItems: 'center',
                           justifyContent: 'flex-end',
                           pointerEvents: 'none',
                           zIndex: 10,
                         }}>
                           <TaskActionsDropdown
                             task={task}
                             onAutoSchedule={onAutoSchedule && task.type === 'task' ? onAutoSchedule : null}
                             onQuickMove={onQuickMove}
                             onExtendDuration={onExtendDuration}
                             isTask={task.type === 'task'}
                           />
                         </div>
                         
                         {/* Type badge - to the left of dropdown */}
                         <div
                           style={{
                             position: 'absolute',
                             top: '6px',
                             right: '30px',
                             background: task.type === 'event' ? 'rgba(108, 99, 255, 0.9)' : 'rgba(95, 51, 177, 0.9)',
                             color: 'white',
                             fontSize: '0.6rem',
                             fontWeight: 'bold',
                             padding: '2px 6px',
                             borderRadius: '8px',
                             textTransform: 'uppercase',
                             letterSpacing: '0.5px',
                             zIndex: 5,
                           }}
                         >
                           {task.type === 'event' ? 'Event' : 'Task'}
                         </div>
                         
                                                  {/* Trash can button - moved to bottom-right */}
                         <button type="button" aria-label="Delete"
                           className="task-delete-btn"
                           style={{
                             position: 'absolute',
                             bottom: '4px',
                             right: '8px',
                            width: '16px',
                            height: '16px',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            cursor: 'pointer',
                            color: '#ffffff',
                            opacity: 0,
                            transition: 'opacity 0.2s ease',
                            zIndex: 10,
                          }}
                          onMouseDown={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                          }}
                          onClick={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            if (onDelete && task.id) {
                              onDelete(task.id);
                            }
                          }}
                        >
                          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <polyline points="3,6 5,6 21,6"></polyline>
                            <path d="M19,6v14a2,2 0 0,1 -2,2H7a2,2 0 0,1 -2,-2V6m3,0V4a2,2 0 0,1 2,-2h4a2,2 0 0,1 2,2v2"></path>
                          </svg>
                        </button>

                                                 {/* Green checkmark button - only visible on hover */}
                         <button type="button" aria-label="Mark complete"
                           className={`task-complete-btn ${task.status === 'completed' ? 'selected' : ''}`}
                           style={{
                             position: 'absolute',
                             bottom: '4px',
                             right: '28px',
                            width: '16px',
                            height: '16px',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            cursor: 'pointer',
                            color: '#ffffff',
                            opacity: task.status === 'completed' ? 1 : 0,
                            transition: 'opacity 0.2s ease',
                            zIndex: 10,
                          }}
                          onMouseDown={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                          }}
                          onClick={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            if (onUpdateStatus && task.id) {
                              // If already completed, toggle back to active
                              onUpdateStatus(task.id, task.status === 'completed' ? 'active' : 'completed');
                            }
                          }}
                        >
                          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                            <polyline points="20,6 9,17 4,12"></polyline>
                          </svg>
                        </button>

                        {/* Edit button - only visible on hover */}
                        {onEdit && (
                          <button type="button" aria-label="Edit"
                            className="task-edit-btn"
                            style={{
                              position: 'absolute',
                              bottom: '4px',
                              right: '48px',
                              width: '14px',
                              height: '14px',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              cursor: 'pointer',
                              color: '#ffffff',
                              opacity: 0,
                              transition: 'opacity 0.2s ease',
                              zIndex: 10,
                            }}
                            onMouseDown={(e) => {
                              e.preventDefault();
                              e.stopPropagation();
                            }}
                            onClick={(e) => {
                              e.preventDefault();
                              e.stopPropagation();
                              if (onEdit && task) {
                                onEdit(task);
                              }
                            }}
                          >
                            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                              <path d="M17 3a2.828 2.828 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5L17 3z"></path>
                            </svg>
                          </button>
                        )}
                        
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <div className={styles.time}>
                            {task.startTime && task.endTime ? `${task.startTime} - ${task.endTime}` : (task.duration ? `${task.duration}m` : 'No time set')}
                          </div>
                          <span style={{
                            display: 'inline-block',
                            width: 10,
                            height: 10,
                            borderRadius: '50%',
                            background: dotColor,
                            marginLeft: 2,
                            marginRight: 2,
                          }} />
                        </div>
                        <div className={styles.title}>{task.title}</div>
                        {task.description && (
                          <div style={{
                            fontSize: '0.75rem',
                            color: 'rgba(255, 255, 255, 0.8)',
                            marginTop: '4px',
                            lineHeight: '1.3',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            display: '-webkit-box',
                            WebkitLineClamp: 2,
                            WebkitBoxOrient: 'vertical',
                            wordBreak: 'break-word'
                          }}>
                            {task.description}
                          </div>
                        )}
                      </div>
                    );
                  })
                ) : (
                  <div className={styles.noTask}>No Tasks/Events</div>
                )}
              </div>
              )}
            </div>
          );
        })}
      </div>
      <div className="sidebar-weather-footer">
        {weatherEnabled ? <WeatherAttribution /> : <Link to="/settings#weather">Add weather</Link>}
      </div>
    </div>
  );
};

export default Sidebar;
