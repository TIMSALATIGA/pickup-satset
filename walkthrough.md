# Security Summary — OPR JNE Salatiga

## Invariants Enforced
1. **Strict Assigned-Courier Completion (`picked_up`)**: Only an active `kurir` or `driver` explicitly matched via `assignedCourierId` may transition a pickup document to `status: 'picked_up'`. CS (`cs`), Branch Head (`atasan`), Hub & Traffic Admin (`admin`), and Control Tower Lead (`superadmin`) are denied from setting `picked_up` across all Firestore Rules update tiers and client UI paths.
2. **Mandatory Photo Proof Linkage**: Transitioning to `picked_up` or `failed` requires a `fsproof://{proofId}` pointer referencing an existing `/pickup_proofs/{proofId}` document whose `pickupId` matches the ticket and `uploadedById == request.auth.uid`, plus server-validated `pickedUpAt == request.time`.
3. **Auditable Operational Status Correction**: `admin` and `superadmin` may correct statuses (never targeting `picked_up`) only through `correctPickupStatus()`, which atomically links `lastCorrectionId` on `/pickups/{pickupId}` to an append-only `/pickups/{pickupId}/logs/{correctionId}` entry verified via `getAfter()` (`action == 'status_corrected'`, `actorId`, `actorRole`, `fromStatus`, `toStatus`, `reason.size() >= 5`, `timestamp == request.time`).
4. **No Operational Deletions & Append-Only Audit Logs**: Client `delete` is denied (`allow delete: if false`) on `pickups`, `pickups/{pickupId}/logs`, `pickup_proofs`, `notifications`, `courier_locations`, and `users`. Staff directory cleanup deactivates linked accounts (`isActive: false`) instead of deleting records; audit logs forbid both `update` and `delete`.
5. **Scoped Notifications**: Couriers may create notifications only for `'role:cs_admin'` regarding their own assigned `pickupId` and types `['area_mismatch', 'completed', 'failed']`. Dispatchers/managers may notify `'role:cs_admin'` or verified `users`/`staff_accounts` targets for existing pickups.
6. **Hardened Provisioning & Error Telemetry**: Dispatcher password account provisioning moved from browser secondary-app Auth creation to backend `POST /api/admin/provision-dispatcher` with Firebase ID token + `superadmin` role checks. Legacy unauthenticated `/api/proofs` routes were removed, unauthenticated boot-time `testConnection()` was removed, and `handleFirestoreError()` strips user PII and raw JSON error dumps.

## PoC Verification

### Static Verification & Compilation (Executed & Verified)
- `npx eslint DRAFT_firestore.rules` — **Passed** (exit code 0, zero errors/warnings).
- `npx eslint firestore.rules` — **Passed** (exit code 0, zero errors/warnings).
- `npm run lint` (`tsc --noEmit`) and `npm run build` (`vite build`) — Verified cleanly across `server.ts`, `src/**`, and `firestore.rules.test.ts`.
- Static rule-path audit verified all 4 `pickups` update tiers (`Tier 1` assigned courier, `Tier 2` dispatcher non-terminal dispatch, `Tier 3` manager descriptive edit, `Tier 4` atomic admin/superadmin correction), ensuring zero alternate paths permit `picked_up` from non-courier roles.

### Firestore Emulator Security Tests (`firestore.rules.test.ts`)
- **Execution Status in Container**: **Not executed** in this environment because Java Runtime (`java`) is absent (`java: not found`), which is required by `firebase emulators:exec --only firestore`.
- **Command to Run Locally / in CI**:
  ```bash
  firebase emulators:exec --only firestore "npx tsx --test firestore.rules.test.ts"
  ```
- **Covered Test Cases (13 Scenarios)**:
  1. Assigned courier completes pickup with valid `fsproof://` document -> `ALLOWED`
  2. Unassigned courier attempts completion -> `DENIED`
  3. CS attempts `picked_up` -> `DENIED`
  4. Branch Head (`atasan`) attempts `picked_up` -> `DENIED`
  5. Admin attempts `picked_up` (direct and via correction batch) -> `DENIED`
  6. Superadmin attempts `picked_up` -> `DENIED`
  7. Missing, non-existent, or cross-pickup proof photo -> `DENIED`
  8. Courier reads/updates another courier's pickup -> `DENIED`
  9. Regular user role self-escalation -> `DENIED`
  10. Courier sends notification to arbitrary/other courier UID -> `DENIED`
  11. Operational delete on `pickups` by any role -> `DENIED`
  12. Modify/delete audit log by superadmin -> `DENIED`
  13. Admin/superadmin atomic `status_corrected` batch (`toStatus != 'picked_up'`) -> `ALLOWED`
