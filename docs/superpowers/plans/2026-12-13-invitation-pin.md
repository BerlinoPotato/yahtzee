# Player invitation PIN implementation plan

Use the existing Firebase Admin service and a server-only invitation registry. Keep the existing player identity and score routes.

1. Test unique six-digit issuance, independent four-digit PINs, 24-hour expiry, replacement, failed attempts, atomic claim and same-device retry. Implement in server/invitation-codes.mjs and the Firebase store.
2. Verify host permissions and read current seat ownership before returning any private player route. Limit guest attempts. Connect the existing Physical and Online share controls and signed-out lobby.
3. Exercise browser handoff against local Auth and Database emulators, check existing invite tests, then publish and verify frontend and trusted-service capability separately.

