import { buildLessonClasses } from './class-schedule.js?v=20261222-1';

export const parentIdsForLessons = (swimmers, { day = '', instructor = '', time = '', classKey = '' } = {}) => {
  if (!day && !instructor && !time && !classKey) return null;
  const { classes } = buildLessonClasses(swimmers);
  return new Set(classes.filter(group => (!day || group.day === day)
    && (!instructor || group.instructor === instructor)
    && (!time || group.time === time)
    && (!classKey || JSON.stringify([group.day, group.time, group.instructor]) === classKey))
    .flatMap(group => group.swimmers.flatMap(swimmer => swimmer.parentIds || [])));
};
