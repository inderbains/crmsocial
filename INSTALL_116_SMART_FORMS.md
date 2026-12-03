# Smart Forms 116 — pilot patch

Apply to the exact supplied crmsocial-main(1).zip baseline. Back up source and database. Test on a staging Supabase project first.

1. Run `supabase/116_smart_forms.sql` once in Supabase SQL Editor (after existing migrations).
2. Merge the four `app/` files in this patch at their existing paths, then deploy normally. No new npm packages required.
3. Back Office > Brokerage Administration > Smart Forms: upload an authorized blank PDF (max 5 MB), select category and map existing fillable PDF text fields to six supported values. Confirm publishing permission and publish.
4. As an agent in that brokerage, create/save a listing, open the draft transaction and use Add Forms > Prepare PDF. Verify populated fields. Finish draft in a PDF editor and manually upload to SignVolt, attaching it to the transaction as before.

Pilot limitations: only existing AcroForm text fields are mapped. Static PDFs have no autofill until converted to fillable templates. One form at a time; no integrated editor, automatic signing submission, broker countersigning or board delivery yet. Blank templates are stored in a restricted database table as base64 for this small pilot; use private object storage before large-scale rollout. No live database migration, build, or browser testing performed. Existing node test suite returned 132 pass/50 fail both before and after patch; missing dependencies and existing failures prevent release certification.

Test with two separate brokerages and agent/admin accounts: agents cannot publish or retire templates; agents cannot access another brokerage or retired forms; admins cannot access other brokerages; independent users cannot access templates; validate missing identity/address errors and verify a draft PDF never becomes a signed or submitted transaction automatically. Use only authorized blank forms and synthetic client details. Confirm PDF output visually. Do not deploy to production before these checks.

Rollback: restore the three modified app files from baseline and remove the new component; leave the database table intact to avoid loss of published templates.
