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

export const swimmerLessons = swimmer => [
  { lessonId: 'primary', lessonDay: swimmer.lessonDay, lessonTime: swimmer.lessonTime, instructor: swimmer.instructor },
  ...(swimmer.additionalLesson ? [{ ...swimmer.additionalLesson, lessonId: 'additional' }] : [])
];

export const validateAdditionalLesson = (primary, additional) => {
  if (!additional) return;
  if (!additional.instructor || !lessonTimesForDay(additional.lessonDay).includes(normalizeLessonTime(additional.lessonTime))) {
    throw Object.assign(new Error('Choose an instructor, day and start time for the second lesson.'), { name: 'LessonValidationError' });
  }
  if (primary.lessonDay === additional.lessonDay && normalizeLessonTime(primary.lessonTime) === normalizeLessonTime(additional.lessonTime)) {
    throw Object.assign(new Error('The two lessons must have different days or start times.'), { name: 'LessonValidationError' });
  }
};

export const buildLessonClasses = swimmers => {
  const groups = new Map();
  const unassigned = [];
  for (const swimmer of swimmers) {
    if (swimmer.archived) continue;
    let assigned = false;
    const slots = new Set();
    for (const lesson of swimmerLessons(swimmer)) {
      const time = normalizeLessonTime(lesson.lessonTime);
      if (!lessonTimesForDay(lesson.lessonDay).includes(time) || !lesson.instructor) continue;
      const slot = JSON.stringify([lesson.lessonDay, time]);
      if (slots.has(slot)) continue;
      slots.add(slot);
      assigned = true;
      const key = JSON.stringify([lesson.lessonDay, time, lesson.instructor]);
      if (!groups.has(key)) groups.set(key, {
        day: lesson.lessonDay, time, instructor: lesson.instructor, swimmers: []
      });
      groups.get(key).swimmers.push({ ...swimmer, ...lesson, lessonTime: time });
    }
    if (!assigned) unassigned.push(swimmer);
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

export const countLessonSwimmers = swimmers => {
  const current = swimmers.filter(swimmer => !swimmer.archived);
  const { classes } = buildLessonClasses(current);
  return {
    active: new Set(classes.flatMap(group => group.swimmers.map(swimmer => swimmer.id))).size,
    total: new Set(current.map(swimmer => swimmer.id)).size
  };
};
