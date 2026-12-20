# RealVolt 227 — CRM automatic email

1. Back up Supabase and run `supabase/227_crm_automatic_email.sql` once in SQL Editor. Requires existing CRM SQL 003/023 and email SQL 136/149 and managed mail setup. Re-running 227 is safe. No Edge Function deployment is needed.
2. Deploy this GitHub revision to Hostinger. Existing Resend credentials, managed sender provisioning, `RV_MAIL_ENCRYPTION_KEY` and HTTPS `RV_MAIL_ORIGIN` are reused. No provider key belongs in browser code.
3. In CRM → Automations, use **Send test email** to your verified login address. Provider acceptance does not prove inbox delivery. Look in Sent and your inbox/spam. The test uses sample content and never enrolls a real contact.
4. For live delivery the existing **RV_MANAGED_EMAIL_LIVE=true** server release gate must already be enabled after validating its broader mail effects. In test mode, self-tests work but automatic sending remains disabled. Do not change the gate solely to test.
5. Choose **Automatic buyer email** or add a **Send email automatically** action to a workflow. Enter the sender name and business mailing address. Edit the message, choose the delay, test the step, save OFF, then enable explicitly.
6. Create a new test contact with your own email and recorded Opted in consent, matching the workflow trigger and contact type. The workflow is executed by the existing authenticated /api/rv-automation/run or /api/rv-mail/worker cron. Either scheduled route is sufficient; a mail-worker tick processes up to one CRM job. If neither cron is configured, follow the private scheduling instructions in REALVOLT_AUTOMATION_ENGINE_SETUP.md or INSTALL_138_MAIL.md. Do not put scheduler credentials in URLs or public logs.
7. Verify Activity log and Sent. Only new matching events enroll, and every automatic send checks current consent, unsubscribe status, owner and active workflow. A failed/uncertain attempt stops that sequence and is never automatically transmitted again. Other existing draft workflows stay drafts.

For production rollback, pause workflows. Revert app code if needed; retain history and the additive SQL. No automatic send is triggered by installing this migration.
