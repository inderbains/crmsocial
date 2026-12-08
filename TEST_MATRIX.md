# Integrated release security tests (all pending)
Use two agents A/B in brokerage X, admin X, agent/admin Y in brokerage Y, independent agent I, verified platform owner O, anonymous client. Test with normal user JWTs and direct REST/RPC requests as well as UI. Use synthetic records. Capture pass/fail and evidence without secrets.

| ID | Test | Expected |
|---|---|---|
| P01 | A reads/updates B CRM contact, note, task by ID | Denied or zero rows; unchanged |
| P02 | admin X reads A private leads, social drafts, personal mail, open-house visitors | Denied |
| P03 | O tries private CRM data | Denied |
| P04 | admin X reads A unsubmitted deal and attached PDF | Denied |
| P05 | A submits deal; admin X reviews; admin Y tries same | X allowed, Y denied |
| P06 | anonymous downloads transaction-file object | Denied |
| P07 | A guesses B Google/Meta connection or campaign ID | Denied; no provider mutation |
| P08 | revoked mail account token or expired OAuth state | Rejected, no secret exposed |
| B01 | non-owner calls rv175_get_access, rv175_set_access, rv175b_quote | Rejected by server-side owner verification |
| B02 | anonymous calls billing RPCs; authenticated calls webhook recorder | Denied |
| B03 | O grants 3 months, extends 3 months, revokes | Correct dates, audit entries, no live charge |
| B04 | individual and brokerage complimentary grants overlap | Seat counted once |
| B05 | Stripe test webhook invalid signature, replay, unrelated event | Invalid rejected; replay no duplicate; unrelated ignored |
| B06 | simulated successful payment for manually suspended user | Manual suspension stays; production enforcement pending |
| F01 | duplicate actual deposit receipt submission | One ledger posting only |
| F02 | cross-brokerage trust release and payout RPC | Denied |
| F03 | release exceeds available authorized trust amount | Rejected; ledger unchanged |
| F04 | payout before authorized completion or duplicate cheque | Rejected |
| F05 | modify approved/locked reconciliation | Rejected or controlled audited reversal |
| F06 | SaaS payment or webhook affects brokerage trust | No ledger entry or commission change |
| F07 | close deal with unresolved trust balance | Rejected |
| S01 | wrong/expired signing token, other recipient field | Rejected |
| S02 | sign completed envelope again | Rejected; final hash unchanged |
| R01 | dependency audit and production build | Findings reviewed, release blockers resolved |
| R02 | backup restore in isolated staging | Restore validated |

Record actual results before release. Never treat this checklist as proof of compliance or a passed security audit.
