# court-mode-reader

**Status:** BUILT 2026-12-02 on feat/court-mode (not deployed; visual check owed). Built differently: the PDF/image display was pulled out of DocumentViewerModal into FileView and shared (online viewer unchanged); the offline popup keeps "Continue offline" (stay on the page) as the main button and adds "Open Court Mode", so typed text is never lost by a tap.

## Purpose
At the bench, reach any saved case and document in seconds, with the same viewer used online.

## Architecture
- Routes `/app/court` (board: today, tomorrow, limitation, kept; save status + "Get ready for court") and `/app/court/:caseId` (summary, parties, hearings, latest order, notes, tasks, documents with saved / not-saved state and "Save this too").
- Offline: booting offline lands on `/app/court`; a route that needs the server shows a "Needs internet" card + the popup. Nothing reloads, so typed text stays.
- Viewer: `DocumentViewerModal` gains a local source (blob URL from the store). PDF → iframe where the browser can embed, `PdfPages` (pdf.js) elsewhere (Android); images `<img>`; Word = saved preview PDF. Zoom, page jump. Download / WhatsApp / secure link hidden offline.
- Search across saved cases: title, number/CNR, parties, notes, document names (in memory). Inside a document: the browser PDF viewer's find where it exists; scans aren't searchable.
- Sidebar entry "Court Mode" (online too, to see what is saved).

## Impact map
- App.tsx (routes, offline boot), sidebar config, DocumentViewerModal + PdfPages (online behaviour unchanged), SettingsView.
- Chambers black & white, mobile-first, keyboard + screen-reader labels.

## Edge cases
- Nothing saved → "Nothing saved yet" + what to do; bare acts and calculators still offered.
- Partly saved case → missing items labelled.
- Nightly cleanup while viewing → viewer stays open until closed; list refreshes after.

## Acceptance criteria
- Offline: board → case → latest order in ≤ 2 taps (Chrome Android, Android app, iPhone).
- Online viewer behaviour unchanged (existing tests pass).
- Search finds a case by party name and by number.
