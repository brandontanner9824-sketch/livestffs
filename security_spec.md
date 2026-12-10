# SuppliesForSales.com — Firestore Security Specification (Phase 0)

## 1. Data Invariants

1. **Public Catalog Integrity**: Only `products` with `status == 'active'`, `categories` with `status == 'active'`, `brands` with `status == 'active'`, `banners` with `status == 'active'`, `blogPosts` with `status == 'published'`, and `reviews` with `approved == true` may be read publicly. Draft/archived/unapproved records are strictly restricted to Admins and authorized Staff.
2. **PII Isolation**: Customer records (`/customers/{customerId}`), orders (`/orders/{orderId}`), order items (`/orderItems/{orderItemId}`), quotations (`/quotations/{quotationId}`), invoices (`/invoices/{invoiceId}`), wishlists (`/wishlists/{customerId}`), and comparison lists (`/compareProducts/{customerId}`) are strictly readable only by `request.auth.uid == customerId` (or resource `customerId == request.auth.uid`) or Admin/Staff.
3. **Zero Privilege Escalation**: No user may create or modify `/admins/{uid}` or `/staffRoles/{uid}` unless they are already an Admin (`isAdmin()`). Customers cannot set `loyaltyPoints`, `status == 'suspended'`, or approve their own `reviews` (`approved` must be `false` on customer create).
4. **Order & Financial Integrity**: Customers can create an `order` only for themselves (`incoming().customerId == request.auth.uid`), with `orderStatus == 'pending'`, `paymentStatus == 'pending'`, and `createdAt == request.time`. Customers cannot unilaterally mark an order `paid` or `delivered`, nor modify `grandTotal` after creation.
5. **Terminal State Locking**: Orders in terminal status (`delivered`, `cancelled`) and Invoices in terminal status (`paid`, `void`) cannot be mutated by non-admins.
6. **Temporal Integrity & Path Hardening**: All document IDs in single-document operations must match `^[a-zA-Z0-9_\\-]+$` (`<= 128` chars), all string fields enforce `.size()` bounds, and arrays are strictly bounded.
7. **CMS Approval & 11-Language Isolation**: Public storefront readers can only read `pages`, `articles`, `blogs`, `guides`, `faqs`, `brandPages`, `landingPages`, and `homepageSections` when `status == 'published'`, and `banners` / `promotions` when `status == 'active'`. Draft, pending_review, approved, scheduled, rejected, and archived documents are restricted to staff with `content:write` or Admins. Every CMS entity requires a valid `language` code among the 11 isolated languages (`en`, `de`, `es`, `fr`, `it`, `nl`, `pt`, `pl`, `sv`, `no`, `ro`).
8. **Marketing & Subscriber PII Isolation**: `newsletters`, `marketingSegments`, `emailTemplates`, `campaigns`, `notificationsLog`, and `affiliates` are readable and listable only by Admin or `content:write` staff (while newsletter signup permits strictly validated public creation).
9. **AI Product Intelligence Governance**: `aiRecommendations`, `aiApprovalHistory`, `aiLearningRules`, `aiReports`, and `aiSettings` are internal catalog governance collections accessible strictly to Admins and staff with `products:write` permission. `aiApprovalHistory` enforces `actorUid == request.auth.uid` on creation and forbids non-admin updates or deletes so approval trails cannot be forged.

## 2. The "Dirty Dozen" Attack Payloads

1. **Identity Spoofing on Order Create**: Authenticated user A creates `/orders/ord_1` with `customerId: "user_B"`. -> **DENIED** (`incoming().customerId == request.auth.uid`).
2. **Shadow Field Injection on Customer Create**: User creates `/customers/{uid}` with extra field `isAdmin: true`. -> **DENIED** (`keys().hasOnly(...)`).
3. **Self-Approved Review Spoofing**: Customer creates `/reviews/rev_1` with `approved: true`. -> **DENIED** (`incoming().approved == false`).
4. **Privilege Escalation via StaffRoles**: Non-admin writes `/staffRoles/{uid}` with `role: "admin"`. -> **DENIED** (`isAdmin()`).
5. **Payment Bypass on Order Create**: Customer creates `/orders/ord_2` with `paymentStatus: "paid"` and `grandTotal: 0`. -> **DENIED** (`paymentStatus == 'pending'` and `grandTotal >= 0`).
6. **Blanket List Scraping of Customers**: Non-admin executes `list` on `/customers`. -> **DENIED** (`isAdmin()` or `hasStaffPermission('orders:read')`).
7. **Cross-Tenant Order Listing**: User A runs `list` on `/orders` without `where('customerId', '==', uid)`. -> **DENIED** (`resource.data.customerId == request.auth.uid`).
8. **Draft Product / Draft CMS Page Leak**: Public user attempts `get` on `/products/prod_draft` or `/pages/page_draft` where `status != 'active' / 'published'`. -> **DENIED** (`existing().status == 'published'`).
9. **Resource Poisoning via Oversized ID**: Attacker requests `create` on `/reviews/` + 500-char ID. -> **DENIED** (`isValidId(reviewId)`).
10. **Timestamp Forgery**: User submits `/orders/ord_3` with backdated `createdAt`. -> **DENIED** (`incoming().createdAt == request.time`).
11. **Terminal Order Tampering**: Non-admin updates `/orders/ord_delivered` where `existing().orderStatus == 'delivered'`. -> **DENIED**.
12. **Email Spoofing Admin Bypass**: Attacker signs in with unverified token matching admin email (`email_verified == false`). -> **DENIED** (`request.auth.token.email_verified == true`).
13. **Newsletter Subscriber List Scraping**: Unauthenticated or standard user runs `list` on `/newsletters`. -> **DENIED** (`hasStaffPermission('content:write')`).
14. **Unauthorized AI Queue Read / Tampering**: Public user or standard shopper reads `/aiRecommendations` or modifies `/aiLearningRules`. -> **DENIED** (`hasStaffPermission('products:write')` / `isAdmin()`).
15. **AI Approval Audit Trail Forgery**: Compromised staff member creates `/aiApprovalHistory/hist_1` with `actorUid: "another_uid"` or attempts to delete audit logs. -> **DENIED** (`actorUid == request.auth.uid`, `allow delete: if isAdmin()`).
