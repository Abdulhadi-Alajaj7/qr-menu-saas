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
