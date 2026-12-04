# RealVolt 145 — production security checks
Baseline: crmsocial-main (2)(1).zip (139), incremental to 140–144. No SQL or Edge Function changes.

## Important: lockfile is stale
The supplied package-lock.json root omits @supabase/ssr, nodemailer and @types/nodemailer, which package.json declares. No replacement lockfile is included because registry resolution was unavailable; do not fabricate one. In a local checkout of the latest main branch, with Node 22.13+ and network access, run:

    npm install --package-lock-only --ignore-scripts --no-audit --no-fund
    npm ci --ignore-scripts --no-audit --no-fund
    npm audit --omit=dev
    npm audit
    npm run typecheck

Review the lockfile diff and audit results before committing package-lock.json. Do not run npm audit fix --force blindly. Resolve findings individually and test. If install fails, retain logs and stop. On a trusted staging environment run normal npm ci and npm run build, then test login, OAuth, PDFs, signing, CRM, and mail. Do not commit credentials.

## GitHub
Upload next.config.mjs, .gitignore and .github/workflows/security.yml at the indicated paths. Merge .gitignore if a newer version exists. Commit the regenerated lockfile from the preceding steps. GitHub Actions must be enabled. Open Actions > RealVolt security checks; the workflow runs on main pushes, pull requests, weekly and manual dispatch. It fails on high/critical audit findings or lock/typecheck errors; lower severity findings still need review. No deployment secrets are used by this workflow. Consider requiring successful checks in branch protection.

The new HTTP headers are intentionally conservative to avoid breaking PDF workers, public property pages, or OAuth. CSP, framing controls and HSTS require deployment-specific validation and are not enabled here. Check actual deployed headers using browser devtools or curl -I https://YOUR-DOMAIN/. .gitignore only prevents future untracked secret files from being added; previously tracked secrets must be removed and rotated if exposed.

## Hosting
Redeploy only after checks and staging build succeed. Use npm ci instead of npm install in hosting if supported, once lockfile is fixed. No new environment variables. No changes to transactions or accounting. No claim of zero vulnerabilities: registry audit, full build and live security tests remain outstanding.
