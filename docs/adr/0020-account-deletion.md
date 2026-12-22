# ADR-0020: Delete the account for good, then erase the rest through one `user.deleted` event

- **Status:** Accepted
- **Date:** 2026-12-20
- **Related:** Feature 015 (`015-account-deletion`), T015

## Context (Bối cảnh)

A learner must be able to remove their account and everything tied to it (the course asks for the
right to be forgotten, and the constitution says private data stays private). The data is spread
over services that do not share a database: `user-svc` holds the account, its profile, tokens,
progress and review cards; `conversation-svc` holds sessions, messages, reports, own topics, daily
generation counts and, in MinIO, the saved recordings; `api-gateway` checks access tokens without
calling `user-svc`; `media-svc` keeps only hourly budget counters. Nothing may stay behind that
could be read back, and a learner who is deleted must not be able to keep using an old token.

## Decision (Quyết định)

1. **One endpoint, `DELETE /api/users/me`, confirmed with the password.** The body is exactly one
   of `{ password }` or, for an account that signed in only with Google and has no password,
   `{ confirmEmail }` (the account's own e-mail, compared without case and spaces). Every wrong
   confirmation answers the same `403 ACCOUNT_CONFIRMATION_INVALID`, so the answer never says which
   part was wrong. The route has its own limit, 5 a minute per address, counted apart from the
   others, so a stolen token cannot be used to guess the password.
2. **Hard delete, immediately, no grace period.** The learner asked for it, and a "deleted" flag
   would keep the e-mail taken and the data readable. The e-mail is free again right after.
3. **`user-svc` deletes the user and writes a `user.deleted` event in one database transaction**
   (Transactional Outbox, https://microservices.io/patterns/data/transactional-outbox.html). The
   `outbox_events` table has no foreign key to `users`, so the row outlives the deleted account. A
   relay publishes it to RabbitMQ with the same retry rules as `conversation-svc`. The event carries
   only `{ userId }`: no e-mail, no name, nothing to leak from a queue or a log.
4. **Every other service listens on its own queue** (Observer,
   https://refactoring.guru/design-patterns/observer): `conversation-svc.user.deleted` and
   `api-gateway.user.deleted`. A failure rejects the message into the dead-letter exchange, so it is
   neither lost nor retried forever.
   - `conversation-svc` removes sessions (their messages, mistakes, word uses, videos, photos and
     reports go by cascade), the learner's own topics, the generation counts and the learner's
     `outbox_events` rows (their payload can quote the learner) in one transaction
     (`LearnerDataRepository`), then the recordings under the `<userId>/` prefix
     (`RecordingStorage.deleteByPrefix`). The storage call comes after the rows and throws on
     failure, so the event is retried until nothing is left. Library topics and other learners are
     not touched. Running it twice is harmless.
   - `api-gateway` writes a Redis key `deleted-user:<id>` that lives for the access-token lifetime
     plus 5 minutes. `JwtAuthGuard` (HTTP and WebSocket) refuses a marked learner with `401` after
     the signature check.
   - `media-svc` and the Python services need nothing: they keep no per-learner data, except hourly
     counters in `media-svc` that expire by themselves within 2 hours.
5. **The web app asks for the confirmation inside Settings, then goes to `/login?deleted=1`**, which
   shows "Tài khoản của bạn đã được xoá." and clears the local session. Nothing is sent before the
   learner types the confirmation and presses the red button.

## Alternatives considered (Phương án khác)

| Option | Pros | Cons | Why not |
| --- | --- | --- | --- |
| Soft delete with a 30-day grace period | Lets a learner change their mind | Data stays readable, the e-mail stays taken, needs a purge job and a restore flow | The owner chose immediate deletion; a grace period doubles the work and the privacy risk |
| `user-svc` calls each service over HTTP | Simple to read | A service that is down leaves half the data behind and the learner sees an error | An event with retries and a dead-letter queue finishes the job even if a service is restarting |
| Publish the event after the delete, without an outbox | Less code | A crash between the two steps deletes the account and loses the event for good | The outbox makes "deleted" and "announced" one commit |
| Ask `user-svc` on every request whether the user still exists | No marker needed | A call on every request, and the gateway would fail when `user-svc` is down | The gateway keeps verifying tokens by itself; the marker closes the gap |
| Wait for the access token to expire (15 minutes) | Nothing to build | A deleted account would keep working for up to 15 minutes | Spec FR-009 asks for the old token to stop at once |

## Consequences (Hệ quả)

- **Eventual, not instant, for the other services.** The 204 means the account is gone from
  `user-svc`. The gateway marker and the erasure in `conversation-svc` follow within a second or two
  when RabbitMQ is up; if it is down they follow when it returns, and a failed message waits in the
  dead-letter queue for the operator.
- **Known limit: Redis down at the gateway.** If Redis cannot be read, the gateway logs a warning
  and lets the token through, as the rate limiter does (availability over strictness). The token
  still expires in at most 15 minutes, and `user-svc` has no account to answer for it, so profile
  and progress calls fail with an error; only calls that `conversation-svc` serves from its own data
  could still answer until the erasure has run.
- **Known limit: a report that is being written while the account is deleted.** The report worker
  finds no session and stops quietly; if it had already started, its rows go with the cascade, so
  nothing remains. A test covers a report event that arrives after the erasure.
- **Recordings are the last to go.** If MinIO is down, the rows are already gone and the event is
  retried until the objects are removed; the objects are named by learner id, so nobody can read
  them back through the application meanwhile.
- **Logs carry counts only.** Neither the learner id, the e-mail nor any text appears in the
  deletion logs.
- **Backups are out of scope.** A database backup taken before the deletion still contains the
  learner until it is rotated out; this is a course project with no backup policy.
