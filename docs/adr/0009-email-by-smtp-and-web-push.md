# ADR 0009: Email through SMTP with Nodemailer; Web Push with VAPID

- Status: accepted
- Date: 2026-11-30
- Requirements: FLT-FCT-06 (alerts by push or email), sign-in by magic link

## Context

The stack table named Resend for email. Nothing sent real email yet: magic links were printed to the
dev console and production refused to start a mailer, so email sign-in could not work in production.
Tats chose Nodemailer instead of a new vendor account.

## Decisions

1. **Email goes through any SMTP server with Nodemailer** (`SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`,
   `SMTP_PASS`, `MAIL_FROM`): a Gmail or Zoho mailbox with an app password, or a domain's mailbox. Port
   465 uses TLS from the start; 587 upgrades with STARTTLS. With no SMTP host, development prints links
   and production refuses to send, as before. Moving to Resend or another provider later only changes
   the transport in `mailer.ts`.
2. **Web Push uses VAPID with the `web-push` library** (3.6.7, the line with maintained types). Keys
   live in `.env` only; the public key is also exposed as `NEXT_PUBLIC_VAPID_PUBLIC_KEY`. Each device
   that turns notifications on is a row in `push_subscriptions` (row-level security); endpoints the push
   service reports gone (404, 410) are deleted.
3. **Alerts go by push to every device with notifications on, else by email**, once each, marked with
   `sent_at`. Network calls happen outside database transactions.
4. **A scheduler calls `POST /api/jobs/alerts`** with `Authorization: Bearer $JOBS_SECRET` (compared in
   constant time). It is exempt from the session gate by exact path only. Inngest, or any cron, can call
   it; until one is set up, delivery also runs after home loads.

## Consequences

- Deliverability depends on the mailbox: a personal Gmail can land in spam and sends about 500 a day.
  Fine for a portfolio; a transactional provider is the upgrade path.
- `VAPID_SUBJECT` is a placeholder (`mailto:push@float.test`) and must be a real contact before
  production; Apple can reject invalid subjects.
- iOS gets push only for installed apps on 16.4+; the settings screen says so.
- Automated Chrome refuses push registration, so the end-to-end push check is manual.
