# DocChase

DocChase is a document autopilot for small accounting, bookkeeping, and tax-prep firms. It plans the season around each client's return type and federal due date, builds a checklist the preparer can edit, reminds a client only about what is still missing, and stops when the file arrives.

![DocChase dashboard for the sample firm Oster & Lane. Twelve fictional clients, with 6 checklists complete, 16 documents outstanding, 23 reminders scheduled, and 73 days to Sam Okonkwo's March 15, 2027 S corporation due date.](docs/screenshot.png)

## What's new

This season-planning update is for tax year 2026, as the 2027 filing season opens.

- **Return-type checklists.** Adding or importing a client can use one or more return types: Individual 1040 with W-2s, 1040 + Schedule C, 1040 + Schedule E rental, S corporation 1120-S, partnership 1065, C corporation 1120, and nonprofit 990. DocChase pre-fills a starter list for that combination. The preparer can add or remove items afterward.
- **CSV Return Type column.** Import accepts `Return Type` and still reads older files that only have `Entity Type`. More than one type can be separated with a semicolon. Export writes `Return Type`, `Entity Type`, and `Due Date`.
- **JSON backups.** An older workspace backup still restores. Clients without a return type pick one up from the filing label already on the record.
- **Deadline-aware priority.** Each client gets the original federal due date for that return. **Due soon** lists open checklists by days left, then by the share of documents received. Reminders, printouts, and the client snapshot name that due date.

## Federal due dates used for tax year 2026

These are calendar-year original due dates, not extended dates. If a due date falls on a Saturday, Sunday, or District of Columbia legal holiday, the IRS moves it to the next business day. Publication 509 lists the 2027 holidays, including April 16, 2027 (District of Columbia Emancipation Day). April 15, 2027 is a Thursday, so that holiday does not move the April 15 returns.

| Return | Original due date used | Weekend or holiday adjustment |
| --- | --- | --- |
| Form 1040, including Schedule C and Schedule E | April 15, 2027 | None. April 15, 2027 is a Thursday. |
| Form 1120-S | March 15, 2027 | None. March 15, 2027 is a Monday. |
| Form 1065 | March 15, 2027 | None. March 15, 2027 is a Monday. |
| Form 1120 | April 15, 2027 | None. April 15, 2027 is a Thursday. |
| Form 990 | May 17, 2027 | May 15, 2027 is a Saturday, so the due date is the next business day. |
| Form 1041, kept for older fiduciary records | April 15, 2027 | None. April 15, 2027 is a Thursday. |

When a client has more than one return type, DocChase uses the earliest of those due dates.

IRS sources:

- Form 1040 for the 2026 return is due April 15, 2027. [Tax Topic 301](https://www.irs.gov/taxtopics/tc301), [File your tax return](https://www.irs.gov/filing/individuals/how-to-file), and the [second-quarter tax calendar](https://www.irs.gov/businesses/small-businesses-self-employed/second-quarter-tax-calendar).
- Form 1120-S and Form 1065 for calendar year 2026 are due March 15, 2027. [First-quarter tax calendar](https://www.irs.gov/businesses/small-businesses-self-employed/first-quarter-tax-calendar), [Publication 509 (2027)](https://www.irs.gov/publications/p509), and the [2026 Instructions for Form 1065](https://www.irs.gov/pub/irs-dft/i1065--dft.pdf) draft, which states that calendar-year partnerships may timely file 2026 returns by March 15, 2027.
- Form 1120 for calendar year 2026 is due April 15, 2027. [Second-quarter tax calendar](https://www.irs.gov/businesses/small-businesses-self-employed/second-quarter-tax-calendar) and [Publication 509 (2027)](https://www.irs.gov/publications/p509).
- Form 990 for a December 31 year is generally due May 15, and a Saturday, Sunday, or legal holiday moves the date to the next business day. [Return due dates for exempt organizations](https://www.irs.gov/charities-non-profits/return-due-dates-for-exempt-organizations-annual-return). The [second-quarter tax calendar](https://www.irs.gov/businesses/small-businesses-self-employed/second-quarter-tax-calendar) lists May 17, 2027 for Forms 990, 990-EZ, 990-PF, and 990-N for years ending December 31, 2026.
- Form 1041 for calendar-year estates and trusts is due April 15, 2027. [Second-quarter tax calendar](https://www.irs.gov/businesses/small-businesses-self-employed/second-quarter-tax-calendar).
- Weekend and holiday rule, and the 2027 District of Columbia holidays: [Publication 509 (2027)](https://www.irs.gov/publications/p509).

DocChase does not apply disaster postponements, fiscal-year dates, or a filing extension. Those stay with the preparer.

## Pain point

Before and during tax season, a small firm loses days to document collection. The organizer is often the same long list for every client. Files show up by email, text, a portal, and the front desk. Someone sends reminders by hand, then answers the call asking whether the W-2 or the K-1 arrived. That work peaks in March and April, which is when preparers are already the scarce resource. Partnership and S corporation files are due a month before most individual returns, so a single April 15 countdown hides the clients who should be chased first.

A practitioner account of the same busy-season pattern — generic checklists, documents in every channel, manual reminders, and status calls — is here: [Automate tax-season document collection](https://www.bechosenagency.com/insights/automate-tax-season-document-collection/).

## Target users

Accounting, bookkeeping, and tax-prep firms of about 1 to 30 people. The day-to-day user is the preparer, bookkeeper, or office manager who currently keeps the outstanding-document list in a spreadsheet and an inbox. DocChase covers the request, the chase, and the handoff into preparation. It does not prepare or file the return.

## Why it's fundable now

Firms are being funded for software that sits inside the practice and goes after missing paperwork, and the staffing math makes that operational work harder to cover with more people.

- On November 5, 2026, Kabilio raised a €10 million seed for an AI agent inside accounting firms that pulls invoices from client emails and chases missing paperwork. [Dealroom](https://dealroom.co/news/169824-kabilio-raises-10m-to-put-an-ai-agent-inside-accounting-firms/).
- On November 26, 2026, nextesy closed a $10.4 million seed for an AI business platform for SMEs and fiduciaries. The announcement reports 2,000+ customers. [Swisscom Ventures](https://ventures.swisscom.com/nextesy-closes-usd-10-4-million-seed-round-swisscom-ventures-leads-financing-of-zurich-ai-startup/).
- In the AICPA PCPS CPA Firm Top Issues Survey, almost all firm sizes listed finding qualified staffing as a leading concern. [AICPA & CIMA](https://www.aicpa-cima.com/resources/article/steps-to-small-firm-success-in-2026).
- In MarkosWeb's classification of the Y Combinator Fall 2026 batch, vertical AI agents are about 27.4% of the classified batch. [MarkosWeb](https://www.markosweb.com/startup-ideas/batch/f26).
- The practitioner write-up linked above is the operating picture those products are walking into: collection is still a manual loop of generic lists, scattered files, hand-sent reminders, and status calls.

DocChase is the narrower wedge inside that: the per-client checklist, the reminder that lists only the gap, and the pipeline from requested to filed, for a firm that is too small to staff a document desk.

## How to run

There is no build step and no server. Pages are static HTML, CSS, and JavaScript. State stays in `localStorage` in the browser.

**On this computer.** Open `index.html` from the repository root. The app is `app/index.html`. A generated client checklist is `client/index.html`. Relative links also work from `file://`.

**On GitHub Pages,** from the repository root of `main`:

- Marketing site: https://shelly6243346.github.io/docchase/
- App: https://shelly6243346.github.io/docchase/app/
- Client checklist: https://shelly6243346.github.io/docchase/client/

Relative links also work under `/docchase/`, `/docchase/app/`, and `/docchase/client/`. A client checklist URL without a valid `#d=` snapshot shows a fallback and a link back to the marketing site.

The app opens on a sample firm, Oster & Lane, with twelve fictional clients. A banner on every screen reads “Sample data — fictional clients for demonstration” and includes **Set up your firm**. That flow asks for the firm name, optional firm reply-to email, tax year (default 2026), filing deadline (default April 15, 2027), and preparer names, then either starts from an empty client list or keeps the sample clients. Afterward the banner is hidden and the firm name is shown in the sidebar. **Reset demo data** in Settings, and on an empty client list, restores Oster & Lane.

On Clients, **Add client** opens a form for Client Name, Email, one or more Return types, Preparer, and optional starting missing docs. If those docs are blank, the checklist is built from the selected return types for the firm's tax year. **Import CSV** reads `Client Name`, `Email`, `Return Type` or `Entity Type`, `Preparer`, and optional `Missing Docs` (semicolon-separated). A sample file is generated in the import window, and rows are previewed before they are added. If Missing Docs is blank, the checklist is built from the return type. **Export CSV** downloads `docchase-missing-docs-YYYY-MM-DD.csv` with return type, due date, stage, received and total counts, completion, and the missing documents.

**Due soon** lists clients who still owe documents, soonest federal due date first. Each row shows days left and the percent of documents received. Clients can also be sorted that way.

On a client's page, **Edit client** changes the name, email, return types, and preparer. Changing the return type updates the due date and leaves the checklist as it is. **Delete client** asks for confirmation first. The checklist can add a custom document (label or form, plus an optional payer or source) and remove an item. Stage, received counts, and scheduled reminders update immediately. **Copy client link** and **Preview client view** open `client/index.html#d=…`, a branded page with only that client's snapshot: firm name, tax year, federal due date, still-needed items, and received items. The page can open a `mailto:` draft to the firm reply-to email, or with a blank recipient if none is set. It does not upload files.

On a client and on Reminders, **Copy reminder** puts the note on the clipboard and **Open in Email** opens a `mailto:` draft. Both list only documents still missing, and both name the federal due date. The subject is `Missing <tax year> tax documents — <firm name>`. A checkbox, on by default, includes the client checklist link in that note. **Print / Save PDF** on the staff client page and on the client-facing page uses the browser print dialog. DocChase still does not send email or text itself.

Settings can store an optional firm reply-to email, **Download backup (.json)**, and **Restore from backup (.json)**. Restore checks the JSON shape and asks before it overwrites this browser's workspace.

The marketing waitlist (name, email, firm name, firm size) is stored separately in this browser and is not emailed anywhere. Prices on the site are marked “Hypothetical pricing for illustration.”

## Next steps

- Let a preparer mark a client as extended, and show the extended due date beside the original date without treating the extension as extra time to collect payment.
- Add fiscal-year due dates. Today's dates are the calendar-year original due dates for tax year 2026.
- Replace the rule-based file-name classifier with a model that reads the document, and keep a person in the loop when confidence is low or the tax year does not match.
- Send the reminder from DocChase by email and text, with the same stop rule already used in the draft: nothing goes out once the checklist is complete. Today the preparer copies the note or opens it in their own email program.
- Give each client a live upload link that writes status back after a file arrives. Today's client page is a static snapshot in the URL. The preparer still marks documents received after the files come in by email or another channel the firm already uses.
- Write status back to the portal or tax software the firm already uses.
- Review security, retention, and preparer access before any real client file is stored. A CSV roster, a JSON backup, or a checklist snapshot in a URL is not a filing system. Anyone who has the client link can read the names of documents on that snapshot.
- Run one filing season with a handful of design partners in the 1–30 person range and keep the pipeline stages honest against how those offices actually work.
