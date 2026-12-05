# Update 157 — Workspace application tile colours
Requires Update 156. Replace app/office-theme.tsx and add app/workspace-theme-157.css. Redeploy Hostinger. No SQL, secrets or Edge Function changes.
Application tiles follow the chosen panel and primary colours. Existing non-green presets using the original orange accent get primary-coloured tile icons; custom accent colours are respected. Classic Green retains orange icons. The logo and transaction status colours are unchanged. Layout and card sizes are unchanged.
Test: choose Royal Blue, save, return to workspace, verify tiles, refresh, then test a second agent account and restore default. Check custom accent and dark panel colours. No production build or browser testing was performed here.
