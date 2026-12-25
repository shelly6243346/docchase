# DocChase

DocChase is a document autopilot for small accounting, bookkeeping, and tax-prep firms. It builds a checklist from last year's profile, reminds a client only about what is still missing, and stops when the file arrives.

![DocChase dashboard for the sample firm Oster & Lane. Twelve fictional clients, with 6 checklists complete, 16 documents outstanding, 23 reminders scheduled, and 118 days to the April 15, 2027 deadline.](docs/screenshot.png)

## Pain point

Before and during tax season, a small firm loses days to document collection. The organizer is often the same long list for every client. Files show up by email, text, a portal, and the front desk. Someone sends reminders by hand, then answers the call asking whether the W-2 or the K-1 arrived. That work peaks in March and April, which is when preparers are already the scarce resource.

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

On Clients, **Add client** opens a form for Client Name, Email, Entity Type (1040, Schedule C, 1120-S, 1065), Preparer, and optional starting missing docs. If those docs are blank, the checklist is built from the entity type. **Import CSV** reads `Client Name`, `Email`, `Entity Type`, `Preparer`, and optional `Missing Docs` (semicolon-separated). A sample file is generated in the import window, and rows are previewed before they are added. If Missing Docs is blank, the checklist is built from the entity type (1040, Schedule C, 1120-S, 1065, and a few common synonyms). **Export CSV** downloads `docchase-missing-docs-YYYY-MM-DD.csv` with stage, received and total counts, completion, and the missing documents.

On a client's page, **Edit client** changes the name, email, entity type, and preparer. **Delete client** asks for confirmation first. The checklist can add a custom document (label or form, plus an optional payer or source) and remove an item. Stage, received counts, and scheduled reminders update immediately. **Copy client link** and **Preview client view** open `client/index.html#d=…`, a branded page with only that client's snapshot: firm name, tax year, filing deadline, still-needed items, and received items. The page can open a `mailto:` draft to the firm reply-to email, or with a blank recipient if none is set. It does not upload files.

On a client and on Reminders, **Copy reminder** puts the note on the clipboard and **Open in Email** opens a `mailto:` draft. Both list only documents still missing. The subject is `Missing <tax year> tax documents — <firm name>`. A checkbox, on by default, includes the client checklist link in that note. **Print / Save PDF** on the staff client page and on the client-facing page uses the browser print dialog. DocChase still does not send email or text itself.

Settings can store an optional firm reply-to email, **Download backup (.json)**, and **Restore from backup (.json)**. Restore checks the JSON shape and asks before it overwrites this browser's workspace.

The marketing waitlist (name, email, firm name, firm size) is stored separately in this browser and is not emailed anywhere. Prices on the site are marked “Hypothetical pricing for illustration.”

## Next steps

- Replace the rule-based file-name classifier with a model that reads the document, and keep a person in the loop when confidence is low or the tax year does not match.
- Send the reminder from DocChase by email and text, with the same stop rule already used in the draft: nothing goes out once the checklist is complete. Today the preparer copies the note or opens it in their own email program.
- Give each client a live upload link that writes status back after a file arrives. Today's client page is a static snapshot in the URL. The preparer still marks documents received after the files come in by email or another channel the firm already uses.
- Write status back to the portal or tax software the firm already uses.
- Review security, retention, and preparer access before any real client file is stored. A CSV roster, a JSON backup, or a checklist snapshot in a URL is not a filing system. Anyone who has the client link can read the names of documents on that snapshot.
- Run one filing season with a handful of design partners in the 1–30 person range and keep the pipeline stages honest against how those offices actually work.
