# Design Document: Passcode Connection

## Overview

This feature adds a passcode-based connection handshake to the file transfer tool. Currently the server is open to any device on the local network. After this change, a connecting device must:

1. Enter a 6-digit passcode displayed on the host UI
2. Wait for the host to explicitly approve the connection
3. Receive a session token used to authenticate all subsequent requests

The host (localhost) always bypasses this gate. All session state is in-memory only.

## Architecture

The feature is implemented entirely within `main.go` following the existing single-file convention. No new packages or files are introduced.

### Request Flow

```mermaid
sequenceDiagram
    participant C as Client (Android)
    participant S as Server
    participant H as Host (localhost)

    H->>S: Server starts, passcode generated
    H->>H: Passcode displayed in UI

    C->>S: GET / (no session token)
    S-->>C: 302 → /connect (passcode entry screen)

    C->>S: POST /api/connect (passcode)
    S-->>C: 200 { status: "pending", requestId }

    S-->>H: Connection request appears in Approval UI
    C->>S: GET /api/connect/status?id=... (polling)

    H->>S: POST /api/approve/:id
    S-->>C: 200 { status: "approved", token }

    C->>S: POST /upload (Authorization: Bearer <token>)
    S-->>C: 200 OK
```

### Localhost Bypass Flow

```mermaid
flowchart TD
    A[Incoming Request] --> B{Is localhost?}
    B -- Yes --> C[Serve directly, no auth check]
    B -- No --> D{Session token valid?}
    D -- Yes --> E[Handle request]
    D -- No --> F{Is management API?}
    F -- Yes --> G[403 Forbidden]
    F -- No --> H[401 → redirect to /connect]
```

## Components and Interfaces

### Backend Components

**SessionManager** — central struct holding all mutable state, protected by a single `sync.RWMutex`:

```go
type SessionManager struct {
    mu           sync.RWMutex
    passcode     string                       // current 6-digit code
    sessions     map[string]*Session          // token → Session
    requests     map[string]*ConnectionRequest // requestId → ConnectionRequest
    lockouts     map[string]*Lockout          // IP → Lockout
}
```

**Session**:
```go
type Session struct {
    Token     string
    ClientIP  string
    CreatedAt time.Time
}
```

**ConnectionRequest**:
```go
type ConnectionRequest struct {
    ID        string
    ClientIP  string
    CreatedAt time.Time
    Status    string // "pending" | "approved" | "rejected"
    Token     string // set on approval
}
```

**Lockout**:
```go
type Lockout struct {
    Failures  int
    LockedAt  time.Time
}
```

### HTTP Endpoints

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| GET | `/connect` | none | Passcode entry page (served to non-localhost) |
| POST | `/api/connect` | none | Submit passcode, create connection request |
| GET | `/api/connect/status` | none | Poll for approval status |
| GET | `/api/passcode` | localhost | Get current passcode |
| POST | `/api/passcode/refresh` | localhost | Generate new passcode |
| GET | `/api/requests` | localhost | List pending connection requests |
| POST | `/api/requests/:id/approve` | localhost | Approve a connection request |
| POST | `/api/requests/:id/reject` | localhost | Reject a connection request |
| GET | `/api/sessions` | localhost | List active sessions |
| DELETE | `/api/sessions/:token` | localhost | Terminate a session |
| GET | `/` | session | Main file transfer UI |
| POST | `/upload` | session | Upload a file |
| GET | `/api/uploads` | session | List uploaded files |
| GET | `/api/downloads` | session | List downloadable files |
| GET | `/download/:name` | session | Download a file |
| GET | `/api/stats` | session | Upload stats |

### Middleware Chain

```
loggingMiddleware
  └── localhostBypassMiddleware
        └── sessionAuthMiddleware
              └── mux (route handlers)
```

`localhostBypassMiddleware` sets a context value `isLocalhost=true` and skips session checks for `127.0.0.1` / `::1`.

`sessionAuthMiddleware` checks the `Authorization: Bearer <token>` header (or `X-Session-Token` header as fallback) for protected routes. On failure it returns 401 and a JSON body with `redirect: "/connect"`.

### Frontend Components

Three distinct UI states served from the same `index.html` via JS view switching:

1. **Passcode Gate** (`#view-connect`) — shown to non-localhost clients without a valid session. Contains a 6-digit input, submit button, error display, and a "waiting for approval" state.
2. **Host Panel** (`#view-host`) — shown only when accessed from localhost. Displays the current passcode, a refresh button, pending requests list, and active sessions list.
3. **Main UI** (`#view-main`) — the existing file transfer UI, shown after a valid session is established.

On page load, `app.js` calls `GET /api/session-check` to determine which view to render.

## Data Models

### In-Memory State (SessionManager)

All state lives in the `SessionManager` singleton, initialised once in `main()`.

```
SessionManager
├── passcode: string           — current 6-digit code, replaced on refresh
├── sessions: map[token]Session
│     token     — 32-byte hex string (crypto/rand)
│     clientIP  — remote address at approval time
│     createdAt — UTC timestamp
├── requests: map[id]ConnectionRequest
│     id        — 16-byte hex string (crypto/rand)
│     clientIP  — remote address at submission time
│     createdAt — UTC timestamp
│     status    — "pending" | "approved" | "rejected"
│     token     — populated on approval
└── lockouts: map[ip]Lockout
      failures  — consecutive wrong passcode count
      lockedAt  — time of 5th failure (zero if not locked)
```

### Wire Formats

`POST /api/connect` request:
```json
{ "passcode": "123456" }
```

`POST /api/connect` response (pending):
```json
{ "status": "pending", "requestId": "<id>" }
```

`GET /api/connect/status?id=<id>` response:
```json
{ "status": "pending" | "approved" | "rejected", "token": "<token if approved>" }
```

`GET /api/passcode` response:
```json
{ "passcode": "042817" }
```

`GET /api/requests` response:
```json
[{ "id": "...", "clientIP": "192.168.1.5", "createdAt": "...", "status": "pending" }]
```

`GET /api/sessions` response:
```json
[{ "token": "...", "clientIP": "192.168.1.5", "createdAt": "..." }]
```

### Session Token Transport

Clients store the session token in `localStorage` and send it as:
```
Authorization: Bearer <token>
```
on every request to a protected endpoint. The JS fetch wrapper in `app.js` is updated to inject this header automatically.


## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system — essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

### Property 1: Passcode format invariant

*For any* call to the passcode generator, the result must be a string of exactly 6 decimal digit characters (i.e. matching `^[0-9]{6}$`), covering the full range 000000–999999.

**Validates: Requirements 1.1**

---

### Property 2: Passcode refresh produces a valid new passcode

*For any* current passcode state, calling refresh must produce a new passcode that (a) satisfies the 6-digit format and (b) is different from the previous passcode (with overwhelming probability across the random space).

**Validates: Requirements 1.3**

---

### Property 3: Refresh auto-rejects pending connection requests

*For any* set of pending connection requests, refreshing the passcode must transition every request with status "pending" to status "rejected".

**Validates: Requirements 1.5**

---

### Property 4: Non-6-digit input is rejected

*For any* string that is not exactly 6 decimal digits (empty string, letters, mixed, length ≠ 6), submitting it as a passcode must return an error response and must not create a connection request.

**Validates: Requirements 2.2**

---

### Property 5: Correct passcode creates a pending connection request

*For any* correct current passcode submitted by a non-locked-out IP, the server must create a connection request with status "pending" and return it to the caller.

**Validates: Requirements 2.3**

---

### Property 6: Wrong passcode returns an error

*For any* 6-digit string that does not match the current passcode, submitting it must return an error response and must not create a connection request.

**Validates: Requirements 2.4**

---

### Property 7: Brute-force lockout after 5 consecutive failures

*For any* IP address, after exactly 5 consecutive incorrect passcode submissions, all further attempts from that IP (including correct passcodes) must be rejected with a lockout error for the next 120 seconds.

**Validates: Requirements 2.5**

---

### Property 8: Approval issues a session token and activates the session

*For any* pending connection request, approving it must (a) set the request status to "approved", (b) create a new entry in the active sessions map with a non-empty token, and (c) return that token to the caller.

**Validates: Requirements 3.2**

---

### Property 9: Rejection removes the connection request from pending

*For any* pending connection request, rejecting it must set the request status to "rejected" and the request must no longer appear in the list of pending requests.

**Validates: Requirements 3.3**

---

### Property 10: Stale requests are auto-rejected after 60 seconds

*For any* connection request whose `createdAt` timestamp is more than 60 seconds in the past and whose status is still "pending", the cleanup sweep must transition it to "rejected".

**Validates: Requirements 3.5**

---

### Property 11: Protected endpoints require a valid session token

*For any* file-transfer endpoint (`/upload`, `/api/uploads`, `/api/downloads`, `/download/*`, `/api/stats`) and any request that carries an absent, malformed, or revoked session token, the server must return HTTP 401.

**Validates: Requirements 4.1, 4.2, 4.3, 6.3**

---

### Property 12: Concurrent session cap is enforced at 3

*For any* state where exactly 3 sessions are active, attempting to approve a new connection request must fail with a capacity-full error and must not create a 4th session.

**Validates: Requirements 5.1**

---

### Property 13: Session termination frees capacity

*For any* state where 3 sessions are active, terminating one session must reduce the active session count to 2, allowing a subsequent approval to succeed.

**Validates: Requirements 5.3**

---

### Property 14: Token invalidation on session termination

*For any* active session, calling terminate on it must remove the token from the sessions map so that a subsequent validation of that token returns false.

**Validates: Requirements 6.2, 6.4**

---

### Property 15: Localhost bypasses session validation

*For any* request originating from `127.0.0.1` or `::1`, the server must serve the response regardless of whether a session token is present or valid.

**Validates: Requirements 7.1**

---

### Property 16: Non-localhost is blocked from management APIs

*For any* management API endpoint (`/api/passcode`, `/api/passcode/refresh`, `/api/requests`, `/api/requests/:id/approve`, `/api/requests/:id/reject`, `/api/sessions`, `/api/sessions/:token`) and any request originating from a non-localhost IP, the server must return HTTP 403.

**Validates: Requirements 7.3**

---

## Error Handling

| Scenario | HTTP Status | Response body |
|----------|-------------|---------------|
| Missing or invalid session token on protected route | 401 | `{"error":"unauthorized","redirect":"/connect"}` |
| Revoked session token | 401 | `{"error":"unauthorized","redirect":"/connect"}` |
| Non-localhost accessing management API | 403 | `{"error":"forbidden"}` |
| Passcode input not exactly 6 digits | 400 | `{"error":"invalid passcode format"}` |
| Wrong passcode (not locked out) | 401 | `{"error":"incorrect passcode","attemptsRemaining":<n>}` |
| IP locked out | 429 | `{"error":"too many attempts","retryAfter":120}` |
| Capacity full (3 sessions active) | 503 | `{"error":"capacity full","maxSessions":3}` |
| Unknown request ID on status poll | 404 | `{"error":"request not found"}` |
| Request already resolved (approved/rejected) | 200 | `{"status":"approved"|"rejected","token":"..."}` |

All error responses set `Content-Type: application/json`. The frontend JS checks for a `redirect` field in 401 responses and navigates to `/connect` automatically.

The `SessionManager` uses a single `sync.RWMutex` — read lock for queries, write lock for mutations — to prevent data races under concurrent requests.

A background goroutine runs every 10 seconds to sweep expired connection requests (> 60s old) and expired lockouts (> 120s old), keeping memory bounded.

## Testing Strategy

### Dual Testing Approach

Both unit tests and property-based tests are required. They are complementary:

- **Unit tests** cover specific examples, integration points, and error conditions that are hard to express as universal properties (e.g. the exact JSON shape of an error response, the redirect URL value).
- **Property tests** verify universal invariants across randomly generated inputs, catching edge cases that hand-written examples miss.

### Property-Based Testing

Use **`pgregory.net/rapid`** (Go property-based testing library). Each property test runs a minimum of **100 iterations**.

Each test must include a comment tag in the format:
```
// Feature: passcode-connection, Property <N>: <property text>
```

| Property | Test description |
|----------|-----------------|
| P1 | Generate passcodes in a loop; assert each matches `^[0-9]{6}$` |
| P2 | For any initial passcode, refresh and assert new ≠ old and new matches format |
| P3 | For any N pending requests, refresh passcode and assert all are "rejected" |
| P4 | For any non-6-digit string (rapid.StringOf with varied lengths/chars), assert 400 |
| P5 | For any correct passcode submission from a non-locked IP, assert "pending" response |
| P6 | For any 6-digit string ≠ current passcode, assert error response |
| P7 | Simulate 5 failures then assert 6th attempt (even correct) is rejected |
| P8 | For any pending request, approve and assert token issued + session active |
| P9 | For any pending request, reject and assert not in pending list |
| P10 | For any request with createdAt > 60s ago, run cleanup and assert "rejected" |
| P11 | For any protected endpoint + absent/invalid token, assert 401 |
| P12 | With 3 active sessions, attempt approval and assert 503 capacity error |
| P13 | With 3 sessions, terminate one, then assert approval succeeds |
| P14 | For any active session, terminate it, then assert token validation returns false |
| P15 | For any request from 127.0.0.1/::1, assert response is not 401/403 |
| P16 | For any management endpoint + non-localhost IP, assert 403 |

### Unit Tests

Focus on:
- Exact JSON response shapes for each error code
- The `/connect` HTML page is served (not a redirect) for non-localhost GET `/`
- Localhost GET `/` serves the main UI HTML
- Session token is a 32-byte hex string
- Passcode display endpoint returns the current passcode correctly
- Background cleanup goroutine correctly sweeps both stale requests and expired lockouts
- Duplicate token collision handling (theoretical; verify uniqueness across N generations)
