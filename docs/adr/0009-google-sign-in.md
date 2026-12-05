# ADR-0009: Google sign-in with OpenID Connect + PKCE, and safe account merge

- **Status**: accepted
- **Date**: 2026-12-05
- **Related**: feature `002-auth-user` (User Story 6, FR-021–FR-027, SC-009–SC-011), research R4
  and R5, tasks T054–T064

## Context (Bối cảnh)

Learners should be able to sign in with their Google account (FR-021), and an email that already
has a password account must end up as one account, not two (FR-023). Two risks drive the design:

- **Forged or replayed answers from Google** (CSRF on the callback, a stolen authorization code,
  an ID token for another app or another sign-in). FR-021 asks for anti-forgery state, a one-time
  value bound to the request and a proof of the original request; SC-011 asks that 100 % of such
  answers are refused.
- **Account pre-hijacking**: someone registers `victim@gmail.com` with a password before the
  owner ever signs in. If the owner's first Google sign-in simply merged into that account, the
  attacker's password and open sessions would keep working (FR-024).

One developer, no budget for an identity platform, and the demo runs on a laptop.

## Decision (Quyết định)

**Protocol** — Authorization Code flow with PKCE S256, `state` and `nonce`, scopes
`openid email profile`, through `openid-client` 6 (`apps/user-svc/src/auth/google/`):

- `GET /api/auth/google/start` creates `state`, `nonce` and the PKCE verifier and keeps them in a
  signed, httpOnly cookie `el_oidc` (HMAC-SHA256 with `OIDC_COOKIE_SECRET`, 10 minutes,
  `SameSite=Lax`, path `/api/auth/google`) — no server-side store. `returnTo` is kept only when it
  is a path of the web app.
- `GET /api/auth/google/callback` checks the cookie and `state`, refuses a `state` already
  answered, exchanges the code with the verifier and lets the library verify the ID token
  (signature from Google's JWKS, `iss`, `aud`, `exp`, `nonce`). Only `email_verified === true`
  is accepted. The browser goes back to `${WEB_ORIGIN}/auth/callback?result=…|error=…`; the
  session travels in the `el_rt` cookie, **never a token in a URL**.
- `ExternalIdentityProvider` (Strategy) with `GoogleOidcProvider` (Adapter); a mock OpenID
  provider (`oauth2-mock-server`) replaces Google in tests via `GOOGLE_ISSUER`.

**Safe merge** (`AccountLinkingService`, one database transaction, unique indexes as the last
guard):

1. A known Google `sub` signs in to its account; a changed Google email is ignored.
2. Otherwise an account with the same verified email is linked — unless it already has a
   different Google identity (`GOOGLE_IDENTITY_CONFLICT`, FR-026). Linking keeps the learning data,
   fills only empty profile fields (a name still equal to the sign-up default counts as empty),
   **disables the password, ends every session of the account** and marks the email verified.
3. Otherwise a new account without a password is created.

Sessions are ended by **deleting** the account's refresh tokens. Marking them revoked would make
the old browser's next silent refresh look like token reuse (research R3), and reuse detection
would then also end the session this Google sign-in just created.

## Alternatives considered (Phương án khác)

| Option | Pros | Cons | Why not |
| --- | --- | --- | --- |
| Google Identity Services (one-tap, ID token in the browser) | Smooth UI, no redirect | Token handled by page scripts; binding to the request is weaker; still needs server verification | FR-021 asks for state + one-time value + proof of the original request; the redirect flow gives all three |
| Passport.js (`passport-google-oauth20`) | Many examples | Extra abstraction over Express, older OAuth2 patterns, PKCE/nonce not the default | `openid-client` is maintained by the OIDC spec authors and validates ID tokens fully |
| Keycloak / Auth0 as identity broker | Merge rules and MFA out of the box | Another service to run (Keycloak) or a paid SaaS; demo must run offline-ish on a laptop | Too heavy for one provider |
| Ask for the old password before linking | Owner proves both identities | The real owner is locked out when an attacker set the password (pre-hijacking) | Proving the email through Google is the stronger proof |
| Overwrite name/picture from Google at every sign-in | Always fresh | Loses what the learner edited (FR-025) | Fill-if-empty only |
| Server-side store for the OIDC transaction (Redis) | Can be revoked | Another dependency on the sign-in path | A signed cookie + the used-state guard cover replay for 10 minutes |

## Consequences (Hệ quả)

- Easier: one more provider (e.g. Microsoft) is one more `ExternalIdentityProvider`; the linking
  rules and the controller stay as they are.
- A learner who linked Google loses their old password and must set a new one in Settings to use
  email sign-in again (FR-027); the web shows this right after linking.
- The used-`state` guard lives in memory: with several user-svc instances, a replay could reach
  another instance — still refused by Google (a code works once) and by PKCE. Move it to Redis if
  user-svc is scaled out.
- Jest runs user-svc tests with `--experimental-vm-modules` because `openid-client` 6 ships ESM
  only; the mock provider runs in its own process because it does not work inside Jest's sandbox.
- We would notice a wrong decision if the mock-provider e2e tests (`google.e2e-spec.ts`) or the
  manual check with a real Google test user (T069) show a refused valid sign-in or an accepted
  forged one.
