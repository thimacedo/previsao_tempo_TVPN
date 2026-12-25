# Security Specification — Boletim TempoRN Firestore

## 1. Data Invariants
1. All Firestore documents live strictly under `/users/{userId}/...` where `{userId}` must equal `request.auth.uid` and `request.auth.token.email_verified == true`.
2. Every `SearchRun` document in `/users/{userId}/searchRuns/{runId}` is immutable once created (create + read + delete by owner; no arbitrary updates that tamper with historical temperature records), requires `ownerId == request.auth.uid`, `createdAt == request.time`, valid `YYYY-MM-DD` `targetDate`, bounded `entries` array (`1..12` maps), and strict integer bounds.
3. The `EditorialRules` document at `/users/{userId}/settings/editorialRules` enforces `ownerId == request.auth.uid` (immutable on update), `updatedAt == request.time`, strict allowed keys (`hasOnly`), bounded arrays (`solarPhrases <= 20`, `rainKeywords <= 20`, `cloudyKeywords <= 20`, `solarWmoCodes <= 10`), and coherent temperature bounds (`minValidTemp < maxValidTemp`).
4. Global default-deny rule blocks all unspecified paths and unauthenticated requests.

## 2. The Dirty Dozen Adversarial Payloads
1. **Unauthenticated read/write**: Reading or writing `/users/uid1/searchRuns/run1` with `auth == null`.
2. **Unverified email write**: Authenticated user with `email_verified: false` attempting to create a `SearchRun`.
3. **Cross-user access (Identity Spoofing on path)**: User A (`uidA`) reading or listing `/users/uidB/searchRuns`.
4. **OwnerId Spoofing in body**: User A creating `/users/uidA/searchRuns/run1` with `ownerId: "uidB"`.
5. **Shadow / Ghost field injection**: Creating `SearchRun` with extra field `isAdmin: true` or updating `EditorialRules` with `role: "admin"`.
6. **Client-forged timestamp**: Creating `SearchRun` with backdated `createdAt` instead of `request.time`.
7. **ID Poisoning**: Creating `/users/uidA/searchRuns/<200-char-junk-id>` violating `isValidId(runId)`.
8. **Unbounded array DoW**: Creating `SearchRun` with 50 items in `entries` (exceeds max 12) or empty `entries: []`.
9. **Value Poisoning on temperature bounds**: Saving `EditorialRules` with `minValidTemp: 50, maxValidTemp: 10` or string `"35"`.
10. **Invalid date pattern**: Creating `SearchRun` with `targetDate: "26/12/2026"` instead of `YYYY-MM-DD`.
11. **Oversized string DoW**: Updating `EditorialRules` with `journalEditorialNote` > 500 characters.
12. **Historical tampering**: Attempting `update` on an existing `SearchRun` document (historical records are append/delete only).
