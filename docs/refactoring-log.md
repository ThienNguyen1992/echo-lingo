# Refactoring log

Constitution Principle IV: every refactoring is logged here — the smell, where it was, the
technique (with its refactoring.guru page) and the commits before and after. Each one kept all
tests green. Commits are the squashed phase commits (`feature-<NN>-<slug>-phase-<PP>-<slug>`);
"before" is the last commit with the old shape, "after" the commit that has the new one.

| # | Feature / task | Smell | Where | Technique | Before → after |
| --- | --- | --- | --- | --- | --- |
| R-001 | 002 / T045, T049 | [Duplicate Code](https://refactoring.guru/smells/duplicate-code): the level, goal and voice pickers were written once for onboarding and needed again in Settings | `apps/web/src/components/onboarding/choices.tsx` (used by `onboarding-form.tsx` and `settings/preferences-form.tsx`) | [Extract Function](https://refactoring.guru/extract-method) (React components) | `490013b` → `7a7e4c9` |
| R-002 | 002 / T049 | [Long Method](https://refactoring.guru/smells/long-method): `PreferencesForm` mixed loading, saving and markup (lint `complexity` failed) | `apps/web/src/components/settings/preferences-form.tsx` — hook `usePreferences` | [Extract Function](https://refactoring.guru/extract-method) (custom hook) | `490013b` → `7a7e4c9` |
| R-003 | 002 / T058, T060 | [Duplicate Code](https://refactoring.guru/smells/duplicate-code): "display name from the email's local part" was in sign-up and needed again when Google creates or links an account | `apps/user-svc/src/users/display-name.ts` — `defaultDisplayName` (used by `auth.service.ts`, `account-linking.service.ts`) | [Extract Function](https://refactoring.guru/extract-method) + [Move Method](https://refactoring.guru/move-method) | `7a7e4c9` → `b5ad53c` |
| R-004 | 002 / T057 | [Long Method](https://refactoring.guru/smells/long-method): `openOidcTransaction` checked signature, JSON shape, expiry and `state` in one body (lint `complexity` failed) | `apps/user-svc/src/auth/google/oidc-transaction.cookie.ts` — `verifiedPayload` | [Extract Function](https://refactoring.guru/extract-method) | `7a7e4c9` → `b5ad53c` |
| R-005 | 002 / T063 | [Long Method](https://refactoring.guru/smells/long-method): `GoogleCallbackView` read the query, refreshed the session and chose the next page in one component (lint `complexity` failed) | `apps/web/src/components/auth/google-callback.tsx` — hook `useGoogleCallback` | [Extract Function](https://refactoring.guru/extract-method) (custom hook) | `7a7e4c9` → `b5ad53c` |
| R-006 | 002 / T059, T068 | [Duplicate Code](https://refactoring.guru/smells/duplicate-code): every Google test started `oauth2-mock-server` and set its claims by hand; it had to move to a child process (it fails inside Jest's sandbox) | `apps/user-svc/test/support/mock-provider.ts` — `startMockProvider()` (`google.e2e-spec.ts`, `no-secrets.e2e-spec.ts`) | [Extract Function](https://refactoring.guru/extract-method) | `7a7e4c9` → `b5ad53c` |
| R-007 | 002 / T067 | [Shotgun Surgery](https://refactoring.guru/smells/shotgun-surgery): account events were logged ad hoc by `SessionService` and `AccountLinkingService`, each with its own wording | `apps/user-svc/src/auth/auth-audit.ts` — `AuthAudit.record` (used by `AuthService`, `SessionService`, `GoogleAuthController`) | [Extract Class](https://refactoring.guru/extract-class) | `b5ad53c` → `5d7b583` |
| R-008 | 002 / T074 | [Duplicate Code](https://refactoring.guru/smells/duplicate-code) and [Primitive Obsession](https://refactoring.guru/smells/primitive-obsession): the Google callback `result` values and `error` codes were string literals in user-svc and again in the web app | `packages/contracts/src/auth.ts` — `GOOGLE_CALLBACK_PAGE`, `GoogleSignInResult`, `GoogleSignInError` | [Replace Magic Number with Symbolic Constant](https://refactoring.guru/replace-magic-number-with-symbolic-constant) + [Move Field](https://refactoring.guru/move-field) | `5d7b583` → phase 10 commit (`feature-02-auth-user-phase-10-convergence`) |
| R-009 | 002 / T074 | [Switch Statements](https://refactoring.guru/smells/switch-statements): `googleErrorMessage` mapped codes to Vietnamese wording with a `switch` | `apps/web/src/lib/google-sign-in.ts` — `ERROR_MESSAGES` table typed by `GoogleSignInError` (a missing code is a type error) | [Replace Conditional with Polymorphism](https://refactoring.guru/replace-conditional-with-polymorphism) in its table form (lookup map) | `5d7b583` → phase 10 commit |

## How to add one

1. Name the smell and its place before changing anything; keep the tests green on both sides.
2. Use the refactoring.guru technique name and link.
3. Commit the refactoring in its phase; add the row with the before/after commits.
