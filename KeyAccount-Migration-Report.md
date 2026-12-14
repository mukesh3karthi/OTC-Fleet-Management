# Key Account centralized employee authentication migration

Implementation follows the latest request: configured role permissions govern every employee Key Account action. The earlier common entitlement and requirement to preserve the separate KAM login were superseded. Historical users and ownership references are retained.

## Authentication and authorization

- Main Employee Login is the sole employee login entry point. The existing HTTP-only employee cookie, session expiry, idle timeout, credential version and mandatory password-change checks remain in use. No KAM token, impersonation or additional session is issued.
- The current employee, credential and assigned role are read on every operational request. Roles use the existing canonical registry. Missing, inactive, malformed or unverifiable permissions fail closed. No role means no operational permission.
- The original Key Account dashboard, creation modal, lifecycle, document and finance components are reused. Assigned KAM is read-only and populated with the verified employee name for every movement type.
- The existing trip router/controllers are reused inside the employee cookie namespace. An allowlist, immutable employee ownership filter, and a controller guard after multipart parsing enforce authorization for direct requests as well as the UI.
- Key Account ownership never grants approval, traffic, vendor/vehicle allocation or tracking authority. Whole-order deletion remains unavailable to employees.
- Dashboard View permits a projected company-wide, read-only order overview in the existing dashboard. It does not grant access to another employee's personal Key Account workspace.
- Document bytes are stripped from JSON, including create/upload responses. Downloads require their registered permissions. Finance fields are omitted without the corresponding View permissions. Export actions recheck server permissions.
- Permission/account changes clear employee-specific in-flight state and refresh verified access. Backend authorization never uses cached frontend permissions.
- Existing Main Administrator authentication remains unchanged. Authorized administrator requests continue using their existing main JWT.

## Removed obsolete authentication

- `hasValidKamSession` and the modal-based Key Account route login/restore flow.
- `getLoggedInKamUsername`, KAM-token-based document headers, and KAM storage-based creator/audit identity.
- The Key Account login component, its unused stylesheet, `loginKeyAccount`, `getCurrentKeyAccount`, and `kamAuth`.
- `/api/auth/kam/login` and `/api/auth/kam/me` routes; old Key Account JWTs no longer authorize the shared trip API.
- The unused simplified employee Key Account page.

Historical `KeyAccountUser` model/collection/credentials remain intact for creator population. Inert legacy-key cleanup in the untouched Traffic login is not an authentication dependency and was left alone to preserve that module's flow.

## Database compatibility and protection

New employee orders record the verified `createdBy` ObjectId, immutable `createdByModel: "Employee"`, employee code/name snapshots and Assigned KAM. Client-supplied ownership is ignored. Employee queries require both creator ID and creator type.

Creator population falls back to `KeyAccountUser` when the discriminator is absent. No discriminator default is applied to historical records. Existing `createdBy` indexes remain usable; no indexes, collections or records were migrated, reset or rewritten. No historical mapping was added.

No production database connection was made by the tests. No existing records, credentials, assignments, historical orders or database references were changed. Existing workspace changes from earlier steps were retained.

## Loading root causes and changes

Code inspection found route-dependent session effects, a redundant session GET after verified activity responses, identity-object-dependent order reloads, StrictMode concurrent requests, and a single outer Suspense boundary capable of replacing the layout. The creation modal also independently required a legacy KAM token, preventing centralized employees from completing Assigned KAM validation.

The employee provider now persists across navigation. Successful login supplies its server-verified identity and deadlines directly to that provider; browser refresh still verifies with the backend. Activity uses its own verified response. Concurrent reads share an in-flight request, without retaining a completed order cache. Session polling/focus checks, expiry and server authorization remain enabled.

Page-level Suspense boundaries keep verified navigation visible. The common OTC loader now supports branding, teal animation, summary/table/chart skeletons and Retry states. Initial order loads do not display zero cards or an empty-list message. Background refresh preserves authorized data; failed requests are not treated as empty lists. Mutations have submission guards/spinners and do not retry automatically. Stale responses cannot restore a previous employee or permission scope.

The employee dashboard does not fetch unrelated fleet/vehicle APIs. Its embedded existing order overview reuses the parent data instead of fetching it again. Own-order list requests avoid redundant creator population; administrator and company-overview creator population is retained. Original Key Account full-list cards/search/filter behavior is preserved; no new pagination contract or database migration was introduced. Router navigation callbacks are stabilized so internal URL changes do not restart authentication effects.

## Measurements

Same workstation; warmed loopback HTTP; 20 recorded runs after one warmup; empty own-order list; in-memory model IO doubles. Login time was excluded. The scenario is one navigation with a trusted activity event.

| Measurement | Before | After |
|---|---:|---:|
| Requests in that transition | 4 | 2 |
| Median elapsed time | 50.7 ms | 24.4 ms |
| 95th-percentile elapsed time | 65.9 ms | 32.9 ms |
| Concurrent identical reads in request-service test | 2 callers | 1 network request |

The old sequence was welcome GET, activity POST, another welcome GET and orders GET. The new sequence uses activity POST and orders GET. Normal internal navigation also reuses the already verified session; login response seeding removes the immediate post-login verification GET.

These are fixture/API measurements, not production or MongoDB performance figures. Browser page loading times before/after and MongoDB `explain` results were not obtained.

## Verification

Commands run successfully:

```powershell
cd Back-End
node --test tests/employeeKeyAccount.test.js
cd ../Front-End
node --test tests/employeeKeyAccount.test.mjs
npm.cmd run build
```

- Backend: 18 tests passed, including the parent suite. Tests use real Express routes, authentication, existing business controllers and Mongoose validation, with detached in-memory database IO doubles.
- Covered two employee identities, Add permission across designations, no-role denial, all four movement types, immutable ownership and snapshots, historical-order exclusion, cross-owner endpoint rejection, view-only restrictions, independent Discussion/Confirm Rate enforcement, per-vehicle rate bypass rejection, PO upload/download, invoice creation, payment recording and overpayment rejection.
- Also covered company Dashboard visibility, role removal/deactivation, completed/approved order restrictions, inactive/expired/forged sessions, credential-version revocation, password-change requirements, CSRF checks, logout, administrator access and retirement of legacy authentication.
- Frontend: centralized Assigned KAM for all four movement types, read-only controls, authorized sidebar, in-flight GET deduplication, duplicate-submit prevention, permission-change invalidation and stale-response rejection passed.
- Frontend production build and backend syntax checks passed. `git diff --check` passed. Focused lint for the session/provider/service/guard/loader changes passed; existing large operational components still have pre-existing lint failures and are not lint-clean.

## Remaining verification limits

- No isolated MongoDB instance was provisioned. Actual database persistence, dynamic population and query plans require staging/database verification before deployment.
- A local fixture Main Employee Login and original Key Account dashboard were observed in Chrome before the final permission/retirement edits. Final browser refresh/back/forward, all final action visibility and end-to-end modal interactions were not verified.
- Automatic approval review blocked a subsequent fixture-password entry because the computer-use usage limit was reached. That input was not executed. No further browser input was attempted.
- No claim is made that every downstream workflow has been exercised end to end. Existing controllers/calculations/approval stages were retained, and the tested regression cases above passed.
- Local fixture API/Vite processes were stopped. No production deployment was performed.

## Files changed in this work

Backend:

- `Back-End/controllers/employeeAuthController.js`
- `Back-End/controllers/triporderController.js`
- `Back-End/middleware/tripAccess.js`
- `Back-End/models/Triporder.js`
- `Back-End/routes/authRoutes.js`
- `Back-End/routes/employeeKeyAccountRoutes.js`
- `Back-End/routes/triporderRoute.js`
- `Back-End/tests/employeeKeyAccount.test.js`

Frontend:

- `Front-End/src/App.jsx`
- `Front-End/src/Loginpage/Login.jsx`
- `Front-End/src/Protectedroute/KeyaccountProtectedRoute.jsx`
- `Front-End/src/administration/EmployeeSession.jsx`
- `Front-End/src/administration/administrationAccess.js`
- `Front-End/src/administration/RolesPermissions.jsx`
- `Front-End/src/administration/employee.css`
- `Front-End/src/component/Dashboard.jsx`
- `Front-End/src/component/Navbar.jsx`
- `Front-End/src/component/Sidebar.jsx`
- `Front-End/src/icaccounts/ICAccountsSkeleton.jsx`
- `Front-End/src/ordermanagement/KeyAccount.jsx`
- `Front-End/src/ordermanagement/Lifecyclemodal.jsx`
- `Front-End/src/ordermanagement/Tripcreatemodal.jsx`
- `Front-End/src/pages/DashContent.jsx`
- `Front-End/src/pages/OrderManagement.jsx`

New files: `Front-End/src/administration/employeeSessionApi.js`, `Front-End/tests/employeeKeyAccount.test.mjs`, and this report.

Removed source files: `Front-End/src/Loginpage/Keyaccountlogin.jsx`, `Front-End/src/Loginpage/keyaccountlogin.css`, `Back-End/controllers/kamAuthController.js`, `Back-End/middleware/kamAuth.js`, and `Front-End/src/ordermanagement/EmployeeKeyAccount.jsx`.

## Safe rollback

Pre-work source copies, including earlier uncommitted user changes, were saved under:

```text
C:\Users\welcome\AppData\Local\Temp\otc-employee-ownership-before-20261214
```

Before deployment, compare the copies with the current files and restore only the listed files, including removed files. Remove the three newly added files only after restoring their callers. Rebuild and rerun the earlier-stage checks. Do not use a repository-wide reset: the workspace contains earlier uncommitted implementation work. Review any edits made after this report before overwriting files.

No database rollback is needed for this local work. After deployment, if real employee-owned orders have been created, retain the employee creator discriminator/reference support when rolling back UI/authentication. Prefer a forward fix; do not transfer ownership, remove new records or rewrite historical references to make old code work.
