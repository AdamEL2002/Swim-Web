import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import vm from 'node:vm';
import { parentIdsForLessons } from './parent-directory.js';

const swimmers = [
  { id: 'a', parentIds: ['family', 'other-parent'], lessonDay: 'Monday', lessonTime: '15:45', instructor: 'Victoria' },
  { id: 'b', parentIds: ['family'], lessonDay: 'Thursday', lessonTime: '16:15', instructor: 'Ikram' },
  { id: 'c', parentIds: ['another'], lessonDay: 'Monday', lessonTime: '16:15', instructor: 'Adam' },
  { id: 'd', parentIds: ['unassigned'], lessonDay: 'Monday', instructor: 'Victoria' },
  { id: 'e', parentIds: ['archived'], lessonDay: 'Monday', lessonTime: '15:45', instructor: 'Victoria', archived: true }
];

test('no lesson filters leaves all parent accounts available to search', () => {
  assert.equal(parentIdsForLessons(swimmers), null);
});
test('filters match day, instructor and time and include all linked parents', () => {
  assert.deepEqual([...parentIdsForLessons(swimmers, { day: 'Monday', instructor: 'Victoria', time: '15:45' })], ['family', 'other-parent']);
});
test('criteria cannot be satisfied by different siblings', () => {
  assert.equal(parentIdsForLessons(swimmers, { day: 'Monday', instructor: 'Ikram' }).size, 0);
});
test('class filter matches exactly and excludes archived and unassigned swimmers', () => {
  const classKey = JSON.stringify(['Monday', '15:45', 'Victoria']);
  assert.deepEqual([...parentIdsForLessons(swimmers, { classKey })], ['family', 'other-parent']);
  assert.equal(parentIdsForLessons(swimmers, { classKey, day: 'Thursday' }).size, 0);
});
test('independent instructor and time filters work without a day', () => {
  assert.deepEqual([...parentIdsForLessons(swimmers, { instructor: 'Adam' })], ['another']);
  assert.deepEqual([...parentIdsForLessons(swimmers, { time: '16:15' })].sort(), ['another', 'family']);
});

test('parents can be found through a second lesson without matching across two assignments', () => {
  const children = [{ ...swimmers[0], additionalLesson: { lessonDay: 'Thursday', lessonTime: '17:15', instructor: 'Adam' } }];
  assert.deepEqual([...parentIdsForLessons(children, { day: 'Thursday', instructor: 'Adam' })], ['family', 'other-parent']);
  assert.equal(parentIdsForLessons(children, { day: 'Monday', instructor: 'Adam' }).size, 0);
});

const source = fs.readFileSync(new URL('./portal.js', import.meta.url), 'utf8');
const escapeHtml = value => String(value ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;');
const context = vm.createContext({ escapeHtml });
const start = source.indexOf('const parentContactMarkup =');
vm.runInContext(source.slice(start, source.indexOf("document.getElementById('parentAccountList')", start)) + '\nglobalThis.contact = parentContactMarkup;', context);

test('saved phones display beside email with a separator and the input hidden', () => {
  const html = context.contact({ email: 'parent@example.com', phone: '+44 7700 900123' }, 'parent');
  assert.ok(html.includes('mailto:parent@example.com'));
  assert.ok(html.includes('tel:+447700900123'));
  assert.ok(html.includes('aria-hidden="true">|</span>'));
  assert.ok(html.includes('data-parent-phone="parent" hidden'));
  assert.ok(html.includes('data-edit-phone'));
});
test('missing phones show an input without an orphan separator', () => {
  const html = context.contact({ email: 'parent@example.com' }, 'parent');
  assert.ok(!html.includes('>|</span>'));
  assert.ok(!html.includes('data-parent-phone="parent" hidden'));
  assert.ok(html.includes('placeholder="Phone number"'));
});
test('contact values are escaped and name copying uses a compact labelled icon', () => {
  assert.ok(!context.contact({ email: '<bad>', phone: '"><script>' }, 'parent').includes('<script>'));
  const begin = source.indexOf('const copyNameMarkup =');
  vm.runInContext(source.slice(begin, source.indexOf("adminPanel.addEventListener('click'", begin)) + '\nglobalThis.copy = copyNameMarkup;', context);
  const html = context.copy('Amelia Jones');
  assert.ok(html.includes('data-copy-name="Amelia Jones"'));
  assert.ok(html.includes('title="Copy name"'));
  assert.ok(html.includes('images/copy.svg'));
  assert.ok(!html.includes('>Copy name</button>'));
});

test('each child listed under a parent has an individual copy icon', () => {
  const namesContext = vm.createContext({ escapeHtml });
  const begin = source.indexOf('const copyNameMarkup =');
  vm.runInContext(source.slice(begin, source.indexOf("adminPanel.addEventListener('click'", begin)) + '\nglobalThis.names = linkedSwimmerNamesMarkup;', namesContext);
  const html = namesContext.names(['Amelia Jones', 'Ben Jones']);
  assert.equal((html.match(/data-copy-name=/g) || []).length, 2);
  assert.ok(html.includes('data-copy-name="Amelia Jones"'));
  assert.ok(html.includes('data-copy-name="Ben Jones"'));
  assert.equal(namesContext.names([]), 'No swimmers linked');
  assert.ok(!namesContext.names(['<bad>']).includes('<bad>'));
});
