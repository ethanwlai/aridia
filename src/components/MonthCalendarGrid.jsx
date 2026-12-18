import { useEffect, useRef } from 'react';
import { format } from 'date-fns';
import { formatDateKey, getItemColor, getItemTitle, getMonthCells, isCalendarHighlighted, isSameDate, sameCalendarItemId } from '../utils/calendarItems';
import './OverviewViews.css';

const WEEKDAYS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
const CLICK_DELAY_MS = 300;

export default function MonthCalendarGrid({
  monthDate,
  itemsByDate = {},
  variant = 'compact',
  today,
  selectedDate = null,
  showMonthTitle = false,
  maxChips = 3,
  onDayClick,
  onDayDoubleClick,
  onMonthTitleClick,
  onMoreClick,
  highlightedItem = null,
  onHighlightItem,
}) {
  const pendingRef = useRef(null);
  const cells = getMonthCells(monthDate);
  const isCompact = variant === 'compact';

  const clearClickTimer = () => {
    if (pendingRef.current) {
      clearTimeout(pendingRef.current.timer);
      pendingRef.current = null;
    }
  };

  useEffect(() => clearClickTimer, []);

  const handleDayClick = (date) => {
    if (!onDayDoubleClick) {
      onDayClick?.(date);
      return;
    }
    const key = formatDateKey(date);
    const pending = pendingRef.current;
    if (pending && pending.key === key) {
      clearTimeout(pending.timer);
      pendingRef.current = null;
      onDayDoubleClick(date);
      return;
    }
    if (pending) clearTimeout(pending.timer);
    const timer = setTimeout(() => {
      pendingRef.current = null;
      onDayClick?.(date);
    }, CLICK_DELAY_MS);
    pendingRef.current = { timer, key };
  };

  const handleDayDoubleClick = (date) => {
    if (!pendingRef.current) return;
    clearClickTimer();
    onDayDoubleClick?.(date);
  };

  return (
    <div className={`mcg ${isCompact ? 'mcg-compact' : 'mcg-full'}`}>
      {showMonthTitle && (
        <button
          type="button"
          className="mcg-month-title"
          onClick={() => onMonthTitleClick?.(new Date(monthDate.getFullYear(), monthDate.getMonth(), 1))}
        >
          {format(monthDate, 'MMMM')}
        </button>
      )}
      <div className="mcg-weekdays">
        {WEEKDAYS.map((day, i) => (
          <div key={`${day}-${i}`} className="mcg-weekday">{day}</div>
        ))}
      </div>
      <div className="mcg-days">
        {cells.map(({ date, inMonth }) => {
          const key = formatDateKey(date);
          const items = itemsByDate[key] || [];
          const isToday = today && isSameDate(date, today);
          const isSelected = selectedDate && isSameDate(date, selectedDate);
          const matchesSelection = (item) => (
            isCompact
              ? isCalendarHighlighted(highlightedItem, item)
              : sameCalendarItemId(highlightedItem, item)
          );
          const isLocated = inMonth && items.some(matchesSelection);
          const locatedIndex = items.findIndex(matchesSelection);
          let visibleItems = items.slice(0, maxChips);
          if (!isCompact && locatedIndex >= maxChips) {
            const keep = Math.max(0, maxChips - 1);
            visibleItems = [...items.slice(0, keep), items[locatedIndex]];
          }
          const extraCount = Math.max(0, items.length - visibleItems.length);

          return (
            <div
              key={key}
              data-date={key}
              role="button"
              tabIndex={0}
              aria-label={format(date, 'MMMM d, yyyy')}
              className={[
                'mcg-day',
                inMonth ? 'in-month' : 'out-month',
                isToday ? 'is-today' : '',
                isSelected ? 'is-selected' : '',
                isLocated ? 'is-located' : '',
                items.length > 0 ? 'has-items' : '',
              ].filter(Boolean).join(' ')}
              onClick={() => handleDayClick(date)}
              onKeyDown={(e) => {
                if (e.target !== e.currentTarget) return;
                if (e.key !== 'Enter' && e.key !== ' ') return;
                e.preventDefault();
                handleDayClick(date);
              }}
              onDoubleClick={(e) => {
                e.preventDefault();
                handleDayDoubleClick(date);
              }}
            >
              <span className="mcg-day-number">{date.getDate()}</span>
              {isCompact ? (
                items.length > 0 && inMonth ? <span className="mcg-busy-dot" /> : null
              ) : (
                <div className="mcg-chips">
                  {visibleItems.map((item) => {
                    const chipSelected = sameCalendarItemId(highlightedItem, item);
                    return (
                    <div
                      key={item.id || `${getItemTitle(item)}-${item.startTime || ''}`}
                      className="mcg-chip"
                      role="button"
                      tabIndex={0}
                      aria-label={getItemTitle(item)}
                      data-task-id={item.id}
                      style={{
                        background: getItemColor(item),
                        opacity: !highlightedItem || chipSelected ? 1 : 0.2,
                      }}
                      title={getItemTitle(item)}
                      onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        clearClickTimer();
                        if (!onHighlightItem) return;
                        if (chipSelected) onHighlightItem(null);
                        else onHighlightItem({ id: item.id, type: item.type });
                      }}
                      onKeyDown={(e) => {
                        if (e.key !== 'Enter' && e.key !== ' ') return;
                        e.preventDefault();
                        e.currentTarget.click();
                      }}
                    >
                      <span className="mcg-chip-label">{getItemTitle(item)}</span>
                    </div>
                    );
                  })}
                  {extraCount > 0 && (
                    <button
                      type="button"
                      className="mcg-more"
                      onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        clearClickTimer();
                        (onMoreClick || onDayClick)?.(date);
                      }}
                    >
                      +{extraCount} more
                    </button>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
