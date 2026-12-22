# Security Specification — JNE Salatiga Pickup Command

## 1. Data Invariants
1. **Strict RBAC Provisioning**: Only the bootstrapped Superadmin (`jnesala3@gmail.com`, verified email) or an active Superadmin in `users` can create, update, or delete `staff_accounts` and modify another user's `role` or `isActive` status. Dispatcher password account creation in Firebase Auth is performed server-side after ID token + superadmin verification.
2. **No Self-Assigned Roles or Escalation**: A newly authenticated user can only create their own `users/{uid}` document by referencing an active `staff_accounts/{inviteId}` whose `email` matches `request.auth.token.email` and whose `role` matches the invite verbatim. Users updating their own profile may only touch `displayName`, `phone`, `vehicleInfo`, and `updatedAt` (never `role`, `isActive`, `inviteId`, `uid`, or `email`).
3. **Strict Assigned-Courier Pickup Completion (`picked_up`)**:
   - **ONLY** an active `kurir`, `driver`, or `admin` (when doubling as pickup officer) **explicitly assigned** to that pickup (`assignedCourierId == request.auth.uid` or verified `inviteId`) may set `status: 'picked_up'`.
   - `cs`, `atasan`, and `superadmin` are **strictly blocked** from setting `status: 'picked_up'` via any direct update or correction path, and `admin` cannot set `picked_up` on pickups assigned to another courier or via `status_corrected`.
   - Transitioning to `picked_up` requires `pickedUpAt == request.time`, and transitioning to `failed` requires `failureReason` (>= 3 chars). `proofPhotoUrl` is **optional** for both `picked_up` and `failed`; whenever provided, it must be a verified `fsproof://{proofId}` referencing an existing `/pickup_proofs/{proofId}` document whose `pickupId` matches the pickup document and `uploadedById == request.auth.uid`.
4. **Auditable Special Status Correction**:
   - Operational status corrections are restricted to `admin` and `superadmin`, cannot target `picked_up`, and must atomically write a `logs/{lastCorrectionId}` entry (`action: 'status_corrected'`) enforced via `getAfter()` containing `actorId`, `actorRole`, `fromStatus`, `toStatus`, `reason`, and `timestamp == request.time`.
5. **No Operational Deletions & Append-Only Audit Logs**:
   - `pickups`, `pickups/{pickupId}/logs`, `pickup_proofs`, `notifications`, and `courier_locations` forbid `delete` from the client application (`allow delete: if false`).
   - `logs` forbid `update` and `delete` (`allow update, delete: if false`) and verify `actorId == request.auth.uid` and `actorRole == currentUserRole()`.
6. **Scoped Notifications**:
   - Couriers (`kurir`/`driver`) and `admin` acting as courier can only create notifications addressed to `'role:cs_admin'` for their own assigned `pickupId` and types `['area_mismatch', 'completed', 'failed']` (while `admin` also holds dispatcher notification privileges).
   - Dispatchers/managers can only target `'role:cs_admin'` or an existing registered `users`/`staff_accounts` identifier for an existing `pickupId`.
7. **Temporal Integrity**: `createdAt`, `updatedAt`, `pickedUpAt`, and log `timestamp` fields are strictly validated against `request.time`.
8. **Input Operator Identity & Immutability**: Newly created pickups must record `inputOperatorName` (non-whitespace, 2–80 chars) and `inputOperatorUid == request.auth.uid`. Both fields are immutable after creation; legacy documents without these fields remain compatible and cannot be retrofitted via update. Shared Pickup Dispatcher login (`srg.salatiga@jne.co.id`) is verified under password auth with strict `cs` role enforcement.

## 2. Adversarial Test Scenarios (Expected: PERMISSION_DENIED / ALLOWED)
1. **Assigned Courier Completes Pickup With Valid Linked Proof**: `update /pickups/p1` by assigned `kurir` with `status: 'picked_up'`, valid `fsproof://{proofId}` matching `p1`, and `pickedUpAt: serverTimestamp()` -> **ALLOWED**.
2. **Unassigned Courier Completes Pickup**: `update /pickups/p1` by another `kurir` -> **PERMISSION_DENIED**.
3. **CS Completes Pickup**: `update /pickups/p1` by `cs` setting `status: 'picked_up'` -> **PERMISSION_DENIED**.
4. **Atasan (Branch Head) Completes Pickup**: `update /pickups/p1` by `atasan` setting `status: 'picked_up'` -> **PERMISSION_DENIED**.
5. **Admin Completes Unassigned/Other Courier's Pickup or Uses Correction**: `update /pickups/p1` (assigned to `kurir_1`) by `admin` setting `status: 'picked_up'` directly or via correction path -> **PERMISSION_DENIED**.
6. **Superadmin Completes Pickup**: `update /pickups/p1` by `superadmin` setting `status: 'picked_up'` -> **PERMISSION_DENIED**.
7. **Assigned Courier Completes/Fails Pickup Without Photo vs Invalid Proof Photo**: `update /pickups/p1` by assigned `kurir` omitting `proofPhotoUrl` -> **ALLOWED**; with empty, non-existent, or mismatched `proofPhotoUrl` -> **PERMISSION_DENIED**.
8. **Courier Modifies Another Courier's Pickup**: `update /pickups/p_other` by `kurir` -> **PERMISSION_DENIED**.
9. **Regular User Elevates Own Role**: `update /users/{uid}` changing `role: 'superadmin'` -> **PERMISSION_DENIED**.
10. **Invalid Notification Target**: `kurir` creating notification targeting another courier UID or fake UID -> **PERMISSION_DENIED**.
11. **Deleting Pickup Through App**: `delete /pickups/p1` by `kurir`, `cs`, `admin`, or `superadmin` -> **PERMISSION_DENIED**.
12. **Modifying or Deleting Audit Log**: `update` or `delete /pickups/p1/logs/log1` by any role including `superadmin` -> **PERMISSION_DENIED**.
13. **Valid Auditable Status Correction**: Batch update `/pickups/p1` + create `/pickups/p1/logs/{corId}` by `admin`/`superadmin` with `action: 'status_corrected'`, `fromStatus`, `toStatus != 'picked_up'`, `reason` -> **ALLOWED**.
14. **Admin Assigned as Pickup Officer Completes Own Assigned Pickup With Valid Proof**: `update /pickups/p_admin` (assigned to `admin_1`) by `admin_1` with `status: 'picked_up'`, valid `fsproof://{proofId}` uploaded by `admin_1`, and `pickedUpAt: serverTimestamp()` -> **ALLOWED**.

9. **Return Handover RBAC & Staff Accountability (`retur_*`)**:
   - Level "petugas" (`superadmin`, `atasan`, `admin`, `cs`) may read `retur_items`, `retur_batches`, `retur_sellers`, `retur_reasons` and create `retur_items` + `retur_batches` with mandatory `petugasName` (trimmed 2–80 chars), `savedBy == request.auth.uid`, and `savedAt == request.time`.
   - `cs` and `atasan` cannot `update` or `delete` `retur_items`, nor create/update `retur_sellers` or `retur_reasons`.
   - Level "admin" (`superadmin`, `admin`) may `update` (recording `updatedBy == request.auth.uid` and `updatedAt == request.time`) and `delete` `retur_items`, and may `create`/`update` `retur_sellers` and `retur_reasons`.
   - `retur_batches` is strictly immutable (`update, delete` denied for everyone).
   - `kurir` and `driver` are completely denied access (`read`/`write`) to all `retur_*` collections.
10. **Return Resi Normalization**: Every `retur_items` document stores normalized `resiNorm` (uppercase, no whitespace) for duplicate-AWB queries.

15. **Petugas (`cs`/`atasan`) Creates `retur_batches` & `retur_items` With Valid `petugasName`**: Batch write with `petugasName` (2–80 chars), `savedBy == auth.uid`, `savedAt == request.time` -> **ALLOWED**.
16. **Create `retur_items` / `retur_batches` Without or Whitespace-Only `petugasName`**: Missing or `< 2` trimmed chars `petugasName` -> **PERMISSION_DENIED**.
17. **Field Agents (`kurir`/`driver`) Read or Query Any `retur_*` Collection**: `get`/`list` on `retur_items`, `retur_batches`, `retur_sellers`, `retur_reasons` -> **PERMISSION_DENIED**.
18. **Petugas (`cs`/`atasan`) Updates or Deletes `retur_items` or Manages `retur_sellers`/`retur_reasons`**: `update`/`delete` on `retur_items` or `create`/`update` on `retur_sellers`/`retur_reasons` -> **PERMISSION_DENIED**.
19. **Admin / Superadmin Updates & Deletes `retur_items` + Manages `retur_sellers`/`retur_reasons`**: `update` with `updatedBy`/`updatedAt` and `delete` on `retur_items`, `create`/`update` on `retur_sellers`/`retur_reasons` -> **ALLOWED**.
20. **Modify or Delete `retur_batches` by Any Role (Including Superadmin)**: `update`/`delete` on `retur_batches` -> **PERMISSION_DENIED**.
