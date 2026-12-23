import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import vm from 'node:vm';
import { buildLessonClasses, swimmerLessons } from './class-schedule.js';

const source = fs.readFileSync(new URL('./portal.js', import.meta.url), 'utf8');
const directory = () => {
  const swimmers = [
    { id: 'zoe', name: 'Zoe', lessonDay: 'Monday', instructor: 'Adam', lessonTime: '15:45' },
    { id: 'anna', name: 'Anna', lessonDay: 'Monday', instructor: 'Victoria' },
    { id: 'ben', name: 'Ben', additionalLesson: { lessonDay: 'Thursday', instructor: 'Victoria', lessonTime: '16:15' } },
    { id: 'amy', name: 'Amy', lessonDay: 'Monday', instructor: 'Adam', lessonTime: '16:15' }
  ];
  const list = { children: [] };
  const unassigned = { children: [] };
  for (const target of [list, unassigned]) target.append = row => {
    for (const container of [list, unassigned]) container.children = container.children.filter(item => item !== row);
    target.children.push(row);
  };
  list.children = swimmers.map(swimmer => ({ dataset: {
    swimmerId: swimmer.id, name: swimmer.name, day: swimmer.lessonDay || '', instructor: swimmer.instructor || '',
    search: `${swimmer.name} ${swimmer.lessonDay || ''} ${swimmer.instructor || ''}`
  } }));
  const nodes = {
    adminSwimmerList: list, unassignedSwimmerList: unassigned,
    swimmerSearch: { value: '' }, swimmerDayFilter: { value: '' }, swimmerInstructorFilter: { value: '' }, swimmerSort: { value: 'name' },
    assignedSwimmersSection: {}, unassignedSwimmersSection: {}, noSwimmerSearchResults: {}
  };
  const context = vm.createContext({
    document: { getElementById: id => nodes[id] }, adminSwimmers: swimmers,
    buildLessonClasses, swimmerLessons, lessonDays: ['Monday', 'Thursday'], instructors: ['Adam', 'Vahid', 'Victoria', 'Ikram'],
    matchingChoices: (value, choices) => choices.filter(choice => new RegExp(`\\b${choice}s?\\b`, 'i').test(String(value || '')))
  });
  const start = source.indexOf('const filterSwimmers =');
  vm.runInContext(source.slice(start, source.indexOf("document.getElementById('parentSearch')", start)) + '\nglobalThis.filter = filterSwimmers;', context);
  return { nodes, swimmers, filter: context.filter };
};

test('assigned and unassigned swimmers are in separate alphabetical lists', () => {
  const view = directory();
  view.filter();
  assert.deepEqual(view.nodes.adminSwimmerList.children.map(row => row.dataset.name), ['Amy', 'Ben', 'Zoe']);
  assert.deepEqual(view.nodes.unassignedSwimmerList.children.map(row => row.dataset.name), ['Anna']);
});

test('search and clearing search work across both lists', () => {
  const view = directory();
  view.filter();
  view.nodes.swimmerSearch.value = 'Anna';
  view.filter();
  assert.equal(view.nodes.assignedSwimmersSection.hidden, true);
  assert.equal(view.nodes.unassignedSwimmersSection.hidden, false);
  assert.equal(view.nodes.noSwimmerSearchResults.hidden, true);
  view.nodes.swimmerSearch.value = 'missing';
  view.filter();
  assert.equal(view.nodes.noSwimmerSearchResults.hidden, false);
  view.nodes.swimmerSearch.value = '';
  view.filter();
  assert.equal(view.nodes.assignedSwimmersSection.hidden, false);
  assert.equal(view.nodes.unassignedSwimmersSection.hidden, false);
});

test('day filters recognise second lessons and swimmers move after being assigned', () => {
  const view = directory();
  view.nodes.swimmerDayFilter.value = 'Thursday';
  view.filter();
  assert.deepEqual(view.nodes.adminSwimmerList.children.filter(row => !row.hidden).map(row => row.dataset.name), ['Ben']);
  view.nodes.swimmerDayFilter.value = '';
  view.swimmers[1].lessonTime = '15:45';
  view.filter();
  assert.equal(view.nodes.unassignedSwimmerList.children.length, 0);
  assert.equal(view.nodes.unassignedSwimmersSection.hidden, true);
  assert.equal(view.nodes.adminSwimmerList.children.length, 4);
});

test('both lists retain all swimmer management actions', () => {
  for (const action of ['data-attendance-history', 'data-preview-parent', 'data-edit-swimmer', 'data-update-swimmer', 'data-remove-swimmer']) {
    assert.ok(source.includes(`directory.querySelectorAll('[${action}]')`));
  }
});
