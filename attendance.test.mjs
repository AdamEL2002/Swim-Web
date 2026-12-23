import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import vm from 'node:vm';
import { attendanceDay, canMarkAttendance, latestLessonDate, londonDate, ageInMonths, formatAge } from './attendance.js';
import { swimmerLessons } from './class-schedule.js';

test('attendance uses London dates including British summer time', () => {
  assert.equal(londonDate(new Date('2026-06-01T23:30:00Z')), '2026-06-02');
  assert.equal(londonDate(new Date('2026-12-19T23:30:00Z')), '2026-12-19');
});

test('attendance rejects impossible dates, future dates and the wrong lesson day', () => {
  assert.equal(attendanceDay('2026-02-30'), '');
  assert.equal(attendanceDay('not a date'), '');
  assert.equal(canMarkAttendance('2026-12-17', 'Thursday', '2026-12-19'), true);
  assert.equal(canMarkAttendance('2026-12-17', 'Monday', '2026-12-19'), false);
  assert.equal(canMarkAttendance('2026-12-21', 'Monday', '2026-12-19'), false);
});

test('register defaults to the most recent Monday or Thursday', () => {
  assert.equal(latestLessonDate('2026-12-19'), '2026-12-17');
  assert.equal(latestLessonDate('2026-12-14'), '2026-12-14');
  assert.equal(latestLessonDate('2026-12-16'), '2026-12-14');
});

test('ages use completed years and months without disclosing birth dates', () => {
  assert.equal(ageInMonths('2019-05-20', '2026-12-19'), 90);
  assert.equal(formatAge(90), '7 years, 6 months');
  assert.equal(ageInMonths('2019-05-20', '2026-12-20'), 91);
  assert.equal(formatAge(13), '1 year, 1 month');
  assert.equal(formatAge(null), '');
  assert.equal(ageInMonths('2027-01-01', '2026-12-19'), null);
  assert.equal(ageInMonths('2026-02-30', '2026-12-19'), null);
});

const source = fs.readFileSync(new URL('./portal.js', import.meta.url), 'utf8');
const escapeHtml = value => String(value ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;');

const attendanceRegister = ({ date = '2026-12-17', fail = false, lessonId = 'primary' } = {}) => {
  let click;
  const writes = [];
  const controls = [{ disabled: false }, { disabled: false }];
  const notice = {};
  const row = { dataset: { attendanceSwimmer: 'child', lessonId }, querySelectorAll: () => controls, querySelector: () => notice };
  const context = vm.createContext({
    document: { getElementById: () => ({ addEventListener: (_, handler) => { click = handler; } }) },
    attendanceDateInput: { value: date }, adminSwimmers: [{ id: 'child', name: 'Amelia', lessonDay: 'Thursday', additionalLesson: { lessonDay: 'Thursday', lessonTime: '16:15', instructor: 'Adam' } }], swimmerLessons,
    canMarkAttendance: (value, day) => canMarkAttendance(value, day, '2026-12-19'),
    attendanceWrites: new Set(), db: {}, auth: { currentUser: { uid: 'teacher' } },
    doc: (_, ...parts) => parts.join('/'), serverTimestamp: () => 'timestamp',
    setDoc: async (path, data) => { if (fail) throw new Error('Offline'); writes.push({ path, data }); },
    deleteDoc: async path => { writes.push({ path, deleted: true }); },
    showSwimmerSaved() {}, refreshAttendanceRows: async () => {}
  });
  const helperStart = source.indexOf('const attendanceLesson =');
  vm.runInContext(source.slice(helperStart, source.indexOf('const refreshAttendanceRows =', helperStart)), context);
  const begin = source.indexOf("document.getElementById('classList').addEventListener('click'");
  vm.runInContext(source.slice(begin, source.indexOf('const loadInstructorData =', begin)), context);
  return { writes, controls, notice, mark: status => click({ target: { closest: () => ({
    dataset: { attendanceStatus: status }, closest: () => row
  }) } }) };
};

test('re-marking a lesson uses the same child/date document and records the staff member', async () => {
  const register = attendanceRegister();
  await register.mark('present');
  await register.mark('absent');
  assert.equal(register.writes.length, 2);
  assert.equal(register.writes[0].path, 'swimmers/child/attendance/2026-12-17');
  assert.equal(register.writes[0].path, register.writes[1].path);
  assert.equal(register.writes[0].data.updatedBy, 'teacher');
  assert.equal(register.writes[1].data.status, 'absent');
});

test('clearing an accidental mark removes the date record rather than marking absent', async () => {
  const register = attendanceRegister();
  await register.mark('clear');
  assert.equal(register.writes[0].deleted, true);
});

test('failed attendance saves show an error and re-enable controls', async () => {
  const register = attendanceRegister({ fail: true });
  await register.mark('present');
  assert.equal(register.writes.length, 0);
  assert.ok(register.notice.textContent.startsWith('Not saved.'));
  assert.ok(register.controls.every(control => !control.disabled));
});

test('attendance cannot be saved for the wrong weekday', async () => {
  const register = attendanceRegister({ date: '2026-12-14' });
  await register.mark('present');
  assert.equal(register.writes.length, 0);
});

test('two lessons on one day have separate attendance registers', async () => {
  const primary = attendanceRegister();
  const additional = attendanceRegister({ lessonId: 'additional' });
  await primary.mark('present');
  await additional.mark('absent');
  assert.equal(primary.writes[0].path, 'swimmers/child/attendance/2026-12-17');
  assert.equal(additional.writes[0].path, 'swimmers/child/additionalAttendance/2026-12-17');
});

test('instructor loading queries only their assigned swimmers and excludes archived swimmers', async () => {
  const queries = [];
  let rendered = 0;
  const context = vm.createContext({
    auth: { currentUser: { uid: 'teacher' } }, currentRole: 'instructor', currentInstructor: 'Victoria',
    db: {}, collection: (...args) => args.slice(1).join('/'),
    where: (...args) => args, query: (...args) => { queries.push(args); return args; },
    getDocs: async () => ({ docs: [
      { id: 'active', data: () => ({ name: 'Amelia', instructor: 'Victoria' }) },
      { id: 'archived', data: () => ({ name: 'Ben', archived: true, instructor: 'Victoria' }) }
    ] }), renderClasses: () => { rendered++; }, adminSwimmers: []
  });
  const begin = source.indexOf('const loadInstructorData =');
  vm.runInContext(source.slice(begin, source.indexOf("document.getElementById('refreshLessonsBtn')", begin)) + '\nglobalThis.load = loadInstructorData;', context);
  await context.load();
  assert.deepEqual(JSON.parse(JSON.stringify(queries)), [
    ['swimmers', ['instructor', '==', 'Victoria']],
    ['swimmers', ['additionalLesson.instructor', '==', 'Victoria']]
  ]);
  assert.equal(context.adminSwimmers.length, 1);
  assert.equal(context.adminSwimmers[0].id, 'active');
  assert.equal(rendered, 1);
});

test('instructors cannot navigate into parent, swimmer details or financial management', () => {
  const nodes = Object.fromEntries(['adminHome', 'parentsAdminView', 'swimmersAdminView', 'classesAdminView', 'financialsAdminView', 'instructorsAdminView', 'invoicesAdminView', 'swimmerForm'].map(name => [name, {}]));
  const context = vm.createContext({ ...nodes, currentRole: 'instructor', window: { scrollTo() {} } });
  const begin = source.indexOf('const showAdminView =');
  vm.runInContext(source.slice(begin, source.indexOf("document.querySelectorAll('[data-admin-view]')", begin)) + '\nglobalThis.show = showAdminView;', context);
  for (const view of ['home', 'parents', 'swimmers', 'financials', 'instructors', 'invoices']) {
    context.show(view);
    assert.equal(nodes.classesAdminView.hidden, false);
    for (const name of ['adminHome', 'parentsAdminView', 'swimmersAdminView', 'financialsAdminView', 'instructorsAdminView', 'invoicesAdminView']) assert.equal(nodes[name].hidden, true);
  }
});

test('attendance indicators distinguish present and absent and include readable dates', () => {
  const context = vm.createContext({ escapeHtml, formatAttendanceDate: date => date });
  const begin = source.indexOf('const attendanceDots =');
  vm.runInContext(source.slice(begin, source.indexOf('const refreshAttendanceRows =', begin)) + '\nglobalThis.dots = attendanceDots;', context);
  const html = context.dots([{ date: '2026-12-17', status: 'present' }, { date: '2026-12-14', status: 'absent' }]);
  assert.ok(html.includes('is-present'));
  assert.ok(html.includes('is-absent'));
  assert.ok(html.includes('aria-label="2026-12-17: Present"'));
  assert.ok(html.indexOf('2026-12-14') < html.indexOf('2026-12-17'));
  assert.equal(context.dots([]), '<small>No attendance recorded</small>');
});

test('rule contract keeps private information admin-only and limits instructor writes', () => {
  const rules = fs.readFileSync(new URL('./firestore.rules', import.meta.url), 'utf8');
  for (const name of ['swimmerFinance', 'swimmerPrivate']) {
    const block = rules.slice(rules.indexOf(`match /${name}/`)).split('\n    }')[0];
    assert.ok(block.includes('allow read, create, update: if isAdmin();'));
  }
  assert.ok(rules.includes("data.instructorName == lesson.get('instructor', '')"));
  assert.ok(rules.includes('teachesLesson(swimmer.additionalLesson)'));
  assert.ok(rules.includes("affectedKeys().hasOnly(['displayName'])"));
  assert.ok(rules.includes('request.query.limit <= 5'));
  const fields = rules.slice(rules.indexOf("'stage', 'progress', 'stageProgress'"), rules.indexOf('])', rules.indexOf("'stage', 'progress', 'stageProgress'")));
  for (const field of ['phone', 'email', 'dateOfBirth', 'parentIds', 'instructor', 'ageMonths']) assert.ok(!fields.includes(`'${field}'`));
});
