# Review: booking tags

Review of the uncommitted "booking tags" changes (implementation of `plan--2026-11.md`), performed by the `reviewer` subagent on 2026-11-27.

No critical or high-severity issues were found. Overlap protection still lives in the `prevent_overlap` trigger. The booking and its tags are created inside `BEGIN IMMEDIATE`, with `ROLLBACK` guarded by `db.isTransaction`. Tags are removed with `ON DELETE CASCADE`. SQL is static. Tags are rendered through React, so there is no XSS.

The reviewer runs on a smaller model, and these findings have not been independently verified.

## Findings, most important first

1. **[Medium] Tag search in the schedule hides the resource's other bookings without notice**
   - Files: `client/app/App.tsx:44-57` (`visibleBookings`, `resourcesShown`), `client/app/WorkspacePanel.tsx:94`
   - Problem: if the query matches a tag on one booking, the resource is included, but `Timeline` and `BookingList` receive only the matching bookings. The resource row then looks free for the whole day, and the user cannot tell that the filter hid the other bookings. `ScheduleStats` still counts the unfiltered bookings. The empty-state text ("try a different name or clear the filters") does not mention tags, even though search now covers them.
   - Recommendation: show a hint such as "Showing bookings with a matching tag" or highlight the matched bookings. For an empty result, say "name, location or tag". Make `ScheduleStats` consistent with the filtered list.

2. **[Medium] Tag rules are duplicated on the client and the server**
   - Files: `client/features/bookings/tags.ts:3-19` and `server/services/validation.ts:29-46`
   - Problem: normalization, length and count checks, deduplication and the error message are written twice: trimming, the `toLocaleLowerCase('ru-RU')` key, the length check, the limit and deduplication. They match today, but the plan asked for shared constants so the rules would not drift apart. A change on one side would cause a mismatch that neither the compiler nor the tests would catch, because there are no client tests.
   - Recommendation: move `normalizeTag`/`tagKey`, the validation and the error message into a shared module (for example `shared/tags.ts`, next to the constants in `../shared/types.ts`), use it from both `validation.ts` and `tags.ts`, and add a test for it.

3. **[Low] `toBooking` does not narrow database data to a verified type**
   - File: `server/repositories/sqlite-booking-repository.ts:8-17`
   - Problem: the row is cast with `row as Omit<Booking, 'tags'> & { tags: unknown }`, and the `id`, `resourceId`, `title`, `organizer`, `start`, `end` and `createdAt` fields are passed through without checks. The plan asked to keep data as `unknown` until its type is verified. A failure in `JSON.parse` (line 10) is not caught either.
   - Recommendation: treat the row as `unknown`, check each field (`typeof` / `Number.isSafeInteger`), and wrap `JSON.parse` in `try/catch` with an explicit result.

4. **[Low] Tag order relies on `ORDER BY` inside a subquery**
   - File: `server/repositories/sqlite-booking-repository.ts:26` and `:42`
   - Problem: standard SQL does not guarantee the aggregation order of `json_group_array` over an ordered subquery. The tests (`booking.test.ts:106`, `:112`) pass on the current SQLite version, but the order could change. Sorting is also binary, so a lowercase "проект" sorts after "Пицца".
   - Recommendation: use `json_group_array(tag ORDER BY tag)` if the SQLite version supports it (3.44+), or sort the array in `toBooking`.

5. **[Low] Error handling in `TagInput`**
   - File: `client/features/bookings/TagInput.tsx:36` and `:46`
   - Problem: `onError('')` clears any form error, including "Choose a time in the future". At `:28-32`, when `commit` fails, the draft is replaced with the failing value and the rest of the text after the comma is lost.
   - Recommendation: clear only tag errors, not the general form error, and keep the full typed text when an error occurs.

6. **[Low] Enter during IME composition adds a tag**
   - File: `client/features/bookings/TagInput.tsx:54-56`
   - Problem: the handler does not check `event.nativeEvent.isComposing`, so confirming IME input adds a tag and prevents submission.
   - Recommendation: ignore the event when `event.nativeEvent.isComposing` is true.

7. **[Low] Backspace in an empty field silently removes the last tag**
   - File: `client/features/bookings/TagInput.tsx:57-58`
   - Problem: an accidental key press removes a tag with no feedback and no undo.
   - Recommendation: remove this behavior, or document it in the hint and make keyboard removal go through the remove button.

8. **[Low] A tag list inside the row button**
   - Files: `client/features/bookings/BookingRow.tsx:20` and `:33`, `client/features/bookings/BookingTags.tsx:4-10`
   - Problem: `<ul>`/`<li>` inside `<button>` breaks the content model, because a button allows only phrasing content. The row already contained a `<div>`, so the violation existed before, but the new list adds to it. The tags also become part of the button's accessible name.
   - Recommendation: make the row an `article`/`div` with a separate title button, or replace the `ul` with a `span` container.

9. **[Low] The search query persists when switching to the catalog view**
   - Files: `client/app/WorkspacePanel.tsx:85`, `client/features/resources/ResourceFilters.tsx:40-41`
   - Problem: the query is kept when the user switches to the catalog. Tags are not searched there, so the user sees "No resources found" with no explanation.
   - Recommendation: reset the query when the view changes, or show a hint that the catalog searches only by name and location.

10. **[Low] Unicode normalization and tag length**
    - Files: `server/services/validation.ts:37-39`, `client/features/bookings/tags.ts:13-15`
    - Problem: "й" in NFC and in NFD are treated as different tags, so duplicates can slip past deduplication. Length is counted in UTF-16 code units, so an emoji takes two characters. The SQL `CHECK` counts code points, but the constraint is still not violated.
    - Recommendation: apply `normalize('NFC')` before trimming and checking the length, on both sides.

11. **[Low] Control and bidirectional characters are not filtered**
    - File: `server/services/validation.ts:37`
    - Problem: tags may contain line breaks and characters such as U+202E, which distort how badges and the schedule `title` tooltip are displayed. Nothing guards against this.
    - Recommendation: reject control characters (`\p{Cc}`) and bidi format characters (`\p{Cf}`) in `tags()`.

12. **[Low] Tests do not cover migrating an existing database or atomicity under concurrency**
    - File: `server/tests/booking.test.ts:158-164`
    - Problem: the "legacy" booking is inserted into an already migrated database over a single connection. No test checks that `openDatabase` on a database without the `booking_tags` table creates the table and works. Atomicity of tag inserts across concurrent connections is not tested either, because the HTTP test uses a single connection.
    - Recommendation: add a test with a database file created by the old schema, and a test with two connections that write tags.

13. **[Low] Small tag styles**
    - File: `../client/app/styles.css` (around lines 1591, 1595 and 1613)
    - Problem: the tag remove button (`.tag-remove`) is about 11px, compact badges use 9px text and the tag field uses 11px. These are small tap targets and hard-to-read text.
    - Recommendation: enlarge the remove button's hit area to 24px and raise badge text to at least 10–11px.

## Scope

Read in full (21 files: the full diff plus whole files): `App.tsx`, `WorkspacePanel.tsx`, `BookingForm.tsx`, `BookingDetails.tsx`, `BookingRow.tsx`, `BookingList.tsx`, `BookingTags.tsx`, `TagInput.tsx`, `tags.ts`, `ResourceFilters.tsx`, `Timeline.tsx`, `schema.ts`, `connection.ts`, `sqlite-booking-repository.ts`, `booking-service.ts`, `validation.ts`, `services/repositories.ts`, `../shared/types.ts`, `booking.test.ts`, `Icon.tsx`, `plan--2026-11.md`. `CLAUDE.md` and `styles.css` were reviewed through the diff only.

Not reviewed: `../server/container.ts`, `server/app.ts`, controllers and routes, the error handler, `client/lib/api.ts`, `Modal.tsx`, `ScheduleStats.tsx`, `useWorkspaceData.ts`, `client/lib/date.ts`, and the parts of `styles.css` outside the diff. The reviewer did not run tests or the build, because it is read-only. `npm run validate` and `npm run build` were run separately and pass.
