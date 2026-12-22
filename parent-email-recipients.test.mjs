import assert from 'node:assert/strict';
import test from 'node:test';
import { getParentEmailRecipients } from './parent-email-recipients.js';

const parents = [
  { id: 'a', email: ' Alice@Example.com ' },
  { id: 'b', email: 'ben@example.com' },
  { id: 'c', email: 'ALICE@example.com' },
  { id: 'inactive', email: 'inactive@example.com', accountStatus: 'inactive' },
  { id: 'unassigned', email: 'unassigned@example.com' },
  { id: 'archived', email: 'archived@example.com' },
  { id: 'unlinked', email: 'unlinked@example.com' }
];
const child = (id, parentIds, day = 'Monday', time = '15:45', instructor = 'Adam') => ({
  id, name: id, parentIds, lessonDay: day, lessonTime: time, instructor
});
const swimmers = [
  child('Sibling 1', ['a', 'c']),
  child('Sibling 2', ['a'], 'Thursday'),
  child('Another class', ['b'], 'Monday', '16:15', 'Vahid'),
  child('Inactive parent', ['inactive']),
  child('No time', ['unassigned'], 'Monday', ''),
  child('No instructor', ['unassigned'], 'Monday', '15:45', ''),
  { ...child('Archived', ['archived']), archived: true }
];

test('all recipients exclude unassigned, archived, inactive and unlinked parents', () => {
  assert.deepEqual(getParentEmailRecipients(parents, swimmers), ['alice@example.com', 'ben@example.com']);
});

test('day selection includes only parents of children assigned on that day', () => {
  assert.deepEqual(getParentEmailRecipients(parents, swimmers, { day: 'Thursday' }), ['alice@example.com']);
  assert.deepEqual(getParentEmailRecipients(parents, swimmers, { day: 'Monday' }), ['alice@example.com', 'ben@example.com']);
});

test('class selection uses day, time and instructor and removes sibling duplicates', () => {
  const classKey = JSON.stringify(['Monday', '15:45', 'Adam']);
  assert.deepEqual(getParentEmailRecipients(parents, [...swimmers, child('Sibling 3', ['a'])], { classKey }), ['alice@example.com']);
  assert.deepEqual(getParentEmailRecipients(parents, swimmers, { classKey: JSON.stringify(['Monday', '16:15', 'Vahid']) }), ['ben@example.com']);
});

test('missing classes and incompatible filters give no recipients', () => {
  assert.deepEqual(getParentEmailRecipients(parents, swimmers, { classKey: 'deleted class' }), []);
  assert.deepEqual(getParentEmailRecipients(parents, swimmers, { day: 'Thursday', classKey: JSON.stringify(['Monday', '15:45', 'Adam']) }), []);
  assert.deepEqual(getParentEmailRecipients(parents, []), []);
});

test('second lessons appear in class email selections without duplicating recipients', () => {
  const children = [{ ...child('Two lessons', ['b']), additionalLesson: { lessonDay: 'Thursday', lessonTime: '16:15', instructor: 'Victoria' } }];
  assert.deepEqual(getParentEmailRecipients(parents, children), ['ben@example.com']);
  assert.deepEqual(getParentEmailRecipients(parents, children, { classKey: JSON.stringify(['Thursday', '16:15', 'Victoria']) }), ['ben@example.com']);
});
