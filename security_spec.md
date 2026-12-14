# Security Specification — Model App Hotel

## 1. Data Invariants
1. **Default-Deny Baseline**: Every unmapped collection or document path is denied by `match /{document=**} { allow read, write: if false; }`.
2. **Verified Identity & Bootstrapped Admin**: All writes and operational reads require `request.auth != null && request.auth.token.email_verified == true`. Only the bootstrapped owner (`designingwebappsalls@gmail.com` with `email_verified == true`), documents in `/admins/{uid}`, or active `/staff/{uid}` can access hotel operational collections.
3. **Referential Integrity**: A `Room` cannot be created without an existing or atomically created `Floor` (`existsAfter(/databases/$(database)/documents/floors/$(incoming().floorId))`). A `Booking` cannot be created without an existing `Room` (`existsAfter(/databases/$(database)/documents/rooms/$(incoming().roomId))`).
4. **PII Isolation**: `users/{userId}` contains email/profile metadata and is strictly readable only by the profile owner (`request.auth.uid == userId`) or `isAdmin()`. `bookings` contain guest phone/ID numbers and are readable only by verified hotel operators (`isAdmin()` or `isStaff()`), never arbitrary signed-in users.
5. **Privilege Escalation Prevention**: Users creating their own `/users/{userId}` profile cannot set `role` to `'admin'` or `'staff'` (non-admins are strictly locked to `role == 'pending'`). Only `isAdmin()` can write to `/admins/{id}` or `/staff/{id}`.
6. **Temporal & Ownership Immutability**: `createdAt` must equal `request.time` on creation and remain immutable on updates; `updatedAt` must equal `request.time` on both create and update. `createdByUid` must equal `request.auth.uid` on creation and remain immutable on updates.
7. **Terminal State Locking**: Once a `Booking` reaches `'checked_out'` or `'cancelled'`, non-admin staff cannot mutate it further.
8. **Secure List Queries**: No `get()` or `exists()` calls inside `allow list` rules; `allow list` restricts access to `isBootstrappedAdmin()` or `resource.data.createdByUid == request.auth.uid` (and `resource.data.uid == request.auth.uid` for `/users`).

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Unauthenticated Read/Write**: Unauthenticated request attempting to read `/transactions` or create `/floors/floor_1`. -> `PERMISSION_DENIED`.
2. **Unverified Email Spoofing**: Token with `email: "designingwebappsalls@gmail.com"` and `email_verified: false` attempting admin write on `/rooms/room_101`. -> `PERMISSION_DENIED`.
3. **Self-Assigned Admin Role**: Authenticated non-admin creating `/users/{uid}` with `{ role: "admin" }`. -> `PERMISSION_DENIED`.
4. **Staff Registry Tampering**: Non-admin attempting to add themselves to `/staff/{uid}` or `/admins/{uid}`. -> `PERMISSION_DENIED`.
5. **Shadow Field Injection**: Valid admin creating `/transactions/tx_1` with an extra shadow field `{ isAudited: true }`. -> `PERMISSION_DENIED`.
6. **Orphaned Room Creation**: Admin creating `/rooms/room_999` referencing non-existent `floorId: "nonexistent_floor"`. -> `PERMISSION_DENIED`.
7. **Orphaned Booking Creation**: Admin creating `/bookings/bk_999` referencing non-existent `roomId: "nonexistent_room"`. -> `PERMISSION_DENIED`.
8. **Path ID Poisoning**: Creating `/floors/invalid$id!with@chars` or >128 char ID. -> `PERMISSION_DENIED`.
9. **Client Timestamp Forgery**: Creating `/transactions/tx_2` with backdated `createdAt` not matching `request.time`. -> `PERMISSION_DENIED`.
10. **Immutable Field Mutation**: Updating `/transactions/tx_1` to change `createdByUid` or `createdAt`. -> `PERMISSION_DENIED`.
11. **PII Blanket Read**: Signed-in non-operator attempting `get` or `list` on `/users/other_uid` or `/bookings/bk_1`. -> `PERMISSION_DENIED`.
12. **Terminal Booking Mutation by Staff**: Active staff attempting to reopen a `checked_out` booking back to `checked_in`. -> `PERMISSION_DENIED`.
