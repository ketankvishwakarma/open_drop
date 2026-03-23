# Requirements Document

## Introduction

This feature adds a passcode-based connection handshake to the local-network file transfer tool. Before a connecting device (Android) can access the file transfer UI, it must enter a 6-digit numeric passcode displayed on the host device (Mac). After the passcode is verified, the host must explicitly approve the connection. The system supports a maximum of 3 concurrent approved sessions at any time.

## Glossary

- **Host**: The Mac device running the Go HTTP server.
- **Client**: The Android device attempting to connect to the Host.
- **Passcode**: A randomly generated 6-digit numeric code displayed on the Host UI, valid for a single connection attempt cycle.
- **Session**: An approved, active connection between the Host and a Client, identified by a server-issued session token.
- **Session_Manager**: The backend component responsible for generating passcodes, validating them, managing approval state, and tracking active sessions.
- **Connection_Request**: A pending approval record created after a Client submits a valid passcode, awaiting Host approval or rejection.
- **Session_Token**: An opaque token issued to a Client upon Host approval, used to authenticate subsequent requests.
- **Approval_UI**: The Host-side UI component that displays pending connection requests and allows the Host to approve or reject them.
- **Passcode_Display**: The Host-side UI component that shows the current 6-digit passcode.

---

## Requirements

### Requirement 1: Passcode Generation and Display

**User Story:** As a Host, I want a 6-digit passcode displayed on my screen, so that I can share it verbally or visually with the person I want to grant access to.

#### Acceptance Criteria

1. THE Session_Manager SHALL generate a cryptographically random 6-digit numeric passcode (000000–999999) when the server starts.
2. THE Passcode_Display SHALL render the current passcode on the Host UI at all times.
3. WHEN the Host requests a new passcode via the UI, THE Session_Manager SHALL generate a new 6-digit passcode and invalidate the previous one.
4. WHEN a new passcode is generated, THE Passcode_Display SHALL update to show the new passcode within 1 second.
5. IF a pending Connection_Request exists for the previous passcode, THEN THE Session_Manager SHALL reject that Connection_Request automatically when the passcode is regenerated.

---

### Requirement 2: Client Passcode Entry

**User Story:** As a Client, I want to enter the passcode shown on the Host before I can access the tool, so that only authorised devices can connect.

#### Acceptance Criteria

1. WHEN a Client navigates to the server URL, THE Server SHALL present a passcode entry screen instead of the main file transfer UI.
2. THE passcode entry screen SHALL accept exactly 6 numeric digits and no other characters.
3. WHEN a Client submits a valid 6-digit passcode, THE Session_Manager SHALL create a Connection_Request and return a pending status to the Client.
4. WHEN a Client submits an incorrect passcode, THE Server SHALL return an error response and THE passcode entry screen SHALL display a descriptive error message.
5. IF a Client submits an incorrect passcode 5 or more consecutive times from the same IP address, THEN THE Session_Manager SHALL reject further attempts from that IP address for 60 seconds.

---

### Requirement 3: Host Approval of Connection Requests

**User Story:** As a Host, I want to explicitly approve or reject each connection request, so that I remain in control of who accesses my files.

#### Acceptance Criteria

1. WHEN a Connection_Request is created, THE Approval_UI SHALL display the request on the Host UI within 2 seconds, showing the Client IP address and the request timestamp.
2. WHEN the Host approves a Connection_Request, THE Session_Manager SHALL issue a Session_Token to the waiting Client and mark the session as active.
3. WHEN the Host rejects a Connection_Request, THE Session_Manager SHALL notify the waiting Client with a rejection response and remove the Connection_Request.
4. WHILE a Connection_Request is pending, THE Client SHALL poll for approval status and display a waiting message.
5. IF a Connection_Request has been pending for more than 60 seconds without Host action, THEN THE Session_Manager SHALL automatically reject it and notify the Client.

---

### Requirement 4: Session Enforcement

**User Story:** As a Host, I want all file transfer actions to require a valid session, so that unapproved devices cannot upload or download files.

#### Acceptance Criteria

1. WHEN a Client makes a request to any file transfer endpoint, THE Server SHALL validate the Session_Token included in the request.
2. IF a request arrives without a valid Session_Token, THEN THE Server SHALL return an HTTP 401 response and redirect the Client to the passcode entry screen.
3. IF a Session_Token has been revoked or does not exist, THEN THE Server SHALL return an HTTP 401 response.
4. THE Session_Manager SHALL store session state in memory; sessions do not persist across server restarts.

---

### Requirement 5: Concurrent Session Limit

**User Story:** As a Host, I want no more than 3 devices connected at the same time, so that the server is not overwhelmed and I maintain visibility of active connections.

#### Acceptance Criteria

1. WHILE 3 sessions are active, THE Session_Manager SHALL reject any new Connection_Request with a capacity-full error response.
2. WHEN a Client receives a capacity-full error, THE passcode entry screen SHALL display a message indicating the server has reached its maximum connections.
3. WHEN an active session is terminated (by Host or Client), THE Session_Manager SHALL decrement the active session count, allowing new connections.
4. THE Approval_UI SHALL display the current count of active sessions at all times.

---

### Requirement 6: Session Termination

**User Story:** As a Host, I want to be able to disconnect any active session, so that I can revoke access at any time.

#### Acceptance Criteria

1. THE Approval_UI SHALL list all currently active sessions, showing each session's Client IP address and connection start time.
2. WHEN the Host terminates a session via the Approval_UI, THE Session_Manager SHALL immediately invalidate the corresponding Session_Token.
3. WHEN a session is invalidated, THE next request from that Client using the invalidated Session_Token SHALL receive an HTTP 401 response.
4. WHEN a Client's session is terminated by the Host, THE Client SHALL be redirected to the passcode entry screen on their next request.

---

### Requirement 7: Host UI Exclusion from Passcode Gate

**User Story:** As a Host, I want the passcode and session management UI to be accessible without a session token, so that I can always manage connections from my own machine.

#### Acceptance Criteria

1. WHEN a request originates from localhost (127.0.0.1 or ::1), THE Server SHALL bypass session token validation and serve the full UI.
2. THE Passcode_Display and Approval_UI SHALL only be rendered when accessed from localhost.
3. IF a non-localhost Client attempts to access the session management API endpoints, THEN THE Server SHALL return an HTTP 403 response.
