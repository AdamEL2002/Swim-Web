import { buildLessonClasses } from './class-schedule.js?v=20261222-1';

export const getParentEmailRecipients = (parents, swimmers, { day = '', classKey = '' } = {}) => {
  const { classes } = buildLessonClasses(swimmers);
  const parentIds = new Set(classes
    .filter(group => (!day || group.day === day)
      && (!classKey || JSON.stringify([group.day, group.time, group.instructor]) === classKey))
    .flatMap(group => group.swimmers.flatMap(swimmer => swimmer.parentIds || [])));
  return [...new Set(parents
    .filter(parent => parent.accountStatus !== 'inactive' && parentIds.has(parent.id))
    .map(parent => String(parent.email || '').trim().toLowerCase())
    .filter(Boolean))];
};
