# BloodLink Graduation Project Book Implementation Plan

**Phase:** Analysis and planning only  
**Project:** BloodLink  
**Academic year:** 2026/2027  
**Institute:** Higher Institute for Advanced Studies — Katameya  
**Department:** Business Information Systems  
**Supervisor:** Dr. Atef Raslan  
**Teaching Assistant:** Nader Mamdouh

## Purpose and scope

This plan maps the supervisor's reference book to a BloodLink graduation book. The reference document determines the chapter order and section types; the current BloodLink repository determines the technical content. The final book must use original BloodLink explanations and current project evidence. No Infant Link descriptions, Flutter/Dart code, screenshots, or diagrams are to be reused.

The proposed narrative and screenshots cover the Patient and Hospital experiences. They do not document the platform administration interface. The book will distinguish code that exists from integrations or runtime behavior that still need confirmation. No final DOCX or PDF is being produced in this phase.

## 1. Reference book structure and findings

### Observed section order

The document's own contents table and section headings establish this sequence. The page numbers below are the reference book's pagination only; they are not targets for BloodLink pagination.

| Order | Reference section | Template contents and observed pagination |
|---|---|---|
| 1 | Cover | Institute identity, Business Information Systems, mobile application project title, five numbered student slots, supervisor/assistant, academic year |
| 2 | Table of contents | Two-column contents table; 17 rows including chapter and subsection entries |
| 3 | Dedications and acknowledgments | Dedication followed by multiple acknowledgments |
| 4 | Project abstract | “مستخلص المشروع” followed by a multi-paragraph Arabic summary |
| 5 | Chapter One — System Analysis | Mobile applications introduction (p. 11); project introduction (p. 12); importance (p. 13); objectives (p. 14); similar applications (p. 15); diagrams (p. 17); application map (p. 19) |
| 6 | Chapter Two — System Design and Development | Programs/tools (p. 21); application screens (p. 25); project code examples (p. 31) |
| 7 | Future enhancements | “الآفاق المستقبلية” (listed at p. 55) |
| 8 | References | “المراجع” after future enhancements |

Chapter One's diagrams subsection presents ERD, relational schema, then application map. Chapter Two presents software/tools before screen illustrations and code. The future-enhancements section precedes references.

### Template properties and reusable conventions

- The DOCX has one portrait section, approximately 9.4 × 11.1 inches with 1-inch margins. The final BloodLink book should use the requested A4 page size instead.
- The document contains two tables: a cover-layout table and the contents table. Its paragraph formatting relies heavily on the Normal style rather than a semantic heading hierarchy; the new book should use real Word Heading 1/2/3 styles so the contents can be generated and updated automatically.
- The reference uses a formal academic cover, Arabic explanatory prose, English technical terms, diagrams, screen images with section labels, long source-code examples, and a URL list for references. Preserve these section types and their order while modernizing their presentation.
- The DOCX package contains 22 media files, including its institute mark, official/administrative portraits, old project diagrams, Flutter/Dart/Android Studio/Visual Studio Code marks, and six Infant Link screen images. Those old application images and diagrams are not BloodLink assets and must not be reused.
- The reference cover has five numbered student placeholders. The names used for BloodLink must come from the existing BloodLink report/team records and be confirmed before final publication; no reference-document names or unrelated officials should be copied.

### Inspection limitation

The reference DOCX text, table contents, package media, dimensions, and embedded-image thumbnails were inspected. Full-page rendering was not available in this session: the bundled DOCX renderer could not find LibreOffice, and the installed Word session is in read/print-only licensing mode. Exact final pagination and visual conventions therefore need a rendered-page review during the later book-production phase. No change was made to the reference DOCX.

## 2. BloodLink repository analysis

### Verified project technologies

The current package and source identify:

- React Native 0.88 with Expo SDK 58.
- TypeScript 5.9 and Expo Router 58.
- Supabase JS with PostgreSQL, Supabase Auth, private Storage, and Realtime.
- Expo modules for file selection, location, notifications, image manipulation, and browser-based OAuth.
- A Leaflet map in a React Native WebView using OpenStreetMap tiles/data for the Patient nearby-facilities experience.
- A Supabase Edge Function that calls Gemini for the Medical AI Assistant; the Gemini key is configured server-side, not in the mobile bundle.
- EAS profiles and Firebase Android configuration for native push setup.

The reference's Dart, Flutter, Google Maps, child-care booking, and Infant Link technology descriptions do not describe the current application and must be replaced.

### Patient functionality

| Feature | Evidence and book treatment |
|---|---|
| Patient account access | Email/password registration and sign-in, confirmation/recovery links, and Patient-only Google OAuth logic exist in `src/context/AuthContext.tsx`, `app/auth/`, and `app.json`. Explain the role-aware flow. Report Google and email-link behavior as runtime-verified only after a current-device test. |
| Home and profile | Home, profile, edit-profile, and settings screens exist in `src/features/patient/PatientScreens.tsx`; profile media uses `src/components/ProfilePicture.tsx`, `src/services/profileMedia.ts`, and `src/context/ProfileMediaContext.tsx`. |
| Blood requests | The Patient form, request list, detail/tracking, history, and cancellation UI exist in `PatientScreens.tsx` and the Expo Router routes. Creation uses `createPatientRequest` and the `create_blood_request` RPC in `src/services/bloodlinkApi.ts` and the workflow migration. A request targets an approved BloodLink facility; units, blood group, urgency, optional needed time, and optional report are the relevant model fields. |
| Maps and nearby facilities | `app/(patient)/(tabs)/map.tsx` routes to `NearbyHospitalsScreen`; `src/services/nearbyHospitals.ts` calls the authenticated `nearby-hospitals` Edge Function. The interface distinguishes BloodLink partners from external OpenStreetMap facilities. Only an eligible, approved BloodLink partner is request-capable; external facilities are information/directions-only. Dataset freshness and deployed search behavior require a current environment check. |
| Medical Assistant | `MedicalAssistantScreen` in `PatientScreens.tsx`, `src/services/medicalAiAssistant.ts`, and `supabase/functions/medical-ai-assistant/index.ts` implement chat and report extraction flow. Reports are selected/uploaded to private storage, processing requires consent, extraction returns evidence alongside supported fields, and the user reviews the result. It must be described as non-diagnostic; it does not automatically submit a request. Extraction quality and supported formats should be demonstrated only with tested files. |
| Notifications | Patient inbox, read/unread state, unread indicators, foreground refresh, and user-specific Realtime subscriptions are implemented in `AppDataContext.tsx`, `bloodlinkApi.ts`, and the Patient screens. Push-token registration/outbox/dispatcher code also exists, but end-to-end delivery is not established by local source alone; do not describe push delivery as fully working without current device and deployment evidence. |

### Hospital functionality

| Feature | Evidence and book treatment |
|---|---|
| Registration and verification | Hospital application, pending state, and existing-account completion are implemented in `HospitalScreens.tsx`, `app/hospital/`, `AuthContext.tsx`, and the hospital verification migration/RPCs. Describe the Hospital applicant journey and its pending/approved access states, not the platform administration interface. |
| Dashboard and incoming requests | Hospital dashboard, request queue, detail, accept/reject, and completion screens exist in `HospitalScreens.tsx` and `app/(hospital)/`. Operations go through authorized RPCs in `bloodlinkApi.ts`. Show patient data minimization as implemented behavior only if confirmed by the selected current screens and policies. |
| Inventory | Manual inventory entry, adjustment, reservation, release, transaction history, and request-linked completion logic are present in `HospitalScreens.tsx`, `bloodlinkApi.ts`, and workflow SQL. The book must say that inventory is manually recorded; it is not synchronized with a real blood bank or laboratory system. |
| Map, profile, notifications, settings | The Hospital map screen uses an illustrative map preview, not live facility tracking. Profile/edit-profile and notification/settings routes exist. Hospital inbox and unread/realtime behavior are implemented in shared data/services. |

### Completion-status vocabulary for the book

Use these labels in editorial notes and testing evidence, not as unsupported claims in the final prose:

1. **Implemented in source:** a route, UI, service, or migration contains the behavior.
2. **Needs environment/device verification:** behavior depends on deployed Supabase configuration, external provider credentials, permissions, an installed APK, or a current end-to-end test.
3. **Not implemented or intentionally illustrative:** the current interface says it is unavailable, uses a static preview, or lacks the integration.

The existing `docs/graduation/BloodLink-Feature-Verification.md` is a useful test-status source, but the final author must reconfirm its claims against the current branch and device before calling a feature complete.

## 3. Database and system-diagram plan

### Schema evidence

Use the local SQL migrations as the source of truth for identifiers, column names, keys, enums, RLS boundaries, and RPC behavior. The core application model includes:

- `public.user_profiles` linked one-to-one to `auth.users` by profile ID.
- `public.hospitals`, `public.hospital_staff_memberships`, and `public.hospital_verification_requests` for the Hospital applicant/facility relationship and verification state.
- `public.blood_requests`, `private.blood_request_owners`, `public.blood_request_details`, and `public.request_status_history` for request data, protected Patient ownership, additional details, and status history.
- `public.blood_inventory`, `public.inventory_reservations`, and `public.inventory_transactions` for manually managed facility stock and request reservations.
- `public.notifications` and `public.medical_report_metadata` for in-app notices and private report metadata.
- `public.osm_hospitals` as a separate external-data directory with no application-hospital foreign-key relationship.

The migrations also define import/worker/mobile-push support tables. The book's domain diagrams should include only tables needed to explain Patient/Hospital behavior, and explicitly label any omitted operational tables as outside the diagram's scope. Do not imply that OSM facilities are BloodLink partners. Do not draw relationships based on similar column names; follow actual `REFERENCES` constraints and note any application-level checks separately.

### Diagrams to prepare

1. **ERD:** Patient/Hospital domain entities, actual PK/FK relationships, optionality/cardinality justified by constraints, and a separate/unlinked OSM facility entity. Use existing `docs/database-project-report/BloodLink_ER_Diagram.svg` as an audit source only; it currently covers broader system/admin/worker material and should not be pasted into the book unchanged under this scope.
2. **Relational schema:** Table boxes with exact schema-qualified identifiers, selected fields, PK/FK markers, enum/check/unique constraints, and clear private-schema labeling. Base the new scoped presentation on `docs/database-project-report/BloodLink_RS_Diagram.svg` and migrations, not on the old Infant Link diagram.
3. **Application navigation map:** Reconstruct the Patient and Hospital routes from `app/`, each role layout, and `src/features/`. Show authentication/registration, role entry, Patient tabs and detail/form routes, Hospital tabs and request/detail routes, and notifications/settings/profile. Do not include privileged platform-management screens.

Before finalizing each diagram, compare every label and relationship against all applicable migration definitions and verify legibility at the intended printed size.

## 4. Section-by-section BloodLink content map

| Book section, in reference order | BloodLink replacement content | Repository evidence | Planned visuals | Actual code examples |
|---|---|---|---|---|
| Cover | BloodLink project title; institute and department identity; academic year; five students; supervisor and teaching assistant. Use the official institute logo at `docs/database-project-report/institute-logo.png` and the BloodLink mark only as a restrained secondary brand element. | `docs/database-project-report/institute-logo.png`; existing BloodLink report cover `docs/database-project-report/BloodLink_Database_Project_Report_2026-2027.pdf`; user-supplied academic details. | Clean A4 cover, aligned institute mark, project title, team and academic metadata. | None. |
| Table of contents | Automatically generated Arabic/English contents matching the template's chapter/subsection order. | Final Word Heading styles and section outline. | No screenshot; Word-generated TOC field. | None. |
| Dedications | Original, team-approved dedication text in Arabic. Do not copy the reference's wording or named recipients. | Team-provided text. | Typographic page, no unrelated portrait. | None. |
| Acknowledgments | New Arabic acknowledgments for the institute, Dr. Atef Raslan, Teaching Assistant Nader Mamdouh, and any other recipients explicitly confirmed by the team. | Academic details in the request; existing report cover for current staff labels. | Simple, consistent acknowledgment layout. | None. |
| Project abstract | Concise Arabic abstract: coordination problem, Patient/Hospital roles, request lifecycle, manual inventory boundary, privacy/security approach, and implemented technologies. Avoid claims of medical benefit or guaranteed blood availability. | `README.md`; `docs/graduation/BloodLink-Full-Documentation-AR.md`; `BloodLink-Feature-Verification.md`; `src/features/`; migrations. | Optional one-page system summary figure if approved. | None. |
| Chapter One title — System Analysis | Introduce the system analysis chapter and user problem. Keep the original chapter order. | README, full Arabic documentation, feature verification, actual source. | Chapter opener. | None. |
| Introduction to Mobile Applications | General academic context for mobile applications, role-based services, location, cloud backends, and privacy; write as sourced background rather than project claims. | No application source is evidence for general theory; use current primary/official references in final book. | Optional small architecture overview. | None. |
| Project Introduction | Explain BloodLink's Patient request and Hospital response lifecycle, with clear scope and limitations. | `PatientScreens.tsx`, `HospitalScreens.tsx`, `bloodlinkApi.ts`, workflow migrations. | Simple verified lifecycle diagram. | `createPatientRequest` / `create_blood_request` call. |
| Project Importance | Frame the project as improving organization and traceability of requests in the prototype. Avoid unsourced statistics and claims that it replaces emergency or clinical services. | Feature screens and request/status model; cite outside evidence for broader claims. | Problem-to-system summary. | None. |
| Project Objectives | Objectives traceable to implemented behavior: role-separated access, request creation/tracking, Hospital response, manual inventory records, facility discovery, and reviewed report assistance. Label objectives that are not complete as future work instead. | `AuthContext.tsx`, Patient/Hospital screens, `bloodlinkApi.ts`, migrations, `NearbyHospitalsScreen.tsx`, AI service. | Numbered objectives or a compact matrix. | No new examples beyond the chapter snippets. |
| Similar Applications | Compare only verified, relevant blood-request or donation coordination products. Research each product from its official source at final-book time; state comparison criteria and avoid invented feature claims. | No repository evidence; needs external source research and advisor/team approval of products. | Comparison table with citations. | None. |
| ERD and relational schema | Explain the scoped Patient/Hospital entities, keys, constraints, ownership separation, and workflow history. Describe private/worker infrastructure only when needed for the reader's understanding. | `supabase/migrations/*.sql`; existing BloodLink ERD/RS SVGs. | New scoped ERD and RS diagrams, vector-first and print-tested. | Optional short schema/RPC snippet only if useful. |
| Application map | Explain verified Patient and Hospital route flows and role gates, distinct from any Figma prototype path that is absent in current source. | `app/_layout.tsx`, `app/(patient)/_layout.tsx`, `app/(patient)/(tabs)/_layout.tsx`, Hospital equivalents, route files. | Patient/Hospital navigation map. | `app/(patient)/_layout.tsx` role redirect or route entry excerpt. |
| Chapter Two title — System Design and Development | Introduce implementation architecture and separate mobile client, Supabase services, and external integrations. | `app/_layout.tsx`, `src/context/`, `src/services/`, `supabase/functions/`, migrations. | Architecture block diagram. | None. |
| Technologies and tools | Explain the verified Expo/React Native/TypeScript/Supabase/PostgreSQL stack and the uses/limits of Leaflet/OSM and Gemini. Treat Expo Push/Firebase as configured infrastructure with delivery status pending proof. | `package.json`, `app.json`, `app.config.ts`, `src/services/supabase.ts`, Supabase functions/migrations, feature verification. | System architecture and technology table. | `src/services/supabase.ts` with environment values omitted. |
| Application screens | Present a curated series of authentic Patient and Hospital screenshots with figure numbers, concise explanations, and consistent crops. Do not use reference-document screenshots, avatars as real users, or illustrative Hospital map previews as live-map proof. | Expo routes and screens; current device capture required. | Patient and Hospital figures listed in §5. | Each caption describes visible behavior only. |
| Source code examples | Preserve the template's source-code section but use short, readable, real BloodLink TypeScript/TSX/SQL excerpts. Annotate each snippet's role and security boundary. | Exact files listed in §7. | Code listings with IDs and captions. | Select 6–8 excerpts from the actual code; no secrets or live credentials. |
| Future enhancements | Propose only unimplemented or unverified work, clearly separated from current functionality: verified push delivery, stronger external system interoperability, language/accessibility expansion, dataset freshness operations, and expanded device testing. Final priorities require team/advisor approval. | Feature verification; current routes/config; OSM import notes. | Roadmap table by objective, dependency, and test. | No future-code examples. |
| References | Replace Flutter/Dart/Google Maps/old tool URLs with traceable sources for React Native, Expo, TypeScript, Supabase/PostgreSQL, OpenStreetMap/ODbL, Leaflet, and Gemini, plus any sources used in the similar-app comparison. | `package.json`, migrations, official sources researched at final-book time. | Consistent numbered bibliography. | None. |

## 5. Required BloodLink screenshots

No genuine application screenshot set was found in `assets/`. Existing images are branding, profile placeholders, or a map preview; they are not proof of real screen behavior. Capture screens from a current installable BloodLink build using test accounts and non-sensitive data. Do not show API keys, emails, patient identity, medical-report content, or real request identifiers.

### Patient capture list

1. Patient sign-in and registration/confirmation state.
2. Patient home dashboard with no personal data.
3. Create blood request form, including the step transition if displayed by the current app.
4. Request review/confirmation and resulting reference/status.
5. My Requests list and request detail/status history (use a controlled test request).
6. Nearby Hospitals map with separate partner/external labels, attribution, and selected-facility card. Capture external data only if the current dataset/search succeeds.
7. Medical Assistant chat, consent prompt, private report list, and reviewed extraction result using a synthetic report. Hide all report details in the published screenshot unless the synthetic nature and safe disclosure are approved.
8. Patient notifications and profile/settings only if page budget supports them.

### Hospital capture list

1. Hospital registration and Verification Pending screen.
2. Hospital dashboard.
3. Incoming request queue and one request detail, with a test account and no patient-identifying detail.
4. Accept/reject/fulfillment state and inventory reservation visible in a synthetic end-to-end scenario.
5. Manual inventory list/adjustment and transaction history.
6. Hospital profile and notifications if representative and visually useful.

Each screenshot should be captured at a consistent device size, cropped without altering displayed data, numbered in reading order, and accompanied by an Arabic caption plus a brief functional description. Record device model, Android version, app build/version, and test date in the production log, not overlaid on the image unless required.

## 6. Required diagrams

1. **Patient/Hospital ERD:** include exact entities and relationship cardinalities supported by the migrations. Show the protected Patient-owner relation separately from hospital request routing. Keep external OSM facilities disconnected from BloodLink partner hospitals.
2. **Patient/Hospital relational schema:** use schema-qualified exact table/column identifiers and actual PK/FK/unique/check constraints. Maintain a readable table-size/diagram split rather than shrinking labels.
3. **Patient/Hospital navigation map:** derive from Expo Router file structure and role guards; include routes for auth, registration/pending, tab roots, forms, details, notifications, profile, and settings as found in source.
4. **Request lifecycle:** Patient submits to selected eligible partner → Hospital responds → inventory can be reserved/released → fulfillment → Patient tracking. Use only states/actions present in migrations; distinguish cancellation and rejection paths.
5. **Optional architecture diagram:** mobile app → Supabase Auth/Data/Storage/Realtime/Edge Functions → external Gemini and OpenStreetMap/Expo Push services. Mark external dependencies and avoid showing secrets or implying that unverified push delivery is live.

## 7. Recommended real code examples

The final book should include concise excerpts, not full files. Before copy, confirm each snippet still matches the current branch and remove unrelated lines.

| Listing | Source | What it demonstrates | Safety/editing rule |
|---|---|---|---|
| 1. Supabase client initialization | `src/services/supabase.ts` | Public configuration, persisted session, and mobile auth options | Show variable names only; never show `.env` values, anon/publishable credentials, or service-role secrets. |
| 2. Role-aware authentication and routing | `src/context/AuthContext.tsx`; `app/(patient)/_layout.tsx`; `app/(hospital)/_layout.tsx` | Restored session, database role resolution, and protected role entry | Omit OAuth credentials, tokens, personal user data, and non-book roles/administration detail. |
| 3. Patient request submission | `src/features/patient/PatientScreens.tsx`; `src/context/AppDataContext.tsx`; `src/services/bloodlinkApi.ts` | Form-to-service-to-`create_blood_request` flow | Use a synthetic example only; explain that the RPC owns authoritative validation. |
| 4. Request tracking and Realtime | `src/services/bloodlinkApi.ts`; `src/context/AppDataContext.tsx` | Request/status-history loading, user-filtered subscriptions, refresh/error handling | Do not imply realtime delivery is guaranteed under network loss. |
| 5. Hospital response and inventory reservation | `src/features/hospital/HospitalScreens.tsx`; `src/services/bloodlinkApi.ts`; `supabase/migrations/20261019000100_bloodlink_core_workflows.sql` | Authorized response RPC, reservation, release/fulfillment relationship | Select the smallest excerpt that shows server-side transaction boundaries; do not imply the manually entered stock is external/live inventory. |
| 6. Nearby facility lookup | `src/features/patient/NearbyHospitalsScreen.tsx`; `src/services/nearbyHospitals.ts`; `supabase/functions/nearby-hospitals/index.ts` | Location permission, OSM result presentation and partner/external distinction | Remove precise coordinates, logs, API response payloads, and any location identifiers. |
| 7. Private report handling and AI call | `src/services/bloodlinkApi.ts`; `src/services/medicalAiAssistant.ts`; `supabase/functions/medical-ai-assistant/index.ts` | Private upload/metadata, explicit consent, ownership check, evidence-backed extraction request | No report contents, personal data, Gemini key, JWT, or raw storage path. Emphasize human review and no automatic request submission. |
| 8. In-app notifications | `src/services/bloodlinkApi.ts`; `src/context/AppDataContext.tsx` | User-scoped inbox, read/unread, Realtime refresh | Show only synthetic title/body. Push delivery should be a separate verified status, not inferred from this example. |

## 8. Proposed visual design

- **Page system:** A4 portrait, print-safe 20–25 mm margins, with landscape A4 diagram pages only where needed. Keep body, caption, table, code, and heading styles consistent. Use page breaks deliberately at chapters and avoid orphan headings.
- **Academic identity:** place `docs/database-project-report/institute-logo.png` prominently and cleanly on the cover. Use the institute's official name and the BloodLink title/team/supervisor information. Keep the institute mark undistorted. Use the red BloodLink mark sparingly; use teal as the principal content accent because the in-app system uses `#0F766E`.
- **Typography:** choose an Arabic font with reliable shaping and embedded/exportable glyphs (for example, a verified Noto Naskh/Sans Arabic family) paired with a readable Latin face. Confirm availability and print rendering before committing. Arabic paragraphs should be RTL; English identifiers and code should be isolated as LTR runs.
- **Chapter hierarchy:** semantic Word styles for title, chapter, section, subsection, body, caption, table text, and code. Avoid manually typed heading numbers where Word numbering can be stable.
- **Arabic lists:** use native RTL paragraph direction, right-side markers, hanging indents, fixed marker/text gap, and line wrapping under the text block. Visually inspect mixed Arabic/English identifiers.
- **TOC and numbering:** Word-generated automatic TOC based on heading levels; automatic page numbers, figure/table captions, and cross-references. Update fields before PDF export and check all references afterward.
- **Figures:** numbered Arabic captions; consistent image width, alignment, border treatment, and source/verification note. Preserve diagram vector quality where the DOCX/PDF path supports it.
- **Code:** LTR blocks in a readable monospace font, around 8.5–9.5 pt depending on line length; restrained syntax colors with high contrast in grayscale; line breaks at safe boundaries; listing title and file path above each example. Never include secrets or real patient records.
- **Tables:** repeat header rows when split, use deliberate column widths and avoid dense prose in cells. Put only comparison/data/mapping content in tables.
- **Print check:** review grayscale contrast, font embedding, image resolution, hyperlinks, page numbers, margins, and binding-side clearance.

## 9. Missing information, assets, and confirmations

1. **Student names:** the existing BloodLink database report cover lists Ziad Ahmed El Sayed, Omar Hany Ali, Ziad Samy, Omnia Nasser, and Norhan Ahmed in that order. Confirm exact Latin spelling, Arabic forms, and order against the team before final printing. The reference DOCX contains only five numbered placeholders.
2. **Official institute name:** the user-supplied English form is “Higher Institute for Advanced Studies — Katameya”; the existing report uses a slightly different punctuation/rendered form. Confirm the official English and Arabic names, department wording, and logo lockup.
3. **Acknowledgment text:** provide or approve dedication/acknowledgment wording and confirm whether anyone beyond Dr. Atef Raslan and Teaching Assistant Nader Mamdouh should be named. Do not carry over Infant Link's dean, board, or other named recipients.
4. **Screenshots:** capture current Patient and Hospital app screens on a known build/device with synthetic data. No genuine BloodLink screen captures were found in `assets/`; the reference DOCX's six phone screenshots are Infant Link and must be discarded for this book.
5. **Runtime evidence:** reconfirm the working request lifecycle, auth/deep links, report extraction, maps/dataset, Realtime, and push delivery on the intended current build. Local source or migration files do not prove remote deployment or current-device behavior.
6. **Similar applications:** choose comparison products and provide current official product sources. Do not copy the reference's childcare-app comparisons or invent competitors/features.
7. **Future-work priorities:** the team/advisor should approve which real gaps to present as future enhancements. Clearly separate possible enhancements from implemented features.
8. **References style:** confirm any institute-required citation format. The template's reference list is URL-oriented; a consistent numbered academic bibliography with access dates is recommended if no formal style is mandated.
9. **Visual render tooling:** the reference DOCX could not be page-rendered in this session because LibreOffice was absent and Word was in read/print-only mode. Final production must use an available licensed Word renderer or a validated office-compatible renderer and inspect all exported pages.

## 10. Final DOCX and PDF production plan

1. Obtain approval of this plan and resolve the confirmations above.
2. Freeze the source branch and capture a feature-verification date/build. Recheck all referenced app code, migrations, diagram labels, and provider status immediately before drafting.
3. Build a new DOCX without editing or copying Infant Link body content. Reproduce the reference's order and section types, use BloodLink content, and apply semantic heading/list/caption/code styles.
4. Insert the confirmed institute mark, approved team metadata, new diagrams, and authentic current app screenshots. Keep source files for every diagram and screenshot in a traceable production folder.
5. Add actual short code excerpts, manually scrubbed for credentials, personal data, precise location, medical content, and operational identifiers.
6. Generate and update the automatic TOC, figure/table numbers, cross-references, and page numbers in Word before export.
7. Export the DOCX to PDF using a supported office renderer. Preserve selectable text and vector diagrams when possible; embed fonts and use print-quality images.
8. Render every PDF page to PNG at print-relevant resolution. Inspect every page, including RTL paragraphs, mixed-direction technical strings, diagrams, screenshots, code, headers/footers, page breaks, and the cover. Correct defects and repeat the render/inspection cycle.
9. Verify document text, page count, A4/landscape section sizes, names, captions, references, links, and that no Infant Link terms/images/code remain. Have the team and supervisor perform a final content review before university submission.

## 11. Quality-assurance checklist

- [ ] Chapter and subsection order matches the reference book.
- [ ] All project-specific prose and figures describe BloodLink only.
- [ ] No Infant Link, Flutter, Dart, childcare, booking, or old screenshots/diagrams remain.
- [ ] Patient and Hospital features are labeled according to evidence; unverified functions are not called operational.
- [ ] No platform administration UI or content is included.
- [ ] Institute logo, academic details, five confirmed names, supervisor, assistant, and year are correct.
- [ ] ERD, relational schema, and navigation map match current migrations/routes and state their scope.
- [ ] OSM facilities are not represented as verified BloodLink partners.
- [ ] Inventory is described as manually maintained; no clinical/availability guarantee is made.
- [ ] AI is described as non-diagnostic, consent-gated, evidence-based assistance with human review.
- [ ] Screenshots use synthetic/test data and expose no sensitive information.
- [ ] Code excerpts are real, current, readable, and secret-free.
- [ ] Arabic RTL, mixed-direction text, bullets, tables, and captions render correctly.
- [ ] Automatic TOC, page numbers, figures, tables, and cross-references are updated.
- [ ] Every page has been rendered and visually inspected; diagrams and code are legible in print.
- [ ] Final PDF opens correctly, has embedded fonts, and matches the approved DOCX.

## Approval gate

This file is the implementation plan only. The final graduation DOCX/PDF should be started only after the team reviews this mapping and confirms missing academic details, screenshots, similar-app references, test status, and future-work priorities.
