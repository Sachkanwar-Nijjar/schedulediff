# ScheduleDiff

A Core Java web application for personal exam date sheets and teaching timetable
revision tracking. Students save their course codes, see matching schedule entries,
compare tentative/final/revised publications, and inspect date, time, room and
teacher changes. Features include a monthly calendar, schedule insights, conflict
warnings, change filters, CSV/calendar exports and teacher CSV import with preview.

The sample library includes 8 exam date sheets and 7 teaching timetable versions.
Newer teaching snapshots cover 36 subjects with multiple sessions each. The change
brief highlights field-level before/after values, puts cancellations and removals
first, and includes quick comparison presets, filtering and optional unchanged
context. The extra examples are installed once without resetting existing data.

## Run the public demonstration

Deploy this repository as a Docker web service on Render. `render.yaml` selects
the Free plan. The health endpoint is `/healthz`. Render supplies PORT and
RENDER_EXTERNAL_URL; the app uses these for routing and HTTPS session checks.

Sample accounts: student1@demo.edu through student12@demo.edu and teacher1@demo.edu.
All sample passwords are `Demo@123`. These are deliberately public fictional
demonstration accounts. Everyone shares the same hosted sample database.

Free hosting sleeps when idle. SQLite changes are temporary and reset when the
service restarts or redeploys. Official university data is not included.

## Deployment source layout

This deployment repository keeps the Java source, browser assets and dependency
versions at its root. Docker downloads the pinned dependency JARs,
compiles package schedulediff into classes/, embeds the
web assets and runs the resulting application with Java 21 and SQLite JDBC.
The local college submission retains its src/, web/, lib/ and dist/ structure.

CSV imports use event_id,course_code,subject,date,start,end,room,teacher,status.
Use stable event IDs and complete snapshots. PDF/image extraction, university
sign-in, section-specific enrollment and background email/push are future work.

Dependencies: Xerial SQLite JDBC 3.47.1.0 and SLF4J 2.0.16. Their original license
notices are embedded in the dependency JARs. No separate database server is needed.
