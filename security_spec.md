# Security Specification — JNE Salatiga Pickup Command

## 1. Data Invariants
1. **Strict RBAC Provisioning**: Only the bootstrapped Superadmin (`jnesala3@gmail.com`, verified email) or an active Superadmin in `users` can create, update, or delete `staff_accounts` and modify another user's `role` or `isActive` status.
2. **No Self-Assigned Roles**: A newly authenticated user can only create their own `users/{uid}` document by referencing an active `staff_accounts/{inviteId}` whose `email` matches `request.auth.token.email` (with `email_verified == true`, or password-authenticated `@dispatcher.jnesalatiga.local` strictly locked to `role == 'cs'`) and whose `role` matches the invite verbatim.
3. **Pickup Ownership & Tiered Updates**:
   - Only active `cs`, `atasan`, `admin`, or `superadmin` staff can create `pickups` (`createdById == request.auth.uid`), edit pickup details, or reassign `assignedCourierId` / `assignedCourierName`.
   - Active `kurir` and `driver` users can ONLY read `pickups` assigned to them (`resource.data.assignedCourierId == request.auth.uid`), and can ONLY update status/proof/failure/area-mismatch fields on their assigned pickups (never reassigning couriers or changing customer metadata).
   - Once a pickup reaches a terminal status (`picked_up` or `failed`), courier updates are blocked (`admin` or `superadmin` may override status if correction is needed, while `atasan` may edit descriptive customer/package metadata).
4. **Photo Validation Required on Terminal Courier States**: A courier/driver transitioning a pickup to `picked_up` must provide non-empty `proofPhotoUrl`; transitioning to `failed` must provide both `proofPhotoUrl` and `failureReason`.
5. **GPS Location Isolation**: A courier/driver can only write their own `courier_locations/{courierId}` where `courierId == request.auth.uid`. Only active dispatchers/managers (`cs`, `admin`, `atasan`, `superadmin`) or the owning courier/driver can read `courier_locations`.
6. **Temporal Integrity**: `createdAt`, `updatedAt`, and `timestamp` fields are strictly validated against `request.time`.
7. **Immutable Proof Photos**: Courier proof photos in `pickup_proofs/{proofId}` can only be created by the assigned courier/driver (or admin/superadmin) for an existing pickup, must be compressed JPEG/PNG/WebP data URIs (`<= 350KB`), cannot be listed or updated, and can only be read by staff/assigned courier/driver.

## 2. "Dirty Dozen" Attack Payloads (Expected: PERMISSION_DENIED)
1. **Unauthenticated Pickup Read**: `get /pickups/p1` with `auth: null`.
2. **Self-Privilege Escalation on Signup**: `create /users/attackerUid` with `role: "superadmin"` and bogus `inviteId` by uninvited user.
3. **Unverified Email Spoof**: `create /users/spoofUid` with `email: "jnesala3@gmail.com"` and `email_verified: false`.
4. **Courier Reading Another Courier's Pickup**: `get /pickups/p_other` where `assignedCourierId != courierUid`.
5. **Courier Reassigning Pickup**: `update /pickups/p1` by assigned courier modifying `assignedCourierId` and `customerPhone`.
6. **Shadow Field Injection on Pickup Create**: `create /pickups/p1` by CS including extra ghost field `isVerified: true`.
7. **Post-Completion Tampering by Courier**: `update /pickups/p_completed` (where `existing().status == 'picked_up'`) by courier attempting to change `proofPhotoUrl` or `status`.
8. **Courier Completing Without Proof Photo**: `update /pickups/p1` setting `status: "picked_up"` with `proofPhotoUrl: ""`.
9. **Spoofed GPS Location Write**: `write /courier_locations/otherCourierUid` by `attackerCourierUid`.
10. **Non-Superadmin Creating Staff Account**: `create /staff_accounts/stf_99` by `cs` or `kurir`.
11. **Client-Clock Timestamp Forgery**: `create /pickups/p1` with `createdAt` set to a past timestamp instead of `request.time`.
12. **Blanket Notification Scraping**: `list /notifications` where `targetUserId != request.auth.uid` by a courier.
