import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import * as stages from './swim-england-stages.js';
import { swimmerLessons } from './class-schedule.js';

const source = fs.readFileSync(new URL('./portal.js', import.meta.url), 'utf8');
const context = vm.createContext({
  ...stages, Date, swimmerLessons,
  escapeHtml: value => String(value ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')
});
vm.runInContext(source.slice(source.indexOf('const getStageOutcomes ='), source.indexOf('const wireSwimmerCardViews ='))
  + '\nglobalThis.assessments = getPassedAssessments; globalThis.markup = swimmerCardMarkup;', context);

const swimmer = {
  name: 'Amelia', stage: 'Stage 4', instructor: 'Adam', stageProgress: {},
  stageCompletions: {
    'Stage 3': { passedAt: new Date('2026-12-07T12:00:00Z') },
    'Stage 2': { passedAt: new Date('2026-10-19T12:00:00Z') }
  }
};

test('history starts with recorded stages, without assuming earlier awards', () => {
  const assessments = context.assessments(swimmer);
  assert.equal(assessments.map(item => item.stage).join(','), 'Stage 3,Stage 2');
  const html = context.markup(swimmer);
  assert.ok(!html.includes('<strong>Duckling') && !html.includes('<strong>Stage 1</strong>'));
  assert.ok(html.includes('Assessment History'));
  assert.equal((html.match(/data-swimmer-view=/g) || []).length, 2);
  assert.ok(!html.includes('data-swimmer-view="assessments"'));
  assert.ok(html.includes('Stage 4 Progress'));
  assert.ok(!html.includes('First Half-Term') && !html.includes('Progress Towards the Next Stage'));
});

test('history shows chronological dates with expandable full requirement lists', () => {
  const html = context.markup(swimmer);
  const history = html.slice(html.indexOf('data-swimmer-panel="history"'), html.indexOf('data-swimmer-view="progress"'));
  assert.ok(history.indexOf('Stage 2') < history.indexOf('Stage 3'));
  assert.ok(history.includes('19 October 2026'));
  assert.ok(history.includes('7 December 2026'));
  assert.equal((history.match(/<details /g) || []).length, 2);
  assert.ok(history.includes(stages.swimEnglandStages['Stage 2'][0]));
  assert.ok(history.includes(stages.swimEnglandStages['Stage 3'][0]));
});

test('no pass history is invented for a child starting on Stage 3', () => {
  const html = context.markup({ name: 'Ben', stage: 'Stage 3', stageProgress: {} });
  assert.ok(html.includes('Stage 3 Progress'));
  assert.ok(!html.includes('data-swimmer-view="assessments"'));
  assert.ok(!html.includes('data-swimmer-view="history"'));
});

test('history is available from the first recorded pass', () => {
  const html = context.markup({ ...swimmer, stageCompletions: { 'Stage 3': swimmer.stageCompletions['Stage 3'] } });
  assert.ok(html.includes('data-swimmer-view="history"'));
  assert.ok(html.includes('<strong>Stage 3</strong>'));
  assert.ok(html.includes('1 passed assessment</small>'));
  assert.ok(!html.includes('data-swimmer-view="assessments"'));
  assert.ok(html.indexOf('data-swimmer-view="history"') < html.indexOf('data-swimmer-view="progress"'));
});

test('a just-passed current stage preserves older results without duplication', () => {
  const progress = Object.fromEntries(stages.swimEnglandStages['Stage 4'].map((outcome, i) => [stages.stageOutcomeId('Stage 4', i), 'pass']));
  const data = { ...swimmer, stageProgress: { 'Stage 4': progress }, updatedAt: new Date('2026-12-09T12:00:00Z') };
  assert.equal(context.assessments(data).map(item => item.stage).join(','), 'Stage 4,Stage 3,Stage 2');
  data.stageCompletions = { ...data.stageCompletions, 'Stage 4': { passedAt: data.updatedAt } };
  assert.equal(context.assessments(data).length, 3);
});

test('Duckling labels and escaped child names also update automatically', () => {
  const html = context.markup({ name: 'A & B <test>', stage: 'Duckling 3', stageCompletions: { 'Duckling 2': { passedAt: new Date('2026-12-07') } } });
  assert.ok(html.includes('A &amp; B &lt;test&gt;'));
  assert.ok(html.includes('<strong>Duckling 2</strong>'));
  assert.ok(html.includes('Duckling 3 Progress'));
});
