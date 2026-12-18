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
2. Test `supabase/187_brokerage_agreements.sql` followed by `supabase/188_branded_onboarding.sql` in a non-production database after 092a/b/c, 147, 182G/K/N and 186. Do not run fixture scripts against production.
3. Coordinate a short enrollment maintenance window, then apply both production migrations in that order before deploying this frontend. Older invitation acceptance RPC signatures must no longer be callable; invitations cannot be accepted through the old UI while the new deployment is pending. Existing workspaces are unaffected.
4. Deploy the exact reviewed commit. Refresh the website. Test with a fresh invitation and an unrelated brokerage account. Verify original signed copy, publish v2, accept v2 and verify v1 remains unchanged.
5. Keep public registration invite-only until real account isolation and onboarding verification are complete. No change to Clerk or Resend keys needed.

The printable copy is generated on demand from the append-only stored version and acceptance. Initial invitation acceptance also queues one branded welcome message with the exact accepted agreement and receipt attached as a PDF (or exact UTF-8 text if the font cannot represent the agreement). Pending amendments are shown inside the agent account; they do not send another welcome message. Existing billing, commission and payout processing remains separate.

## Branded onboarding (188)
- Brokerage admin opens **Office Appearance → Invitation & welcome email** and uploads a PNG/JPEG logo (maximum 512 KB) and selects the brand accent. The actual registered brokerage name is used in both messages. Configure before sending. If no logo is configured, the email shows the brokerage name.
- Uses an existing verified custom brokerage sender only while managed outbound custom sending is enabled and the existing domain-scoped credential is valid; otherwise uses notifications@realvolt.ca and identifies the brokerage via RealVolt. No custom domain is invented. Email clients may choose not to display inline images.
- The email invitation includes the existing secure invitation link. When the agent accepts, account activation and the immutable agreement receipt are saved independently of mail delivery; a durable welcome job is created in the same transaction. The signed copy is archived with Brokerage Sent before attempting provider delivery. The original recipient is verified by membership and acceptance.
- The post-acceptance client triggers the job immediately. The existing authenticated mail worker can process remaining queued jobs if configured; the brokerage's Agreements panel also offers a send action for a still-queued welcome. Failed or uncertain attempts are not blindly retried: check Brokerage Sent and the provider first. Provider acceptance is not proof of inbox delivery.
- Validate both sending routes and both messages with a fresh authorized test invitation on the deployed site. No emails are sent retroactively for previous acceptances or agreement amendments. No billing or payment is initiated.
