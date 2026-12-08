# RealVolt 176 — Security and financial safeguards (staging pilot)
Baseline: December 6 source archive and patches 142–145, 175A–C. No live database connection or full application test was available.

1. Use a staging project and take a backup. Install 175A/B first. Run supabase/VERIFY_176_READ_ONLY.sql to collect metadata. Review existing 142/143/144 verification files included for convenience.
2. Run supabase/176_billing_permission_hardening.sql in staging SQL Editor. It reasserts existing private billing grants and checks inherited access before commit. If any error occurs, do not bypass it; transaction rolls back. No changes to customer data, trust entries, payments or suspension states. No GitHub upload or PowerShell required.
3. Repeat VERIFY_176_READ_ONLY.sql. Expected: the two new private billing tables have RLS on and no direct browser access; the three billing admin RPCs have authenticated execution only (among client/service roles); the webhook event RPC has service execution only. Function execution privileges alone do not prove authorization: test the owner checks below.
4. Use TEST_MATRIX.md with disposable staging accounts and fake transaction data. Do not run mutation tests against real trust accounts. Do not activate billing before all gates pass.

Scope: narrowly reasserts existing 175A/B grants, does not implement production billing enforcement, MFA, new encryption, or financial logic. No security certification. SQL syntax and behavior require execution in PostgreSQL staging; metadata queries cannot prove tenant isolation. No blanket privilege changes on older tables or RPCs. If existing deployments differ, reconcile before production rollout.
