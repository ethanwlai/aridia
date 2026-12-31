// Sample content for App Store screenshots. Only active in builds made with
// `npm run ios:build:screenshots`.
import { formatDateKey } from '../utils/calendarItems';
import { setGuestSession } from './guest';
import { TASKS_STORAGE_KEY } from './items';
import { writeJson } from './storage';
import { updateSettings } from './settings';

const PLAN = [
  [0, 'event', 'Morning run', 'Extra', '07:00', '07:45', 3, 3, 'Easy loop around the park.'],
  [0, 'event', 'Team standup', 'Work', '09:00', '09:45', 2, 4, 'Share progress and blockers.'],
  [0, 'task', 'Draft project proposal', 'Work', '10:00', '11:30', 5, 5, 'Outline goals, scope, and timeline.'],
  [0, 'event', 'Lunch with Maya', 'Entertainment', '12:00', '13:00', 2, 2, ''],
  [0, 'task', 'Study for chemistry quiz', 'School', '13:30', '14:30', 4, 4, 'Review chapters 5 and 6.'],
  [0, 'task', 'Reply to emails', 'Work', '15:00', '15:30', 1, 3, ''],
  [0, 'event', 'Yoga class', 'Entertainment', '17:30', '18:30', 2, 2, ''],
  [0, 'task', 'Water the plants', 'Extra', '', '', 1, 2, '', 15],
  [-2, 'event', 'Design review', 'Work', '10:00', '11:30', 3, 4, ''],
  [-2, 'task', 'Read seminar paper', 'School', '14:00', '15:30', 3, 3, ''],
  [-1, 'event', 'Client call', 'Work', '09:00', '10:00', 3, 4, ''],
  [-1, 'task', 'Problem set 4', 'School', '11:00', '13:00', 5, 5, ''],
  [-1, 'event', 'Movie night', 'Entertainment', '18:00', '20:00', 1, 2, ''],
  [1, 'event', 'Office hours', 'School', '09:30', '10:30', 3, 3, ''],
  [1, 'task', 'Build slide deck', 'Work', '11:00', '13:00', 4, 4, ''],
  [1, 'event', 'Dentist appointment', 'Extra', '15:00', '16:00', 2, 4, ''],
  [2, 'task', 'Write weekly report', 'Work', '09:00', '10:30', 3, 4, ''],
  [2, 'event', 'Study group', 'School', '13:00', '14:30', 3, 3, ''],
  [2, 'task', 'Grocery shopping', 'Extra', '16:00', '17:00', 2, 3, ''],
  [3, 'event', 'Workshop', 'Work', '10:00', '12:00', 3, 3, ''],
  [3, 'task', 'Prep meals for the week', 'Extra', '14:00', '15:30', 3, 2, ''],
  [4, 'event', 'Coastal hike', 'Entertainment', '09:00', '12:00', 4, 2, ''],
  [4, 'task', 'Plan next week', 'Work', '15:00', '16:00', 2, 3, ''],
  [1, 'task', 'Submit timesheet', 'Work', '', '', 1, 5, 'Due before noon.', 15],
  [2, 'task', 'Order birthday gift', 'Extra', '', '', 2, 4, '', 25],
  [3, 'task', 'Finish lab report', 'School', '', '', 5, 5, 'Add the charts and conclusion.', 90],
  [5, 'task', 'Outline conference talk', 'Work', '', '', 4, 2, '', 60],
  [6, 'task', 'Tidy up inbox', 'Extra', '', '', 1, 1, '', 20],
  [7, 'event', 'Book club', 'Entertainment', '18:00', '19:30', 2, 2, ''],
  [9, 'event', 'Midterm exam', 'School', '10:00', '12:00', 5, 5, ''],
  [12, 'event', 'Product launch', 'Work', '11:00', '13:00', 4, 5, ''],
  [-5, 'event', 'Concert', 'Entertainment', '19:00', '21:00', 3, 2, ''],
  [-8, 'task', 'Renew library books', 'Extra', '10:00', '10:30', 1, 5, ''],
  [-11, 'event', 'Quarterly planning', 'Work', '13:00', '15:00', 4, 4, ''],
];

const minutes = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));

export function buildSampleItems(now = new Date()) {
  return PLAN.map(([offset, type, title, taskType, startTime, endTime, energy, priority, description, duration], i) => ({
    id: `5a3b1e00-0000-4000-8000-${String(i).padStart(12, '0')}`,
    title,
    name: title,
    description,
    type,
    taskType,
    status: offset < 0 && type === 'task' ? 'completed' : 'active',
    deadline: formatDateKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset)),
    endDeadline: null,
    startTime,
    endTime,
    time: startTime ? `${startTime} – ${endTime}` : 'Time not set',
    energy,
    priority,
    duration: duration || minutes(endTime) - minutes(startTime),
  }));
}

// Browsers pass ?scene=. The simulator job injects window.__ARIDIA_SCENE__.
export function screenshotScene() {
  const fromQuery = new URLSearchParams(window.location.search).get('scene');
  return fromQuery || window.__ARIDIA_SCENE__ || 'calendar';
}

export function prepareScreenshotMode() {
  writeJson(TASKS_STORAGE_KEY, buildSampleItems());
  updateSettings({ weather: { mode: 'city', name: 'Portland', lat: 45.52, lon: -122.68 }, units: 'F' });
  setGuestSession();
}
