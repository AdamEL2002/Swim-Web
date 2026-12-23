import assert from 'node:assert/strict';
import test from 'node:test';
import { buildLessonClasses, countLessonSwimmers, formatLessonTime, lessonTimesForDay, normalizeLessonTime, validateAdditionalLesson } from './class-schedule.js';

test('5:45 PM is available on Monday only', () => {
  assert.deepEqual(lessonTimesForDay('Monday'), ['15:45', '16:15', '16:45', '17:15', '17:45']);
  assert.deepEqual(lessonTimesForDay('Thursday'), ['15:45', '16:15', '16:45', '17:15']);
  assert.deepEqual(lessonTimesForDay(''), []);
});

test('times accept saved clock formats and reject malformed values', () => {
  for (const value of ['3:45', '3:45 PM', '15:45']) assert.equal(normalizeLessonTime(value), '15:45');
  for (const value of ['25:45', '3:99', '13:45 PM', 'unknown', '']) assert.equal(normalizeLessonTime(value), '');
  assert.equal(formatLessonTime('17:45'), '5:45 PM');
  assert.equal(formatLessonTime(''), 'Not assigned');
});

test('classes use day, time and instructor and exclude archived records', () => {
  const swimmers = [
    { id: '1', name: 'Zoe', lessonDay: 'Monday', lessonTime: '15:45', instructor: 'Adam' },
    { id: '2', name: 'Amelia', lessonDay: 'Monday', lessonTime: '3:45 PM', instructor: 'Adam' },
    { id: '3', name: 'Ben', lessonDay: 'Thursday', lessonTime: '15:45', instructor: 'Adam' },
    { id: '4', name: 'Maya', lessonDay: 'Monday', lessonTime: '15:45', instructor: 'Vahid' },
    { id: '5', name: 'Oliver', lessonDay: 'Monday', lessonTime: '16:15', instructor: 'Adam' },
    { id: '6', name: 'Archived', lessonDay: 'Monday', lessonTime: '15:45', instructor: 'Adam', archived: true }
  ];
  const { classes, unassigned } = buildLessonClasses(swimmers);
  assert.equal(classes.length, 4);
  assert.deepEqual(classes[0].swimmers.map(swimmer => swimmer.name), ['Amelia', 'Zoe']);
  assert.equal(classes[1].instructor, 'Vahid');
  assert.equal(classes[2].time, '16:15');
  assert.equal(classes[3].day, 'Thursday');
  assert.equal(unassigned.length, 0);
});

test('older swimmers without times keep their progress and remain unassigned', () => {
  const swimmers = [
    { id: '1', name: 'Legacy', lessonDay: 'Monday', instructor: 'Adam', stageProgress: { 'Stage 1': { skill: 'pass' } } },
    { id: '2', name: 'Late Thursday', lessonDay: 'Thursday', lessonTime: '17:45', instructor: 'Adam' },
    { id: '3', name: 'Missing instructor', lessonDay: 'Monday', lessonTime: '15:45' }
  ];
  const before = structuredClone(swimmers);
  assert.equal(buildLessonClasses(swimmers).unassigned.length, 3);
  assert.deepEqual(swimmers, before);
  swimmers[0].lessonTime = '15:45';
  const { classes, unassigned } = buildLessonClasses(swimmers);
  assert.equal(classes[0].swimmers[0].id, '1');
  assert.equal(unassigned.length, 2);
  swimmers[0].instructor = 'Victoria';
  assert.equal(buildLessonClasses(swimmers).classes[0].instructor, 'Victoria');
});

test('a second lesson appears in its own class without changing the swimmer record', () => {
  const child = { id: 'a', name: 'Amelia', lessonDay: 'Monday', lessonTime: '15:45', instructor: 'Adam',
    additionalLesson: { lessonDay: 'Thursday', lessonTime: '16:15', instructor: 'Victoria' } };
  const before = structuredClone(child);
  const { classes, unassigned } = buildLessonClasses([child]);
  assert.equal(classes.length, 2);
  assert.equal(classes[0].swimmers[0].lessonId, 'primary');
  assert.equal(classes[1].swimmers[0].lessonId, 'additional');
  assert.equal(classes[1].swimmers[0].instructor, 'Victoria');
  assert.equal(unassigned.length, 0);
  assert.deepEqual(child, before);
});

test('two lessons on one day are allowed but overlapping bookings are rejected', () => {
  const primary = { lessonDay: 'Monday', lessonTime: '15:45', instructor: 'Adam' };
  assert.doesNotThrow(() => validateAdditionalLesson(primary, { lessonDay: 'Monday', lessonTime: '16:15', instructor: 'Victoria' }));
  assert.throws(() => validateAdditionalLesson(primary, { ...primary, instructor: 'Victoria' }), /different days or start times/);
  assert.throws(() => validateAdditionalLesson(primary, { lessonDay: 'Thursday', lessonTime: '', instructor: 'Adam' }), /second lesson/);
  const { classes } = buildLessonClasses([{ ...primary, id: 'a', additionalLesson: { ...primary, instructor: 'Victoria' } }]);
  assert.equal(classes.length, 1);
});

test('active counts include assigned children once and totals include unassigned but not removed profiles', () => {
  const primary = { id: 'a', lessonDay: 'Monday', lessonTime: '15:45', instructor: 'Adam' };
  const secondOnly = { id: 'b', additionalLesson: { lessonDay: 'Thursday', lessonTime: '16:15', instructor: 'Victoria' } };
  const twoLessons = { ...primary, additionalLesson: { lessonDay: 'Thursday', lessonTime: '16:15', instructor: 'Victoria' } };
  assert.deepEqual(countLessonSwimmers([twoLessons, secondOnly, { id: 'unassigned' }, { ...primary, id: 'removed', archived: true }]), { active: 2, total: 3 });
  assert.deepEqual(countLessonSwimmers([]), { active: 0, total: 0 });
});
