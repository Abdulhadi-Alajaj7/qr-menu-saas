# Loyalty pivot — Phase 2: independent platform and Super Admin

Base: the QR menu SaaS main branch at c903e29023af227a13908b54c01e83146d5413c9.
Phase 1: f0d104e3a971e78ea457cf9aa32b5aef0a91176e, contact-led account requests and trial.
Phase 2 removes unrelated QR menu routes, models, views, scripts and tests from the loyalty branch and replaces commercial admin with a dedicated audited workspace. Original history remains in main. The new branch defaults to vefa_loyalty and refuses the old qr_menu_saas database. It does not delete old or new MongoDB data.

Scope: administration, merchant account/subscription management, animated marketing preview. No real customer-facing loyalty/cashier operations yet; existing demo is explicitly simulated. The working name Vefa is not a final brand approval. Contact phone must be configured by the administrator or backend environment; user phone/credentials are not committed. Official WhatsApp templates and credentials remain necessary for actual automatic delivery.

See README.md for setup, verification, and remaining scope.
