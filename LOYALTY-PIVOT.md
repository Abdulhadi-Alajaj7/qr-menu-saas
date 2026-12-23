# Loyalty platform pivot — first UI milestone

This branch is based on the QR Menu SaaS main-branch commit c903e29023af227a13908b54c01e83146d5413c9. Vefa is a temporary working brand, not an approved commercial name.

## Implemented
- Original, responsive loyalty landing in Turkish, Arabic (RTL), and English.
- Interactive stamp and prepaid-card demonstrations. No API requests for these sample actions, and no claim of actual wallet issuance.
- Seven-day trial messaging and manual contact-led onboarding; WhatsApp opens only when VITE_CONTACT_WHATSAPP is explicitly configured.
- Existing authentication screens use loyalty-oriented positioning; normal email/password login remains functional during migration, and the landing/sign-in surfaces no longer promote self-registration.
- Existing dashboard/menu modules and backend unchanged in this milestone.

## Next milestone — real closed onboarding and phone verification
- Choose the verification channel before implementing login changes: manual verification by admin during WhatsApp contact (no paid SMS), or an approved OTP provider.
- Normalize international numbers, enforce uniqueness, record verification evidence and enforce it server-side.
- Add admin-only merchant creation and trial activation; retire the legacy public registration route/API at the same time so existing accounts are not locked out without a replacement.
- Switch merchants to verified phone authentication only after integration/regression testing. Retain safe administrator access separately.
- Replace the QR menu domain logic with loyalty programs, customers, campaigns, stamp/prepaid ledgers, Wallet integrations and role-scoped cashier actions in later branches.
- Not a production-ready loyalty backend; do not deploy this branch as a finished service.

## Commercial onboarding milestone
- /register is a request form, not an account creator. It opens a prefilled WhatsApp message with the merchant's name, business, number and preferred language. No automatic WhatsApp message is sent by this link.
- Public registration API now rejects direct signup. Super Admin > Loyalty & subscription management (/admin/commercial) creates an owner with a manually confirmed international phone, explicit optional reminder consent, seven-day trial and a one-time randomly generated password. Phone and password sign-in is supported for these merchants; legacy owners/admins can still sign in with email. Merchants can change their temporary password (other sessions revoked). New merchants see an account/subscription workspace, not the legacy QR menu workspace.
- The same-feature monthly, six-month and yearly plans support editable prices and date-bounded discounts. An absent price is displayed as contact-for-pricing; no real payment or price is assumed. Public prices return to base automatically after the offer end. Admin confirms a manual payment before assigning or extending a term; old paid time is retained, and stale concurrent updates are rejected.
- Merchant status derives from the actual end timestamp. Expired accounts may sign in to see renewal instructions; no real stamp/cashier feature is active yet. Future loyalty API mutators must enforce active membership server-side and role/tenant scoping before release.
- Public contact is editable in Super Admin. Set LOYALTY_CONTACT_PHONE (international digits) in backend/.env as fallback for first run, or set the number directly in admin. The supplied business number is intentionally not committed to a public repo. VITE_CONTACT_WHATSAPP is no longer used. Use a separate test database during this migration.
- Automatic reminders: optional persistent worker scans every five minutes, starts eligibility two days before expiry, and sends an expiration reminder after expiry. Consent is required. Database claims prevent repeat attempts per merchant, period and reminder kind; accepted means the API returned a message ID, NOT delivery. Failures, crashes and ambiguous requests require operator review; no automatic retries to avoid duplicate sends. A process must be running for the worker to operate. A paid or official WhatsApp Business Platform integration, approved templates with two body variables (name and expiry date) in ar/tr/en_US, and credentials configured in backend/.env are still required. No messages are sent by default. Do not enable unofficial WhatsApp browser automation.
- Next: production database integration tests, credential recovery, reminder status webhooks/reconciliation and an operator retry workflow, cashier accounts, real customer cards and secure QR/code lookup, wallet issuance and stamp/redemption ledgers.

### Verification
- Backend: `node --test backend/test/loyalty-rules.test.js backend/test/loyalty-http.test.js` (8 tests passed; HTTP uses a stubbed database boundary, no live MongoDB).
- Frontend: `npm run build` and `npx playwright test -c playwright.loyalty.config.js` (4 tests passed in Chromium using mocked commercial APIs, no real WhatsApp sends). Arabic landing and mobile registration were also visually reviewed.
- Existing legacy signup integration scenarios assume public account creation; these intentionally need migration to admin provisioning or seeded fixtures in this branch. Do not treat this milestone as a production-ready release.
- Reference: https://nuqtaty.com/ (product research; original interface and copy); https://developers.facebook.com/docs/whatsapp/ for official messaging; https://developers.facebook.com/docs/graph-api/reference/whats-app-business-account/message_templates/ for templates.
