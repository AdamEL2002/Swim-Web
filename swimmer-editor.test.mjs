import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import { ageInMonths } from './attendance.js';
import { validateAdditionalLesson } from './class-schedule.js';

const source = fs.readFileSync(new URL('./portal.js', import.meta.url), 'utf8');
const start = source.indexOf("swimmerForm.addEventListener('submit'");
const submitSource = source.slice(start, source.indexOf('onAuthStateChanged(auth,', start));

const editor = (mode, values, { pass = false, fail = false, privateReady = false, hasAdditionalLesson = false } = {}) => {
  let submitHandler;
  const writes = [];
  const button = { disabled: false };
  const nodes = { backToSwimmersBtn: {}, cancelSwimmerBtn: {} };
  const calls = { closed: 0, returned: 0, refreshed: 0, message: '' };
  const context = vm.createContext({
    editorMode: mode, savingSwimmer: false,
    FormData: class { get(key) { return values[key] ?? null; } },
    swimmerForm: {
      elements: { lessonType: { disabled: false } },
      querySelector: () => button,
      addEventListener: (type, handler) => { submitHandler = handler; }
    },
    document: { getElementById: id => nodes[id] },
    swimmerEditorNotice: { hidden: true, scrollIntoView() {} },
    editingSwimmerData: { name: 'Amelia', parentIds: ['old-parent', 'second-parent'] },
    activeStageProgress: { 'Stage 2': { skill: 'good' } },
    activeStageCompletions: { 'Stage 1': { passedAt: 'saved-date' } },
    captureStageChecklist() {}, recordStageCompletion() {},
    isStagePassed: () => pass, getNextStage: () => 'Stage 3',
    initialStageRatings: () => ({ skill: 'needs-practice' }),
    calculateStageProgress: stage => stage === 'Stage 3' ? 0 : 70,
    auth: { currentUser: { uid: 'admin' } }, db: {},
    serverTimestamp: () => 'timestamp',
    doc: (...args) => ({ id: args.at(-1) || 'new-id', path: args.slice(1).join('/') }),
    collection: () => ({ id: 'swimmers' }),
    writeBatch: () => ({
      update: (ref, data) => writes.push({ ref, data }),
      set: (ref, data) => writes.push({ ref, data }),
      commit: async () => { if (fail) throw new Error('Save failed'); }
    }),
    financeReady: true, lessonTypes: { group: {}, '2:1': {}, '1:1': {} },
    privateReady, ageInMonths: date => ageInMonths(date, '2026-12-19'), londonDate: () => '2026-12-19',
    hasAdditionalLesson, validateAdditionalLesson,
    loadAdminData: async () => { calls.refreshed++; },
    swimmerEditorDialog: { close: () => { calls.closed++; } },
    returnToSwimmers: () => { calls.returned++; },
    showSwimmerSaved: message => { calls.message = message; }
  });
  vm.runInContext(submitSource, context);
  return { context, writes, calls, button, nodes, submit: () => submitHandler({ preventDefault() {} }) };
};

test('progress popup saves only progress and never changes swimmer details or finances', async () => {
  const view = editor('progress', { swimmerId: 'child', stage: 'Stage 2', latestNote: 'Great improvement' });
  await view.submit();
  assert.equal(view.writes.length, 1);
  const data = view.writes[0].data;
  assert.equal(data.stage, 'Stage 2');
  assert.equal(data.latestNote, 'Great improvement');
  for (const key of ['name', 'parentIds', 'instructor', 'lessonDay', 'lessonTime', 'lessonType']) assert.ok(!(key in data));
  assert.equal(view.calls.closed, 1);
  assert.equal(view.calls.returned, 0);
  assert.equal(view.calls.refreshed, 1);
});

test('completed stages still advance in the popup', async () => {
  const view = editor('progress', { swimmerId: 'child', stage: 'Stage 2', latestNote: 'Passed' }, { pass: true });
  await view.submit();
  assert.equal(view.writes[0].data.stage, 'Stage 3');
  assert.equal(view.writes[0].data.progress, 0);
  assert.equal(view.writes[0].data.stageProgress['Stage 3'].skill, 'needs-practice');
  assert.ok(view.calls.message.includes('passed Stage 2 and moved to Stage 3'));
});

test('details save excludes progress and preserves additional parent links', async () => {
  const view = editor('details', {
    swimmerId: 'child', name: 'Amelia Jones', parentUid: 'new-parent', instructor: 'Victoria',
    lessonDay: 'Thursday', lessonTime: '16:15', lessonType: '2:1'
  });
  await view.submit();
  assert.equal(view.writes.length, 2);
  const data = view.writes[0].data;
  assert.equal(data.name, 'Amelia Jones');
  assert.equal(Array.from(data.parentIds).join(','), 'new-parent,second-parent');
  for (const key of ['stage', 'progress', 'stageProgress', 'stageCompletions', 'latestNote', 'updatedAt']) assert.ok(!(key in data));
  assert.equal(view.writes[1].ref.path, 'swimmerFinance/child');
  assert.equal(view.writes[1].data.lessonType, '2:1');
  assert.equal(view.calls.returned, 1);
});

test('adding a swimmer still saves initial details and progress', async () => {
  const view = editor('new', {
    swimmerId: '', name: 'New child', parentUid: 'parent', instructor: 'Adam', lessonDay: 'Monday',
    lessonTime: '15:45', lessonType: 'group', stage: 'Stage 1', latestNote: 'First lesson'
  });
  await view.submit();
  assert.equal(view.writes[0].data.name, 'New child');
  assert.equal(view.writes[0].data.stage, 'Stage 1');
  assert.equal(view.writes[0].data.createdAt, 'timestamp');
  assert.equal(view.writes[1].data.lessonType, 'group');
});

test('a failed save leaves the editor open with an error and allows retry', async () => {
  const view = editor('progress', { swimmerId: 'child', stage: 'Stage 2', latestNote: 'Try again' }, { fail: true });
  await view.submit();
  assert.equal(view.calls.closed, 0);
  assert.equal(view.calls.returned, 0);
  assert.equal(view.context.swimmerEditorNotice.hidden, false);
  assert.equal(view.context.savingSwimmer, false);
  assert.equal(view.button.disabled, false);
});

test('birth dates are saved separately and only the calculated age is shared', async () => {
  const view = editor('details', {
    swimmerId: 'child', name: 'Amelia', parentUid: 'parent', instructor: 'Victoria',
    lessonDay: 'Thursday', lessonTime: '16:15', lessonType: 'group', dateOfBirth: '2019-05-20'
  }, { privateReady: true });
  await view.submit();
  const privateWrite = view.writes.find(write => write.ref.path === 'swimmerPrivate/child');
  const sharedWrite = view.writes.find(write => write.ref.path === 'swimmers/child');
  assert.equal(privateWrite.data.dateOfBirth, '2019-05-20');
  assert.equal(sharedWrite.data.ageMonths, 90);
  assert.equal(sharedWrite.data.ageCalculatedOn, '2026-12-19');
  assert.ok(!('dateOfBirth' in sharedWrite.data));
});

test('clearing a birth date clears the shared age and progress saves never touch private dates', async () => {
  const view = editor('details', {
    swimmerId: 'child', name: 'Amelia', parentUid: 'parent', instructor: 'Victoria',
    lessonDay: 'Thursday', lessonTime: '16:15', lessonType: 'group', dateOfBirth: ''
  }, { privateReady: true });
  await view.submit();
  assert.equal(view.writes.find(write => write.ref.path === 'swimmers/child').data.ageMonths, null);
  const progress = editor('progress', { swimmerId: 'child', stage: 'Stage 2', latestNote: 'Well done' }, { privateReady: true });
  await progress.submit();
  assert.equal(progress.writes.length, 1);
  assert.ok(!('ageMonths' in progress.writes[0].data));
});

test('future birth dates block the entire batch', async () => {
  const view = editor('details', {
    swimmerId: 'child', name: 'Amelia', parentUid: 'parent', instructor: 'Victoria',
    lessonDay: 'Thursday', lessonTime: '16:15', lessonType: 'group', dateOfBirth: '2027-01-01'
  }, { privateReady: true });
  await view.submit();
  assert.equal(view.writes.length, 0);
  assert.equal(view.context.swimmerEditorNotice.hidden, false);
});

test('second lesson details and its fee are saved in their correct collections', async () => {
  const view = editor('details', {
    swimmerId: 'child', name: 'Amelia', parentUid: 'parent', instructor: 'Adam',
    lessonDay: 'Monday', lessonTime: '15:45', lessonType: 'group',
    additionalInstructor: 'Victoria', additionalLessonDay: 'Thursday', additionalLessonTime: '16:15', additionalLessonType: '1:1'
  }, { hasAdditionalLesson: true });
  await view.submit();
  const shared = view.writes.find(write => write.ref.path === 'swimmers/child').data;
  const finance = view.writes.find(write => write.ref.path === 'swimmerFinance/child').data;
  assert.equal(shared.additionalLesson.lessonDay, 'Thursday');
  assert.equal(shared.additionalLesson.instructor, 'Victoria');
  assert.ok(!('lessonType' in shared.additionalLesson));
  assert.equal(finance.additionalLessonType, '1:1');
});

test('overlapping second lessons do not write any changes', async () => {
  const view = editor('details', {
    swimmerId: 'child', name: 'Amelia', parentUid: 'parent', instructor: 'Adam',
    lessonDay: 'Monday', lessonTime: '15:45', lessonType: 'group',
    additionalInstructor: 'Victoria', additionalLessonDay: 'Monday', additionalLessonTime: '15:45', additionalLessonType: 'group'
  }, { hasAdditionalLesson: true });
  await view.submit();
  assert.equal(view.writes.length, 0);
  assert.ok(view.context.swimmerEditorNotice.textContent.includes('different days or start times'));
});

test('removing the second lesson clears its schedule and financial category', async () => {
  const view = editor('details', {
    swimmerId: 'child', name: 'Amelia', parentUid: 'parent', instructor: 'Adam',
    lessonDay: 'Monday', lessonTime: '15:45', lessonType: 'group'
  });
  await view.submit();
  assert.equal(view.writes.find(write => write.ref.path === 'swimmers/child').data.additionalLesson, null);
  assert.equal(view.writes.find(write => write.ref.path === 'swimmerFinance/child').data.additionalLessonType, null);
});

test('second-lesson controls are disabled when absent or editing progress', () => {
  const controls = [{ name: 'additionalInstructor' }, { name: 'additionalLessonType' }];
  const fields = { querySelectorAll: () => controls };
  const add = {};
  const context = vm.createContext({ hasAdditionalLesson: false, editorMode: 'details', financeReady: true,
    document: { getElementById: id => id === 'additionalLessonFields' ? fields : add } });
  const begin = source.indexOf('const updateAdditionalLessonControls =');
  vm.runInContext(source.slice(begin, source.indexOf("document.getElementById('addLessonBtn').addEventListener", begin)) + '\nglobalThis.update = updateAdditionalLessonControls;', context);
  context.update();
  assert.equal(fields.hidden, true);
  assert.ok(controls.every(control => control.disabled));
  context.hasAdditionalLesson = true;
  context.update();
  assert.equal(fields.hidden, false);
  assert.ok(controls.every(control => !control.disabled));
  context.editorMode = 'progress';
  context.update();
  assert.equal(fields.hidden, true);
  assert.ok(controls.every(control => control.disabled));
});

test('returning from a popup preserves the current page and from details returns to the originating class', () => {
  const calls = [];
  const context = vm.createContext({
    savingSwimmer: false, swimmerEditorDialog: { open: true, close: () => calls.push('close') },
    resetSwimmerEditor: () => calls.push('reset'), showAdminView: view => calls.push(view),
    filterSwimmers: () => calls.push('filters'), editorReturnView: 'classes', editorReturnScroll: 640,
    window: { scrollTo: ({ top }) => calls.push(top) }
  });
  const begin = source.indexOf('const returnToSwimmers =');
  vm.runInContext(source.slice(begin, source.indexOf("swimmerEditorDialog.addEventListener('close'", begin))
    + '\nglobalThis.back = returnToSwimmers;', context);
  context.back();
  assert.deepEqual(calls, ['close']);
  calls.length = 0;
  context.swimmerEditorDialog.open = false;
  context.back();
  assert.deepEqual(calls, ['reset', 'classes', 'filters', 640]);
});

test('editor modes hide and disable unrelated required controls', () => {
  const field = (mode, names) => ({ dataset: { editorMode: mode }, controls: names.map(name => ({ name })), querySelectorAll() { return this.controls; } });
  const details = field('details', ['name', 'parentUid', 'lessonType']);
  const progress = field('progress', ['stage', 'latestNote']);
  const checklist = field('progress', ['skill']);
  checklist.dataset.stage = 'Stage 2';
  const nodes = { lessonFinanceNotice: {}, backToSwimmersBtn: {} };
  const context = vm.createContext({
    swimmerForm: { querySelectorAll: () => [details, progress, checklist], querySelector: () => ({}) },
    stageChecklistEditor: checklist, editorReturnView: 'classes', financeReady: true, privateReady: false,
    swimmerEditorNotice: {}, document: { getElementById: id => nodes[id] },
    updateAdditionalLessonControls() {}
  });
  const begin = source.indexOf('const configureSwimmerEditor =');
  vm.runInContext(source.slice(begin, source.indexOf('const resetSwimmerEditor =', begin))
    + '\nglobalThis.configure = configureSwimmerEditor;', context);
  context.configure('progress');
  assert.equal(details.hidden, true);
  assert.ok(details.controls.every(control => control.disabled));
  assert.equal(progress.hidden, false);
  assert.ok(progress.controls.every(control => !control.disabled));
  assert.equal(nodes.backToSwimmersBtn.textContent, 'Close');
  context.configure('details');
  assert.equal(details.hidden, false);
  assert.ok(details.controls.every(control => !control.disabled));
  assert.ok(progress.controls.every(control => control.disabled));
  assert.equal(nodes.backToSwimmersBtn.textContent, 'Back to lessons');
  context.financeReady = false;
  context.configure('details');
  assert.equal(details.controls.find(control => control.name === 'lessonType').disabled, true);
});
