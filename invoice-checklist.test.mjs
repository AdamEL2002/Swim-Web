import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import vm from 'node:vm';
import { buildInvoiceChecklist } from './invoice-checklist.js';

const swimmers = [
  { id: 'zoe', name: 'Zoe', lessonDay: 'Monday', lessonTime: '15:45', instructor: 'Adam' },
  { id: 'amy', name: 'Amy', lessonDay: 'Monday', lessonTime: '16:15', instructor: 'Adam', additionalLesson: { lessonDay: 'Thursday', lessonTime: '15:45', instructor: 'Victoria' } },
  { id: 'ben', name: 'Ben' },
  { id: 'ada', name: 'Ada', lessonDay: 'Thursday', instructor: 'Victoria' },
  { id: 'removed', name: 'Removed', archived: true }
];

test('invoice lists sort active and inactive swimmers alphabetically and exclude removed records', () => {
  const result = buildInvoiceChecklist(swimmers);
  assert.deepEqual(result.active.map(swimmer => swimmer.name), ['Amy', 'Zoe']);
  assert.deepEqual(result.inactive.map(swimmer => swimmer.name), ['Ada', 'Ben']);
  assert.equal(result.total, 4);
});

test('active and all-swimmer invoice ratios use their own numerators and count each child once', () => {
  const result = buildInvoiceChecklist([...swimmers, swimmers[1]], ['amy', 'ben', 'removed', 'missing']);
  assert.equal(result.activeInvoiced, 1);
  assert.equal(result.totalInvoiced, 2);
  assert.equal(result.active.length, 2);
  assert.equal(result.total, 4);
});

test('saved ticks follow swimmers when assignments change and an empty list resets counts', () => {
  const moved = swimmers.map(swimmer => swimmer.id === 'ben' ? { ...swimmer, lessonDay: 'Monday', lessonTime: '15:45', instructor: 'Adam' } : swimmer);
  assert.equal(buildInvoiceChecklist(moved, ['ben']).activeInvoiced, 1);
  assert.equal(buildInvoiceChecklist(moved, []).totalInvoiced, 0);
  assert.deepEqual(buildInvoiceChecklist([], ['missing']), { active: [], inactive: [], activeInvoiced: 0, totalInvoiced: 0, total: 0 });
});

const source = fs.readFileSync(new URL('./portal.js', import.meta.url), 'utf8');
const checklist = ({ checkedIds = [], fail = false, confirm = true, role = 'admin' } = {}) => {
  const handlers = {};
  const nodes = new Map();
  const writes = [];
  let stored = [...checkedIds];
  let notify;
  const node = id => {
    if (!nodes.has(id)) nodes.set(id, { addEventListener: (type, handler) => { handlers[`${id}:${type}`] = handler; } });
    return nodes.get(id);
  };
  const context = vm.createContext({
    currentRole: role, auth: { currentUser: { uid: 'admin-user' } }, adminSwimmers: swimmers,
    pendingInvoices: new Map(), invoiceCheckedIds: [], invoiceReady: false, resettingInvoices: false,
    stopInvoiceUpdates() {}, buildInvoiceChecklist,
    escapeHtml: value => String(value ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;'),
    document: { getElementById: node }, invoicesAdminView: node('invoicesAdminView'),
    db: {}, doc: (_, ...parts) => parts.join('/'), serverTimestamp: () => 'timestamp',
    arrayUnion: id => ({ union: id }), arrayRemove: id => ({ remove: id }),
    onSnapshot: (_, callback) => { notify = callback; notify({ data: () => ({ checkedIds: stored }) }); return () => {}; },
    setDoc: async (path, data) => {
      if (fail) throw new Error('Offline');
      writes.push({ path, data });
      if (Array.isArray(data.checkedIds)) stored = [...data.checkedIds];
      else if (data.checkedIds.union) stored = [...new Set([...stored, data.checkedIds.union])];
      else stored = stored.filter(id => id !== data.checkedIds.remove);
      notify({ data: () => ({ checkedIds: stored }) });
    },
    showSwimmerSaved() {}, window: { confirm: () => confirm }
  });
  const start = source.indexOf('const renderInvoiceChecklist =');
  vm.runInContext(source.slice(start, source.indexOf('const renderClasses =', start)) + '\nglobalThis.start = watchInvoiceChecklist;', context);
  context.start();
  return {
    context, nodes, writes, stored: () => stored,
    tick: (id, checked) => handlers['invoicesAdminView:change']({ target: { closest: () => ({ dataset: { invoiceSwimmer: id }, checked }) } }),
    reset: () => handlers['resetInvoiceListBtn:click']()
  };
};

test('ticking saves to Firebase and unticking removes only the selected swimmer', async () => {
  const view = checklist({ checkedIds: ['ben'] });
  await view.tick('amy', true);
  assert.deepEqual(view.stored().sort(), ['amy', 'ben']);
  assert.equal(view.writes[0].path, 'invoiceChecklists/current');
  assert.equal(view.writes[0].data.updatedBy, 'admin-user');
  await view.tick('amy', false);
  assert.deepEqual(view.stored(), ['ben']);
});

test('reset clears active and inactive ticks together and updates both totals', async () => {
  const view = checklist({ checkedIds: ['amy', 'ben'] });
  await view.reset();
  assert.deepEqual(view.stored(), []);
  assert.ok(view.nodes.get('invoiceChecklistSummary').innerHTML.includes('0 / 2'));
  assert.ok(view.nodes.get('invoiceChecklistSummary').innerHTML.includes('0 / 4'));
});

test('cancelling reset preserves all ticks', async () => {
  const view = checklist({ checkedIds: ['amy'], confirm: false });
  await view.reset();
  assert.deepEqual(view.stored(), ['amy']);
  assert.equal(view.writes.length, 0);
});

test('failed saves retain saved state and show an error, allowing retry', async () => {
  const view = checklist({ checkedIds: ['ben'], fail: true });
  await view.tick('amy', true);
  assert.deepEqual(view.stored(), ['ben']);
  assert.equal(view.context.pendingInvoices.size, 0);
  assert.ok(view.nodes.get('invoiceChecklistNotice').textContent.startsWith('Not saved.'));
});

test('a fresh page restores saved green ticks and instructors cannot write', async () => {
  const restored = checklist({ checkedIds: ['amy'] });
  assert.ok(restored.nodes.get('invoiceActiveList').innerHTML.includes('checked'));
  const instructor = checklist({ checkedIds: ['amy'], role: 'instructor' });
  await instructor.tick('ben', true);
  await instructor.reset();
  assert.equal(instructor.writes.length, 0);
  const rules = fs.readFileSync(new URL('./firestore.rules', import.meta.url), 'utf8');
  const block = rules.slice(rules.indexOf('match /invoiceChecklists/'), rules.indexOf('match /swimmers/'));
  assert.ok(block.includes('allow read: if isAdmin();'));
  assert.ok(block.includes('allow create, update: if isAdmin()'));
});
