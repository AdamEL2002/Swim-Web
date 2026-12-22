import assert from 'node:assert/strict';
import test from 'node:test';
import { buildLessonClasses } from './class-schedule.js';
import { calculateLessonFinancials } from './lesson-financials.js';

const swimmer = (id, day = 'Monday', instructor = 'Adam', time = '15:45') => ({
  id, name: id, lessonDay: day, instructor, lessonTime: time
});

test('existing children default to group and retain their original data', () => {
  const children = [swimmer('a'), swimmer('b')];
  const original = structuredClone(children);
  const [monday] = calculateLessonFinancials(buildLessonClasses(children).classes);
  assert.equal(monday.revenuePence, 2700);
  assert.deepEqual(monday.counts, { group: 2, '2:1': 0, '1:1': 0 });
  assert.deepEqual(children, original);
});

test('2:1 is charged per child, and lesson-type changes recalculate income', () => {
  const { classes } = buildLessonClasses([swimmer('a'), swimmer('b'), swimmer('c'), swimmer('d')]);
  const types = { a: { lessonType: '2:1' }, b: { lessonType: '2:1' }, c: { lessonType: '1:1' } };
  assert.equal(calculateLessonFinancials(classes, types)[0].revenuePence, 10350);
  types.d = { lessonType: '1:1' };
  assert.equal(calculateLessonFinancials(classes, types)[0].revenuePence, 13000);
});

test('rent and staff costs use their separate paid durations', () => {
  const [monday, thursday] = calculateLessonFinancials([]);
  assert.equal(monday.rentPence, 23750);
  assert.equal(monday.primaryStaffPence, 6875);
  assert.equal(monday.massiPence, 4125);
  assert.equal(monday.staffPence, 11000);
  assert.equal(monday.profitPence, -34750);
  assert.equal(thursday.rentPence, 19000);
  assert.equal(thursday.primaryStaffPence, 6250);
  assert.equal(thursday.massiPence, 3750);
  assert.equal(thursday.staffPence, 10000);
  assert.equal(thursday.profitPence, -29000);
});

test('assigned children only are counted and archived or incomplete records are excluded', () => {
  const children = [swimmer('a'), swimmer('b', 'Thursday'), swimmer('unassigned', 'Monday', 'Adam', ''), { ...swimmer('archived'), archived: true }];
  const result = calculateLessonFinancials(buildLessonClasses(children).classes, { b: { lessonType: '1:1' } });
  assert.equal(result[0].children, 1);
  assert.equal(result[1].children, 1);
  assert.equal(result[0].profitPence, 1350 - 34750);
  assert.equal(result[1].profitPence, 4000 - 29000);
  children.push(swimmer('new'));
  assert.equal(calculateLessonFinancials(buildLessonClasses(children).classes)[0].children, 2);
});

test('owner lessons add revenue without adding owner wages, and duplicate children are counted once', () => {
  const child = swimmer('owner', 'Thursday', 'Vahid');
  const { classes } = buildLessonClasses([child]);
  const [, thursday] = calculateLessonFinancials([...classes, ...classes]);
  assert.equal(thursday.revenuePence, 1350);
  assert.equal(thursday.staffPence, 10000);
  assert.equal(thursday.children, 1);
});

test('private lesson names are sorted, deduplicated and separated by day and type', () => {
  const children = [swimmer('Zoe'), swimmer('Amy'), swimmer('Ben', 'Thursday'), swimmer('Cara'), swimmer('Unassigned', 'Monday', 'Adam', '')];
  const { classes } = buildLessonClasses(children);
  const finance = {
    Zoe: { lessonType: '2:1' }, Amy: { lessonType: '2:1' },
    Ben: { lessonType: '1:1' }, Cara: { lessonType: '1:1' }, Unassigned: { lessonType: '1:1' }
  };
  const [monday, thursday] = calculateLessonFinancials([...classes, ...classes], finance);
  assert.deepEqual(monday.names['2:1'], ['Amy', 'Zoe']);
  assert.deepEqual(monday.names['1:1'], ['Cara']);
  assert.deepEqual(thursday.names['1:1'], ['Ben']);
  assert.deepEqual(thursday.names['2:1'], []);
  assert.equal(monday.revenuePence, 9000);
});

test('two lessons on the same day earn two fees but count as one child', () => {
  const child = { ...swimmer('Amy'), additionalLesson: { lessonDay: 'Monday', lessonTime: '16:15', instructor: 'Vahid' } };
  const { classes } = buildLessonClasses([child]);
  const [monday] = calculateLessonFinancials([...classes, ...classes], { Amy: { lessonType: 'group', additionalLessonType: '1:1' } });
  assert.equal(monday.children, 1);
  assert.equal(monday.bookings, 2);
  assert.equal(monday.revenuePence, 5350);
  assert.equal(monday.profitPence, 5350 - 34750);
  assert.deepEqual(monday.counts, { group: 1, '2:1': 0, '1:1': 1 });
});

test('different-day lessons use independent types and removing one removes only its revenue', () => {
  const child = { ...swimmer('Amy'), additionalLesson: { lessonDay: 'Thursday', lessonTime: '16:15', instructor: 'Victoria' } };
  const fees = { Amy: { lessonType: '1:1', additionalLessonType: '2:1' } };
  const [monday, thursday] = calculateLessonFinancials(buildLessonClasses([child]).classes, fees);
  assert.equal(monday.revenuePence, 4000);
  assert.equal(thursday.revenuePence, 2500);
  child.additionalLesson = null;
  const removed = calculateLessonFinancials(buildLessonClasses([child]).classes, fees);
  assert.equal(removed[0].revenuePence, 4000);
  assert.equal(removed[1].revenuePence, 0);
});
