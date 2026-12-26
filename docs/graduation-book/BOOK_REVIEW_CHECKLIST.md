# BloodLink Graduation Book — Finalization Checklist

Academic year: 2026/2027  
Status: **Final review edition exported; exactly 60 A4 pages verified**

## Final files and verification

- [x] Preserved the existing book and continued from the expanded draft; did not recreate the book.
- [x] Created `BloodLink_Graduation_Book_2026-2027_FINAL_60_PAGES.docx`.
- [x] Exported `BloodLink_Graduation_Book_2026-2027_FINAL_60_PAGES.pdf` with LibreOffice Writer 26.8.2.2 in headless mode and an isolated user profile.
- [x] Verified the final PDF has **exactly 60 pages** with `pdfinfo`; page size is A4, with landscape diagram pages retained.
- [x] Preserved the existing verified TOC page map; the registration screenshots fit on the existing screenshot page and did not move body headings.
- [x] Re-rendered and visually checked both TOC pages; all 84 entries remain mapped to the same content pages, including references on page 60. The TOC pages are pixel-identical to the preceding verified PDF.
- [x] Rendered all 60 revised pages at 120 dpi and compared them to the previous edition. Only pages 21–25 and 34 changed; visually inspected each changed page. The other pages are pixel-identical to the previously reviewed edition.
- [x] Exported the PDF directly from the delivered DOCX; both files therefore contain the same document content.
- [x] Checked Arabic readability, page boundaries, figure placement, code listings, page balance, blank pages, clipping, and visible overflow. No such defects were observed in this review.
- [x] Preserved the original `toc-revised` source DOCX and PDF. The source DOCX hash matches its pre-expansion backup.
- [x] Left application source, Supabase configuration, migrations, and database unchanged.

## Content and evidence checks

- [x] Existing academic structure, diagrams, code listings, references, and supplied genuine screenshots are retained.
- [x] Inserted both genuine Hospital Registration screenshots as Figure 2.9(a) and 2.9(b); embedded image hashes match the supplied JPEGs and original aspect ratios are preserved.
- [x] Removed the Hospital Registration screenshot placeholder and updated the explanation to state that document upload is disabled until secure storage is configured.
- [x] Renumbered subsequent Hospital figure captions sequentially through Figure 2.14.
- [x] Expansion contains six BloodLink-specific chapters, 32 thematic subsections, and 99 explanatory paragraphs.
- [x] No screenshots were fabricated. The newly supplied registration captures are genuine Android images.
- [x] The illustrative Riyadh map is not described as live Cairo navigation; OpenStreetMap facilities are not described as verified partners.
- [x] The text does not claim clinical decisions, emergency dispatch, unverified deployment, or tests that were not run.
- [x] Production report records the export method, page count, TOC checks, layout checks, and remaining confirmation items.

## Remaining academic/project-team confirmations

- [ ] Confirm official institute naming/cover wording and logo lockup.
- [ ] Confirm spelling and order of the five student names and supervisor/teaching-assistant titles.
- [ ] Confirm required citation style and approve the dedication and acknowledgments.
- [ ] Recheck technical descriptions against the approved delivery branch and deployed schema.
- [ ] Review test-account screenshots for sensitive identifiers before external distribution.
- [ ] Verify live Supabase/Edge Function configuration and Android push delivery on target devices before describing those remote behaviors as operational.

**Pagination note:** 60 pages is verified for the LibreOffice 26.8.2.2 PDF export. Microsoft Word could not be launched in this environment, so its own layout engine may repaginate the DOCX differently depending on Word version and installed fonts.

## Export note

Microsoft Word automation failed with Windows access error `0x80070005`; a direct Word launch also returned an endpoint-mapper error. LibreOffice was available at `C:\Program Files\LibreOffice\program\soffice.exe` and successfully exported the final DOCX headlessly. No security settings were changed. The final PDF and rendered pages were verified after export.
