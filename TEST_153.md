# Staging acceptance tests (all pending)
| Test | Expected result |
|---|---|
| Existing password login and invited agent | Existing account and brokerage retained |
| Google / Microsoft login | Correct account, optional mail consent |
| Deny mailbox consent | Login retained; no mail sent |
| Connect Gmail / Outlook / approved SMTP | Correct authenticated sender; send only to controlled test address |
| Reconnect / disconnect | No new sends after disconnect; reconcile in-flight requests |
| Two agents and two brokerages | No cross-account histories, credentials, private CRM or drafts |
| SMTP bad host / bad certificate | Rejected |
| CRM send | Provider acceptance logged; check actual received message and sender |
| Marketing without consent or after unsubscribe | Blocked; legitimate transaction correspondence unaffected |
| Scheduled email and cancel | Sends once after due time; cancelled job does not send |
| Interrupted/unknown job | No blind retry |
| Open House opted-out / duplicate / disabled | No unsolicited or duplicate queued mail; test with controlled addresses only |
| SignVolt compatible test PDF | Secure invitation and completed PDF email from agent, verification code separately |
| Protected PDF | Fails safely, no invitation |
| Brokerage mailbox connect | Expected address verified; private agent account not exposed |
| CIR preview and approval | Neither sends mail |
| Manual CIR Send | Approved packet from brokerage mailbox only, authorized admin, no duplicate |
| Disconnected brokerage mailbox | Fail closed, no personal fallback |
| Existing trust, commission and closing workflows | No regression |
| npm audit / build / TypeScript | Resolve high/critical advisories and pass compilation |

Record test date, environment, pass/fail, redacted provider message ID and evidence. Never include actual client PDFs or tokens in reports.
