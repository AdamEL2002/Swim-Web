const sharedTimes = ['15:45', '16:15', '16:45', '17:15'];

export const lessonTimesForDay = day => {
  if (day === 'Monday') return [...sharedTimes, '17:45'];
  if (day === 'Thursday') return [...sharedTimes];
  return [];
};

export const normalizeLessonTime = value => {
  const match = String(value || '').trim().match(/^(\d{1,2}):([0-5]\d)\s*([ap]m)?$/i);
  if (!match) return '';
  let hour = Number(match[1]);
  const period = match[3]?.toLowerCase();
  if (period) {
    if (hour < 1 || hour > 12) return '';
    hour = hour % 12 + (period === 'pm' ? 12 : 0);
  } else if (hour >= 1 && hour < 12) {
    hour += 12;
  }
  if (hour > 23) return '';
  return `${String(hour).padStart(2, '0')}:${match[2]}`;
};

export const formatLessonTime = value => {
  const time = normalizeLessonTime(value);
  if (!time) return String(value || 'Not assigned');
  const [hour, minute] = time.split(':');
  return `${Number(hour) % 12 || 12}:${minute} ${Number(hour) >= 12 ? 'PM' : 'AM'}`;
};

export const buildLessonClasses = swimmers => {
  const groups = new Map();
  const unassigned = [];
  for (const swimmer of swimmers) {
    if (swimmer.archived) continue;
    const time = normalizeLessonTime(swimmer.lessonTime);
    if (!lessonTimesForDay(swimmer.lessonDay).includes(time) || !swimmer.instructor) {
      unassigned.push(swimmer);
      continue;
    }
    const key = JSON.stringify([swimmer.lessonDay, time, swimmer.instructor]);
    if (!groups.has(key)) groups.set(key, {
      day: swimmer.lessonDay, time, instructor: swimmer.instructor, swimmers: []
    });
    groups.get(key).swimmers.push(swimmer);
  }
  const compareNames = (a, b) => String(a.name || '').localeCompare(String(b.name || ''), 'en-GB', { sensitivity: 'base' });
  for (const group of groups.values()) group.swimmers.sort(compareNames);
  const days = ['Monday', 'Thursday'];
  const classes = [...groups.values()].sort((a, b) =>
    days.indexOf(a.day) - days.indexOf(b.day)
    || a.time.localeCompare(b.time)
    || a.instructor.localeCompare(b.instructor, 'en-GB', { sensitivity: 'base' })
  );
  return { classes, unassigned: unassigned.sort(compareNames) };
};
