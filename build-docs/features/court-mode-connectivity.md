# court-mode-connectivity

**Status:** BUILT 2026-12-02 on feat/court-mode (not deployed). Built differently: writes (mutations) use networkMode "always" so they fail at once offline and the popup explains, instead of silently running later (the outbox feature handles offline writes on purpose). Bar is ink (black & white rule), replacing the amber one.

## Purpose
Court halls show one bar and nothing loads. DifAi must decide by itself that it is offline, switch to Court Mode, and switch back only when the signal is steady.

## Architecture
- `lib/connectivity.ts`: zustand store `{status:'online'|'offline', since, lastOkAt}` + pure `next(state, event, now)` state machine.
- Signals: `online`/`offline` window events; any API call that fails with no response; any GET (not AI) still waiting after 5 s (lag); probe `GET /api/health` with a 5 s timeout. A failed probe = offline.
- Offline → probe every 15 s. Back online only after 2 successful probes at least 10 s apart.
- TanStack Query `onlineManager.setOnline()` follows the store: queries and mutations pause instead of showing errors.
- Popup (owner 2026-12-02), once per offline spell: "You're offline. Turn on mobile data or Wi-Fi to use DifAi fully." + what still works; buttons **Open settings** (Android: wireless settings via a tiny native call; web: hidden) and **Continue offline**. Shown again when an internet-only feature is tapped. Focus-trapped dialog, Esc = Continue offline.
- `OfflineBanner` → thin bar "Offline · saved cases available" + "Open Court Mode"; on return "Back online" (+ "N changes sent" once the outbox exists), auto-hides after 4 s. `role="status"`, `aria-live="polite"`.

## Impact map
- lib/api.ts (response interceptor reports network errors; 401/402 logic untouched), lib/queryClient.ts / main.tsx (onlineManager), components/OfflineBanner.tsx, App.tsx mount, Topbar fetch pulse (unchanged).
- Risk: false "offline" on a slow AI call → AI calls are long; only network errors (no response) and the health probe count, never slow responses.

## Edge cases
- Flapping signal → hysteresis (2 probes, 10 s apart).
- Captive portal / Wi-Fi without internet → health probe fails (expects JSON `{ok:true}`) → offline.
- Server down (5xx) but network fine → probe fails → Court Mode (correct: saved data is all we have).
- Tab hidden → probes stop; resume on visibility.

## Acceptance criteria
- Network cut → Court Mode banner within 5 s of the next request or probe.
- One good probe does not switch back; two, 10 s apart, do.
- No query error screens while offline; queries refetch on return.
- Typed text in an open form survives both switches.
