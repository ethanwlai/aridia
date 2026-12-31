import { storage } from '../lib/storage';
import { useState, useEffect, useLayoutEffect, useRef } from 'react';
import aridiaLogo from '../assets/aridia-logo.png';
import { requestShowLanding } from '../lib/guest';
import AccountMenu from './AccountMenu';

// ═══════════════════════════════════════════════════════════════
// 🔧 ADJUSTABLE GAP SETTING - Change this number to adjust the gap!
// ═══════════════════════════════════════════════════════════════
const SEARCH_BAR_GAP = 20; // Gap between the rightmost button (Year) and the search bar (in pixels)
const LOGO_HEIGHT = 44;
const LOGO_WIDTH = Math.round(LOGO_HEIGHT * (286 / 138)); // native 286×138, keep aspect ratio
const LOGO_LEFT_INSET = 32;
const LOGO_BUTTON_GAP = 12;
const HIDDEN_LOGO_LEFT_INSET = 12;
const TASKS_CHIP_NUDGE = 20; // Extra offset so the desktop Tasks chip sits further right of the logo
const SEARCH_BAR_RIGHT_OFFSET = 24;
const MAX_SEARCH_WIDTH = 240;
const MIN_SEARCH_WIDTH = 100;
const CHIP_GAP = 8;
const MIN_CHIP_INSET = 16; // Clears the dashboard drag handle
const PILL_WIDTH = 70;
const PILL_GAP = 8;
const PILL_EDGE_INSET = 12;
const PILL_RESTORE_BUFFER = 8; // Extra room needed before a hidden pill returns
const PILL_ANIM_MS = 150;
// ═══════════════════════════════════════════════════════════════

const VIEW_BUTTONS = [
  { key: 'day', label: 'Day', disabled: false },
  { key: 'week', label: 'Week', disabled: false },
  { key: 'month', label: 'Month', disabled: false },
  { key: 'year', label: 'Year', disabled: false }
];

const pillGroupWidth = (count) => count * PILL_WIDTH + Math.max(0, (count - 1) * PILL_GAP);

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

// Center the pills over the calendar, kept inside the free span of the header.
const placePills = (width, { center, minLeft, maxRight }) => clamp(center - width / 2, minLeft, maxRight - width);

// Drop the end pill farthest from the selection until `count` pills remain.
function defaultPillStart(count, selected) {
  let start = 0;
  for (let n = VIEW_BUTTONS.length; n > count; n -= 1) {
    const leftDistance = selected - start;
    const rightDistance = start + n - 1 - selected;
    if (leftDistance >= rightDistance) start += 1;
  }
  return start;
}

function fitPillRun(prev, count, selected) {
  const prevEnd = prev.start + prev.count;
  let start = defaultPillStart(count, selected);
  if (selected >= prev.start && selected < prevEnd) {
    // Keep the run steady when a visible pill is chosen, and grow or shrink from it.
    if (count === prev.count) start = prev.start;
    else if (count < prev.count) start = clamp(start, prev.start, prevEnd - count);
    else start = clamp(start, prevEnd - count, prev.start);
  }
  return { start, count };
}

function TasksGlyph({ size = 18 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M9 6h11" />
      <path d="M9 12h11" />
      <path d="M9 18h11" />
      <path d="M4.2 6.2l1.1 1.1L7.6 5" />
      <path d="M4.2 12.2l1.1 1.1L7.6 11" />
      <path d="M4.2 18.2l1.1 1.1L7.6 17" />
    </svg>
  );
}

const CalendarHeader = ({
  viewMode,
  setViewMode,
  tasks = [],
  onSearch,
  onHighlightItem,
  sidebarWidth = 0,
  dashboardFullyOpen = false,
  compactChrome = false,
  isCompact = false,
  onOpenDrawer,
  onToggleDashboard,
  drawerOpen = false,
  tasksDoorOpen = false,
}) => {
  const [pillRun, setPillRun] = useState({ start: 0, count: VIEW_BUTTONS.length });
  const [searchQuery, setSearchQuery] = useState('');
  const [showDropdown, setShowDropdown] = useState(false);
  const [selectedIndex, setSelectedIndex] = useState(-1);
  const [, setSearchResults] = useState([]);
  const [recentSearches, setRecentSearches] = useState([]);
  const [popularSearches, setPopularSearches] = useState({});
  const [showNoResults, setShowNoResults] = useState(false);
  const [searchBarWidth, setSearchBarWidth] = useState(240); // Track search bar width for dropdown
  const [searchExpanded, setSearchExpanded] = useState(false);
  const [logoVisible, setLogoVisible] = useState(true);
  const [tasksChipLayout, setTasksChipLayout] = useState({ left: 168, hidden: false });
  const headerRef = useRef();
  const searchInputRef = useRef();
  const searchContainerRef = useRef();
  const dropdownRef = useRef();
  const skipNextSearchRef = useRef(false);
  const logoVisibleRef = useRef(true);
  const logoRef = useRef(null);
  const tasksChipRef = useRef(null);
  const tasksChipLayoutRef = useRef({ left: 168, hidden: false });
  const pillRunRef = useRef(pillRun);
  const controlsRef = useRef(null);
  const viewModeRef = useRef(viewMode);
  const checkSpaceRef = useRef(null);


  // Load recent searches from localStorage
  useEffect(() => {
    const saved = storage.getItem('aridia-recent-searches');
    if (saved) {
      try {
        setRecentSearches(JSON.parse(saved));
      } catch (error) {
        console.error('Error loading recent searches:', error);
      }
    }

    const savedPopular = storage.getItem('aridia-popular-searches');
    if (savedPopular) {
      try {
        setPopularSearches(JSON.parse(savedPopular));
      } catch (error) {
        console.error('Error loading popular searches:', error);
      }
    }
  }, []);

  // Save recent searches to localStorage
  const saveRecentSearch = (query) => {
    if (!query.trim()) return;
    
    const updated = [query, ...recentSearches.filter(s => s !== query)].slice(0, 10);
    setRecentSearches(updated);
    storage.setItem('aridia-recent-searches', JSON.stringify(updated));

    // Update popular searches
    const updatedPopular = { ...popularSearches };
    updatedPopular[query] = (updatedPopular[query] || 0) + 1;
    setPopularSearches(updatedPopular);
    storage.setItem('aridia-popular-searches', JSON.stringify(updatedPopular));
  };

  // Search function
  const performSearch = (query) => {
    if (!query.trim()) {
      setSearchResults([]);
      // Don't call onSearch automatically - only when user selects a suggestion
      return;
    }

    const results = tasks.filter(task => {
      const searchLower = query.toLowerCase();
      const titleMatch = task.title?.toLowerCase().includes(searchLower);
      const descriptionMatch = task.description?.toLowerCase().includes(searchLower);
      return titleMatch || descriptionMatch;
    });

    setSearchResults(results);
    // Don't call onSearch automatically - only when user selects a suggestion
    // This prevents automatic red highlighting while typing
  };

  // Debounced search
  useEffect(() => {
    // Skip search if we just selected a suggestion
    if (skipNextSearchRef.current) {
      skipNextSearchRef.current = false;
      return;
    }
    
    const timeoutId = setTimeout(() => {
      performSearch(searchQuery);
    }, 300);

    return () => clearTimeout(timeoutId);
  }, [searchQuery, tasks]);

  // Generate suggestions
  const getSuggestions = () => {
    const suggestions = [];
    
    // Add task name suggestions
    if (searchQuery.trim()) {
      const matchingTasks = tasks.filter(task => 
        task.title?.toLowerCase().includes(searchQuery.toLowerCase())
      ).slice(0, 5);
      
      suggestions.push(...matchingTasks.map(task => ({
        type: 'task',
        text: task.title,
        id: task.id
      })));
    }

    // Add recent searches
    if (searchQuery.trim() === '') {
      const recent = recentSearches.slice(0, 3);
      suggestions.push(...recent.map(search => ({
        type: 'recent',
        text: search,
        id: `recent-${search}`
      })));
    }

    // Add popular searches
    if (searchQuery.trim() === '') {
      const popular = Object.entries(popularSearches)
        .sort(([,a], [,b]) => b - a)
        .slice(0, 2)
        .map(([search]) => ({
          type: 'popular',
          text: search,
          id: `popular-${search}`
        }));
      suggestions.push(...popular);
    }

    return suggestions.slice(0, 5);
  };

  const suggestions = getSuggestions();

  // Handle keyboard navigation
  const handleKeyDown = (e) => {
    switch (e.key) {
      case 'Enter':
        e.preventDefault();
        // If dropdown is open and a suggestion is selected, click it
        if (showDropdown && selectedIndex >= 0 && suggestions[selectedIndex]) {
          handleSuggestionClick(suggestions[selectedIndex]);
        } else {
          // Otherwise, always perform search (even when just typing)
          handleSearch();
        }
        break;
      case 'Escape':
        e.preventDefault();
        setShowDropdown(false);
        setSelectedIndex(-1);
        break;
      case 'ArrowDown':
        if (!showDropdown) {
          // Open dropdown if it's closed
          setShowDropdown(true);
        }
        e.preventDefault();
        setSelectedIndex(prev => Math.min(prev + 1, suggestions.length - 1));
        break;
      case 'ArrowUp':
        if (!showDropdown) {
          // Open dropdown if it's closed
          setShowDropdown(true);
        }
        e.preventDefault();
        setSelectedIndex(prev => Math.max(prev - 1, -1));
        break;
    }
  };

  // Handle suggestion click
  const handleSuggestionClick = (suggestion) => {
    // Skip the next debounced search to prevent re-highlighting
    skipNextSearchRef.current = true;
    setSearchQuery(suggestion.text);
    setShowDropdown(false);
    setSelectedIndex(-1);
    saveRecentSearch(suggestion.text);
    // Clear search results to remove red highlight from sidebar
    setSearchResults([]);
    if (onSearch) onSearch(null);
    
    // Highlight the task if it's a task suggestion
    if (suggestion.type === 'task' && suggestion.id && onHighlightItem) {
      // Find the task to get its type
      const task = tasks.find(t => t.id === suggestion.id);
      if (task) {
        onHighlightItem({ id: task.id, type: task.type || 'task' }, { locate: true });
      }
    } else if (suggestion.type === 'recent' || suggestion.type === 'popular') {
      // For recent/popular searches, find matching tasks and highlight the first one
      const matchingTasks = tasks.filter(task => 
        task.title?.toLowerCase().includes(suggestion.text.toLowerCase())
      );
      if (matchingTasks.length > 0 && onHighlightItem) {
        const firstMatch = matchingTasks[0];
        onHighlightItem({ id: firstMatch.id, type: firstMatch.type || 'task' }, { locate: true });
      }
    }
  };

  // Handle search (when Enter is pressed)
  const handleSearch = () => {
    if (searchQuery.trim()) {
      saveRecentSearch(searchQuery);
      // Perform search and show results when Enter is pressed
      const results = tasks.filter(task => {
        const searchLower = searchQuery.toLowerCase();
        const titleMatch = task.title?.toLowerCase().includes(searchLower);
        const descriptionMatch = task.description?.toLowerCase().includes(searchLower);
        return titleMatch || descriptionMatch;
      });
      if (onSearch && results.length > 0) {
        onSearch(results);
        setShowNoResults(false);
      } else if (onSearch) {
        onSearch(null);
        setShowNoResults(true); // Show "no results found" when no results
      }
    }
    setShowDropdown(false);
    setSelectedIndex(-1);
  };

  // Handle input change
  const handleInputChange = (e) => {
    const value = e.target.value;
    setSearchQuery(value);
    setShowDropdown(true);
    setSelectedIndex(-1);
    setShowNoResults(false); // Hide "no results found" when user types
  };

  // Handle input focus
  const handleInputFocus = () => {
    setShowDropdown(true);
  };

  // Handle clear search
  const handleClearSearch = () => {
    setSearchQuery('');
    setSearchResults([]);
    setShowDropdown(false);
    setSelectedIndex(-1);
    setShowNoResults(false);
    if (onSearch) onSearch(null);
  };

  useLayoutEffect(() => {
    viewModeRef.current = viewMode;
  }, [viewMode]);

  // Fit the view pills and search bar into the desktop header.
  useLayoutEffect(() => {
    if (compactChrome) return undefined;
    const header = headerRef.current;
    const controls = controlsRef.current;
    const searchBox = searchContainerRef.current;
    const searchInput = searchInputRef.current;
    if (!header || !controls || !searchBox || !searchInput) return undefined;

    const pills = Array.from(controls.children);
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const motion = {
      progress: VIEW_BUTTONS.map(() => 1),
      to: VIEW_BUTTONS.map(() => 1),
      lastStep: 0,
      frame: 0,
      bounds: null,
      ready: false,
    };
    let searchHidden = false;

    // If the header shrinks faster than pills collapse, squeeze the leaving
    // pills so the row always fits in the free span.
    const squeezeLeavingPills = () => {
      const { progress, to, bounds } = motion;
      const unit = PILL_WIDTH + PILL_GAP;
      const total = progress.reduce((sum, p) => sum + p, 0);
      const excess = (total * unit - PILL_GAP - (bounds.maxRight - bounds.minLeft)) / unit;
      if (excess <= 0) return;
      const leaving = progress.reduce((sum, p, i) => (to[i] === 0 ? sum + p : sum), 0);
      if (leaving <= 0) return;
      const scale = Math.max(0, 1 - excess / leaving);
      motion.progress = progress.map((p, i) => (to[i] === 0 ? p * scale : p));
    };

    const paintPills = () => {
      const { bounds } = motion;
      if (!bounds) return;
      squeezeLeavingPills();
      const { progress } = motion;
      let width = 0;
      let before = 0;
      pills.forEach((pill, i) => {
        const p = progress[i];
        const gap = PILL_GAP * Math.min(p, before);
        const pillWidth = PILL_WIDTH * p;
        before = Math.min(1, before + p);
        width += gap + pillWidth;
        pill.style.width = `${pillWidth}px`;
        pill.style.marginLeft = `${gap}px`;
        pill.style.opacity = p >= 1 ? '' : String(clamp((p - 0.4) / 0.6, 0, 1));
        pill.style.overflow = p < 1 ? 'hidden' : '';
        pill.style.visibility = p <= 0 ? 'hidden' : '';
        pill.style.borderLeftWidth = pillWidth < 2 ? '0' : '';
        pill.style.borderRightWidth = pillWidth < 2 ? '0' : '';
      });
      const left = placePills(width, bounds);
      controls.style.left = `${Math.round(left * 100) / 100}px`;
      controls.style.width = `${width}px`;
    };

    const stepPills = (now) => {
      const elapsed = Math.max(0, now - motion.lastStep);
      motion.lastStep = Math.max(now, motion.lastStep);
      // Ease out, with a floor on speed so each pill settles in about PILL_ANIM_MS.
      const ease = 1 - Math.exp((-3 * elapsed) / PILL_ANIM_MS);
      const minStep = (0.4 * elapsed) / PILL_ANIM_MS;
      motion.progress = motion.progress.map((p, i) => {
        const delta = motion.to[i] - p;
        const step = Math.max(Math.abs(delta) * ease, minStep);
        return step >= Math.abs(delta) ? motion.to[i] : p + Math.sign(delta) * step;
      });
      paintPills();
      const moving = motion.progress.some((p, i) => p !== motion.to[i]);
      motion.frame = moving ? requestAnimationFrame(stepPills) : 0;
    };

    const showRun = (run) => {
      motion.to = VIEW_BUTTONS.map((_, i) => (i >= run.start && i < run.start + run.count ? 1 : 0));
      if (!motion.ready || reducedMotion.matches) {
        cancelAnimationFrame(motion.frame);
        motion.frame = 0;
        motion.progress = motion.to;
        motion.ready = true;
      } else if (!motion.frame && motion.progress.some((p, i) => p !== motion.to[i])) {
        motion.lastStep = performance.now();
        motion.frame = requestAnimationFrame(stepPills);
      }
      paintPills();
    };

    const findContent = () => (
      header.parentElement?.querySelector('.calendar-grid, .day-view, .year-view, .month-view, .overview-shell')
      || Array.from(header.parentElement?.children || []).find((child) => child !== header && child.offsetWidth > 0)
    );

    const placeChip = (left, hidden) => {
      const rounded = Math.round(left);
      const prev = tasksChipLayoutRef.current;
      if (prev.left === rounded && prev.hidden === hidden) return;
      const next = { left: rounded, hidden };
      tasksChipLayoutRef.current = next;
      setTasksChipLayout(next);
    };

    const checkSpace = () => {
      const headerRect = header.getBoundingClientRect();
      const headerWidth = headerRect.width;
      if (headerWidth === 0) return;

      const content = findContent();
      const contentRect = content ? content.getBoundingClientRect() : headerRect;
      const gridCenterX = contentRect.left + contentRect.width / 2 - headerRect.left;
      const gridRightEdge = Math.min(headerWidth, contentRect.right - headerRect.left);
      const searchBarRightPosition = gridRightEdge - SEARCH_BAR_RIGHT_OFFSET;

      const logoBox = logoRef.current?.querySelector('img') || logoRef.current;
      const logoRightPx = logoBox
        ? logoBox.getBoundingClientRect().right - headerRect.left
        : LOGO_LEFT_INSET + LOGO_WIDTH;
      const chipWidth = tasksChipRef.current?.offsetWidth || 0;

      // The logo gives way before the full row of pills has to move.
      const fullLeft = gridCenterX - pillGroupWidth(VIEW_BUTTONS.length) / 2;
      const chipBesideLogo = logoRightPx + CHIP_GAP + TASKS_CHIP_NUDGE;
      const clashWithLogo = chipBesideLogo + chipWidth + LOGO_BUTTON_GAP;
      const hideLogo = logoVisibleRef.current
        ? fullLeft < clashWithLogo
        : fullLeft < clashWithLogo + 10;
      if (hideLogo === logoVisibleRef.current) {
        logoVisibleRef.current = !hideLogo;
        setLogoVisible(!hideLogo);
      }

      const maxRight = headerWidth - PILL_EDGE_INSET;
      let chipLeft = hideLogo ? HIDDEN_LOGO_LEFT_INSET + TASKS_CHIP_NUDGE : chipBesideLogo;
      let chipHidden = false;
      if (hideLogo && chipWidth > 0) {
        const shortfall = chipLeft + chipWidth + CHIP_GAP + PILL_WIDTH - maxRight;
        if (shortfall > 0) {
          chipLeft = Math.max(MIN_CHIP_INSET, Math.floor(chipLeft - shortfall));
          chipHidden = chipLeft + chipWidth + CHIP_GAP + PILL_WIDTH > maxRight;
        }
      }
      placeChip(chipLeft, chipHidden);

      const minLeft = chipWidth > 0 && !chipHidden
        ? Math.round(chipLeft) + chipWidth + CHIP_GAP
        : PILL_EDGE_INSET;
      const available = maxRight - minLeft;

      const prev = pillRunRef.current;
      let count = VIEW_BUTTONS.length;
      while (count > 1) {
        const buffer = motion.ready && count > prev.count ? PILL_RESTORE_BUFFER : 0;
        if (pillGroupWidth(count) + buffer <= available) break;
        count -= 1;
      }

      const selected = Math.max(0, VIEW_BUTTONS.findIndex((button) => button.key === viewModeRef.current));
      const run = fitPillRun(prev, count, selected);
      if (run.start !== prev.start || run.count !== prev.count) {
        pillRunRef.current = run;
        setPillRun(run);
        const focused = pills.indexOf(document.activeElement);
        if (focused >= 0 && (focused < run.start || focused >= run.start + run.count)) {
          pills[selected].style.visibility = '';
          pills[selected].inert = false;
          pills[selected].focus({ preventScroll: true });
        }
      }

      motion.bounds = { center: gridCenterX, minLeft, maxRight };
      showRun(run);

      const groupWidth = pillGroupWidth(run.count);
      const groupRight = placePills(groupWidth, motion.bounds) + groupWidth;
      let searchWidth = Math.min(MAX_SEARCH_WIDTH, searchBarRightPosition - (groupRight + SEARCH_BAR_GAP));
      if (searchWidth < MIN_SEARCH_WIDTH) searchWidth = 0;

      const hideSearch = searchWidth === 0;
      searchBox.style.right = `${headerWidth - searchBarRightPosition}px`;
      searchBox.style.visibility = hideSearch ? 'hidden' : '';
      searchBox.style.pointerEvents = hideSearch ? 'none' : '';
      if (!hideSearch) searchInput.style.width = `${searchWidth}px`;
      if (hideSearch && !searchHidden) {
        setShowDropdown(false);
        setSelectedIndex(-1);
      }
      searchHidden = hideSearch;
      setSearchBarWidth(searchWidth);
    };

    checkSpaceRef.current = checkSpace;
    checkSpace();

    window.addEventListener('resize', checkSpace);
    const resizeObserver = new ResizeObserver(checkSpace);
    resizeObserver.observe(header);
    if (tasksChipRef.current) resizeObserver.observe(tasksChipRef.current);
    if (logoRef.current) resizeObserver.observe(logoRef.current);

    let observedContent = null;
    const observeContent = () => {
      const content = findContent();
      if (content === observedContent) return;
      if (observedContent) resizeObserver.unobserve(observedContent);
      observedContent = content;
      if (content) resizeObserver.observe(content);
      checkSpace();
    };
    observeContent();

    const contentObserver = new MutationObserver(observeContent);
    if (header.parentElement) contentObserver.observe(header.parentElement, { childList: true });

    return () => {
      checkSpaceRef.current = null;
      cancelAnimationFrame(motion.frame);
      window.removeEventListener('resize', checkSpace);
      resizeObserver.disconnect();
      contentObserver.disconnect();
    };
  }, [compactChrome]);

  useLayoutEffect(() => {
    checkSpaceRef.current?.();
  }, [viewMode, sidebarWidth, dashboardFullyOpen]);

  // Sync dropdown width with search bar width. On phones the dropdown
  // matches the search slot in CSS, and a leftover pixel width can spill.
  useEffect(() => {
    if (isCompact) return undefined;
    if (dropdownRef.current && searchBarWidth > 0) {
      dropdownRef.current.style.width = `${searchBarWidth}px`;
    }
  }, [searchBarWidth, showDropdown, isCompact]);

  // Close dropdown when clicking outside
  useEffect(() => {
    const handleClickOutside = (event) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target) &&
          searchInputRef.current && !searchInputRef.current.contains(event.target)) {
        setShowDropdown(false);
        setSelectedIndex(-1);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // On phones, tapping outside the expanded search bar collapses it back to the icon.
  // Query, results, and highlight stay so reopening shows the same text.
  useEffect(() => {
    if (!isCompact || !searchExpanded) return undefined;
    const handlePointerDown = (event) => {
      const container = searchContainerRef.current;
      if (container && container.contains(event.target)) return;
      setSearchExpanded(false);
      setShowDropdown(false);
      setSelectedIndex(-1);
    };
    document.addEventListener('pointerdown', handlePointerDown);
    return () => document.removeEventListener('pointerdown', handlePointerDown);
  }, [isCompact, searchExpanded]);

  const buttons = VIEW_BUTTONS;
  const searchHidden = searchBarWidth === 0;

  const searchDropdown = showDropdown && (suggestions.length > 0 || searchQuery.trim() === '') && (
          <div
            ref={dropdownRef}
            className="calendar-search-dropdown"
            style={{
              position: 'absolute',
              top: '100%',
              right: '0',
              width: compactChrome ? '100%' : `${searchBarWidth}px`,
              background: 'white',
              border: '1px solid #ddd',
              borderRadius: '8px',
              boxShadow: '0 4px 12px rgba(0,0,0,0.15)',
              zIndex: 10000,
              opacity: 1,
              marginTop: '4px',
              transition: 'width 0.05s ease-out'
            }}
          >
            {suggestions.map((suggestion, index) => (
              <div
                key={suggestion.id}
                className="calendar-search-suggestion"
                onClick={() => handleSuggestionClick(suggestion)}
                style={{
                  cursor: 'pointer',
                  backgroundColor: selectedIndex === index ? '#f5f5f5' : 'white',
                  borderBottom: index < suggestions.length - 1 ? '1px solid #eee' : 'none',
                  display: 'flex',
                  alignItems: 'center'
                }}
              >
                <span style={{
                  color: suggestion.type === 'task' ? '#333' : '#666'
                }}>
                  {suggestion.text}
                </span>
              </div>
            ))}
          </div>
  );

  if (compactChrome) {
    const headerClass = isCompact ? 'calendar-header calendar-header--compact' : 'calendar-header calendar-header--medium';
    const menuButton = (
      <button
        type="button"
        className={`calendar-menu-btn calendar-tasks-btn${drawerOpen ? ' is-open' : ''}${isCompact ? '' : ' has-label'}${tasksDoorOpen ? ' is-tasks' : ''}`}
        onClick={onOpenDrawer}
        aria-label={tasksDoorOpen ? 'Close tasks' : 'Tasks and motivation'}
        aria-expanded={drawerOpen}
        title={tasksDoorOpen ? 'Close tasks' : 'Tasks and motivation'}
      >
        <TasksGlyph size={isCompact ? 22 : 18} />
        {!isCompact && <span>Tasks</span>}
      </button>
    );
    const logoButton = (
      <button
        type="button"
        ref={logoRef}
        className="calendar-brand-logo"
        onClick={requestShowLanding}
        aria-label="Go to Aridia home"
      >
        <img src={aridiaLogo} alt="Aridia" width={LOGO_WIDTH} height={LOGO_HEIGHT} />
      </button>
    );
    const viewControls = (
      <div className="calendar-controls">
        {buttons.map((button) => (
          <button
            key={button.key}
            className={viewMode === button.key ? 'active' : ''}
            onClick={() => setViewMode(button.key)}
          >
            {button.label}
          </button>
        ))}
      </div>
    );

    if (isCompact) {
      return (
        <div className={headerClass} ref={headerRef}>
          <div className="calendar-header-top">
            <AccountMenu />
            {logoButton}
            {menuButton}
            {searchExpanded ? (
              <div className="calendar-search-slot" ref={searchContainerRef}>
                <input
                  ref={searchInputRef}
                  className="calendar-search"
                  type="text"
                  placeholder="Search tasks..."
                aria-label="Search tasks"
                  value={searchQuery}
                  onChange={handleInputChange}
                  onFocus={handleInputFocus}
                  onKeyDown={handleKeyDown}
                  autoFocus
                />
                {searchQuery && (
                  <button
                    type="button"
                    className="calendar-search-clear"
                    onClick={handleClearSearch}
                    aria-label="Clear search"
                  >
                    ×
                  </button>
                )}
                {searchDropdown}
              </div>
            ) : (
              <button
                type="button"
                className="calendar-search-toggle"
                onClick={() => setSearchExpanded(true)}
                aria-label="Search"
                aria-expanded={false}
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
                  <circle cx="11" cy="11" r="7" />
                  <line x1="16.5" y1="16.5" x2="21" y2="21" />
                </svg>
              </button>
            )}
          </div>
          {viewControls}
        </div>
      );
    }

    return (
      <div className={headerClass} ref={headerRef}>
        <AccountMenu />
        {logoButton}
        {menuButton}
        {viewControls}
        <button
          type="button"
          className="calendar-search-toggle"
          onClick={() => {
            setSearchExpanded((open) => !open);
            setShowDropdown(true);
          }}
          aria-label="Search"
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
            <circle cx="11" cy="11" r="7" />
            <line x1="16.5" y1="16.5" x2="21" y2="21" />
          </svg>
        </button>
        {searchExpanded && (
          <div className="calendar-search-panel" ref={searchContainerRef}>
            <input
              ref={searchInputRef}
              className="calendar-search"
              type="text"
              placeholder="Search tasks..."
                aria-label="Search tasks"
              value={searchQuery}
              onChange={handleInputChange}
              onFocus={handleInputFocus}
              onKeyDown={handleKeyDown}
              autoFocus
            />
            <button
              type="button"
              className="calendar-search-toggle"
              onClick={() => {
                handleClearSearch();
                setSearchExpanded(false);
              }}
              aria-label="Close search"
            >
              ×
            </button>
            {searchDropdown}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="calendar-header" ref={headerRef}>
      <button
        type="button"
        ref={logoRef}
        className={`calendar-brand-logo${logoVisible ? '' : ' is-hidden'}`}
        onClick={requestShowLanding}
        aria-label="Go to Aridia home"
        aria-hidden={!logoVisible}
        tabIndex={logoVisible ? 0 : -1}
      >
        <img
          src={aridiaLogo}
          alt="Aridia"
          width={LOGO_WIDTH}
          height={LOGO_HEIGHT}
        />
      </button>
      <button
        type="button"
        ref={tasksChipRef}
        className={`calendar-tasks-chip${dashboardFullyOpen ? ' is-open' : ''}${tasksChipLayout.hidden ? ' is-hidden' : ''}`}
        style={{ left: `${tasksChipLayout.left}px` }}
        onClick={onToggleDashboard}
        aria-pressed={dashboardFullyOpen}
        aria-keyshortcuts="T"
        aria-label="Tasks and motivation"
        aria-hidden={tasksChipLayout.hidden}
        tabIndex={tasksChipLayout.hidden ? -1 : 0}
        title={dashboardFullyOpen ? 'Close tasks' : 'Tasks and motivation (T)'}
      >
        <TasksGlyph size={15} />
        <span>Tasks</span>
      </button>
      {/* Position and pill widths are set by the layout effect above. */}
      <div key="desktop-controls" ref={controlsRef} className="calendar-controls calendar-controls--desktop">
        {buttons.map((button, index) => {
          const hidden = index < pillRun.start || index >= pillRun.start + pillRun.count;
          return (
            <button
              key={button.key}
              className={viewMode === button.key ? 'active' : ''}
              onClick={() => !button.disabled && !hidden && setViewMode(button.key)}
              disabled={button.disabled}
              aria-hidden={hidden || undefined}
              tabIndex={hidden ? -1 : undefined}
              inert={hidden}
              style={button.key === 'year' ? { borderTopRightRadius: '8px', borderBottomRightRadius: '8px' } : {}}
            >
              {button.label}
            </button>
          );
        })}
      </div>

      {/* Search bar container - positioned dynamically based on available space */}
      <div 
        key="desktop-search"
        ref={searchContainerRef}
        style={{ 
          position: 'absolute',
          top: '50%',
          transform: 'translateY(-50%)',
          display: 'flex', 
          alignItems: 'center',
          justifyContent: 'flex-end',
          zIndex: 10001
        }}
      >
        <input 
          ref={searchInputRef}
          className="calendar-search" 
          type="text" 
          placeholder="Search tasks..."
                aria-label="Search tasks" 
          value={searchQuery}
          onChange={handleInputChange}
          onFocus={handleInputFocus}
          onKeyDown={handleKeyDown}
          style={{
            width: '240px', // Default width, will be updated by checkSpace function
            transition: 'none',
            minWidth: '100px',
            maxWidth: '240px',
            borderTopLeftRadius: '6px',
            borderBottomLeftRadius: '6px'
          }}
        />
        
        {showNoResults && !searchHidden && (
          <span
            style={{
              position: 'absolute',
              right: searchQuery ? '28px' : '8px',
              top: '50%',
              transform: 'translateY(-50%)',
              fontSize: '12px',
              color: '#ff6b6b',
              pointerEvents: 'none',
              whiteSpace: 'nowrap'
            }}
          >
            No results found
          </span>
        )}
        
        {searchQuery && !searchHidden && (
          <button
            onClick={handleClearSearch}
            style={{
              position: 'absolute',
              right: '8px',
              top: '50%',
              transform: 'translateY(-50%)',
              background: 'none',
              border: 'none',
              cursor: 'pointer',
              fontSize: '14px',
              color: '#666',
              padding: '2px',
              borderRadius: '50%',
              width: '16px',
              height: '16px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center'
            }}
          >
            ×
          </button>
        )}


        {!searchHidden && searchDropdown}
      </div>
    </div>
  );
};

export default CalendarHeader;


