# Loyalty pivot — Phase 2: independent platform and Super Admin

Base: the QR menu SaaS main branch at c903e29023af227a13908b54c01e83146d5413c9.
Phase 1: f0d104e3a971e78ea457cf9aa32b5aef0a91176e, contact-led account requests and trial.
Phase 2 removes unrelated QR menu routes, models, views, scripts and tests from the loyalty branch and replaces commercial admin with a dedicated audited workspace. Original history remains in main. The new branch defaults to vefa_loyalty and refuses the old qr_menu_saas database. It does not delete old or new MongoDB data.

Phase 2 scope: administration, merchant account/subscription management, animated marketing preview. Phase 3 implements real customer cards, branded program configuration, merchant dashboard, tenant-scoped cashier accounts, QR/manual checkout, atomic stamp and redemption history. The landing demo remains explicitly simulated. The working name Vefa is not a final brand approval. Contact phone must be configured by the administrator or backend environment; user phone/credentials are not committed. Official WhatsApp templates and credentials remain necessary for actual automatic delivery.

See README.md for setup, verification, and remaining scope.

Phase 4 adds consent-based browser push, campaign history/scheduling and automatic
rules, merchant coordinates, Google Wallet issuer integration behind an explicit
server flag, and merchant password-lock UX. At Phase 4 Apple Wallet signing/update services were pending. See the Phase 4 README section for activation.

Phase 5 implements signed Apple passes, short-lived native download links,
PassKit device registration/list/retrieval/unregistration, isolated APNs
refresh queue, configurable Apple proximity text and truthful Wallet
connection statistics. Production Apple/Google account setup and physical
device verification remain prerequisites; the existing browser card works
without wallet credentials. See README for setup and device checklist.
