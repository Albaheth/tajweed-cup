# PRD — دوري التجويد نحو الإتقان السديد

## Original problem statement
The customer's full brief (in Arabic): a fully Arabic, right-to-left, desktop-only (1280px minimum, 1440px design) web platform for the "دوري التجويد نحو الإتقان السديد" competition. Organiser: مدرسة الخوض للبنين (9–12), قسم التربية الإسلامية, وزارة التربية والتعليم بسلطنة عُمان.
- League: a points-based round-robin with two students per school. Matches run live by video inside the platform. Every school gets a final position; places 1–3 are honoured and every school gets a participation certificate.
- Roles: super admin, admin/judge, school. Pages are protected by role.
- Design system: the Changa font. Text between ﴿ ﴾ is shown in the KFGQPC Uthmanic font (Amiri Quran fallback). Strict brand colours and SaaS-style cards, following the attached mockups.
- Identity and logos: three logos plus an optional school photo shown inside the hero frame.
- Schools: name, governorate (the 11 governorates), logo, two students, supervising teacher, phone. The admin sets the username and password (or generates them) and can print login cards.
- League plan: editable settings, round-robin schedule generation, manual edits, automatic standings. Tie-break order: league points, then question points, then head-to-head.
- Question bank: 6 types, bulk paste with a parser and AI fallback, usage log.
- Live room: LiveKit + WebSocket, judge panel, tiebreak questions.
- Celebrations, end-of-match screens, podium and certificates.
- Demo data: 8 schools, 7 rounds (4 finished), 30 questions, 3 news items, a super admin and a demo school.
- Build in phases and stop after each phase for review.

User choices:
- Login: custom username and password with JWT, no email. Accounts are created by admins only. Passwords are stored with bcrypt.
- The super admin `yusuf` gets a temporary password and must change it at first login.
- Roles: super_admin, admin and judge.
- A school can edit its students' names and photos, the supervisor's name and phone, and its own password. Every school edit is audited, notifies the admin and can be reverted.

## Architecture
- Backend: FastAPI. `server.py` holds the routes, `core.py` the DB, auth, standings and round-robin logic, `storage.py` the Emergent object storage, and `seed.py` the demo data and super-admin seeding.
- Database: MongoDB with uuid `id` fields and `_id` excluded from responses.
- Frontend: React, react-query, framer-motion, recharts and Tailwind. RichText component; the Uthmanic font is bundled locally in src/assets/fonts.
- Collections: users, schools, matches (with questions, tiebreak and judges fields for phase 3), questions (all 6 types plus usage), news, messages, audit_logs, files, settings, branding.

## Implemented (2026-11-26) — Phase 1
- JWT auth, role guards, forced password change (enforced on the backend too), and the accounts page for the super admin.
- Public home page, admin overview, schools CRUD with printable login cards, league settings, schedule generation and match editing, standings, news, messages with images and revert of profile edits, and branding uploads.
- School dashboard, profile, results, standings, news, messages and camera test.
- 30 demo questions are already seeded for phase 2.

## Known open points
- Login-card passwords (`card_password`) are stored in plain text so cards can be printed, as requested. The field is cleared when a school changes its own password.
- Regenerating the schedule erases existing results.
- JWTs are not revoked after a password reset (7-day expiry).
- Image URLs carry the token as a query parameter.

## Implemented (2026-11-26) — Fix round + Phase 2
- Roles: an admin can also judge, and a judge sees only the matches assigned to him. A live-matches board was added; the room button is disabled until phase 3.
- Hero title sizes fixed, and the greeting phrase was removed from the school dashboard.
- Scheduling pattern: start date, several weekdays, several times per day, and holidays the schedule skips. Each change is previewed before it is applied.
- Postponing a round: either shift it together with the rounds after it, or move it alone to a chosen date. Both show a preview first.
- Judges are assigned per round by default, with a per-match override. Each match has its own room name.
- Finished matches are protected: they are read-only and are never deleted by generate, append or postpone.
- Deleting a school now deactivates it and keeps its past results.
- An automatic backup is taken before each bulk operation, and the super admin can export a JSON backup.
- Login lockout: 5 wrong attempts lock the account for 10 minutes.
- The super admin can purge demo data. It keeps finished results against real schools and questions admins added themselves.
- Question bank: stats and a type chart, filters, a status column, an edit dialog, bulk edit (points, category, delete), and Excel export and import.
- Bulk paste: a parser for all 6 types plus an AI fallback (gpt-5.6-terra), a preview with green/gold cards and duplicate detection.
- Linking questions to matches follows the question-use mode and takes simultaneous matches into account. Auto-fill is available, and usage is logged when a match finishes.

## Open review points
- Restoring from the automatic backups is not built; only listing them and exporting a full JSON exists.
- Editing a match's teams or time after questions are assigned does not re-check question eligibility.
- In a partially played round, the scheduling pattern skips the whole round.
- When a round is postponed, the questions it already has are not re-checked against matches held at the same time.
- Usage is logged for every question assigned to a match finished by hand.
- Sessions are not revoked after a password reset.
- Judges can read any match's questions through the API.

## Backlog
- P0 Phase 2: question bank UI, bulk paste parser, AI fallback, usage log.
- P0 Phase 3: LiveKit room, WebSocket sync, 6 answer widgets, judge panel, tiebreak questions.
- P1 Phase 4: celebrations, end-of-match screens, podium, certificates.
- P2: incremental schedule regeneration, session revocation.
