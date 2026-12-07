# Update 166 — Email Studio (individual plain-text email pilot)
1. Run supabase/166_email_studio.sql in Supabase SQL Editor.
2. Upload app/email-studio-166.tsx (new) and app/rv-mail.tsx (replace) to GitHub app folder. The replacement is based on the latest supplied full source archive (Dec 6); compare with live file if edited since.
3. After Hostinger build, open Email Centre with a connected mailbox. Save a signature, choose a template, insert the signature and review the message. Send to your own email address. Check history and inbox.
4. Test a second agent's account for signature isolation.
No secrets, Edge Function deployment or email backend modifications. Existing consent checks and scheduling remain unchanged. Plain-text templates/signatures only; HTML branding, images, brokerage and platform sender changes, lead notifications and automation are not included. Syntax transpilation only; full build and live SQL/send tests pending.
