# Supabase email templates

Supabase sends only one email for this app: the password reset ("Forgot password" on /login). People are added with
a one-time link a director shares, not by Supabase email.

To install: Supabase › Authentication › Emails › Templates › **Reset password**.

- Subject: `Reset your Maple Maven password`
- Message body: paste all of `reset-password.html`.

It matches the app's own emails (`src/lib/email-html.ts`). The logo loads from `{{ .SiteURL }}/email-logo.png`, and
the link opens `/auth/accept`, which uses the one-time token only when the person taps Continue (email scanners open
links) and works on any device. So Authentication › URL Configuration › Site URL must be the live app,
`https://maple-maven-hub.vercel.app`. Emails go through Resend's SMTP (Authentication › Emails › SMTP Settings).
