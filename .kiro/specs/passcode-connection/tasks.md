# Implementation Plan: Passcode Connection

## Overview

Implement a passcode-based connection handshake in `main.go` following the single-file convention. All session state is in-memory. The frontend (`index.html` + `app.js`) gains three view states: passcode gate, host panel, and main UI.

## Tasks

- [ ] 1. Add SessionManager data structures and constructor to main.go
  - Define `Session`, `ConnectionRequest`, `Lockout`, and `SessionManager` structs
  - Implement `newSessionManager()` that generates the initial passcode using `crypto/rand`
  - Implement `generatePasscode()` helper returning a zero-padded 6-digit string
  - Implement `generateToken()` helper returning a 32-byte hex string
  - Declare a package-level `sm *SessionManager` and initialise it in `main()`
  - _Requirements: 1.1, 4.4_

  - [ ]* 1.1 Write property test for passcode format (Property 1)
    - **Property 1: Passcode format invariant**
    - **Validates: Requirements 1.1**

  - [ ]* 1.2 Write property test for token format
    - Verify token is a 64-character hex string across N generations
    - **Validates: Requirements 3.2**

- [ ] 2. Implement passcode and request management methods on SessionManager
  - `RefreshPasscode()` — generate new passcode, auto-reject all pending requests (write lock)
  - `SubmitPasscode(ip, passcode string)` — validate format, check lockout, compare passcode, create `ConnectionRequest`; increment failure count on mismatch; lock IP at 5 failures
  - `GetRequest(id string)` — return request by ID (read lock)
  - `ApproveRequest(id string)` — enforce 3-session cap, issue token, create `Session`, set request status to "approved" (write lock)
  - `RejectRequest(id string)` — set request status to "rejected" (write lock)
  - `ListRequests()` — return pending requests (read lock)
  - _Requirements: 1.3, 1.5, 2.2, 2.3, 2.4, 2.5, 3.2, 3.3, 5.1_

  - [ ]* 2.1 Write property test for passcode refresh (Property 2)
    - **Property 2: Passcode refresh produces a valid new passcode**
    - **Validates: Requirements 1.3**

  - [ ]* 2.2 Write property test for refresh auto-rejects pending requests (Property 3)
    - **Property 3: Refresh auto-rejects pending connection requests**
    - **Validates: Requirements 1.5**

  - [ ]* 2.3 Write property test for non-6-digit input rejection (Property 4)
    - **Property 4: Non-6-digit input is rejected**
    - **Validates: Requirements 2.2**

  - [ ]* 2.4 Write property test for correct passcode creates pending request (Property 5)
    - **Property 5: Correct passcode creates a pending connection request**
    - **Validates: Requirements 2.3**

  - [ ]* 2.5 Write property test for wrong passcode returns error (Property 6)
    - **Property 6: Wrong passcode returns an error**
    - **Validates: Requirements 2.4**

  - [ ]* 2.6 Write property test for brute-force lockout (Property 7)
    - **Property 7: Brute-force lockout after 5 consecutive failures**
    - **Validates: Requirements 2.5**

  - [ ]* 2.7 Write property test for approval issues session token (Property 8)
    - **Property 8: Approval issues a session token and activates the session**
    - **Validates: Requirements 3.2**

  - [ ]* 2.8 Write property test for rejection removes pending request (Property 9)
    - **Property 9: Rejection removes the connection request from pending**
    - **Validates: Requirements 3.3**

  - [ ]* 2.9 Write property test for concurrent session cap (Property 12)
    - **Property 12: Concurrent session cap is enforced at 3**
    - **Validates: Requirements 5.1**

- [ ] 3. Implement session management methods on SessionManager
  - `ValidateToken(token string) bool` — check token exists in sessions map (read lock)
  - `ListSessions()` — return all active sessions (read lock)
  - `TerminateSession(token string)` — remove session from map (write lock)
  - _Requirements: 4.1, 4.3, 5.3, 6.2_

  - [ ]* 3.1 Write property test for session termination frees capacity (Property 13)
    - **Property 13: Session termination frees capacity**
    - **Validates: Requirements 5.3**

  - [ ]* 3.2 Write property test for token invalidation on termination (Property 14)
    - **Property 14: Token invalidation on session termination**
    - **Validates: Requirements 6.2, 6.4**

- [ ] 4. Implement background cleanup goroutine
  - Start a goroutine in `main()` that ticks every 10 seconds
  - Sweep requests with `createdAt` > 60s and status "pending" → set to "rejected"
  - Sweep lockouts with `lockedAt` > 120s → delete from map
  - Use write lock for the sweep
  - _Requirements: 3.5, 2.5_

  - [ ]* 4.1 Write property test for stale request auto-rejection (Property 10)
    - **Property 10: Stale requests are auto-rejected after 60 seconds**
    - **Validates: Requirements 3.5**

- [ ] 5. Checkpoint — Ensure all SessionManager unit and property tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [ ] 6. Implement localhost bypass and session auth middleware
  - `localhostBypassMiddleware` — parse `r.RemoteAddr`, set `ctx` value `isLocalhost=true` for `127.0.0.1`/`::1`, skip auth for those requests
  - `sessionAuthMiddleware` — for non-localhost requests on protected routes, read `Authorization: Bearer` header (fallback `X-Session-Token`), call `sm.ValidateToken()`; return 401 JSON with `redirect:"/connect"` on failure; return 403 for non-localhost access to management API paths
  - Wire middleware chain: `loggingMiddleware → localhostBypassMiddleware → sessionAuthMiddleware → mux`
  - Replace existing `loggedMux` wiring in `main()`
  - _Requirements: 4.1, 4.2, 7.1, 7.3_

  - [ ]* 6.1 Write property test for localhost bypass (Property 15)
    - **Property 15: Localhost bypasses session validation**
    - **Validates: Requirements 7.1**

  - [ ]* 6.2 Write property test for non-localhost blocked from management APIs (Property 16)
    - **Property 16: Non-localhost is blocked from management APIs**
    - **Validates: Requirements 7.3**

  - [ ]* 6.3 Write property test for protected endpoints require valid token (Property 11)
    - **Property 11: Protected endpoints require a valid session token**
    - **Validates: Requirements 4.1, 4.2, 4.3, 6.3**

- [ ] 7. Implement connection API handlers and register routes
  - `handleConnect` — `GET /connect`: serve `index.html` (passcode gate view will be activated by JS)
  - `handleSubmitPasscode` — `POST /api/connect`: decode `{"passcode":"..."}`, call `sm.SubmitPasscode()`, return `{"status":"pending","requestId":"..."}` or error JSON
  - `handleConnectStatus` — `GET /api/connect/status?id=...`: call `sm.GetRequest()`, return status/token JSON or 404
  - `handleGetPasscode` — `GET /api/passcode` (localhost only): return `{"passcode":"..."}` from `sm`
  - `handleRefreshPasscode` — `POST /api/passcode/refresh` (localhost only): call `sm.RefreshPasscode()`, return new passcode
  - `handleListRequests` — `GET /api/requests` (localhost only): return pending requests JSON
  - `handleApproveRequest` — `POST /api/requests/{id}/approve` (localhost only): call `sm.ApproveRequest()`
  - `handleRejectRequest` — `POST /api/requests/{id}/reject` (localhost only): call `sm.RejectRequest()`
  - `handleListSessions` — `GET /api/sessions` (localhost only): return sessions JSON
  - `handleTerminateSession` — `DELETE /api/sessions/{token}` (localhost only): call `sm.TerminateSession()`
  - `handleSessionCheck` — `GET /api/session-check`: return `{"role":"host"}` for localhost, `{"role":"client","authenticated":true/false}` for others
  - Register all new routes in `main()` mux, including `GET /api/session-check`
  - _Requirements: 1.2, 1.3, 2.3, 2.4, 3.1, 3.2, 3.3, 5.4, 6.1, 7.2_

  - [ ]* 7.1 Write unit tests for API handler response shapes
    - Test exact JSON bodies for each error code (400, 401, 403, 404, 429, 503)
    - Test `GET /connect` serves HTML for non-localhost
    - Test `GET /` serves HTML for localhost without token
    - _Requirements: 2.4, 4.2, 5.2, 7.1_

- [ ] 8. Checkpoint — Ensure all handler and middleware tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [ ] 9. Update index.html with three view sections
  - Add `#view-connect` div: 6-digit passcode input, submit button, error display, waiting-for-approval state
  - Add `#view-host` div: passcode display with refresh button, pending requests list, active sessions list with session count badge and terminate buttons
  - Add `#view-main` div: wrap existing file transfer UI content inside this div
  - Hide all views by default; JS will show the correct one on load
  - _Requirements: 1.2, 1.4, 2.1, 3.1, 3.4, 5.2, 5.4, 6.1, 7.2_

- [ ] 10. Update app.js with view routing and session management
  - On `init()`, call `GET /api/session-check` and show the correct view (`#view-connect`, `#view-host`, or `#view-main`)
  - Implement `showView(id)` helper that hides all views and shows the target
  - Add `sessionToken` variable; load from `localStorage` on startup
  - Wrap all `fetch` calls to protected endpoints with `Authorization: Bearer <token>` header; on 401 response with `redirect` field, clear token and navigate to `/connect`
  - Implement passcode gate logic: submit passcode via `POST /api/connect`, poll `GET /api/connect/status` every 2s while pending, store token in `localStorage` on approval, switch to `#view-main`; display rejection/capacity-full messages
  - Implement host panel logic: fetch and display passcode from `GET /api/passcode`, refresh button calls `POST /api/passcode/refresh`, poll `GET /api/requests` every 2s and render approve/reject buttons, poll `GET /api/sessions` every 5s and render terminate buttons with session count
  - _Requirements: 1.2, 1.4, 2.1, 2.2, 3.1, 3.4, 4.2, 5.2, 5.4, 6.1, 6.4_

- [ ] 11. Add CSS styles for new views in style.css
  - Styles for `#view-connect`: centered card, 6-digit input, error/waiting states
  - Styles for `#view-host`: passcode display (large monospace), request cards, session list, session count badge
  - Ensure responsive layout consistent with existing styles
  - _Requirements: 1.2, 2.1, 3.1, 5.4, 6.1_

- [ ] 12. Final checkpoint — Ensure all tests pass and feature is wired end-to-end
  - Ensure all tests pass, ask the user if questions arise.

## Notes

- Tasks marked with `*` are optional and can be skipped for faster MVP
- Property tests use `pgregory.net/rapid` with a minimum of 100 iterations each
- Each property test must include the comment tag: `// Feature: passcode-connection, Property <N>: <property text>`
- All backend code lives in `main.go`; test code lives in `main_test.go`
- Session state is in-memory only and does not persist across server restarts
- **Lockout duration discrepancy**: Requirements 2.5 specifies 60 seconds; the design (Property 7, error table) specifies 120 seconds. Implement 120 seconds as defined in the design document.
