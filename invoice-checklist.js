import { buildLessonClasses } from './class-schedule.js?v=20261223-1';

export const buildInvoiceChecklist = (swimmers, checkedIds = []) => {
  const current = [...new Map(swimmers.filter(swimmer => !swimmer.archived).map(swimmer => [swimmer.id, swimmer])).values()]
    .sort((a, b) => String(a.name || '').trim().localeCompare(String(b.name || '').trim(), 'en-GB', { sensitivity: 'base' })
      || String(a.id).localeCompare(String(b.id)));
  const { classes } = buildLessonClasses(current);
  const assigned = new Set(classes.flatMap(group => group.swimmers.map(swimmer => swimmer.id)));
  const checked = new Set(checkedIds);
  const active = current.filter(swimmer => assigned.has(swimmer.id));
  const inactive = current.filter(swimmer => !assigned.has(swimmer.id));
  return {
    active, inactive,
    activeInvoiced: active.filter(swimmer => checked.has(swimmer.id)).length,
    totalInvoiced: current.filter(swimmer => checked.has(swimmer.id)).length,
    total: current.length
  };
};
