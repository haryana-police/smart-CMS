# Unverified and Blocked Tests

Per the strict read-only audit rules (**NO database writes, NO form submissions creating persistent records, NO code modifications**), the following tests were intentionally **not executed** or marked **NOT VERIFIED**:

1. **End-to-End Form Submission & Backend API Persistence Tests**:
   - Submitting `POST /api/general-diary`, `POST /api/complaints`, and `POST /api/fir/records` with malformed payloads was **blocked** by the read-only constraint (to avoid creating test records in `cms_db`).
   - *Source-code observation*: `src/services/complaintRepository.ts` imports `complaintRegistrationSchema` from `src/lib/validations/complaint.ts`, and `src/services/firRepository.ts` uses `recordSchema` / `changesSchema` with `z.object(...).passthrough()`. Full runtime API rejection of invalid name/subject characters was **NOT VERIFIED** live.

2. **Edit Existing Record Forms (`/complaints/[id]`, `/fir/[id]`, `/fir/part-b`)**:
   - Not tested live because `cms_db` has no user-created Panipat operational records in the current local seed for editing without mutating state.

3. **File Upload Persistence (`input[type="file"]`)**:
   - Actual file upload submission to `/api/general-diary/extract` or `/api/complaints/autofill` with oversized/malformed binaries was not submitted to avoid mutating server/DB state.

4. **Complaints Register (`/complaints`) & FIR Register (`/fir`) List Search Inputs**:
   - List pages showed `0` rendered filter inputs during the initial headless load window (client-side data fetch/hydration); marked `NOT TESTED` rather than `PASS`.
