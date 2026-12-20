export const londonDate = (now = new Date()) => new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit'
}).format(now);

export const attendanceDay = date => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return '';
  const parsed = new Date(`${date}T12:00:00Z`);
  if (Number.isNaN(parsed.valueOf()) || parsed.toISOString().slice(0, 10) !== date) return '';
  return ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][parsed.getUTCDay()];
};

export const canMarkAttendance = (date, lessonDay, today = londonDate()) =>
  Boolean(attendanceDay(date)) && date <= today && attendanceDay(date) === lessonDay;

export const latestLessonDate = (today = londonDate()) => {
  const date = new Date(`${today}T12:00:00Z`);
  while (![1, 4].includes(date.getUTCDay())) date.setUTCDate(date.getUTCDate() - 1);
  return date.toISOString().slice(0, 10);
};

export const formatAttendanceDate = date => new Intl.DateTimeFormat('en-GB', {
  timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric'
}).format(new Date(`${date}T12:00:00Z`));

export const ageInMonths = (dateOfBirth, today = londonDate()) => {
  if (!attendanceDay(dateOfBirth) || !attendanceDay(today) || dateOfBirth > today) return null;
  const [year, month, day] = dateOfBirth.split('-').map(Number);
  const [currentYear, currentMonth, currentDay] = today.split('-').map(Number);
  return (currentYear - year) * 12 + currentMonth - month - (currentDay < day ? 1 : 0);
};

export const formatAge = months => {
  if (!Number.isInteger(months) || months < 0) return '';
  const years = Math.floor(months / 12);
  const remainder = months % 12;
  return `${years} ${years === 1 ? 'year' : 'years'}, ${remainder} ${remainder === 1 ? 'month' : 'months'}`;
};
