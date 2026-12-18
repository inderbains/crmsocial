# RealVolt — Brokerage agreement versions (187)

## Workflow
- Create and save the agent profile (without sending yet), open **Agent Management → View → Agreements**, review the saved plan and publish brokerage-approved agreement wording. If no offer was published, an initial standard membership confirmation is generated for the verified invited agent.
- Send invitation as before. The verified agent reviews a scrollable versioned contract, confirms the full name and checks the electronic acceptance box. The exact document and acceptance receipt are stored atomically with account activation.
- Both the brokerage admin's agent profile and the agent's My profile & billing show accepted copies. Print / Save PDF renders the stored text and acceptance receipt rather than today's editable profile.
- To amend wording, use **Agreements → Publish an amended agreement**. An active agent reviews the latest offer in My profile & billing and explicitly accepts it. Original accepted versions remain.
- Publishing an agreement does not change compensation settings or collect money. Existing financial profile changes and billing are separate; publish a new version whenever the saved plan changes. An outdated offer cannot be accepted. This is electronic consent, not a SignVolt signature certificate or a substitute for a brokerage-reviewed employment/contractor or regulatory agreement.
- Existing agents' earlier acceptance dates are not backfilled as signed contract copies. Publish a current version for them to review.
- This update retains agreement records and prevents hard deletion of profiles/brokerages with agreement history; use existing archival workflows.

## Rollout
1. Review PR and pass frontend and disposable PostgreSQL integration checks.
2. Test the SQL script `supabase/187_brokerage_agreements.sql` in a non-production database after 092a/b/c and 186. Do not run fixture scripts against production.
3. Coordinate a short enrollment maintenance window, then apply the production migration before deploying this frontend. Older invitation acceptance RPC signatures must no longer be callable; invitations cannot be accepted through the old UI while the new deployment is pending. Existing workspaces are unaffected.
4. Deploy the exact reviewed commit. Refresh the website. Test with a fresh invitation and an unrelated brokerage account. Verify original signed copy, publish v2, accept v2 and verify v1 remains unchanged.
5. Keep public registration invite-only until real account isolation and onboarding verification are complete. No change to Clerk or Resend keys needed.

The printable copy is generated on demand from the append-only stored version and acceptance; no separate PDF binary is uploaded or automatically emailed. Pending amendments are shown inside the agent account; no new email delivery is triggered. Existing billing, commission and payout processing remains separate.
