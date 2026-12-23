import { initializeApp } from 'https://www.gstatic.com/firebasejs/13.0.0/firebase-app.js';
import {
  createUserWithEmailAndPassword,
  deleteUser,
  getAuth,
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut,
  updateProfile
} from 'https://www.gstatic.com/firebasejs/13.0.0/firebase-auth.js';
import {
  arrayUnion,
  arrayRemove,
  collection,
  doc,
  getDoc,
  getDocs,
  getFirestore,
  onSnapshot,
  orderBy,
  limit,
  deleteDoc,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch
} from 'https://www.gstatic.com/firebasejs/13.0.0/firebase-firestore.js';
import { firebaseConfig } from './firebase-config.js';
import { buildLessonClasses, countLessonSwimmers, formatLessonTime, lessonTimesForDay, normalizeLessonTime, swimmerLessons, validateAdditionalLesson } from './class-schedule.js?v=20261223-1';
import { calculateLessonFinancials, lessonTypes } from './lesson-financials.js?v=20261222-1';
import { getParentEmailRecipients } from './parent-email-recipients.js?v=20261222-1';
import { parentIdsForLessons } from './parent-directory.js?v=20261222-1';
import { buildInvoiceChecklist } from './invoice-checklist.js?v=20261223-1';
import { londonDate, attendanceDay, canMarkAttendance, latestLessonDate, formatAttendanceDate, ageInMonths, formatAge } from './attendance.js?v=20261219-1';
import {
  stageOutcomeId,
  swimEnglandDucklingSource,
  swimEnglandSource,
  swimEnglandStageGuidance,
  swimEnglandStages
} from './swim-england-stages.js?v=20261018-2';

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);
const parentCreatorApp = initializeApp(firebaseConfig, 'parent-account-creator');
const parentCreatorAuth = getAuth(parentCreatorApp);

const authView = document.getElementById('authView');
const dashboardView = document.getElementById('dashboardView');
const loginForm = document.getElementById('loginForm');
const portalNotice = document.getElementById('portalNotice');
const parentPanel = document.getElementById('parentPanel');
const adminPanel = document.getElementById('adminPanel');
const adminHome = document.getElementById('adminHome');
const parentsAdminView = document.getElementById('parentsAdminView');
const swimmersAdminView = document.getElementById('swimmersAdminView');
const classesAdminView = document.getElementById('classesAdminView');
const financialsAdminView = document.getElementById('financialsAdminView');
const instructorsAdminView = document.getElementById('instructorsAdminView');
const invoicesAdminView = document.getElementById('invoicesAdminView');
let currentRole = '';
let currentInstructor = '';
let attendanceRenderVersion = 0;
const attendanceWrites = new Set();
const attendanceDateInput = document.getElementById('attendanceDate');
attendanceDateInput.max = londonDate();
attendanceDateInput.value = latestLessonDate();
const swimmerForm = document.getElementById('swimmerForm');
const swimmerFormHome = swimmerForm.parentElement;
const swimmerEditorDialog = document.getElementById('swimmerEditorDialog');
const swimmerEditorNotice = document.getElementById('swimmerEditorNotice');
const swimmerSaveStatus = document.getElementById('swimmerSaveStatus');
let editorMode = 'new';
let hasAdditionalLesson = false;
let editorReturnView = 'swimmers';
let editorReturnScroll = 0;
let editingSwimmerData = null;
let savingSwimmer = false;
let openingSwimmer = false;
let saveStatusTimer;
const stageChecklistEditor = document.getElementById('stageChecklistEditor');
const stageChecklistItems = document.getElementById('stageChecklistItems');
const stageChecklistCount = document.getElementById('stageChecklistCount');
const stageChecklistGuidance = document.getElementById('stageChecklistGuidance');
const temporaryPassword = document.getElementById('temporaryPassword');
const temporaryPasswordToggle = document.getElementById('temporaryPasswordToggle');
const swimmerPreviewDialog = document.getElementById('swimmerPreviewDialog');
const swimmerPreviewContent = document.getElementById('swimmerPreviewContent');
let loginInProgress = false;
let activeStageProgress = {};
let activeStageCompletions = {};
let pendingSignOutNotice = '';
let activeParentEmails = [];
let emailParents = [];
let adminSwimmers = [];
let swimmerFinance = {};
let swimmerPrivate = {};
let privateReady = false;
let financeReady = false;
let scheduleReady = false;
let stopFinancialUpdates = () => {};
let stopInvoiceUpdates = () => {};
let invoiceCheckedIds = [];
let invoiceReady = false;
let resettingInvoices = false;
const pendingInvoices = new Map();
const copyParentEmailsBtn = document.getElementById('copyParentEmailsBtn');
const copyParentEmailsStatus = document.getElementById('copyParentEmailsStatus');
const parentEmailsFallback = document.getElementById('parentEmailsFallback');
const parentEmailsText = document.getElementById('parentEmailsText');
const emailDayFilter = document.getElementById('emailDayFilter');
const emailClassFilter = document.getElementById('emailClassFilter');

const updateEmailRecipients = () => {
  const selectedClass = emailClassFilter.value;
  const { classes } = buildLessonClasses(adminSwimmers);
  emailClassFilter.replaceChildren(new Option('All classes', ''));
  classes.filter(group => !emailDayFilter.value || group.day === emailDayFilter.value).forEach(group => {
    emailClassFilter.add(new Option(
      `${group.day} ${formatLessonTime(group.time)} - ${group.instructor}`,
      JSON.stringify([group.day, group.time, group.instructor])
    ));
  });
  if (Array.from(emailClassFilter.options).some(option => option.value === selectedClass)) {
    emailClassFilter.value = selectedClass;
  } else if (selectedClass) {
    const unavailable = new Option('Selected class is no longer available', selectedClass);
    unavailable.disabled = true;
    emailClassFilter.add(unavailable);
    emailClassFilter.value = selectedClass;
  }
  activeParentEmails = getParentEmailRecipients(emailParents, adminSwimmers, {
    day: emailDayFilter.value, classKey: emailClassFilter.value
  });
  copyParentEmailsBtn.disabled = !activeParentEmails.length;
  copyParentEmailsBtn.textContent = emailDayFilter.value || emailClassFilter.value
    ? 'Copy Filtered Parent Emails' : 'Copy All Parent Emails';
  document.getElementById('emailRecipientCount').textContent = activeParentEmails.length
    ? `${activeParentEmails.length} parent email address${activeParentEmails.length === 1 ? '' : 'es'}`
    : 'No parent emails match this selection.';
  copyParentEmailsStatus.textContent = '';
  parentEmailsFallback.hidden = true;
  parentEmailsText.value = '';
};

emailDayFilter.addEventListener('change', () => {
  emailClassFilter.value = '';
  updateEmailRecipients();
});
emailClassFilter.addEventListener('change', updateEmailRecipients);

copyParentEmailsBtn.addEventListener('click', async () => {
  if (!activeParentEmails.length) return;
  const copiedEmails = [...activeParentEmails];
  const emails = copiedEmails.join(', ');
  copyParentEmailsBtn.disabled = true;
  try {
    await navigator.clipboard.writeText(emails);
    parentEmailsFallback.hidden = true;
    parentEmailsText.value = '';
    copyParentEmailsStatus.textContent = `${copiedEmails.length} parent email address${copiedEmails.length === 1 ? '' : 'es'} copied. Paste into Gmail's BCC field.`;
  } catch (error) {
    parentEmailsText.value = emails;
    parentEmailsFallback.hidden = false;
    parentEmailsText.focus();
    parentEmailsText.select();
    copyParentEmailsStatus.textContent = "Automatic copying is unavailable. Copy the selected addresses below and paste into Gmail's BCC field.";
  } finally {
    copyParentEmailsBtn.disabled = !activeParentEmails.length;
  }
});

const showNotice = (message, type = 'info') => {
  portalNotice.textContent = message;
  portalNotice.className = `portal-notice portal-notice--${type}`;
  portalNotice.hidden = false;
  window.scrollTo({ top: 0, behavior: 'smooth' });
};

const clearNotice = () => {
  portalNotice.hidden = true;
};

const filterDirectory = (inputId, listId, emptyId) => {
  const term = document.getElementById(inputId).value.trim().toLocaleLowerCase('en-GB');
  const rows = Array.from(document.getElementById(listId).children);
  rows.forEach(row => {
    row.hidden = !row.dataset.search.toLocaleLowerCase('en-GB').includes(term);
  });
  document.getElementById(emptyId).hidden = !rows.length || rows.some(row => !row.hidden);
};

const parentLessonFilters = () => ({
  day: document.getElementById('parentDayFilter').value,
  instructor: document.getElementById('parentInstructorFilter').value,
  time: document.getElementById('parentTimeFilter').value,
  classKey: document.getElementById('parentClassFilter').value
});
const filterParents = () => {
  filterDirectory('parentSearch', 'parentAccountList', 'noParentSearchResults');
  const matchingParents = parentIdsForLessons(adminSwimmers, parentLessonFilters());
  const rows = Array.from(document.getElementById('parentAccountList').children);
  rows.forEach(row => { row.hidden = row.hidden || (matchingParents !== null && !matchingParents.has(row.dataset.parentId)); });
  document.getElementById('noParentSearchResults').hidden = !rows.length || rows.some(row => !row.hidden);
};
const updateParentClassOptions = () => {
  const { classes } = buildLessonClasses(adminSwimmers);
  const timeSelect = document.getElementById('parentTimeFilter');
  const previousTime = timeSelect.value;
  timeSelect.replaceChildren(new Option('All times', ''));
  [...new Set(classes.map(group => group.time))].sort().forEach(time => timeSelect.add(new Option(formatLessonTime(time), time)));
  if (previousTime) {
    if (!Array.from(timeSelect.options).some(option => option.value === previousTime)) timeSelect.add(new Option(`${formatLessonTime(previousTime)} (unavailable)`, previousTime));
    timeSelect.value = previousTime;
  }
  const filters = parentLessonFilters();
  const select = document.getElementById('parentClassFilter');
  select.replaceChildren(new Option('All classes', ''));
  classes.filter(group => (!filters.day || group.day === filters.day)
    && (!filters.instructor || group.instructor === filters.instructor)
    && (!filters.time || group.time === filters.time)).forEach(group => select.add(new Option(
    `${group.day} ${formatLessonTime(group.time)} - ${group.instructor}`,
    JSON.stringify([group.day, group.time, group.instructor])
  )));
  if (filters.classKey) {
    if (!Array.from(select.options).some(option => option.value === filters.classKey)) select.add(new Option('Selected class unavailable', filters.classKey));
    select.value = filters.classKey;
  }
  filterParents();
};
const lessonDays = ['Monday', 'Thursday'];
const instructors = ['Vahid', 'Adam', 'Victoria', 'Ikram'];
const matchingChoices = (value, choices) => choices.filter(choice =>
  new RegExp(`\\b${choice}s?\\b`, 'i').test(String(value || ''))
);
const normalizedChoice = (value, choices) => {
  const matches = matchingChoices(value, choices);
  return matches.length === 1 ? matches[0] : String(value || '').trim();
};
const setExistingChoice = (select, value, choices) => {
  select.querySelectorAll('[data-existing-choice]').forEach(option => option.remove());
  const normalized = normalizedChoice(value, choices);
  if (normalized && !choices.includes(normalized)) {
    const option = new Option(normalized, normalized);
    option.dataset.existingChoice = 'true';
    select.add(option);
  }
  select.value = normalized;
};

const populateLessonTimes = (value = '', preserveExisting = false) => {
  const select = swimmerForm.elements.lessonTime;
  const day = normalizedChoice(swimmerForm.elements.lessonDay.value, lessonDays);
  const times = lessonTimesForDay(day);
  select.replaceChildren(new Option('Not assigned', ''));
  times.forEach(time => select.add(new Option(formatLessonTime(time), time)));
  const normalized = normalizeLessonTime(value);
  if (times.includes(normalized)) {
    select.value = normalized;
  } else if (preserveExisting && value) {
    const option = new Option(`${value} (current)`, value);
    select.add(option);
    select.value = value;
  }
};

const populateAdditionalLessonTimes = (value = '', preserveExisting = false) => {
  const select = swimmerForm.elements.additionalLessonTime;
  const times = lessonTimesForDay(swimmerForm.elements.additionalLessonDay.value);
  select.replaceChildren(new Option('Select a time', ''));
  times.forEach(time => select.add(new Option(formatLessonTime(time), time)));
  const normalized = normalizeLessonTime(value);
  if (times.includes(normalized)) select.value = normalized;
  else if (preserveExisting && value) { select.add(new Option(`${value} (current)`, value)); select.value = value; }
};

const updateAdditionalLessonControls = () => {
  const visible = hasAdditionalLesson && editorMode !== 'progress';
  const fields = document.getElementById('additionalLessonFields');
  fields.hidden = !visible;
  fields.querySelectorAll('input, select, button').forEach(control => {
    control.disabled = !visible || (control.name === 'additionalLessonType' && !financeReady);
  });
  document.getElementById('addLessonBtn').hidden = hasAdditionalLesson || editorMode === 'progress';
};

document.getElementById('addLessonBtn').addEventListener('click', () => {
  hasAdditionalLesson = true;
  updateAdditionalLessonControls();
  swimmerForm.elements.additionalInstructor.focus();
});
document.getElementById('removeLessonBtn').addEventListener('click', () => {
  hasAdditionalLesson = false;
  updateAdditionalLessonControls();
  document.getElementById('addLessonBtn').focus();
});
swimmerForm.elements.additionalLessonDay.addEventListener('change', () => {
  populateAdditionalLessonTimes(swimmerForm.elements.additionalLessonTime.value);
});

swimmerForm.elements.lessonDay.addEventListener('change', () => {
  populateLessonTimes(swimmerForm.elements.lessonTime.value);
});
const filterSwimmers = () => {
  const list = document.getElementById('adminSwimmerList');
  const unassignedList = document.getElementById('unassignedSwimmerList');
  const rows = [...list.children, ...unassignedList.children];
  const term = document.getElementById('swimmerSearch').value.trim().toLocaleLowerCase('en-GB');
  const { classes } = buildLessonClasses(adminSwimmers);
  const assignedIds = new Set(classes.flatMap(group => group.swimmers.map(swimmer => swimmer.id)));
  const day = document.getElementById('swimmerDayFilter').value;
  const instructor = document.getElementById('swimmerInstructorFilter').value;
  const sort = document.getElementById('swimmerSort').value;
  rows.forEach(row => {
    const swimmer = adminSwimmers.find(item => item.id === row.dataset.swimmerId);
    row.hidden = !row.dataset.search.toLocaleLowerCase('en-GB').includes(term)
      || Boolean((day || instructor) && !swimmerLessons(swimmer || {}).some(lesson =>
        (!day || matchingChoices(lesson.lessonDay, lessonDays).includes(day))
        && (!instructor || matchingChoices(lesson.instructor, instructors).includes(instructor))));
  });
  const compareNames = (a, b) => a.dataset.name.localeCompare(b.dataset.name, 'en-GB', { sensitivity: 'base' });
  rows.sort((a, b) => {
    if (sort === 'day') {
      const dayOrder = value => {
        const matches = matchingChoices(value, lessonDays);
        return matches.length ? lessonDays.indexOf(matches[0]) : lessonDays.length;
      };
      return dayOrder(a.dataset.day) - dayOrder(b.dataset.day) || compareNames(a, b);
    }
    if (sort === 'instructor') {
      return a.dataset.instructor.localeCompare(b.dataset.instructor, 'en-GB', { sensitivity: 'base' }) || compareNames(a, b);
    }
    return compareNames(a, b);
  });
  rows.forEach(row => (assignedIds.has(row.dataset.swimmerId) ? list : unassignedList).append(row));
  document.getElementById('assignedSwimmersSection').hidden = !Array.from(list.children).some(row => !row.hidden);
  document.getElementById('unassignedSwimmersSection').hidden = !Array.from(unassignedList.children).some(row => !row.hidden);
  document.getElementById('noSwimmerSearchResults').hidden = !rows.length || rows.some(row => !row.hidden);
};
document.getElementById('parentSearch').addEventListener('input', filterParents);
['parentDayFilter', 'parentInstructorFilter', 'parentTimeFilter'].forEach(id => {
  document.getElementById(id).addEventListener('change', () => {
    document.getElementById('parentClassFilter').value = '';
    updateParentClassOptions();
  });
});
document.getElementById('parentClassFilter').addEventListener('change', filterParents);
document.getElementById('swimmerSearch').addEventListener('input', filterSwimmers);
['swimmerDayFilter', 'swimmerInstructorFilter', 'swimmerSort'].forEach(id => {
  document.getElementById(id).addEventListener('change', filterSwimmers);
});

const showAdminView = view => {
  if (currentRole === 'instructor') view = 'classes';
  adminHome.hidden = view !== 'home';
  parentsAdminView.hidden = view !== 'parents';
  swimmersAdminView.hidden = view !== 'swimmers';
  classesAdminView.hidden = view !== 'classes';
  financialsAdminView.hidden = view !== 'financials';
  instructorsAdminView.hidden = view !== 'instructors';
  invoicesAdminView.hidden = view !== 'invoices';
  swimmerForm.hidden = true;
  window.scrollTo({ top: 0, behavior: 'smooth' });
};

document.querySelectorAll('[data-admin-view]').forEach(button => {
  button.addEventListener('click', () => showAdminView(button.dataset.adminView));
});

document.querySelectorAll('[data-admin-home]').forEach(button => {
  button.addEventListener('click', () => showAdminView('home'));
});

const friendlyAuthError = error => {
  const messages = {
    'auth/email-already-in-use': 'An account already exists for this email address. Please sign in or reset your password.',
    'auth/invalid-credential': 'The email address or password is incorrect.',
    'auth/invalid-email': 'Please enter a valid email address.',
    'auth/too-many-requests': 'Too many attempts were made. Please wait a little while and try again.',
    'auth/weak-password': 'Please choose a password containing at least 8 characters.'
  };
  return messages[error.code] || 'Something went wrong. Please try again or contact BPSwim for help.';
};

loginForm.addEventListener('submit', async event => {
  event.preventDefault();
  clearNotice();
  const data = new FormData(loginForm);
  try {
    loginInProgress = true;
    await signInWithEmailAndPassword(auth, data.get('email').trim(), data.get('password'));
    loginForm.reset();
  } catch (error) {
    loginInProgress = false;
    showNotice(friendlyAuthError(error), 'error');
  }
});

document.getElementById('resetPasswordBtn').addEventListener('click', async () => {
  const email = loginForm.elements.email.value.trim();
  if (!email) {
    showNotice('Enter your email address first, then press “Forgot your password?” again.', 'error');
    loginForm.elements.email.focus();
    return;
  }
  try {
    await sendPasswordResetEmail(auth, email);
    showNotice('A password reset email has been sent if an account exists for that address.', 'success');
  } catch (error) {
    showNotice(friendlyAuthError(error), 'error');
  }
});

document.getElementById('signOutBtn').addEventListener('click', () => signOut(auth));

document.getElementById('emailPasswordResetBtn').addEventListener('click', async event => {
  const user = auth.currentUser;
  if (!user?.email) return;
  const button = event.currentTarget;
  button.disabled = true;
  button.textContent = 'Sending...';
  try {
    await sendPasswordResetEmail(auth, user.email, {
      url: 'https://www.bpswim.com/portal.html'
    });
    showNotice(`A password reset email has been sent to ${user.email}.`, 'success');
  } catch (error) {
    showNotice(friendlyAuthError(error), 'error');
  } finally {
    button.disabled = false;
    button.textContent = 'Reset password';
  }
});

temporaryPasswordToggle.addEventListener('click', () => {
  const isVisible = temporaryPassword.type === 'text';
  temporaryPassword.type = isVisible ? 'password' : 'text';
  temporaryPasswordToggle.textContent = isVisible ? 'Show' : 'Hide';
  temporaryPasswordToggle.setAttribute('aria-pressed', String(!isVisible));
  temporaryPassword.focus();
});

document.getElementById('parentAccountForm').addEventListener('submit', async event => {
  event.preventDefault();
  clearNotice();
  const form = event.currentTarget;
  const data = new FormData(form);
  const fullName = data.get('fullName').trim();
  const email = data.get('email').trim().toLowerCase();
  const temporaryPassword = data.get('temporaryPassword');

  try {
    const credential = await createUserWithEmailAndPassword(parentCreatorAuth, email, temporaryPassword);
    await updateProfile(credential.user, { displayName: fullName });
    await setDoc(doc(db, 'users', credential.user.uid), {
      displayName: fullName,
      email,
      phone: data.get('phone').trim(),
      role: 'parent',
      accountStatus: 'active',
      createdAt: serverTimestamp(),
      createdBy: auth.currentUser.uid
    });
    await signOut(parentCreatorAuth);
    form.reset();
    temporaryPassword.type = 'password';
    temporaryPasswordToggle.textContent = 'Show';
    temporaryPasswordToggle.setAttribute('aria-pressed', 'false');
    await loadAdminData();
    showNotice(`The account for ${fullName} was created. Send the parent their email address and temporary password privately.`, 'success');
  } catch (error) {
    await signOut(parentCreatorAuth).catch(() => {});
    showNotice(friendlyAuthError(error), 'error');
  }
});

const escapeHtml = value => String(value ?? '')
  .replaceAll('&', '&amp;')
  .replaceAll('<', '&lt;')
  .replaceAll('>', '&gt;')
  .replaceAll('"', '&quot;')
  .replaceAll("'", '&#039;');

const copyNameMarkup = name => `<button class="portal-copy-name" type="button" data-copy-name="${escapeHtml(name || '')}" aria-label="Copy ${escapeHtml(name || 'swimmer')}'s name" title="Copy name" ${name ? '' : 'disabled'}><img src="images/copy.svg" width="13" height="13" alt="" aria-hidden="true" /></button>`;

const linkedSwimmerNamesMarkup = names => names.length
  ? `Swimmers: ${names.map(name => `<span>${escapeHtml(name || 'Unnamed swimmer')}${copyNameMarkup(name)}</span>`).join(', ')}`
  : 'No swimmers linked';

adminPanel.addEventListener('click', async event => {
  const button = event.target.closest('[data-copy-name]');
  if (!button) return;
  button.disabled = true;
  try {
    await navigator.clipboard.writeText(button.dataset.copyName);
    button.dataset.copied = 'true';
    button.setAttribute('aria-label', 'Name copied');
    button.title = 'Copied';
    showSwimmerSaved('Name copied.');
    window.setTimeout(() => {
      delete button.dataset.copied;
      button.setAttribute('aria-label', `Copy ${button.dataset.copyName}'s name`);
      button.title = 'Copy name';
      button.disabled = false;
    }, 1800);
  } catch (error) {
    button.disabled = false;
    showNotice('The name could not be copied automatically. Select the name and copy it manually.', 'error');
  }
});

const parentContactMarkup = (user, parentId) => {
  const phone = String(user.phone || '').trim();
  const dial = phone.replace(/[^+\d]/g, '');
  return `<div class="portal-parent-contacts">
    <a href="mailto:${escapeHtml(user.email || '')}">${escapeHtml(user.email || '')}</a>${phone ? `<span aria-hidden="true">|</span><a href="tel:${escapeHtml(dial)}">${escapeHtml(phone)}</a><button class="portal-phone-edit" type="button" data-edit-phone title="Edit phone number">Edit</button>` : ''}
  </div>
  <form class="portal-parent-phone" data-parent-phone="${escapeHtml(parentId)}" ${phone ? 'hidden' : ''}>
    <label><span class="portal-phone-label">Phone number</span><input type="tel" name="phone" value="${escapeHtml(phone)}" autocomplete="off" placeholder="Phone number" /></label>
    <button class="portal-edit-button" type="submit">Save</button>
    <button class="portal-text-button" type="button" data-cancel-phone ${phone ? '' : 'hidden'}>Cancel</button>
    <span role="status"></span>
  </form>`;
};

document.getElementById('parentAccountList').addEventListener('click', event => {
  const button = event.target.closest('[data-edit-phone], [data-cancel-phone]');
  if (!button) return;
  const row = button.closest('[data-parent-id]');
  const form = row.querySelector('[data-parent-phone]');
  const cancelling = button.hasAttribute('data-cancel-phone');
  form.hidden = cancelling;
  if (cancelling) {
    form.reset();
    row.querySelector('[data-edit-phone]')?.focus();
  } else {
    form.elements.phone.focus();
  }
});

document.getElementById('parentAccountList').addEventListener('submit', async event => {
  const form = event.target.closest('[data-parent-phone]');
  if (!form || currentRole !== 'admin') return;
  event.preventDefault();
  const row = form.closest('[data-parent-id]');
  const button = form.querySelector('[type="submit"]');
  const phone = form.elements.phone.value.trim();
  button.disabled = true;
  form.querySelector('[role="status"]').textContent = 'Saving...';
  try {
    await updateDoc(doc(db, 'users', form.dataset.parentPhone), { phone });
    const user = { email: row.dataset.email, phone };
    row.querySelector('.portal-parent-contact-area').innerHTML = parentContactMarkup(user, form.dataset.parentPhone);
    row.dataset.search = `${row.dataset.baseSearch} ${phone}`;
    filterParents();
    showSwimmerSaved('Phone number saved.');
    row.querySelector('[data-edit-phone], input')?.focus({ preventScroll: true });
  } catch (error) { form.querySelector('[role="status"]').textContent = 'Not saved. Please try again.'; }
  finally { button.disabled = false; }
});

const configureSwimmerEditor = mode => {
  editorMode = mode;
  swimmerForm.querySelectorAll('[data-editor-mode]').forEach(section => {
    const visible = mode === 'new' || section.dataset.editorMode === mode;
    section.hidden = !visible || (section === stageChecklistEditor && !stageChecklistEditor.dataset.stage);
    section.querySelectorAll('input, select, textarea').forEach(control => {
      control.disabled = !visible || (control.name === 'lessonType' && !financeReady)
        || (control.name === 'dateOfBirth' && !privateReady);
    });
  });
  document.getElementById('lessonFinanceNotice').hidden = mode === 'progress' || financeReady;
  document.getElementById('backToSwimmersBtn').textContent = mode === 'progress' ? 'Close'
    : editorReturnView === 'classes' ? 'Back to lessons' : 'Back to swimmers';
  swimmerForm.querySelector('[type="submit"]').textContent = mode === 'details' ? 'Save details' : mode === 'new' ? 'Add swimmer' : 'Save progress';
  swimmerEditorNotice.hidden = true;
  updateAdditionalLessonControls();
};

const resetSwimmerEditor = () => {
  swimmerForm.hidden = true;
  swimmerFormHome.prepend(swimmerForm);
  swimmerForm.reset();
  hasAdditionalLesson = false;
  activeStageProgress = {};
  activeStageCompletions = {};
  editingSwimmerData = null;
  renderStageEditor('');
  swimmerEditorNotice.hidden = true;
};

const showSwimmerSaved = message => {
  window.clearTimeout(saveStatusTimer);
  swimmerSaveStatus.textContent = message;
  swimmerSaveStatus.hidden = false;
  saveStatusTimer = window.setTimeout(() => { swimmerSaveStatus.hidden = true; }, 4500);
};

const openSwimmerEditor = async (id, mode = 'progress') => {
  if (currentRole === 'instructor' && mode !== 'progress') return;
  if (openingSwimmer || savingSwimmer || swimmerEditorDialog.open) return;
  openingSwimmer = true;
  editorReturnView = classesAdminView.hidden ? 'swimmers' : 'classes';
  editorReturnScroll = window.scrollY;
  const editorUserId = auth.currentUser?.uid;
  try {
    const swimmerDoc = await getDoc(doc(db, 'swimmers', id));
    if (!editorUserId || auth.currentUser?.uid !== editorUserId) return;
    if (!swimmerDoc.exists()) throw new Error('Swimmer not found');
    const swimmer = swimmerDoc.data();
    if (mode === 'details') showAdminView('swimmers');
    swimmerForm.reset();
    editingSwimmerData = swimmer;
    swimmerForm.elements.swimmerId.value = swimmerDoc.id;
    swimmerForm.elements.name.value = swimmer.name || '';
    swimmerForm.elements.dateOfBirth.max = londonDate();
    swimmerForm.elements.dateOfBirth.value = mode === 'details' ? swimmerPrivate[id]?.dateOfBirth || '' : '';
    swimmerForm.elements.parentUid.value = swimmer.parentIds?.[0] || '';
    swimmerForm.elements.stage.value = swimmer.stage || '';
    activeStageProgress = structuredClone(swimmer.stageProgress || {});
    activeStageCompletions = { ...(swimmer.stageCompletions || {}) };
    setExistingChoice(swimmerForm.elements.instructor, swimmer.instructor, instructors);
    setExistingChoice(swimmerForm.elements.lessonDay, swimmer.lessonDay, lessonDays);
    populateLessonTimes(swimmer.lessonTime || '', true);
    const savedType = swimmerFinance[swimmerDoc.id]?.lessonType;
    swimmerForm.elements.lessonType.value = financeReady ? (Object.hasOwn(lessonTypes, savedType) ? savedType : 'group') : '';
    hasAdditionalLesson = Boolean(swimmer.additionalLesson);
    setExistingChoice(swimmerForm.elements.additionalInstructor, swimmer.additionalLesson?.instructor, instructors);
    setExistingChoice(swimmerForm.elements.additionalLessonDay, swimmer.additionalLesson?.lessonDay, lessonDays);
    populateAdditionalLessonTimes(swimmer.additionalLesson?.lessonTime || '', true);
    const additionalType = swimmer.additionalLesson ? swimmerFinance[id]?.additionalLessonType : 'group';
    swimmerForm.elements.additionalLessonType.value = Object.hasOwn(lessonTypes, additionalType) ? additionalType : 'group';
    renderStageEditor(swimmer.stage || '');
    swimmerForm.elements.latestNote.value = swimmer.latestNote || '';
    document.getElementById('swimmerFormTitle').textContent = mode === 'progress' ? `Progress: ${swimmer.name}` : `Update details: ${swimmer.name}`;
    configureSwimmerEditor(mode);
    swimmerForm.hidden = false;
    if (mode === 'progress') {
      swimmerEditorDialog.append(swimmerForm);
      swimmerEditorDialog.showModal();
    } else {
      swimmerForm.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  } catch (error) {
    showNotice('The swimmer could not be opened. Please refresh and try again.', 'error');
  } finally {
    openingSwimmer = false;
  }
};

const renderInvoiceChecklist = () => {
  if (currentRole !== 'admin') return;
  const checked = new Set(invoiceCheckedIds);
  pendingInvoices.forEach((value, id) => { if (value) checked.add(id); else checked.delete(id); });
  const data = buildInvoiceChecklist(adminSwimmers, [...checked]);
  const busy = resettingInvoices || !invoiceReady;
  document.getElementById('invoiceChecklistSummary').innerHTML = invoiceReady
    ? `<p>Active swimmers: <strong>${data.activeInvoiced} / ${data.active.length}</strong> invoiced</p><p>All swimmers: <strong>${data.totalInvoiced} / ${data.total}</strong> invoiced</p>`
    : '<p>Checklist not loaded yet.</p>';
  const markup = swimmers => swimmers.length ? swimmers.map(swimmer => `<li><label>
    <span>${escapeHtml(swimmer.name || 'Unnamed swimmer')}</span>
    <input type="checkbox" data-invoice-swimmer="${escapeHtml(swimmer.id)}" aria-label="Invoiced: ${escapeHtml(swimmer.name || 'Unnamed swimmer')}" ${checked.has(swimmer.id) ? 'checked' : ''} ${busy || pendingInvoices.has(swimmer.id) ? 'disabled' : ''} />
  </label></li>`).join('') : '<li class="portal-invoice-empty">No swimmers in this list.</li>';
  document.getElementById('invoiceActiveList').innerHTML = markup(data.active);
  document.getElementById('invoiceInactiveList').innerHTML = markup(data.inactive);
  document.getElementById('resetInvoiceListBtn').disabled = busy || pendingInvoices.size > 0 || !invoiceCheckedIds.length;
};

const invoiceNotice = message => {
  const notice = document.getElementById('invoiceChecklistNotice');
  notice.textContent = message;
  notice.hidden = !message;
};

const watchInvoiceChecklist = () => {
  const uid = auth.currentUser?.uid;
  stopInvoiceUpdates();
  invoiceReady = false;
  invoiceNotice('Loading checklist...');
  renderInvoiceChecklist();
  stopInvoiceUpdates = onSnapshot(doc(db, 'invoiceChecklists', 'current'), snapshot => {
    if (uid !== auth.currentUser?.uid || currentRole !== 'admin') return;
    invoiceCheckedIds = Array.isArray(snapshot.data()?.checkedIds) ? snapshot.data().checkedIds : [];
    invoiceReady = true;
    invoiceNotice('');
    renderInvoiceChecklist();
  }, () => {
    if (uid !== auth.currentUser?.uid || currentRole !== 'admin') return;
    invoiceReady = false;
    invoiceNotice('The checklist could not be loaded. Publish the latest Firebase rules, then refresh the portal.');
    renderInvoiceChecklist();
  });
};

invoicesAdminView.addEventListener('change', async event => {
  const checkbox = event.target.closest('[data-invoice-swimmer]');
  if (!checkbox || currentRole !== 'admin' || !invoiceReady || resettingInvoices) return;
  const id = checkbox.dataset.invoiceSwimmer;
  if (pendingInvoices.has(id)) return;
  const uid = auth.currentUser.uid;
  const checked = checkbox.checked;
  pendingInvoices.set(id, checked);
  invoiceNotice('');
  renderInvoiceChecklist();
  try {
    await setDoc(doc(db, 'invoiceChecklists', 'current'), {
      checkedIds: checked ? arrayUnion(id) : arrayRemove(id),
      updatedAt: serverTimestamp(), updatedBy: uid
    }, { merge: true });
    if (uid !== auth.currentUser?.uid || currentRole !== 'admin') return;
    showSwimmerSaved('Invoice checklist saved.');
  } catch (error) {
    if (uid === auth.currentUser?.uid && currentRole === 'admin') invoiceNotice('Not saved. Check your connection and try again.');
  } finally {
    if (uid === auth.currentUser?.uid && currentRole === 'admin') {
      pendingInvoices.delete(id);
      renderInvoiceChecklist();
    }
  }
});

document.getElementById('resetInvoiceListBtn').addEventListener('click', async () => {
  if (currentRole !== 'admin' || !invoiceReady || resettingInvoices || pendingInvoices.size || !invoiceCheckedIds.length) return;
  if (!window.confirm('Reset the invoice checklist? This clears all ticks in both lists for the next half term.')) return;
  const uid = auth.currentUser.uid;
  resettingInvoices = true;
  invoiceNotice('');
  renderInvoiceChecklist();
  try {
    await setDoc(doc(db, 'invoiceChecklists', 'current'), {
      checkedIds: [], updatedAt: serverTimestamp(), updatedBy: uid
    }, { merge: true });
    if (uid === auth.currentUser?.uid && currentRole === 'admin') showSwimmerSaved('Invoice list reset.');
  } catch (error) {
    if (uid === auth.currentUser?.uid && currentRole === 'admin') invoiceNotice('The list could not be reset. Please try again.');
  } finally {
    if (uid === auth.currentUser?.uid && currentRole === 'admin') {
      resettingInvoices = false;
      renderInvoiceChecklist();
    }
  }
});

const renderClasses = () => {
  const built = buildLessonClasses(adminSwimmers);
  if (currentRole === 'admin') {
    const counts = countLessonSwimmers(adminSwimmers);
    const label = `Active swimmers (${counts.active}) | Total swimmers (${counts.total})`;
    document.getElementById('adminSwimmerCount').textContent = label;
    document.getElementById('swimmerDirectoryCount').textContent = label;
    renderInvoiceChecklist();
  }
  const classes = currentRole === 'instructor' ? built.classes.filter(group => group.instructor === currentInstructor) : built.classes;
  const unassigned = currentRole === 'instructor' ? [] : built.unassigned;
  const day = document.getElementById('classDayFilter').value;
  const instructor = document.getElementById('classInstructorFilter').value;
  const filtered = classes.filter(group => (!day || group.day === day) && (!instructor || group.instructor === instructor));
  const swimmerRow = (swimmer, unassigned = false) => `<li class="portal-class-swimmer">
    <div><strong>${escapeHtml(swimmer.name)}</strong><span>${escapeHtml(swimmer.stage || '')}${unassigned ? ` &middot; ${escapeHtml(swimmer.lessonDay || 'Day not assigned')} &middot; ${escapeHtml(swimmer.instructor || 'Instructor not assigned')} &middot; ${escapeHtml(formatLessonTime(swimmer.lessonTime))}` : ''}</span></div>
    <span class="portal-class-actions">
      ${!unassigned ? `<button class="portal-edit-button" type="button" data-class-edit="${escapeHtml(swimmer.id)}" data-class-action="progress">Edit progress</button>` : ''}
      ${currentRole === 'admin' ? `<button class="portal-preview-button" type="button" data-class-edit="${escapeHtml(swimmer.id)}" data-class-action="details">${unassigned ? 'Set lesson details' : 'Update details'}</button>` : ''}
    </span>
    ${formatAge(swimmer.ageMonths) ? `<small class="portal-class-age" title="Age calculated ${escapeHtml(swimmer.ageCalculatedOn || '')}">${escapeHtml(formatAge(swimmer.ageMonths))} old${swimmer.ageCalculatedOn && swimmer.ageCalculatedOn !== londonDate() ? ` (as of ${escapeHtml(formatAttendanceDate(swimmer.ageCalculatedOn))})` : ''}</small>` : ''}
    ${!unassigned ? `<div class="portal-attendance-row" data-attendance-swimmer="${escapeHtml(swimmer.id)}" data-lesson-id="${swimmer.lessonId}"><span role="status">Loading attendance...</span></div>` : ''}
  </li>`;
  document.getElementById('classList').innerHTML = lessonDays
    .filter(lessonDay => !day || lessonDay === day)
    .map(lessonDay => {
      const groups = filtered.filter(group => group.day === lessonDay);
      const total = new Set(classes.filter(group => group.day === lessonDay).flatMap(group => group.swimmers.map(swimmer => swimmer.id))).size;
      const shown = groups.reduce((count, group) => count + group.swimmers.length, 0);
      const times = [...new Set(groups.map(group => group.time))];
      return `<section class="portal-class-day">
        <header class="portal-class-day-heading">
          <h3>${escapeHtml(lessonDay)}</h3>
          <p>${total} ${total === 1 ? 'child' : 'children'} assigned${instructor ? ` &middot; ${shown} shown` : ''}</p>
        </header>
        ${times.map(time => `<section class="portal-class-time">
          <h4>${formatLessonTime(time)}</h4>
          <div class="portal-class-instructors">
            ${groups.filter(group => group.time === time).map(group => `<article class="portal-class-card">
              <header><h5>${escapeHtml(group.instructor)}</h5><p>${group.swimmers.length} ${group.swimmers.length === 1 ? 'child' : 'children'}</p></header>
              <ul>${group.swimmers.map(swimmer => swimmerRow(swimmer)).join('')}</ul>
            </article>`).join('')}
          </div>
        </section>`).join('')}
      </section>`;
    }).join('');
  document.getElementById('noClasses').hidden = filtered.length > 0;
  const filteredUnassigned = unassigned.filter(swimmer =>
    (!day || !swimmer.lessonDay || matchingChoices(swimmer.lessonDay, lessonDays).includes(day))
    && (!instructor || !swimmer.instructor || matchingChoices(swimmer.instructor, instructors).includes(instructor))
  );
  document.getElementById('unassignedSwimmers').innerHTML = `<ul>${filteredUnassigned.map(swimmer => swimmerRow(swimmer, true)).join('')}</ul>`;
  document.getElementById('unassignedClasses').hidden = !filteredUnassigned.length;
  document.getElementById('adminClassCount').textContent = `${classes.length} class${classes.length === 1 ? '' : 'es'} \u00b7 ${unassigned.length} unassigned swimmer${unassigned.length === 1 ? '' : 's'}`;
  refreshAttendanceRows();
};

const attendanceDots = records => records.length ? records.slice().reverse().map(record => {
  const label = `${formatAttendanceDate(record.date)}: ${record.status === 'present' ? 'Present' : 'Absent'}`;
  return `<span class="attendance-dot is-${record.status === 'present' ? 'present' : 'absent'}" title="${escapeHtml(label)}" aria-label="${escapeHtml(label)}">${record.status === 'present' ? '&#10003;' : '&#10005;'}</span>`;
}).join('') : '<small>No attendance recorded</small>';

const attendanceLesson = row => {
  const swimmer = adminSwimmers.find(item => item.id === row.dataset.attendanceSwimmer);
  const lessonId = row.dataset.lessonId || 'primary';
  const lesson = swimmer && swimmerLessons(swimmer).find(item => item.lessonId === lessonId);
  return { swimmer, lesson, register: lessonId === 'additional' ? 'additionalAttendance' : 'attendance', key: `${row.dataset.attendanceSwimmer}:${lessonId}` };
};

const refreshAttendanceRows = async () => {
  const version = ++attendanceRenderVersion;
  const uid = auth.currentUser?.uid;
  const date = attendanceDateInput.value;
  attendanceDateInput.max = londonDate();
  await Promise.all(Array.from(document.querySelectorAll('[data-attendance-swimmer]')).map(async row => {
    const id = row.dataset.attendanceSwimmer;
    const { swimmer, lesson, register } = attendanceLesson(row);
    const markable = lesson && canMarkAttendance(date, lesson.lessonDay);
    try {
      const [recent, selected] = await Promise.all([
        getDocs(query(collection(db, 'swimmers', id, register), orderBy('date', 'desc'), limit(5))),
        markable ? getDoc(doc(db, 'swimmers', id, register, date)) : Promise.resolve(null)
      ]);
      if (version !== attendanceRenderVersion || uid !== auth.currentUser?.uid || !row.isConnected) return;
      const records = recent.docs.map(item => item.data());
      const status = selected?.exists() ? selected.data().status : '';
      row.innerHTML = `<div class="portal-attendance-recent" aria-label="Last five recorded lessons, oldest to newest">${attendanceDots(records)}</div>
        ${markable ? `<div class="portal-attendance-mark" role="group" aria-label="Attendance for ${escapeHtml(swimmer.name)} on ${escapeHtml(formatAttendanceDate(date))}">
          <button type="button" class="portal-edit-button" data-attendance-status="present" aria-pressed="${status === 'present'}">Present</button>
          <button type="button" class="portal-edit-button" data-attendance-status="absent" aria-pressed="${status === 'absent'}">Absent</button>
          ${status ? '<button type="button" class="portal-text-button" data-attendance-status="clear">Clear</button>' : '<small>Not marked</small>'}
        </div>` : `<small>Choose a past or current ${escapeHtml(lesson?.lessonDay || '')} to mark attendance.</small>`}
        <span class="portal-attendance-status" role="status" aria-live="polite"></span>`;
    } catch (error) {
      if (version !== attendanceRenderVersion || uid !== auth.currentUser?.uid) return;
      row.innerHTML = '<span role="alert">Attendance could not be loaded. Check the published Firebase rules, then refresh lessons.</span>';
    }
  }));
};

attendanceDateInput.addEventListener('change', () => {
  if (!attendanceDay(attendanceDateInput.value) || attendanceDateInput.value > londonDate()) {
    showNotice('Choose a valid lesson date that is not in the future.', 'error');
  }
  renderClasses();
});

document.getElementById('classList').addEventListener('click', async event => {
  const button = event.target.closest('[data-attendance-status]');
  if (!button) return;
  const row = button.closest('[data-attendance-swimmer]');
  const id = row.dataset.attendanceSwimmer;
  const date = attendanceDateInput.value;
  const { swimmer, lesson, register, key } = attendanceLesson(row);
  if (!lesson || !canMarkAttendance(date, lesson.lessonDay) || attendanceWrites.has(key)) return;
  attendanceWrites.add(key);
  row.querySelectorAll('button').forEach(control => { control.disabled = true; });
  const notice = row.querySelector('.portal-attendance-status');
  notice.textContent = 'Saving...';
  try {
    const ref = doc(db, 'swimmers', id, register, date);
    if (button.dataset.attendanceStatus === 'clear') {
      await deleteDoc(ref);
    } else {
      await setDoc(ref, {
        date, lessonDay: lesson.lessonDay, status: button.dataset.attendanceStatus,
        updatedBy: auth.currentUser.uid, updatedAt: serverTimestamp()
      });
    }
    showSwimmerSaved(`Attendance saved for ${swimmer.name}.`);
    await refreshAttendanceRows();
  } catch (error) {
    notice.textContent = 'Not saved. Please check your connection and try again.';
  } finally {
    attendanceWrites.delete(key);
    row.querySelectorAll('button').forEach(control => { control.disabled = false; });
  }
});

const loadInstructorData = async () => {
  const uid = auth.currentUser?.uid;
  const snapshots = await Promise.all([
    getDocs(query(collection(db, 'swimmers'), where('instructor', '==', currentInstructor))),
    getDocs(query(collection(db, 'swimmers'), where('additionalLesson.instructor', '==', currentInstructor)))
  ]);
  if (uid !== auth.currentUser?.uid || currentRole !== 'instructor') return;
  adminSwimmers = [...new Map(snapshots.flatMap(snapshot => snapshot.docs).map(item => [item.id, { ...item.data(), id: item.id }])).values()].filter(item => !item.archived);
  renderClasses();
};

document.getElementById('refreshLessonsBtn').addEventListener('click', async event => {
  const button = event.currentTarget;
  button.disabled = true;
  try { await loadAdminData(); }
  catch (error) { showNotice('Lessons could not be refreshed. Please try again.', 'error'); }
  finally { button.disabled = false; }
});

const money = pence => new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP' }).format(pence / 100);

const renderFinancials = () => {
  const notice = document.getElementById('financialsNotice');
  const summary = document.getElementById('financialsSummary');
  const days = document.getElementById('financialsDays');
  swimmerForm.elements.lessonType.disabled = !financeReady || editorMode === 'progress';
  updateAdditionalLessonControls();
  if (financeReady && !swimmerForm.elements.lessonType.value) {
    const type = swimmerFinance[swimmerForm.elements.swimmerId.value]?.lessonType;
    swimmerForm.elements.lessonType.value = Object.hasOwn(lessonTypes, type) ? type : 'group';
  }
  document.getElementById('lessonFinanceNotice').hidden = financeReady || editorMode === 'progress';
  if (!financeReady || !scheduleReady) {
    summary.replaceChildren();
    days.replaceChildren();
    notice.textContent = 'Financial data is unavailable. Publish the updated Firestore rules, then refresh the portal. If the rules are already published, check your connection and admin access.';
    notice.hidden = false;
    return;
  }
  notice.hidden = true;
  const { classes, unassigned } = buildLessonClasses(adminSwimmers);
  const totals = calculateLessonFinancials(classes, swimmerFinance);
  const revenue = totals.reduce((sum, day) => sum + day.revenuePence, 0);
  const profit = totals.reduce((sum, day) => sum + day.profitPence, 0);
  summary.innerHTML = `<p>Both days &middot; Expected weekly revenue <strong>${money(revenue)}</strong></p>
    <p>Expected weekly profit <strong class="${profit < 0 ? 'is-loss' : ''}">${money(profit)}</strong></p>
    <p>${unassigned.length} unassigned ${unassigned.length === 1 ? 'child excluded' : 'children excluded'}</p>`;
  days.innerHTML = totals.map(day => `<article class="portal-finance-day">
    <h3>${day.day}</h3>
    <p>${day.children} ${day.children === 1 ? 'child' : 'children'} assigned &middot; ${day.bookings} lesson bookings</p>
    <table>
      <thead><tr><th scope="col">Lesson type</th><th scope="col">Bookings</th><th scope="col">Income</th></tr></thead>
      <tbody>${Object.entries(lessonTypes).map(([type, detail]) => `<tr><th scope="row">${detail.label}<small>${money(detail.pricePence)} each</small>${type !== 'group' && day.names[type].length ? `<small>${escapeHtml(day.names[type].join(', '))}</small>` : ''}</th><td>${day.counts[type]}</td><td>${money(day.counts[type] * detail.pricePence)}</td></tr>`).join('')}</tbody>
    </table>
    <dl class="portal-finance-breakdown">
      <div><dt>Expected revenue</dt><dd>${money(day.revenuePence)}</dd></div>
      <div><dt>Pool rent<small>${day.rentalTimes} &middot; ${day.rentalHours} hours at £95/hour</small></dt><dd>−${money(day.rentPence)}</dd></div>
      <div><dt>${day.staff}<small>${day.staffDuration} at £25/hour</small></dt><dd>−${money(day.primaryStaffPence)}</dd></div>
      <div><dt>Massi<small>${day.staffDuration} at £15/hour</small></dt><dd>−${money(day.massiPence)}</dd></div>
      <div><dt>Adam &amp; Vahid wages</dt><dd>£0.00</dd></div>
      <div class="portal-finance-profit ${day.profitPence < 0 ? 'is-loss' : ''}"><dt>Expected profit</dt><dd>${money(day.profitPence)}</dd></div>
    </dl>
  </article>`).join('');
};

const loadFinancialData = async () => {
  const uid = auth.currentUser?.uid;
  try {
    const snapshot = await getDocs(collection(db, 'swimmerFinance'));
    if (uid !== auth.currentUser?.uid || currentRole !== 'admin') return;
    swimmerFinance = Object.fromEntries(snapshot.docs.map(record => [record.id, record.data()]));
    financeReady = true;
  } catch (error) {
    swimmerFinance = {};
    financeReady = false;
  }
  renderFinancials();
};

const watchFinancialData = () => {
  const uid = auth.currentUser?.uid;
  if (currentRole !== 'admin') return;
  const stopFinance = onSnapshot(collection(db, 'swimmerFinance'), snapshot => {
    if (uid !== auth.currentUser?.uid || currentRole !== 'admin') return;
    swimmerFinance = Object.fromEntries(snapshot.docs.map(record => [record.id, record.data()]));
    financeReady = true;
    renderFinancials();
  }, () => { financeReady = false; renderFinancials(); });
  const stopSwimmers = onSnapshot(collection(db, 'swimmers'), snapshot => {
    if (uid !== auth.currentUser?.uid || currentRole !== 'admin') return;
    adminSwimmers = snapshot.docs.filter(record => !record.data().archived).map(record => {
      const swimmer = record.data();
      return { ...swimmer, id: record.id,
        lessonDay: normalizedChoice(swimmer.lessonDay, lessonDays),
        instructor: normalizedChoice(swimmer.instructor, instructors)
      };
    });
    scheduleReady = true;
    renderClasses();
    renderFinancials();
    updateEmailRecipients();
    updateParentClassOptions();
  }, () => { scheduleReady = false; renderFinancials(); });
  stopFinancialUpdates = () => { stopFinance(); stopSwimmers(); };
};

['classDayFilter', 'classInstructorFilter'].forEach(id => {
  document.getElementById(id).addEventListener('change', renderClasses);
});
classesAdminView.addEventListener('click', event => {
  const button = event.target.closest('[data-class-edit]');
  if (button) openSwimmerEditor(button.dataset.classEdit, button.dataset.classAction);
});

const getStageOutcomes = stage => swimEnglandStages[stage] || [];

const outcomeRatings = {
  'needs-practice': { label: 'Needs practice', score: 0 },
  fair: { label: 'Fair', score: 35 },
  good: { label: 'Good', score: 70 },
  pass: { label: 'Pass', score: 100 }
};

const getStageRatings = (stageProgress, stage) => {
  const saved = stageProgress?.[stage];
  if (Array.isArray(saved)) {
    return Object.fromEntries(saved.map(outcomeId => [outcomeId, 'pass']));
  }
  return saved && typeof saved === 'object' ? saved : {};
};

const calculateStageProgress = (stage, stageProgress) => {
  const outcomes = getStageOutcomes(stage);
  if (!outcomes.length) return null;
  const ratings = getStageRatings(stageProgress, stage);
  const totalScore = outcomes.reduce((sum, outcome, index) => {
    const rating = ratings[stageOutcomeId(stage, index)] || 'needs-practice';
    return sum + (outcomeRatings[rating]?.score || 0);
  }, 0);
  return Math.round(totalScore / outcomes.length);
};

const isStagePassed = (stage, stageProgress) => {
  const outcomes = getStageOutcomes(stage);
  const ratings = getStageRatings(stageProgress, stage);
  return outcomes.length > 0 && outcomes.every((outcome, index) => ratings[stageOutcomeId(stage, index)] === 'pass');
};

const formatPassedDate = value => {
  const date = value?.toDate?.() || (value instanceof Date ? value : value ? new Date(value) : null);
  if (!date || Number.isNaN(date.getTime())) return 'Date awaiting confirmation';
  return date.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
};

const getPassedAssessments = data => {
  const completions = Object.entries(data.stageCompletions || {})
    .filter(([stage]) => getStageOutcomes(stage).length)
    .map(([stage, completion]) => ({ stage, ...completion }));
  if (isStagePassed(data.stage, data.stageProgress)) {
    const currentCompletion = completions.find(completion => completion.stage === data.stage);
    if (!currentCompletion) completions.push({
      stage: data.stage,
      passedAt: data.updatedAt,
      ratings: { ...getStageRatings(data.stageProgress, data.stage) }
    });
  }
  const passedAtTime = completion => {
    const value = completion.passedAt;
    const date = value?.toDate?.() || (value instanceof Date ? value : value ? new Date(value) : null);
    return date && !Number.isNaN(date.getTime()) ? date.getTime() : 0;
  };
  return completions.sort((a, b) => passedAtTime(b) - passedAtTime(a));
};

const getNextStage = stage => {
  const stages = Object.keys(swimEnglandStages);
  const currentIndex = stages.indexOf(stage);
  return currentIndex >= 0 ? stages[currentIndex + 1] || null : null;
};

const initialStageRatings = stage => Object.fromEntries(
  getStageOutcomes(stage).map((outcome, index) => [stageOutcomeId(stage, index), 'needs-practice'])
);

const stageChecklistMarkup = data => {
  const outcomes = getStageOutcomes(data.stage);
  if (!outcomes.length) return '';
  const ratings = getStageRatings(data.stageProgress, data.stage);
  const passed = outcomes.filter((outcome, index) => ratings[stageOutcomeId(data.stage, index)] === 'pass').length;
  const headingId = `stage-checklist-${String(data.name || 'swimmer').toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
  const isDuckling = data.stage?.startsWith('Duckling');
  const officialSource = isDuckling ? swimEnglandDucklingSource : swimEnglandSource;
  const officialLinkText = isDuckling
    ? 'View the official Swim England Duckling 1–4 outcomes'
    : 'View the official Swim England Stage 1–7 outcomes';
  return `
    <section class="portal-stage-checklist" aria-labelledby="${headingId}">
      <div class="portal-stage-checklist-head">
        <div>
          <p class="portal-eyebrow">Current award checklist</p>
          <h3 id="${headingId}">Swim England ${escapeHtml(data.stage)} requirements</h3>
        </div>
        <strong>${passed} of ${outcomes.length} passed</strong>
      </div>
      ${swimEnglandStageGuidance[data.stage] ? `<p class="portal-stage-guidance">${escapeHtml(swimEnglandStageGuidance[data.stage])}</p>` : ''}
      <ul>
        ${outcomes.map((outcome, index) => {
          const outcomeId = stageOutcomeId(data.stage, index);
          const savedRating = ratings[outcomeId];
          const rating = outcomeRatings[savedRating] ? savedRating : 'needs-practice';
          const ratingLabel = outcomeRatings[rating].label;
          return `<li class="rating-${rating}"><p>${escapeHtml(outcome)}</p><span>${ratingLabel}</span></li>`;
        }).join('')}
      </ul>
      <a href="${officialSource}" target="_blank" rel="noopener noreferrer">${officialLinkText}</a>
    </section>`;
};

const passedAssessmentMarkup = completion => {
  const requirements = `<ul class="portal-assessment-requirements">
    ${getStageOutcomes(completion.stage).map(outcome => `<li><p>${escapeHtml(outcome)}</p><span>Pass</span></li>`).join('')}
  </ul>`;
  return `<details class="portal-assessment-history-item">
    <summary><strong>${escapeHtml(completion.stage)}</strong><time>Passed on ${escapeHtml(formatPassedDate(completion.passedAt))}</time></summary>
    ${requirements}
  </details>`;
};

const swimmerCardMarkup = data => {
  const calculatedProgress = calculateStageProgress(data.stage, data.stageProgress);
  const progress = calculatedProgress ?? Math.max(0, Math.min(100, Number(data.progress) || 0));
  const passedAssessments = getPassedAssessments(data);
  const updated = data.updatedAt?.toDate?.().toLocaleDateString('en-GB', {
    day: 'numeric', month: 'long', year: 'numeric'
  }) || 'Awaiting first update';
  const instructorUpdate = `
    <div class="portal-instructor-note portal-instructor-note--summary">
      <h3>Latest instructor update</h3>
      <p>${escapeHtml(data.latestNote)}</p>
      <div><span>${escapeHtml(data.instructor)}</span><span>Updated ${escapeHtml(updated)}</span></div>
    </div>`;
  return `
    <article class="portal-swimmer-card">
      <div class="portal-swimmer-head">
        <div>
          <p class="portal-eyebrow">${escapeHtml([...new Set(swimmerLessons(data).map(lesson => lesson.lessonDay).filter(Boolean))].join(' & ') || 'BPSwim swimmer')}</p>
          <h2>${escapeHtml(data.name)}</h2>
        </div>
        <span class="portal-stage">${escapeHtml(data.stage)}</span>
      </div>
      <div class="portal-swimmer-view-options ${passedAssessments.length ? '' : 'has-one-option'}">
        ${passedAssessments.length ? `<div class="portal-swimmer-view-item">
          <button class="portal-swimmer-view-button portal-swimmer-view-button--history" type="button" data-swimmer-view="history" aria-expanded="false">
            <span>Assessment History</span>
            <small>${passedAssessments.length} passed assessment${passedAssessments.length === 1 ? '' : 's'}</small>
            <b aria-hidden="true">+</b>
          </button>
          <section class="portal-assessment-results portal-swimmer-view-panel" data-swimmer-panel="history" hidden>
            <div class="portal-passed-awards">
              ${[...passedAssessments].reverse().map(passedAssessmentMarkup).join('')}
            </div>
          </section>
        </div>` : ''}
        <div class="portal-swimmer-view-item">
          <button class="portal-swimmer-view-button portal-swimmer-view-button--progress" type="button" data-swimmer-view="progress" aria-expanded="false">
            <span>${escapeHtml(data.stage)} Progress</span>
            <small>${escapeHtml(data.stage)} &middot; ${progress}%</small>
            <b aria-hidden="true">+</b>
          </button>
          <div class="portal-swimmer-view-panel" data-swimmer-panel="progress" hidden>
            <div class="portal-progress-label"><span>Overall progress</span><strong>${progress}%</strong></div>
            <div class="portal-progress" role="progressbar" aria-valuenow="${progress}" aria-valuemin="0" aria-valuemax="100">
              <span style="width:${progress}%"></span>
            </div>
            ${stageChecklistMarkup(data)}
          </div>
        </div>
      </div>
      ${instructorUpdate}
    </article>`;
};

const wireSwimmerCardViews = container => {
  container.querySelectorAll('.portal-swimmer-card').forEach(card => {
    const buttons = card.querySelectorAll('[data-swimmer-view]');
    const panels = card.querySelectorAll('[data-swimmer-panel]');
    buttons.forEach(button => {
      button.addEventListener('click', () => {
        const shouldClose = button.classList.contains('is-active');
        buttons.forEach(item => {
          item.classList.remove('is-active');
          item.setAttribute('aria-expanded', 'false');
          const indicator = item.querySelector('b');
          if (indicator) indicator.textContent = '+';
        });
        panels.forEach(panel => { panel.hidden = true; });
        if (shouldClose) return;
        button.classList.add('is-active');
        button.setAttribute('aria-expanded', 'true');
        const indicator = button.querySelector('b');
        if (indicator) indicator.textContent = '−';
        const activePanel = card.querySelector(`[data-swimmer-panel="${button.dataset.swimmerView}"]`);
        if (activePanel) activePanel.hidden = false;
      });
    });
  });
};

const swimmerChoiceMarkup = (data, index) => {
  const calculatedProgress = calculateStageProgress(data.stage, data.stageProgress);
  const progress = calculatedProgress ?? Math.max(0, Math.min(100, Number(data.progress) || 0));
  return `
    <button class="portal-swimmer-choice" type="button" data-swimmer-choice="${index}">
      <span>
        <small>${escapeHtml([...new Set(swimmerLessons(data).map(lesson => lesson.lessonDay).filter(Boolean))].join(' & ') || 'BPSwim swimmer')}</small>
        <strong>${escapeHtml(data.name)}</strong>
        <span>${escapeHtml(data.stage)} &middot; ${progress}% progress</span>
      </span>
      <span class="portal-swimmer-choice-action">View progress <span aria-hidden="true">&rarr;</span></span>
    </button>`;
};

const renderParentSwimmers = (container, swimmers) => {
  const showSwimmerChoices = () => {
    container.innerHTML = `
      <section class="portal-swimmer-choices" aria-labelledby="chooseSwimmerTitle">
        <div class="portal-swimmer-choices-heading">
          <p class="portal-eyebrow">Family account</p>
          <h2 id="chooseSwimmerTitle">Choose a swimmer</h2>
          <p>Select a child to view their stage, progress and latest instructor update.</p>
        </div>
        <div class="portal-swimmer-choice-grid">
          ${swimmers.map(swimmerChoiceMarkup).join('')}
        </div>
      </section>`;

    container.querySelectorAll('[data-swimmer-choice]').forEach(button => {
      button.addEventListener('click', () => {
        const swimmer = swimmers[Number(button.dataset.swimmerChoice)];
        container.innerHTML = `
          <button class="portal-back-to-swimmers" type="button"><span aria-hidden="true">&larr;</span> Back to children</button>
          ${swimmerCardMarkup(swimmer)}`;
        wireSwimmerCardViews(container);
        container.querySelector('.portal-back-to-swimmers').addEventListener('click', showSwimmerChoices);
        const previewContainer = container.closest('.portal-preview-content');
        if (previewContainer) {
          previewContainer.scrollTo({ top: 0, behavior: 'smooth' });
        } else {
          container.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      });
    });
  };

  if (swimmers.length > 1) {
    showSwimmerChoices();
  } else {
    container.innerHTML = swimmers.map(swimmerCardMarkup).join('');
    wireSwimmerCardViews(container);
  }
};

const loadParentSwimmers = async uid => {
  const snapshot = await getDocs(query(collection(db, 'swimmers'), where('parentIds', 'array-contains', uid)));
  const container = document.getElementById('swimmerCards');
  const swimmers = snapshot.docs
    .map(swimmer => swimmer.data())
    .filter(swimmer => !swimmer.archived)
    .sort((a, b) => (a.name || '').trim().localeCompare(
      (b.name || '').trim(),
      'en-GB',
      { sensitivity: 'base' }
    ));

  renderParentSwimmers(container, swimmers);
  document.getElementById('noSwimmers').hidden = swimmers.length > 0;
};

const captureStageChecklist = () => {
  const stage = stageChecklistEditor.dataset.stage;
  if (!stage || !swimEnglandStages[stage]) return;
  activeStageProgress[stage] = Object.fromEntries(
    Array.from(stageChecklistItems.querySelectorAll('select')).map(select => [select.dataset.outcomeId, select.value])
  );
};

const recordStageCompletion = stage => {
  if (!stage || activeStageCompletions[stage] || !isStagePassed(stage, activeStageProgress)) return;
  activeStageCompletions[stage] = {
    passedAt: new Date(),
    ratings: { ...getStageRatings(activeStageProgress, stage) }
  };
};

const updateStageEditorCount = () => {
  const selects = Array.from(stageChecklistItems.querySelectorAll('select'));
  const passed = selects.filter(select => select.value === 'pass').length;
  stageChecklistCount.textContent = `${passed} of ${selects.length} passed`;
};

const renderStageEditor = stage => {
  const outcomes = getStageOutcomes(stage);
  if (!outcomes.length) {
    stageChecklistEditor.hidden = true;
    stageChecklistEditor.dataset.stage = '';
    stageChecklistGuidance.hidden = true;
    stageChecklistGuidance.textContent = '';
    stageChecklistItems.innerHTML = '';
    return;
  }

  const ratings = getStageRatings(activeStageProgress, stage);
  stageChecklistEditor.hidden = false;
  stageChecklistEditor.dataset.stage = stage;
  const guidance = swimEnglandStageGuidance[stage] || '';
  stageChecklistGuidance.textContent = guidance;
  stageChecklistGuidance.hidden = !guidance;
  stageChecklistItems.innerHTML = outcomes.map((outcome, index) => {
    const outcomeId = stageOutcomeId(stage, index);
    const currentRating = ratings[outcomeId] || 'needs-practice';
    return `<label class="portal-stage-check">
      <span>${escapeHtml(outcome)}</span>
      <select data-outcome-id="${outcomeId}" aria-label="Assessment for ${escapeHtml(outcome)}">
        ${Object.entries(outcomeRatings).map(([value, rating]) => `<option value="${value}" ${currentRating === value ? 'selected' : ''}>${rating.label}</option>`).join('')}
      </select>
    </label>`;
  }).join('');
  stageChecklistItems.querySelectorAll('select').forEach(select => {
    select.addEventListener('change', () => {
      captureStageChecklist();
      updateStageEditorCount();
    });
  });
  updateStageEditorCount();
};

swimmerForm.elements.stage.addEventListener('change', event => {
  const previousStage = stageChecklistEditor.dataset.stage;
  captureStageChecklist();
  recordStageCompletion(previousStage);
  renderStageEditor(event.target.value);
});

const loadInstructorAccounts = async () => {
  if (currentRole !== 'admin') return;
  const uid = auth.currentUser?.uid;
  const snapshot = await getDocs(query(collection(db, 'users'), where('role', '==', 'instructor')));
  if (uid !== auth.currentUser?.uid || currentRole !== 'admin') return;
  const list = document.getElementById('instructorAccountList');
  list.innerHTML = snapshot.docs.sort((a, b) => a.data().displayName.localeCompare(b.data().displayName)).map(item => {
    const data = item.data();
    return `<article class="portal-parent-account-row">
      <div class="portal-parent-account-details"><strong>${escapeHtml(data.displayName)}</strong><span>${escapeHtml(data.email)}</span><span>${data.accountStatus === 'inactive' ? 'Access deactivated' : 'Active'}</span></div>
      <div class="portal-parent-account-actions">
        <button class="portal-reset-button" type="button" data-instructor-reset="${escapeHtml(data.email)}">Send password reset</button>
        <button class="portal-account-toggle" type="button" data-instructor-toggle="${escapeHtml(item.id)}" data-status="${data.accountStatus === 'inactive' ? 'active' : 'inactive'}">${data.accountStatus === 'inactive' ? 'Restore access' : 'Deactivate'}</button>
      </div>
    </article>`;
  }).join('') || '<p>No instructor accounts yet.</p>';
};

document.getElementById('instructorAccountForm').addEventListener('submit', async event => {
  event.preventDefault();
  if (currentRole !== 'admin') return;
  const form = event.currentTarget;
  const button = form.querySelector('[type="submit"]');
  button.disabled = true;
  const data = new FormData(form);
  let createdUser;
  let accountSaved = false;
  try {
    const instructorName = data.get('instructorName');
    if (!instructors.includes(instructorName)) throw new Error('Invalid instructor');
    const email = data.get('email').trim().toLowerCase();
    const credential = await createUserWithEmailAndPassword(parentCreatorAuth, email, data.get('password'));
    createdUser = credential.user;
    await updateProfile(credential.user, { displayName: instructorName });
    await setDoc(doc(db, 'users', credential.user.uid), {
      displayName: instructorName, instructorName, email, role: 'instructor', accountStatus: 'active',
      createdAt: serverTimestamp(), createdBy: auth.currentUser.uid
    });
    accountSaved = true;
    form.reset();
    await loadInstructorAccounts();
    showNotice(`Instructor account created for ${instructorName}. Share the login details privately.`, 'success');
  } catch (error) {
    if (createdUser && !accountSaved) await deleteUser(createdUser).catch(() => {});
    showNotice(accountSaved ? 'Account created. Refresh to reload the instructor list.' : friendlyAuthError(error), 'error');
  }
  finally { await signOut(parentCreatorAuth).catch(() => {}); button.disabled = false; }
});

document.getElementById('instructorAccountList').addEventListener('click', async event => {
  const button = event.target.closest('[data-instructor-reset], [data-instructor-toggle]');
  if (!button || currentRole !== 'admin') return;
  if (button.dataset.instructorToggle && !window.confirm(`${button.textContent} for this instructor?`)) return;
  button.disabled = true;
  try {
    if (button.dataset.instructorReset) {
      await sendPasswordResetEmail(auth, button.dataset.instructorReset, { url: 'https://www.bpswim.com/portal.html' });
      showNotice('Password reset email sent.', 'success');
    } else {
      await updateDoc(doc(db, 'users', button.dataset.instructorToggle), { accountStatus: button.dataset.status });
      await loadInstructorAccounts();
    }
  } catch (error) { showNotice('The instructor account could not be updated. Please try again.', 'error'); }
  finally { button.disabled = false; }
});

const loadPrivateAges = async swimmerDocs => {
  const uid = auth.currentUser?.uid;
  const patches = {};
  try {
    const snapshot = await getDocs(collection(db, 'swimmerPrivate'));
    if (uid !== auth.currentUser?.uid || currentRole !== 'admin') return patches;
    swimmerPrivate = Object.fromEntries(snapshot.docs.map(item => [item.id, item.data()]));
    privateReady = true;
    const today = londonDate();
    const updates = swimmerDocs.filter(item => {
      const dateOfBirth = swimmerPrivate[item.id]?.dateOfBirth;
      return dateOfBirth && item.data().ageCalculatedOn !== today;
    });
    for (let start = 0; start < updates.length; start += 400) {
      const chunk = updates.slice(start, start + 400);
      const batch = writeBatch(db);
      chunk.forEach(item => {
        patches[item.id] = { ageMonths: ageInMonths(swimmerPrivate[item.id].dateOfBirth, today), ageCalculatedOn: today };
        batch.update(doc(db, 'swimmers', item.id), patches[item.id]);
      });
      await batch.commit();
    }
  } catch (error) {
    privateReady = false;
    swimmerPrivate = {};
    showNotice('Private birth dates could not be loaded. Publish the latest Firebase rules, then refresh. Date-of-birth editing is disabled until this is resolved.', 'error');
  }
  return patches;
};

const loadAdminData = async () => {
  if (currentRole === 'instructor') return loadInstructorData();
  const uid = auth.currentUser?.uid;
  const [usersSnapshot, swimmersSnapshot] = await Promise.all([
    getDocs(query(collection(db, 'users'), where('role', '==', 'parent'))),
    getDocs(collection(db, 'swimmers'))
  ]);
  if (uid !== auth.currentUser?.uid || currentRole !== 'admin') return;
  const sortedParentDocs = [...usersSnapshot.docs].sort((a, b) => {
    const firstNameA = (a.data().displayName || a.data().email || '').trim();
    const firstNameB = (b.data().displayName || b.data().email || '').trim();
    return firstNameA.localeCompare(firstNameB, 'en-GB', { sensitivity: 'base' });
  });
  const activeSwimmerDocs = swimmersSnapshot.docs
    .filter(swimmerDoc => !swimmerDoc.data().archived)
    .sort((a, b) => (a.data().name || '').trim().localeCompare(
      (b.data().name || '').trim(),
      'en-GB',
      { sensitivity: 'base' }
    ));
  const swimmersAwaitingNextStage = activeSwimmerDocs.filter(swimmerDoc => {
    const swimmer = swimmerDoc.data();
    return isStagePassed(swimmer.stage, swimmer.stageProgress) && getNextStage(swimmer.stage);
  });
  if (swimmersAwaitingNextStage.length) {
    await Promise.all(swimmersAwaitingNextStage.map(swimmerDoc => {
      const swimmer = swimmerDoc.data();
      const passedStage = swimmer.stage;
      const nextStage = getNextStage(passedStage);
      const stageProgress = { ...(swimmer.stageProgress || {}) };
      stageProgress[nextStage] = stageProgress[nextStage] || initialStageRatings(nextStage);
      const stageCompletions = { ...(swimmer.stageCompletions || {}) };
      stageCompletions[passedStage] = stageCompletions[passedStage] || {
        passedAt: swimmer.updatedAt || new Date(),
        ratings: { ...getStageRatings(swimmer.stageProgress, passedStage) }
      };
      return updateDoc(doc(db, 'swimmers', swimmerDoc.id), {
        stage: nextStage,
        progress: calculateStageProgress(nextStage, stageProgress),
        stageProgress,
        stageCompletions,
        stageAdvancedAt: serverTimestamp(),
        updatedBy: auth.currentUser.uid
      });
    }));
    return loadAdminData();
  }
  const activeParentDocs = sortedParentDocs.filter(userDoc => userDoc.data().accountStatus !== 'inactive');
  const agePatches = await loadPrivateAges(activeSwimmerDocs);
  if (uid !== auth.currentUser?.uid || currentRole !== 'admin') return;
  adminSwimmers = activeSwimmerDocs.map(swimmerDoc => {
    const swimmer = swimmerDoc.data();
    return { ...swimmer, ...agePatches[swimmerDoc.id], id: swimmerDoc.id,
      lessonDay: normalizedChoice(swimmer.lessonDay, lessonDays),
      instructor: normalizedChoice(swimmer.instructor, instructors)
    };
  });
  renderClasses();
  scheduleReady = true;
  await loadFinancialData();
  if (uid !== auth.currentUser?.uid || currentRole !== 'admin') return;
  emailParents = activeParentDocs.map(parent => ({ ...parent.data(), id: parent.id }));
  updateEmailRecipients();
  document.getElementById('adminParentCount').textContent = `${usersSnapshot.size} parent account${usersSnapshot.size === 1 ? '' : 's'}`;

  const parentSelect = swimmerForm.elements.parentUid;
  const currentValue = parentSelect.value;
  parentSelect.innerHTML = '<option value="">Select a registered parent</option>' + activeParentDocs
    .map(userDoc => {
      const user = userDoc.data();
      return `<option value="${escapeHtml(userDoc.id)}">${escapeHtml(user.displayName || user.email)} — ${escapeHtml(user.email)}</option>`;
    }).join('');
  parentSelect.value = currentValue;

  const parentAccountList = document.getElementById('parentAccountList');
  parentAccountList.innerHTML = sortedParentDocs.map(userDoc => {
    const user = userDoc.data();
    const parentName = user.displayName || 'Parent account';
    const isInactive = user.accountStatus === 'inactive';
    const linkedSwimmers = activeSwimmerDocs.filter(swimmerDoc => swimmerDoc.data().parentIds?.includes(userDoc.id));
    const swimmerNames = linkedSwimmers.map(swimmerDoc => swimmerDoc.data().name || 'Unnamed swimmer').join(', ');
    const baseSearch = `${parentName} ${user.email || ''} ${swimmerNames}`;
    return `<article class="portal-parent-account-row" data-parent-id="${escapeHtml(userDoc.id)}" data-email="${escapeHtml(user.email || '')}" data-base-search="${escapeHtml(baseSearch)}" data-search="${escapeHtml(`${baseSearch} ${user.phone || ''}`)}">
      <div class="portal-parent-account-details">
        <div class="portal-swimmer-name-row"><strong>${escapeHtml(parentName)}</strong>${copyNameMarkup(parentName)}</div>
        <div class="portal-parent-contact-area">${parentContactMarkup(user, userDoc.id)}</div>
        <span>${linkedSwimmerNamesMarkup(linkedSwimmers.map(swimmerDoc => swimmerDoc.data().name || ''))}</span>
        ${isInactive ? '<span>Access deactivated</span>' : ''}
      </div>
      <div class="portal-parent-account-actions">
        <button class="portal-reset-button" type="button" data-reset-email="${escapeHtml(user.email)}" ${isInactive ? 'disabled' : ''}>Reset password</button>
        <button class="portal-account-toggle ${isInactive ? 'is-restore' : ''}" type="button" data-parent-account="${escapeHtml(userDoc.id)}" data-parent-name="${escapeHtml(parentName)}" data-parent-action="${isInactive ? 'restore' : 'deactivate'}" data-linked-swimmers="${linkedSwimmers.length}">${isInactive ? 'Restore access' : 'Deactivate'}</button>
      </div>
    </article>`;
  }).join('');
  document.getElementById('noParentAccounts').hidden = !usersSnapshot.empty;
  updateParentClassOptions();

  parentAccountList.querySelectorAll('[data-reset-email]').forEach(button => {
    button.addEventListener('click', async () => {
      const email = button.dataset.resetEmail;
      const originalText = button.textContent;
      button.disabled = true;
      button.textContent = 'Sending...';
      try {
        await sendPasswordResetEmail(auth, email, {
          url: 'https://www.bpswim.com/portal.html'
        });
        showNotice(`A password reset email has been sent to ${email}.`, 'success');
      } catch (error) {
        showNotice(friendlyAuthError(error), 'error');
      } finally {
        button.disabled = false;
        button.textContent = originalText;
      }
    });
  });

  parentAccountList.querySelectorAll('[data-parent-account]').forEach(button => {
    button.addEventListener('click', async () => {
      const isDeactivating = button.dataset.parentAction === 'deactivate';
      const linkedSwimmers = Number(button.dataset.linkedSwimmers);
      const parentName = button.dataset.parentName;
      if (isDeactivating && linkedSwimmers > 0) {
        showNotice(`Remove ${parentName}’s active swimmer record${linkedSwimmers === 1 ? '' : 's'} before deactivating the parent account.`, 'error');
        return;
      }
      const confirmed = window.confirm(isDeactivating
        ? `Deactivate ${parentName}’s portal access? They will no longer be able to sign in.`
        : `Restore ${parentName}’s portal access?`);
      if (!confirmed) return;

      try {
        await updateDoc(doc(db, 'users', button.dataset.parentAccount), {
          accountStatus: isDeactivating ? 'inactive' : 'active',
          accountStatusUpdatedAt: serverTimestamp(),
          accountStatusUpdatedBy: auth.currentUser.uid
        });
        await loadAdminData();
        showNotice(isDeactivating
          ? `${parentName}’s portal access has been deactivated.`
          : `${parentName}’s portal access has been restored.`, 'success');
      } catch (error) {
        showNotice('The parent account could not be updated. Please try again.', 'error');
      }
    });
  });

  const list = document.getElementById('adminSwimmerList');
  const directory = document.querySelector('.portal-swimmer-directory');
  document.getElementById('unassignedSwimmerList').replaceChildren();
  list.innerHTML = activeSwimmerDocs.map(swimmerDoc => {
    const swimmer = swimmerDoc.data();
    const parentUid = swimmer.parentIds?.[0] || '';
    const day = normalizedChoice(swimmer.lessonDay, lessonDays);
    const instructor = normalizedChoice(swimmer.instructor, instructors);
    const scheduleSearch = swimmerLessons(swimmer).map(lesson => `${lesson.lessonDay || ''} ${lesson.instructor || ''} ${formatLessonTime(lesson.lessonTime)}`).join(' ');
    return `<article class="portal-admin-row" data-swimmer-id="${escapeHtml(swimmerDoc.id)}" data-name="${escapeHtml(swimmer.name)}" data-day="${escapeHtml(day)}" data-instructor="${escapeHtml(instructor)}" data-search="${escapeHtml(`${swimmer.name || ''} ${swimmer.stage || ''} ${scheduleSearch}`)}">
      <div>
        <div class="portal-swimmer-name-row">
          <strong>${escapeHtml(swimmer.name)}</strong>${copyNameMarkup(swimmer.name)}
        </div>
        <span>${escapeHtml(swimmer.stage)} · ${escapeHtml(day || 'Day not set')}${swimmer.lessonTime ? ` &middot; ${escapeHtml(formatLessonTime(swimmer.lessonTime))}` : ''}</span>
        <span>${escapeHtml(instructor || 'Instructor not set')}</span>
        ${swimmer.additionalLesson ? `<span>Second lesson: ${escapeHtml(swimmer.additionalLesson.lessonDay)} &middot; ${escapeHtml(formatLessonTime(swimmer.additionalLesson.lessonTime))} &middot; ${escapeHtml(swimmer.additionalLesson.instructor)}</span>` : ''}
        <details class="portal-attendance-history" data-attendance-history="${escapeHtml(swimmerDoc.id)}">
          <summary>Attendance history</summary>
          <div></div>
        </details>
      </div>
      <div class="portal-admin-row-actions">
        <button class="portal-preview-button" type="button" data-preview-parent="${escapeHtml(parentUid)}" ${parentUid ? '' : 'disabled'}>Preview parent view</button>
        <button class="portal-edit-button" type="button" data-edit-swimmer="${escapeHtml(swimmerDoc.id)}">Edit progress</button>
        <button class="portal-preview-button" type="button" data-update-swimmer="${escapeHtml(swimmerDoc.id)}">Update details</button>
        <button class="portal-remove-button" type="button" data-remove-swimmer="${escapeHtml(swimmerDoc.id)}" data-swimmer-name="${escapeHtml(swimmer.name)}">Remove swimmer</button>
      </div>
    </article>`;
  }).join('');
  document.getElementById('noAdminSwimmers').hidden = activeSwimmerDocs.length > 0;
  filterSwimmers();

  directory.querySelectorAll('[data-attendance-history]').forEach(details => {
    let loading = false;
    details.addEventListener('toggle', async () => {
      if (!details.open || loading) return;
      loading = true;
      const target = details.querySelector('div');
      target.textContent = 'Loading attendance...';
      try {
        const histories = await Promise.all(['attendance', 'additionalAttendance'].map(register =>
          getDocs(query(collection(db, 'swimmers', details.dataset.attendanceHistory, register), orderBy('date', 'desc')))
            .then(snapshot => snapshot.docs.map(item => ({ ...item.data(), register })))
        ));
        if (currentRole !== 'admin') return;
        const history = histories.flat().sort((a, b) => b.date.localeCompare(a.date));
        target.innerHTML = !history.length ? '<p>No attendance recorded.</p>' : `<ul>${history.map(record => {
          return `<li>${attendanceDots([record])}<span>${escapeHtml(formatAttendanceDate(record.date))} &middot; ${record.register === 'additionalAttendance' ? 'Lesson 2' : 'Lesson 1'} &middot; ${record.status === 'present' ? 'Present' : 'Absent'}</span></li>`;
        }).join('')}</ul>`;
      } catch (error) { target.textContent = 'History could not be loaded. Close and reopen to retry.'; }
      finally { loading = false; }
    });
  });

  await loadInstructorAccounts();

  directory.querySelectorAll('[data-preview-parent]').forEach(button => {
    button.addEventListener('click', async () => {
      const originalText = button.textContent;
      button.disabled = true;
      button.textContent = 'Loading preview...';
      try {
        const familySnapshot = await getDocs(query(
          collection(db, 'swimmers'),
          where('parentIds', 'array-contains', button.dataset.previewParent)
        ));
        const familySwimmers = familySnapshot.docs
          .map(swimmer => swimmer.data())
          .filter(swimmer => !swimmer.archived)
          .sort((a, b) => (a.name || '').trim().localeCompare(
            (b.name || '').trim(),
            'en-GB',
            { sensitivity: 'base' }
          ));
        if (!familySwimmers.length) throw new Error('No linked swimmers found');
        document.getElementById('swimmerPreviewTitle').textContent = 'Family Progress';
        renderParentSwimmers(swimmerPreviewContent, familySwimmers);
        swimmerPreviewDialog.showModal();
      } catch (error) {
        showNotice('The swimmer preview could not be loaded. Please refresh the page and try again.', 'error');
      } finally {
        button.disabled = false;
        button.textContent = originalText;
      }
    });
  });

  directory.querySelectorAll('[data-edit-swimmer]').forEach(button => {
    button.addEventListener('click', () => openSwimmerEditor(button.dataset.editSwimmer));
  });
  directory.querySelectorAll('[data-update-swimmer]').forEach(button => {
    button.addEventListener('click', () => openSwimmerEditor(button.dataset.updateSwimmer, 'details'));
  });

  directory.querySelectorAll('[data-remove-swimmer]').forEach(button => {
    button.addEventListener('click', async () => {
      const swimmerName = button.dataset.swimmerName;
      if (!window.confirm(`Remove ${swimmerName} from the parent portal? Their saved progress will be kept securely in case it is needed later.`)) return;
      try {
        await updateDoc(doc(db, 'swimmers', button.dataset.removeSwimmer), {
          archived: true,
          archivedAt: serverTimestamp(),
          archivedBy: auth.currentUser.uid
        });
        if (swimmerForm.elements.swimmerId.value === button.dataset.removeSwimmer) {
          swimmerForm.hidden = true;
          swimmerForm.reset();
        }
        await loadAdminData();
        showNotice(`${swimmerName} has been removed from the parent portal.`, 'success');
      } catch (error) {
        showNotice('The swimmer could not be removed. Please try again.', 'error');
      }
    });
  });
};

document.getElementById('newSwimmerBtn').addEventListener('click', () => {
  editorReturnView = 'swimmers';
  editorReturnScroll = window.scrollY;
  showAdminView('swimmers');
  swimmerForm.reset();
  swimmerForm.elements.dateOfBirth.max = londonDate();
  hasAdditionalLesson = false;
  populateAdditionalLessonTimes();
  populateLessonTimes();
  swimmerForm.elements.lessonType.value = financeReady ? 'group' : '';
  activeStageProgress = {};
  activeStageCompletions = {};
  renderStageEditor('');
  swimmerForm.elements.swimmerId.value = '';
  document.getElementById('swimmerFormTitle').textContent = 'Add swimmer';
  editingSwimmerData = null;
  configureSwimmerEditor('new');
  swimmerForm.hidden = false;
  swimmerForm.scrollIntoView({ behavior: 'smooth', block: 'start' });
});

const returnToSwimmers = () => {
  if (savingSwimmer) return;
  if (swimmerEditorDialog.open) {
    swimmerEditorDialog.close();
    return;
  }
  resetSwimmerEditor();
  showAdminView(editorReturnView);
  filterSwimmers();
  window.scrollTo({ top: editorReturnScroll, behavior: 'instant' });
};

swimmerEditorDialog.addEventListener('close', () => {
  const id = swimmerForm.elements.swimmerId.value;
  resetSwimmerEditor();
  const triggers = editorReturnView === 'classes'
    ? classesAdminView.querySelectorAll('[data-class-action="progress"]')
    : document.querySelectorAll('[data-edit-swimmer]');
  Array.from(triggers).find(button => (button.dataset.classEdit || button.dataset.editSwimmer) === id)?.focus({ preventScroll: true });
  window.scrollTo({ top: editorReturnScroll, behavior: 'instant' });
});
swimmerEditorDialog.addEventListener('cancel', event => {
  if (savingSwimmer) event.preventDefault();
});
swimmerEditorDialog.addEventListener('click', event => {
  if (event.target === swimmerEditorDialog) returnToSwimmers();
});

document.getElementById('cancelSwimmerBtn').addEventListener('click', returnToSwimmers);
document.getElementById('backToSwimmersBtn').addEventListener('click', returnToSwimmers);

document.getElementById('closeSwimmerPreview').addEventListener('click', () => {
  swimmerPreviewDialog.close();
});

swimmerPreviewDialog.addEventListener('click', event => {
  if (event.target === swimmerPreviewDialog) swimmerPreviewDialog.close();
});

swimmerForm.addEventListener('submit', async event => {
  event.preventDefault();
  if (savingSwimmer) return;
  const data = new FormData(swimmerForm);
  const mode = editorMode;
  const swimmerId = data.get('swimmerId');
  const name = mode === 'progress' ? editingSwimmerData?.name || 'Swimmer' : data.get('name').trim();
  const submit = swimmerForm.querySelector('[type="submit"]');
  const back = document.getElementById('backToSwimmersBtn');
  const cancel = document.getElementById('cancelSwimmerBtn');
  savingSwimmer = true;
  submit.disabled = back.disabled = cancel.disabled = true;
  submit.textContent = 'Saving...';
  swimmerEditorNotice.hidden = true;

  try {
    if (mode !== 'new' && !swimmerId) throw new Error('No swimmer selected');
    let nextStage = null;
    let assessedStage = '';
    let hasPassedAssessment = false;
    const swimmerData = { updatedBy: auth.currentUser.uid };

    if (mode !== 'progress') {
      if (hasAdditionalLesson && !financeReady) {
        throw Object.assign(new Error('Financial data is unavailable. Refresh the portal before saving a second lesson.'), { name: 'LessonValidationError' });
      }
      const parentUid = data.get('parentUid');
      const previousParents = editingSwimmerData?.parentIds || [];
      Object.assign(swimmerData, {
        name,
        parentIds: [parentUid, ...previousParents.slice(1).filter(id => id !== parentUid)],
        instructor: data.get('instructor').trim(),
        lessonDay: data.get('lessonDay').trim(),
        lessonTime: data.get('lessonTime').trim(),
        detailsUpdatedAt: serverTimestamp()
      });
      const additionalLesson = hasAdditionalLesson ? {
        instructor: data.get('additionalInstructor').trim(),
        lessonDay: data.get('additionalLessonDay').trim(),
        lessonTime: data.get('additionalLessonTime').trim()
      } : null;
      validateAdditionalLesson(swimmerData, additionalLesson);
      swimmerData.additionalLesson = additionalLesson;
    }
    if (mode !== 'details') {
      captureStageChecklist();
      let stage = data.get('stage').trim();
      assessedStage = stage;
      recordStageCompletion(stage);
      hasPassedAssessment = isStagePassed(stage, activeStageProgress);
      nextStage = hasPassedAssessment ? getNextStage(stage) : null;
      if (nextStage) {
        stage = nextStage;
        activeStageProgress[stage] = activeStageProgress[stage] || initialStageRatings(stage);
      }
      Object.assign(swimmerData, {
        stage,
        progress: calculateStageProgress(stage, activeStageProgress) ?? 0,
        stageProgress: activeStageProgress,
        stageCompletions: activeStageCompletions,
        latestNote: data.get('latestNote').trim(),
        updatedAt: serverTimestamp()
      });
    }

    const swimmerRef = swimmerId ? doc(db, 'swimmers', swimmerId) : doc(collection(db, 'swimmers'));
    const batch = writeBatch(db);
    if (mode !== 'progress' && privateReady) {
      const dateOfBirth = String(data.get('dateOfBirth') || '').trim();
      if (dateOfBirth && ageInMonths(dateOfBirth) === null) throw new Error('Invalid date of birth');
      Object.assign(swimmerData, { ageMonths: dateOfBirth ? ageInMonths(dateOfBirth) : null, ageCalculatedOn: londonDate() });
      batch.set(doc(db, 'swimmerPrivate', swimmerRef.id), {
        dateOfBirth, updatedAt: serverTimestamp(), updatedBy: auth.currentUser.uid
      }, { merge: true });
    }
    if (swimmerId) {
      batch.update(swimmerRef, swimmerData);
    } else {
      batch.set(swimmerRef, { ...swimmerData, createdAt: serverTimestamp() });
    }
    if (mode !== 'progress' && financeReady && !swimmerForm.elements.lessonType.disabled) {
      const lessonType = data.get('lessonType');
      if (!Object.hasOwn(lessonTypes, lessonType)) throw new Error('Invalid lesson type');
      const additionalLessonType = hasAdditionalLesson ? data.get('additionalLessonType') : null;
      if (hasAdditionalLesson && !Object.hasOwn(lessonTypes, additionalLessonType)) throw new Error('Invalid second lesson type');
      batch.set(doc(db, 'swimmerFinance', swimmerRef.id), {
        lessonType, additionalLessonType, updatedAt: serverTimestamp(), updatedBy: auth.currentUser.uid
      }, { merge: true });
    }
    await batch.commit();
    let refreshFailed = false;
    await loadAdminData().catch(() => { refreshFailed = true; });
    savingSwimmer = false;
    if (mode === 'progress') {
      swimmerEditorDialog.close();
    } else {
      returnToSwimmers();
    }
    const message = mode === 'details' ? `Details saved for ${name}.`
      : nextStage ? `${name} has passed ${assessedStage} and moved to ${nextStage}.`
      : hasPassedAssessment ? `${name} has passed ${assessedStage}.`
      : mode === 'new' ? `${name} has been added.` : `Progress saved for ${name}.`;
    showSwimmerSaved(message + (refreshFailed ? ' Refresh the portal to reload the list.' : ''));
  } catch (error) {
    swimmerEditorNotice.textContent = error.name === 'LessonValidationError' ? error.message : 'The changes could not be saved. Please check your connection and try again.';
    swimmerEditorNotice.hidden = false;
    swimmerEditorNotice.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  } finally {
    savingSwimmer = false;
    submit.disabled = back.disabled = cancel.disabled = false;
    submit.textContent = mode === 'details' ? 'Save details' : mode === 'new' ? 'Add swimmer' : 'Save progress';
  }
});

onAuthStateChanged(auth, async user => {
  document.getElementById('dashboardHeading').hidden = true;
  if (swimmerPreviewDialog.open) swimmerPreviewDialog.close();
  swimmerPreviewContent.replaceChildren();
  document.getElementById('swimmerCards').replaceChildren();
  currentRole = '';
  currentInstructor = '';
  attendanceRenderVersion++;
  instructorsAdminView.hidden = true;
  document.getElementById('instructorAccountList').replaceChildren();
  document.getElementById('parentAccountList').replaceChildren();
  document.getElementById('adminSwimmerList').replaceChildren();
  document.getElementById('unassignedSwimmerList').replaceChildren();
  swimmerForm.elements.parentUid.replaceChildren(new Option('Select a parent account', ''));
  document.querySelectorAll('[data-admin-only]').forEach(element => { element.hidden = true; });
  document.getElementById('classInstructorFilter').value = '';
  if (swimmerEditorDialog.open) swimmerEditorDialog.close();
  resetSwimmerEditor();
  swimmerSaveStatus.hidden = true;
  window.clearTimeout(saveStatusTimer);
  stopFinancialUpdates();
  stopInvoiceUpdates();
  invoiceReady = false;
  resettingInvoices = false;
  pendingInvoices.clear();
  invoiceCheckedIds = [];
  invoicesAdminView.hidden = true;
  ['invoiceActiveList', 'invoiceInactiveList', 'invoiceChecklistSummary'].forEach(id => document.getElementById(id).replaceChildren());
  swimmerFinance = {};
  swimmerPrivate = {};
  privateReady = false;
  financeReady = false;
  scheduleReady = false;
  financialsAdminView.hidden = true;
  document.getElementById('financialsSummary').replaceChildren();
  document.getElementById('financialsDays').replaceChildren();
  adminSwimmers = [];
  classesAdminView.hidden = true;
  document.getElementById('classList').replaceChildren();
  document.getElementById('unassignedSwimmers').replaceChildren();
  activeParentEmails = [];
  emailParents = [];
  emailDayFilter.value = '';
  emailClassFilter.replaceChildren(new Option('All classes', ''));
  ['parentDayFilter', 'parentInstructorFilter'].forEach(id => { document.getElementById(id).value = ''; });
  document.getElementById('parentTimeFilter').replaceChildren(new Option('All times', ''));
  document.getElementById('parentClassFilter').replaceChildren(new Option('All classes', ''));
  document.getElementById('emailRecipientCount').textContent = '';
  copyParentEmailsBtn.disabled = true;
  copyParentEmailsStatus.textContent = '';
  parentEmailsFallback.hidden = true;
  parentEmailsText.value = '';
  authView.hidden = Boolean(user);
  dashboardView.hidden = !user;
  parentPanel.hidden = true;
  adminPanel.hidden = true;

  if (!user) {
    if (pendingSignOutNotice) {
      showNotice(pendingSignOutNotice, 'error');
      pendingSignOutNotice = '';
    } else {
      clearNotice();
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
    return;
  }

  if (loginInProgress) {
    loginInProgress = false;
    showNotice('Signed in successfully. Welcome to the BPSwim portal.', 'success');
  } else {
    clearNotice();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  document.getElementById('dashboardGreeting').textContent = user.displayName
    ? `Welcome, ${user.displayName.split(' ')[0]}`
    : 'Swimming progress';
  document.getElementById('dashboardEmail').textContent = user.email;

  try {
    const userDocument = await getDoc(doc(db, 'users', user.uid));
    if (user.uid !== auth.currentUser?.uid) return;
    const userData = userDocument.exists() ? userDocument.data() : {};
    const role = userData.role || 'parent';
    if (userData.accountStatus === 'inactive') {
      pendingSignOutNotice = 'This account has been deactivated. Please contact BPSwim if you need access restored.';
      await signOut(auth);
      return;
    }
    currentRole = role;
    document.getElementById('dashboardHeading').hidden = role !== 'parent';
    document.querySelectorAll('[data-admin-only]').forEach(element => { element.hidden = role !== 'admin'; });
    if (role === 'admin') {
      adminPanel.hidden = false;
      showAdminView('home');
      await loadAdminData();
      watchFinancialData();
      watchInvoiceChecklist();
    } else if (role === 'instructor') {
      if (!instructors.includes(userData.instructorName)) throw new Error('Instructor not assigned');
      currentInstructor = userData.instructorName;
      adminPanel.hidden = false;
      showAdminView('classes');
      await loadInstructorData();
    } else {
      parentPanel.hidden = false;
      await loadParentSwimmers(user.uid);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  } catch (error) {
    showNotice('We could not load the portal. Please refresh the page or contact BPSwim.', 'error');
  }
});
