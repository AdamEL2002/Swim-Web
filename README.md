# Barnet Premier Swim

Static website for Barnet Premier Swim, a swimming lesson provider in Barnet, North London.

Live site: https://www.bpswim.com/

## What Is Included

- Single-page marketing site for swimming lessons
- Local SEO metadata and structured data
- Pricing, timetable, FAQ, location, WhatsApp contact, and enquiry form sections
- Web3Forms enquiry and enrolment handling
- Firebase parent portal for private swimmer progress updates
- Swim England Stage 1-7 progress checklists with instructor-only editing
- GitHub Pages custom domain support

## Editing The Site

The site is built with plain HTML, CSS, and JavaScript:

- `index.html` contains the page content and SEO metadata
- `styles.css` contains visual styling
- `script.js` contains menu, FAQ, scroll shadow, and reveal interactions
- `thanks.html` is shown after a successful form submission
- `portal.html` and `portal.js` provide the parent and instructor portal
- `firebase-config.js` connects the portal to the BPSwim Firebase project
- `firestore.rules` contains the portal's database access rules
- `images/` contains the logo and pool image

No build step is required. Open `index.html` in a browser to preview local changes.

## Deployment

The repository is ready for GitHub Pages. The `CNAME` file points the site to:

```txt
www.bpswim.com
```

If the domain changes, update `CNAME`, `robots.txt`, `sitemap.xml`, canonical links, and social metadata URLs.

## Website Forms

The contact and enrolment forms submit through Web3Forms and redirect visitors to `thanks.html`.

## Parent Portal Setup

Before inviting parents to use the portal:

1. In Firebase Authentication settings, add `bpswim.com` and `www.bpswim.com` as authorised domains.
2. In Firestore Database, open **Rules**, replace the existing rules with the contents of `firestore.rules`, and publish them.
3. In Firebase Authentication, open **Users**, add the BPSwim instructor email with a secure password, and copy the new account's User UID.
4. In Firestore, create a `users` collection and a document whose ID is that User UID. Add `displayName` and `email` as string fields, then add `role` as a string field with the value `admin`.
5. Push the website changes and sign in at `https://www.bpswim.com/portal.html` using the instructor account.

An admin creates parent accounts and chooses a temporary password to share privately. Parents can request an email password reset. Only admins manage parent accounts, contact details, swimmer details and finances. Parents can only read swimmer records linked to their own account.

## Instructor Accounts And Attendance

Publish the updated `firestore.rules` in Firebase before using these features. Pushing the website does not publish database rules.

- Admin dashboard > **Instructor accounts** creates restricted logins for Vahid, Adam, Victoria or Ikram. Share credentials privately. An instructor sees swimmers whose saved instructor exactly matches their assigned name; use Update details to correct old free-text assignments if needed.
- Instructors sign in at the same `portal.html` address and open straight into their classes. They can edit progress and take attendance, but cannot read parent emails, phone numbers, birth dates or finances. They cannot change their assigned instructor or account role.
- Manage lessons includes a lesson-date selector, individual Present/Absent buttons and Clear for correcting mistakes. Dates must match the child's lesson day and cannot be in the future. Unmarked lessons are not treated as absences.
- The five latest **recorded** lessons appear oldest to newest as green ticks/red crosses. Hovering a circle shows its date. Cancelled lessons and holidays should be left unmarked.
- Admins can expand **Attendance history** under a swimmer's name in Manage swimmers. This fetches all recorded dates only when opened.
- Phone numbers are optional and editable in Manage parents. They are stored in admin-protected parent user documents, never in swimmer records.
- Optional birth dates are stored in the admin-only `swimmerPrivate` collection. The shared swimmer document contains only an age in completed months and its calculation date. Ages refresh when an admin loads or refreshes the portal, or saves the birth date. Instructors see the saved age, with an "as of" date if it was not calculated today. No client-only design can calculate live ages from private birth dates without giving instructors those dates; a trusted scheduled backend would be needed for unattended daily refreshes.
- Attendance records use `swimmers/{swimmerId}/attendance/{YYYY-MM-DD}`. Re-marking a date replaces its status instead of duplicating the lesson. Deactivation blocks instructor access through the rules, not only the interface.

Run local checks with `node --test *.test.mjs`. The rule-contract checks assert the intended restrictions in the source; they do not replace testing the published rules or the Firebase emulator. Before inviting staff, test a restricted instructor login against your project: own classes/progress/attendance should work; parent users, private birth dates, other instructors' swimmers and finances must be denied.

## Two Lessons Per Swimmer

In Manage swimmers > Update details, use **Add lesson** to enter a second day, time, instructor and lesson type. Save details to apply it. **Remove second lesson** removes that assignment when saved, retaining the child's progress and attendance history. Existing top-level lesson fields remain lesson one, so existing swimmers need no migration. The optional `additionalLesson` map stores lesson two; its price category lives in admin-only `swimmerFinance.additionalLessonType`.

Classes, parent email selection, parent filters and swimmer filters include both assignments. Financials count each distinct lesson booking, including two on one day, but count each child only once per day. Income for each booking uses its own lesson type; rental and staff costs stay unchanged. Identical day/start-time bookings are rejected.

Second lessons have a separate `additionalAttendance` subcollection alongside the existing `attendance` records. Each class shows its own last five recorded lessons. Admin history combines both registers and labels each lesson. Instructors can access a child's progress if assigned to either lesson, but only their own class attendance. **Publish the updated Firestore rules before using second lessons**, particularly for instructor access and the new attendance register.

## Invoice Checklist

Admins can open **Invoice checklist** from the dashboard. Swimmers assigned to a valid lesson appear alphabetically in the active list; current profiles without an assigned lesson appear alphabetically under Inactive Swimmers. Removed profiles are excluded. A child with two lessons appears once. The two counters show invoiced active swimmers against all active swimmers, and invoiced current swimmers against all current swimmers.

Ticks are shared between admin accounts and saved to `invoiceChecklists/current` in Firestore, not just the current browser. Tick and untick use atomic array operations so different admins updating different swimmers do not overwrite each other. **Reset list** asks for confirmation, then clears both lists in a single database write. It does not change bookings, progress, attendance, finances, or send invoices. It is a tracking checklist, not a record of payment. Publish the updated `firestore.rules` to enable it; parent and instructor accounts cannot access this collection.
