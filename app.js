const app = document.querySelector("#app"),
  modal = document.querySelector("#modal");
let state,
  csrf = "",
  page = "overview",
  kind = "EXAM",
  current = "",
  previous = "",
  scope = "mine",
  query = "",
  changes = [],
  changedOnly = false;
const esc = (s) =>
  String(s ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const teacher = () => state?.user.role === "TEACHER";
const versions = () => state.versions.filter((v) => v.kind === kind);
const enrolled = () => new Set(state.enrolled.map((e) => e.code));
const mine = (e) => (teacher() && scope === "all") || enrolled().has(e.code);
const events = (id) =>
  state.events.filter((e) => String(e.version_id) === String(id));
const selected = () => events(current).filter(mine);
const fmt = (d) =>
  new Date(d + "T12:00:00").toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
const tag = (s, color = "") => `<span class="pill ${color}">${esc(s)}</span>`;
async function api(path, data) {
  const r = await fetch("/api/" + path, {
    headers: data ? { "X-CSRF-Token": csrf } : {},
    ...(data ? { method: "POST", body: new URLSearchParams(data) } : {}),
  });
  const b = await r.json();
  if (!r.ok) {
    if (r.status === 401) {
      state = null;
      login();
    }
    throw Error(b.error);
  }
  return b;
}
function toast(s) {
  const el = document.querySelector("#toast");
  el.textContent = s;
  el.style.display = "block";
  setTimeout(() => (el.style.display = "none"), 4000);
}
async function load() {
  const oldLatest = state?.versions?.find((v) => v.kind === kind)?.id;
  const wasLatest = String(oldLatest) === current;
  state = await api("state");
  csrf = state.csrf;
  if (wasLatest && oldLatest !== versions()[0]?.id) {
    current = "";
    toast(
      "A new schedule version is available. Your personal changes have been updated.",
    );
  }
  if (!current || !versions().some((v) => String(v.id) === current)) {
    current = String(versions()[0]?.id || "");
    previous = String(versions()[1]?.id || "");
  }
  if (teacher()) scope = "all";
  await compare();
  render();
}
async function compare() {
  changes =
    current && previous
      ? (await api("compare", { from: previous, to: current })).changes
      : [];
}
function relevantChanges() {
  return changes.filter((c) => mine(c.after || c.before));
}
function login() {
  app.innerHTML = `<div class="login"><section class="story"><div class="brand"><span class="mark">≋</span>ScheduleDiff</div><h1>Your subjects.<br>Your schedule.<br>Every change.</h1><p>Stop searching through the institute’s entire date sheet. Find your exams and see exactly what changed.</p><div class="demo-example"><span class="eyebrow">ONE UPDATE. A CLEAR ANSWER.</span><h3>CS201 · Java Programming</h3><p>3 May → 4 May<br>Room 101 · 09:00–12:00</p><strong>Date changed. Your other exams stay visible.</strong></div><p class="summary-note">Semester project · Fictional university data</p></section><section class="login-panel"><span class="eyebrow">WELCOME TO YOUR SCHEDULE WORKSPACE</span><h1>Less searching.<br>More certainty.</h1><p>Explore personal exams, timetable revisions and subject-specific change reports.</p><div class="account-grid"><button class="primary" data-login="student1">Enter as Student 1</button><button data-login="teacher1">Enter as Teacher 1</button></div><div class="card"><h3>Try a different student</h3><form id="signin"><label>Demo account<select name="email">${Array.from({ length: 12 }, (_, i) => `<option>student${i + 1}@demo.edu</option>`).join("")}<option>teacher1@demo.edu</option></select></label><label>Password<input name="password" type="password" value="Demo@123" required></label><button class="primary">Sign in</button><p id="error" class="error"></p></form><small>All sample passwords: Demo@123</small></div></section></div>`;
  document
    .querySelectorAll("[data-login]")
    .forEach(
      (b) =>
        (b.onclick = () => signIn(b.dataset.login + "@demo.edu", "Demo@123")),
    );
  document.querySelector("#signin").onsubmit = (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    signIn(f.get("email"), f.get("password"));
  };
}
async function signIn(email, password) {
  try {
    const result = await api("login", { email, password });
    csrf = result.csrf;
    page = "overview";
    kind = "EXAM";
    calendarMonth = "";
    changeType = "all";
    current = "";
    scope = email.startsWith("teacher") ? "all" : "mine";
    await load();
  } catch (e) {
    document.querySelector("#error").textContent = e.message;
  }
}
function heading(title, desc) {
  return `<span class="eyebrow">${kind === "EXAM" ? "SEMESTER EXAMINATIONS" : "TEACHING TIMETABLE"}</span><h1>${title}</h1><p>${desc}</p>`;
}
function controls() {
  return `<div class="toolbar"><label>Schedule type<select id="kind"><option value="EXAM" ${kind === "EXAM" ? "selected" : ""}>Semester exams</option><option value="CLASS" ${kind === "CLASS" ? "selected" : ""}>Teaching timetable</option></select></label><label>Viewing version<select id="current">${versions()
    .map(
      (v) =>
        `<option value="${v.id}" ${String(v.id) === current ? "selected" : ""}>${esc(v.label)} · ${v.stage}</option>`,
    )
    .join(
      "",
    )}</select></label><label>Compare against<select id="previous"><option value="">No comparison</option>${versions()
    .filter((v) => String(v.id) !== current)
    .map(
      (v) =>
        `<option value="${v.id}" ${String(v.id) === previous ? "selected" : ""}>${esc(v.label)}</option>`,
    )
    .join("")}</select></label></div>`;
}
function render() {
  const nav = [
    ["overview", "Overview"],
    ["schedule", kind === "EXAM" ? "My exams" : "My timetable"],
    ["changes", "What changed"],
    ["calendar", "Calendar"],
    ["insights", "Schedule insights"],
    ["subjects", "My subjects"],
    ["history", "Version history"],
    ...(teacher() ? [["import", "Import schedule"]] : []),
    ["help", "How it works"],
  ];
  const v = versions().find((v) => String(v.id) === current);
  app.innerHTML = `<div class="shell"><aside class="sidebar"><div class="brand"><span class="mark">≋</span>ScheduleDiff</div><nav>${nav.map(([id, label]) => `<button data-page="${id}" class="${page === id ? "active" : ""}">${label}${id === "changes" ? ` <span class="badge-count">${relevantChanges().length}</span>` : ""}</button>`).join("")}</nav><div class="sidebar-note"><strong>Your subjects come first.</strong><br>Match by course code. Check the version. Review every relevant change.</div></aside><section><header class="topbar"><span>Workspace / ${esc(nav.find((n) => n[0] === page)?.[1] || page)}</span><div class="row"><small>${esc(state.user.name)} · ${teacher() ? "Teacher" : "Student"}</small><button id="switch">Switch account</button><button id="refresh">Refresh</button></div></header><main class="content">${page !== "import" && page !== "subjects" && page !== "help" ? controls() : ""}${v && page !== "subjects" && page !== "import" && page !== "help" ? `<div class="row between">${tag(v.stage, v.stage === "TENTATIVE" ? "amber" : "green")}<small>${esc(v.label)} · Published ${new Date(v.created).toLocaleDateString()}</small></div>` : ""}${content()}<div class="footer">ScheduleDiff · Java 21 / JDBC / SQLite · Verify critical exam details against the official university notice.</div></main></section></div>`;
  bind();
}
function stats() {
  const a = selected(),
    ch = relevantChanges();
  return `<div class="stats">${[
    [teacher() ? "Events in view" : "Your selected events", a.length],
    ["Relevant changes", ch.length],
    [
      "Active subjects",
      new Set(a.filter((e) => e.status === "SCHEDULED").map((e) => e.code))
        .size,
    ],
    ["Published versions", versions().length],
  ]
    .map(
      ([label, n]) =>
        `<div class="stat"><span>${label}</span><b>${n}</b><small>${kind === "EXAM" ? "Exam date sheet" : "Teaching timetable"}</small></div>`,
    )
    .join("")}</div>`;
}
function conflicts() {
  const list = selected()
    .filter((e) => e.status === "SCHEDULED")
    .sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start));
  let out = [];
  for (let i = 0; i < list.length; i++)
    for (let j = i + 1; j < list.length; j++) {
      let a = list[i],
        b = list[j];
      if (a.date === b.date && a.start < b.end && b.start < a.end)
        out.push(
          `<div class="warning"><strong>Overlap: ${esc(a.code)} and ${esc(b.code)}</strong><br>${fmt(a.date)} · ${a.start}–${a.end} / ${b.start}–${b.end}. Review the official notice and contact your department.</div>`,
        );
    }
  return out;
}
function content() {
  if (page === "overview") {
    const c = relevantChanges(),
      v = versions().find((v) => String(v.id) === current),
      unseen = v && !state.seen.some((s) => s.version_id === v.id);
    return (
      heading(
        "Your schedule, without the search.",
        "Your enrolled courses are picked automatically. Compare any two versions to see the details that matter to you.",
      ) +
      `<div class="hero"><div><span class="eyebrow">${unseen ? "VERSION NOT YET REVIEWED" : "YOUR CURRENT WORKSPACE"}</span><h2>${c.length ? c.length + " changes worth checking." : "Your subjects, all in one place."}</h2><p>${kind === "EXAM" ? "Find your exams in the institute-wide date sheet, then track every revision." : "Track rescheduled classes, room changes and teacher changes without checking the whole timetable again."}</p><button data-page="changes">Review changes</button> <button data-page="schedule">Open personal schedule</button></div><div><strong>${enrolled().size}</strong><p>subjects in your profile</p></div></div>` +
      stats() +
      conflicts().join("") +
      `<div class="card"><div class="row between"><h2>${kind === "EXAM" ? "Exams at a glance" : "Teaching sessions at a glance"}</h2><button data-page="schedule">See full schedule</button></div>${table(selected().slice(0, 5))}</div>`
    );
  }
  if (page === "schedule") {
    let rows = selected().filter((e) =>
      (e.code + " " + e.subject + " " + e.room + " " + e.teacher)
        .toLowerCase()
        .includes(query.toLowerCase()),
    );
    if (changedOnly) {
      const ids = new Set(relevantChanges().map((c) => c.event_id));
      rows = rows.filter((e) => ids.has(e.event_id));
    }
    return (
      heading(
        kind === "EXAM"
          ? "Your personal exam date sheet."
          : "Your teaching timetable.",
        teacher()
          ? "Institution-wide events. Student accounts automatically see only their enrolled courses."
          : "Filtered by your saved course codes. Cancelled entries remain visible; missing subjects are flagged below.",
      ) +
      `<div class="toolbar"><input id="search" placeholder="Search course, room or teacher" value="${esc(query)}"><label class="row"><input type="checkbox" id="changed-only" ${changedOnly ? "checked" : ""}> Changed events only</label><button id="csv">Export CSV</button><button id="ics">Add to calendar (.ics)</button><button id="print">Print / PDF</button></div>` +
      conflicts().join("") +
      `<div class="card">${table(rows)}</div>` +
      missing() +
      (kind === "CLASS" ? weekly(rows) : "")
    );
  }
  if (page === "calendar") return calendarPage();
  if (page === "insights") return insightsPage();
  if (page === "changes") return changesPage();
  if (page === "subjects")
    return (
      heading(
        "Choose your subjects once.",
        "The app saves course codes and automatically filters future schedules. This demo uses editable profiles; a university integration would use official enrollments.",
      ) +
      `<div class="card"><div class="row between"><h2>${enrolled().size} subjects selected</h2><button id="save-subjects" class="primary">Save my subjects</button></div><div class="subject-grid">${state.courses.map((c) => `<label class="subject-choice"><input type="checkbox" name="subject" value="${esc(c.code)}" ${enrolled().has(c.code) ? "checked" : ""}><span><strong>${esc(c.code)}</strong><br>${esc(c.title)}</span></label>`).join("")}</div></div>`
    );
  if (page === "history")
    return (
      heading(
        "A history you can compare.",
        "Published versions are preserved. Pick a version above, then choose a baseline to inspect a revision.",
      ) +
      `<div class="card">${versions()
        .map(
          (v) =>
            `<div class="timeline-item"><div class="row between"><h3>${esc(v.label)}</h3>${tag(v.stage)}</div><p>${events(v.id).length} events · ${new Date(v.created).toLocaleString()}</p><button data-version="${v.id}">View this version</button></div>`,
        )
        .join("")}</div>` +
      (teacher()
        ? `<div class="card"><h2>Publication activity</h2>${state.audit.map((a) => `<p><strong>${esc(a.actor)}</strong> · ${esc(a.action)}<br><small>${new Date(a.created).toLocaleString()}</small></p>`).join("")}</div>`
        : "")
    );
  if (page === "import")
    return (
      heading(
        "Publish a schedule with confidence.",
        "Import a complete CSV snapshot. Preview and validate it before publishing. Prior versions remain available.",
      ) +
      `<div class="card"><div class="row between"><h2>New version</h2><button id="template">Download CSV template</button></div><form id="upload"><div class="toolbar"><label>Schedule type<select name="kind"><option value="EXAM">Exam date sheet</option><option value="CLASS">Teaching timetable</option></select></label><label>Stage<select name="stage"><option>TENTATIVE</option><option>FINAL</option><option>REVISED</option></select></label></div><label>Version title<input name="label" required maxlength="80" placeholder="Semester exams · Final revision 2"></label><div class="file-zone"><label>Choose CSV file<input type="file" name="file" accept=".csv,text/csv" required></label><small>Maximum 2 MB / 2000 events. Full snapshot, not just changed rows.</small></div><p class="warning">Keep event_id stable across revisions. Course codes match student enrollments. Use YYYY-MM-DD dates and HH:mm times. Use CANCELLED for an explicitly cancelled exam. PDFs and images must first be converted to this CSV format.</p><p id="upload-error" class="error"></p><button class="primary">Validate & preview</button></form></div>`
    );
  return (
    heading(
      "What ScheduleDiff does.",
      "It helps you find your subjects in a large schedule and understand what changed after publication.",
    ) +
    `<div class="card"><h2>1. Set your subjects</h2><p>Your saved course codes filter all later date sheets and teaching schedules. Student 1 has CS201–CS206; Student 7 has a different course set.</p><h2>2. Open the latest schedule</h2><p>Switch between Semester exams and Teaching timetable. Tentative, Final and Revised badges describe the publisher’s version.</p><h2>3. Compare versions</h2><p>Choose the version to view and a baseline. Date, start/end time, room, teacher, title, cancellation, additions and removals are reported individually.</p><h2>4. Keep a personal copy</h2><p>Export CSV, print a PDF, or download a calendar file. Reimport a new calendar file carefully: calendar updates are not automatically synchronized.</p></div>`
  );
}
function table(rows) {
  return rows.length
    ? `<div class="table-wrap"><table><thead><tr><th>Course & subject</th><th>Date</th><th>Time</th><th>Room / class</th><th>Teacher</th><th>Status</th></tr></thead><tbody>${rows.map((e) => `<tr><td><strong>${esc(e.code)}</strong><small>${esc(e.subject)}</small></td><td>${fmt(e.date)}</td><td>${e.start}–${e.end}</td><td>${esc(e.room)}</td><td>${esc(e.teacher)}</td><td>${tag(e.status, e.status === "CANCELLED" ? "red" : "green")}</td></tr>`).join("")}</tbody></table></div>`
    : '<div class="empty">No events match this view. Check your subjects and selected version.</div>';
}
function missing() {
  if (teacher()) return "";
  const available = new Set(events(current).map((e) => e.code));
  return [...enrolled()]
    .filter((c) => !available.has(c))
    .map(
      (c) =>
        `<div class="warning"><strong>${esc(c)} is absent from this version.</strong> Confirm with the department; absence does not mean the exam is cancelled.</div>`,
    )
    .join("");
}
function changeCard(c) {
  const event = c.after || c.before,
    added = c.fields.includes("Added"),
    removed = c.fields.includes("Removed");
  const critical = removed || c.after?.status === "CANCELLED";
  const fields = [
    ["date", "Date", (e) => fmt(e.date)],
    ["time", "Time", (e) => e.start + "–" + e.end],
    ["room", "Room / class", (e) => e.room],
    ["teacher", "Teacher", (e) => e.teacher],
    ["subject", "Subject title", (e) => e.subject],
    ["status", "Status", (e) => e.status],
  ];
  const changed = (key) =>
    added ||
    removed ||
    (key === "time"
      ? c.fields.some((f) => ["start", "end"].includes(f))
      : c.fields.includes(key));
  const rows = fields.filter(([key]) => showUnchanged || changed(key));
  const sessionContext = `<p class="change-session">${esc(event.event_id)} · ${esc(fmt(event.date))} · ${esc(event.start)}–${esc(event.end)}</p>`;
  return `<article class="change-card focus-card ${critical ? "requires-attention" : ""}"><div class="row between"><div class="course-identity"><span class="course-code">${esc(event.code)}</span>${critical ? tag(removed ? "Check with department" : "Cancelled", "red") : added ? tag("New entry", "green") : tag("Updated")}</div><span class="field-count">${changeLabels(c).length} change${changeLabels(c).length === 1 ? "" : "s"}</span></div><h3>${esc(event.subject)}</h3><div class="change-badges">${changeLabels(
    c,
  )
    .map((label) => tag(label, critical ? "red" : ""))
    .join(
      "",
    )}</div>${sessionContext}<div class="field-diff-head"><span>Changed detail</span><span>Previous version</span><span>Selected version</span></div>${rows.map(([key, label, format]) => `<div class="field-diff ${changed(key) ? "field-changed" : "field-unchanged"}"><strong>${label}</strong><div class="old-value">${c.before ? esc(format(c.before)) : "Not previously listed"}</div><div class="new-value">${c.after ? esc(format(c.after)) : "No longer listed"}</div></div>`).join("")}<div class="change-impact">${removed ? "This entry disappeared from the selected version. Confirm its status; removal is not an official cancellation." : added ? "A newly listed event belongs to your selected subjects." : c.after?.status === "CANCELLED" ? "This version explicitly marks the event as cancelled." : c.fields.includes("date") || c.fields.some((f) => ["start", "end"].includes(f)) ? "Your attendance time changed. Check the selected date and time." : c.fields.includes("room") ? "Your destination changed. Use the room in the selected version." : c.fields.includes("teacher") ? "The assigned teacher changed in this version." : "The highlighted details changed between the selected versions."}</div></article>`;
}
function weekly(rows) {
  const dates = [...new Set(rows.map((e) => e.date))].sort();
  return `<div class="card"><h2>Sessions by day</h2><div class="table-wrap"><div class="week">${dates
    .map(
      (d) =>
        `<div><h3>${fmt(d)}</h3>${rows
          .filter((e) => e.date === d)
          .map(
            (e) =>
              `<div class="session"><strong>${esc(e.code)}</strong><br>${esc(e.subject)}<br>${e.start}–${e.end}<br>${esc(e.room)}<br>${esc(e.teacher)}</div>`,
          )
          .join("")}</div>`,
    )
    .join("")}</div></div></div>`;
}
function download(name, text, type = "text/csv") {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
function exportCsv() {
  const cell = (v) =>
    '"' +
    String(v)
      .replace(/^[=+@-]/, "'$&")
      .replaceAll('"', '""') +
    '"';
  const keys = [
    "event_id",
    "code",
    "subject",
    "date",
    "start",
    "end",
    "room",
    "teacher",
    "status",
  ];
  download(
    "schedulediff-personal.csv",
    keys.join(",") +
      "\r\n" +
      selected()
        .map((e) => keys.map((k) => cell(e[k])).join(","))
        .join("\r\n"),
  );
}
function exportIcs() {
  const clean = (v) =>
    String(v)
      .replaceAll("\\", "\\\\")
      .replaceAll("\n", "\\n")
      .replaceAll(",", "\\,")
      .replaceAll(";", "\\;");
  const dt = (e, t) =>
    e.date.replaceAll("-", "") + "T" + t.replace(":", "") + "00";
  const body = selected()
    .filter((e) => e.status === "SCHEDULED")
    .map(
      (e) =>
        `BEGIN:VEVENT\r\nUID:${kind}-${e.event_id}@schedulediff.local\r\nDTSTAMP:${new Date().toISOString().replace(/[-:]/g, "").split(".")[0]}Z\r\nDTSTART;TZID=Asia/Kolkata:${dt(e, e.start)}\r\nDTEND;TZID=Asia/Kolkata:${dt(e, e.end)}\r\nSUMMARY:${clean(e.code + " " + e.subject)}\r\nLOCATION:${clean(e.room)}\r\nDESCRIPTION:${clean("Teacher: " + e.teacher + "; verify official notice.")}\r\nEND:VEVENT`,
    )
    .join("\r\n");
  download(
    "schedulediff-calendar.ics",
    "BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//ScheduleDiff//EN\r\n" +
      body +
      "\r\nEND:VCALENDAR",
    "text/calendar",
  );
}
function bind() {
  bindShowcase();
  document.querySelectorAll("[data-page]").forEach(
    (b) =>
      (b.onclick = () => {
        page = b.dataset.page;
        render();
        window.scrollTo(0, 0);
      }),
  );
  document.querySelector("#switch").onclick = async () => {
    await api("logout", {});
    state = null;
    login();
  };
  document.querySelector("#refresh").onclick = () =>
    load()
      .then(() => toast("Schedules refreshed."))
      .catch((e) => toast(e.message));
  document.querySelector("#kind")?.addEventListener("change", async (e) => {
    kind = e.target.value;
    calendarMonth = "";
    changeType = "all";
    current = "";
    await load();
  });
  document.querySelector("#current")?.addEventListener("change", async (e) => {
    current = e.target.value;
    if (previous === current)
      previous = String(
        versions().find((v) => String(v.id) !== current)?.id || "",
      );
    await compare();
    render();
  });
  document.querySelector("#previous")?.addEventListener("change", async (e) => {
    previous = e.target.value;
    await compare();
    render();
  });
  document.querySelector("#search")?.addEventListener("change", (e) => {
    query = e.target.value;
    render();
  });
  document.querySelector("#changed-only")?.addEventListener("change", (e) => {
    changedOnly = e.target.checked;
    render();
  });
  document.querySelector("#csv")?.addEventListener("click", exportCsv);
  document.querySelector("#ics")?.addEventListener("click", exportIcs);
  document
    .querySelector("#print")
    ?.addEventListener("click", () => window.print());
  document.querySelector("#reviewed")?.addEventListener("click", async () => {
    await api("seen", { version: current });
    await load();
    toast("Version marked reviewed.");
  });
  document
    .querySelector("#save-subjects")
    ?.addEventListener("click", async () => {
      await api("subjects", {
        codes: [...document.querySelectorAll("[name=subject]:checked")]
          .map((e) => e.value)
          .join(","),
      });
      await load();
      toast("Subjects saved. All schedules now use your selection.");
    });
  document.querySelectorAll("[data-version]").forEach(
    (b) =>
      (b.onclick = async () => {
        current = b.dataset.version;
        previous = String(
          versions().find((v) => v.id < Number(current))?.id || "",
        );
        await compare();
        page = "changes";
        render();
      }),
  );
  document
    .querySelector("#template")
    ?.addEventListener("click", () =>
      download(
        "schedule-template.csv",
        "event_id,course_code,subject,date,start,end,room,teacher,status\nEX-CS201,CS201,Java Programming,2027-05-03,09:00,12:00,Room 101,Teacher 1,SCHEDULED\n",
      ),
    );
  document.querySelector("#upload")?.addEventListener("submit", previewUpload);
}
async function previewUpload(e) {
  e.preventDefault();
  const f = new FormData(e.target),
    file = f.get("file");
  const button = e.target.querySelector("button");
  button.disabled = true;
  try {
    if (file.size > 2000000) throw Error("File exceeds 2 MB.");
    const data = {
      csv: await file.text(),
      kind: f.get("kind"),
      stage: f.get("stage"),
      label: f.get("label"),
    };
    const preview = await api("preview", data);
    modal.innerHTML = `<span class="eyebrow">VALIDATION PASSED</span><h2>${preview.events.length} events ready to publish.</h2><p>${esc(data.label)} · ${esc(data.stage)}. This full snapshot becomes a new visible version. Prior versions are preserved.</p>${table(preview.events.slice(0, 5))}<p>Preview shows the first five rows. Check you uploaded the complete schedule.</p><p id="publish-error" class="error"></p><div class="row"><button id="cancel-upload">Back</button><button id="publish" class="primary">Publish version</button></div>`;
    modal.showModal();
    document.querySelector("#cancel-upload").onclick = () => modal.close();
    document.querySelector("#publish").onclick = async (ev) => {
      ev.target.disabled = true;
      try {
        await api("publish", data);
        kind = data.kind;
        current = "";
        page = "changes";
        modal.close();
        await load();
        toast("Version published. Personal changes are ready.");
      } catch (error) {
        document.querySelector("#publish-error").textContent = error.message;
        ev.target.disabled = false;
      }
    };
  } catch (error) {
    document.querySelector("#upload-error").textContent = error.message;
  } finally {
    button.disabled = false;
  }
}
load().catch(() => login());
// Keep the latest view current without interrupting forms or historical comparisons.
setInterval(() => {
  if (
    state &&
    !modal.open &&
    !["subjects", "import"].includes(page) &&
    !document.activeElement?.matches("input,select,textarea")
  )
    load().catch((error) => console.warn(error.message));
}, 30000);

// Showcase views use the same selected versions and saved enrollment profile.
let changeType = "all",
  changeQuery = "",
  calendarMonth = "",
  calendarSelection = "",
  changeSort = "priority",
  showUnchanged = false;
const eventMillis = (e, time) => Date.parse(e.date + "T" + time + ":00+05:30");
function changeLabels(c) {
  const names = {
    date: "Date changed",
    start: "Time changed",
    end: "Time changed",
    room: "Room changed",
    teacher: "Teacher changed",
    subject: "Title changed",
    status: c.after?.status === "CANCELLED" ? "Cancelled" : "Status changed",
  };
  return [...new Set(c.fields.map((f) => names[f] || f))];
}
function filteredChanges() {
  return relevantChanges()
    .filter((c) => {
      const event = c.after || c.before;
      return (
        (changeType === "all" ||
          (changeType === "attention"
            ? c.fields.includes("Removed") || c.after?.status === "CANCELLED"
            : changeType === "time"
              ? c.fields.some((f) => ["start", "end"].includes(f))
              : changeType === "cancelled"
                ? c.after?.status === "CANCELLED"
                : c.fields.includes(changeType))) &&
        (
          event.code +
          " " +
          event.subject +
          " " +
          event.teacher +
          " " +
          event.room
        )
          .toLowerCase()
          .includes(changeQuery.toLowerCase())
      );
    })
    .sort((a, b) => {
      const event = (c) => c.after || c.before;
      const rank = (c) =>
        c.after?.status === "CANCELLED"
          ? 0
          : c.fields.includes("Removed")
            ? 1
            : c.fields.includes("date") ||
                c.fields.some((f) => ["start", "end"].includes(f))
              ? 2
              : c.fields.includes("Added")
                ? 3
                : 4;
      return changeSort === "course"
        ? event(a).code.localeCompare(event(b).code)
        : changeSort === "date"
          ? (event(a).date + event(a).start).localeCompare(
              event(b).date + event(b).start,
            )
          : rank(a) - rank(b) || event(a).code.localeCompare(event(b).code);
    });
}
function changesPage() {
  const all = relevantChanges(),
    visible = filteredChanges();
  const affected = new Set(all.map((c) => (c.after || c.before).code)).size;
  const attention = all.filter(
    (c) => c.fields.includes("Removed") || c.after?.status === "CANCELLED",
  ).length;
  const beforeTitle =
    versions().find((v) => String(v.id) === previous)?.label ||
    "No baseline selected";
  const afterTitle =
    versions().find((v) => String(v.id) === current)?.label ||
    "No selected version";
  const groups = [
    ["date", "Dates", all.filter((c) => c.fields.includes("date")).length],
    [
      "time",
      "Times",
      all.filter((c) => c.fields.some((f) => ["start", "end"].includes(f)))
        .length,
    ],
    ["room", "Rooms", all.filter((c) => c.fields.includes("room")).length],
    [
      "teacher",
      "Teachers",
      all.filter((c) => c.fields.includes("teacher")).length,
    ],
  ];
  return (
    heading(
      "Know exactly what changed.",
      "Filter the comparison by the detail you care about, then download a personal change report.",
    ) +
    `<div class="comparison-spotlight"><div><span class="eyebrow">YOUR CHANGE BRIEF</span><h2>${all.length} changes across ${affected} subjects.</h2><p>Start with the highlighted values. Unchanged details stay out of the way.</p><div class="version-pair"><span>BEFORE<strong>${esc(beforeTitle)}</strong></span><span>AFTER<strong>${esc(afterTitle)}</strong></span></div></div><div class="spotlight-action"><strong>${attention}</strong><span>need a closer look</span><button data-change-type="attention">Review cancellations & removals</button></div></div>
    ${comparisonPresets()}
    <div class="stats">${groups.map(([id, title, n]) => `<button class="stat change-stat" data-change-type="${id}" aria-pressed="${changeType === id}"><span>${title} changed</span><b>${n}</b><small>Show ${title.toLowerCase()} changes</small></button>`).join("")}</div>
 <div class="card"><div class="toolbar"><label>Change type<select id="change-type">${[
   ["all", "All changes"],
   ["attention", "Cancellations & removals"],
   ["date", "Date changes"],
   ["time", "Time changes"],
   ["room", "Room changes"],
   ["teacher", "Teacher changes"],
   ["subject", "Subject title changes"],
   ["cancelled", "Cancelled"],
   ["Added", "Added entries"],
   ["Removed", "Removed entries"],
 ]
   .map(
     ([value, title]) =>
       `<option value="${value}" ${changeType === value ? "selected" : ""}>${title}</option>`,
   )
   .join(
     "",
   )}</select></label><label>Find a subject<input id="change-search" placeholder="Course code, subject, teacher or room" value="${esc(changeQuery)}"></label><label>Sort by<select id="change-sort"><option value="priority" ${changeSort === "priority" ? "selected" : ""}>Attention first</option><option value="course" ${changeSort === "course" ? "selected" : ""}>Course code</option><option value="date" ${changeSort === "date" ? "selected" : ""}>Event date</option></select></label><button id="clear-change-filters">Clear filters</button><button id="export-changes">Export change report</button><button id="print">Print / PDF</button></div><div class="row between"><span>${visible.length} of ${all.length} personal changes shown</span><label class="unchanged-toggle"><input id="show-unchanged" type="checkbox" ${showUnchanged ? "checked" : ""}> Include unchanged details</label><button id="reviewed">Mark version reviewed</button></div></div>
 <div class="changes">${visible.map(changeCard).join("") || '<div class="card empty"><h3>No matching changes</h3><p>Clear the filters or choose another comparison baseline.</p></div>'}</div>`
  );
}
function exportChanges() {
  const cell = (value) =>
    '"' +
    String(value ?? "")
      .replace(/^[=+@-]/, "'$&")
      .replaceAll('"', '""') +
    '"';
  const before =
      versions().find((v) => String(v.id) === previous)?.label || "None",
    after = versions().find((v) => String(v.id) === current)?.label || "";
  const keys = ["date", "start", "end", "room", "teacher", "status"];
  const header = [
    "Course",
    "Subject",
    "Changes",
    "Baseline",
    "Viewing version",
    ...keys.flatMap((k) => ["Before " + k, "After " + k]),
  ];
  const rows = filteredChanges().map((c) => {
    const e = c.after || c.before;
    return [
      e.code,
      e.subject,
      changeLabels(c).join("; "),
      before,
      after,
      ...keys.flatMap((k) => [c.before?.[k], c.after?.[k]]),
    ];
  });
  download(
    "schedulediff-change-report.csv",
    [header, ...rows].map((row) => row.map(cell).join(",")).join("\r\n"),
  );
}
function calendarPage() {
  const rows = selected();
  const months = [...new Set(rows.map((e) => e.date.slice(0, 7)))].sort();
  if (!calendarMonth)
    calendarMonth = months[0] || new Date().toISOString().slice(0, 7);
  const [year, month] = calendarMonth.split("-").map(Number),
    start = new Date(year, month - 1, 1),
    offset = (start.getDay() + 6) % 7,
    length = new Date(year, month, 0).getDate();
  const changed = new Set(relevantChanges().map((c) => c.event_id));
  let cells = Array.from(
    { length: offset },
    () => '<div class="calendar-cell outside" aria-hidden="true"></div>',
  );
  for (let day = 1; day <= length; day++) {
    const date = calendarMonth + "-" + String(day).padStart(2, "0"),
      list = rows.filter((e) => e.date === date);
    cells.push(
      `<div class="calendar-cell"><button class="calendar-day" data-calendar-date="${date}" aria-label="${fmt(date)}, ${list.length} events">${day}</button>${list.map((e) => `<button class="calendar-event ${e.status === "CANCELLED" ? "cancelled" : changed.has(e.event_id) ? "revised" : ""}" data-calendar-date="${date}" aria-label="${esc(e.code)} on ${fmt(date)}"><strong>${esc(e.code)}</strong><span>${e.start} · ${esc(e.room)}</span>${e.status === "CANCELLED" ? "<small>Cancelled</small>" : changed.has(e.event_id) ? "<small>Changed</small>" : ""}</button>`).join("")}</div>`,
    );
  }
  return (
    heading(
      "Your schedule on a calendar.",
      "See the spread of exams and classes. Select a day for its full schedule and change details.",
    ) +
    `<div class="card"><div class="row between"><div class="row"><button id="calendar-prev" aria-label="Previous month">Previous</button><h2>${start.toLocaleDateString("en-IN", { month: "long", year: "numeric" })}</h2><button id="calendar-next" aria-label="Next month">Next</button></div><div class="row"><button id="calendar-reset">First scheduled month</button><button id="print">Print / PDF</button></div></div><div class="calendar-legend">${tag("Scheduled", "green")} ${tag("Changed")} ${tag("Cancelled", "red")}</div><div class="calendar-scroll"><div class="calendar-grid">${["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"].map((d) => `<div class="calendar-weekday">${d}</div>`).join("")}${cells.join("")}</div></div></div>`
  );
}
function showCalendarDay(date) {
  const rows = selected().filter((e) => e.date === date),
    diffs = relevantChanges().filter((c) =>
      [c.before?.date, c.after?.date].includes(date),
    );
  modal.innerHTML = `<h2>${fmt(date)}</h2>${table(rows)}${diffs.length ? `<h3>Changes affecting this day</h3>${diffs.map((c) => `<p><strong>${esc((c.after || c.before).code)}</strong> · ${esc(changeLabels(c).join(", "))}<br><small>${c.before ? fmt(c.before.date) + " " + c.before.start : "New entry"} → ${c.after ? fmt(c.after.date) + " " + c.after.start : "Entry removed"}</small></p>`).join("")}` : ""}<div class="row"><button id="close-day">Close day</button></div>`;
  modal.showModal();
  modal.querySelector("h2").tabIndex = -1;
  modal.querySelector("h2").focus();
  modal.scrollTop = 0;
  document.querySelector("#close-day").onclick = () => modal.close();
}
function insightsPage() {
  const rows = selected()
    .filter((e) => e.status === "SCHEDULED")
    .sort((a, b) => eventMillis(a, a.start) - eventMillis(b, b.start));
  const totalMinutes = rows.reduce(
    (n, e) => n + (eventMillis(e, e.end) - eventMillis(e, e.start)) / 60000,
    0,
  );
  const dayCounts = new Map();
  rows.forEach((e) => dayCounts.set(e.date, (dayCounts.get(e.date) || 0) + 1));
  const busiest = [...dayCounts].sort((a, b) => b[1] - a[1])[0];
  const gaps = rows.slice(1).map((next, i) => ({
    before: rows[i],
    after: next,
    hours:
      (eventMillis(next, next.start) - eventMillis(rows[i], rows[i].end)) /
      3600000,
  }));
  return (
    heading(
      "Understand your schedule at a glance.",
      kind === "EXAM"
        ? "Check exam spacing, busy days and potential overlaps before making your preparation plan."
        : "Check teaching workload, busy days and overlapping sessions in the selected version.",
    ) +
    `<div class="stats">${[
      ["Scheduled sessions", rows.length],
      ["Scheduled hours", (totalMinutes / 60).toFixed(1)],
      ["Teaching / exam days", dayCounts.size],
      ["Busiest day", busiest ? busiest[1] + " sessions" : "None"],
    ]
      .map(
        ([label, value]) =>
          `<div class="stat"><span>${label}</span><b>${value}</b>${label === "Busiest day" && busiest ? `<small>${fmt(busiest[0])}</small>` : ""}</div>`,
      )
      .join("")}</div>` +
    conflicts().join("") +
    missing() +
    `<div class="card"><h2>${kind === "EXAM" ? "Time between consecutive exams" : "Time between consecutive sessions"}</h2><p>Measured from the previous event’s end to the next event’s start. Cancelled and removed entries are excluded.</p><div class="table-wrap"><table><thead><tr><th>Previous event</th><th>Next event</th><th>Time available</th><th>Spacing</th></tr></thead><tbody>${gaps.map((g) => `<tr><td><strong>${esc(g.before.code)}</strong><small>${fmt(g.before.date)} · Ends ${g.before.end}</small></td><td><strong>${esc(g.after.code)}</strong><small>${fmt(g.after.date)} · Starts ${g.after.start}</small></td><td>${g.hours < 0 ? "Overlap of " + (Math.max(0, Math.min(eventMillis(g.before, g.before.end), eventMillis(g.after, g.after.end)) - Math.max(eventMillis(g.before, g.before.start), eventMillis(g.after, g.after.start))) / 3600000).toFixed(1) : g.hours.toFixed(1)} hours</td><td>${tag(g.hours < 0 ? "Overlap" : g.hours === 0 ? "Back-to-back" : g.hours < 24 ? "Under 24 hours" : "24+ hours", g.hours < 0 ? "red" : g.hours < 24 ? "amber" : "green")}</td></tr>`).join("") || '<tr><td colspan="4">Select at least two scheduled events to compare spacing.</td></tr>'}</tbody></table></div><p class="summary-note">Spacing is a planning aid, not a university rule or a guarantee of preparation time.</p></div>`
  );
}
function bindShowcase() {
  document.querySelector("#show-unchanged")?.addEventListener("change", (e) => {
    showUnchanged = e.target.checked;
    render();
  });
  document.querySelector("#change-sort")?.addEventListener("change", (e) => {
    changeSort = e.target.value;
    render();
  });
  document.querySelectorAll("[data-preset]").forEach(
    (b) =>
      (b.onclick = async () => {
        const list = [...versions()].sort((a, b) => a.id - b.id);
        let a, bv;
        if (b.dataset.preset === "tentative") {
          a = list[0];
          bv = list.find((v) => v.stage === "FINAL") || list[1];
        } else if (b.dataset.preset === "whole") {
          a = list[0];
          bv = list.at(-1);
        } else {
          a = list.at(-2);
          bv = list.at(-1);
        }
        if (!a || !bv) {
          toast("This preset needs two versions.");
          return;
        }
        previous = String(a.id);
        current = String(bv.id);
        changeType = "all";
        changeQuery = "";
        await compare();
        render();
      }),
  );
  document.querySelectorAll("[data-change-type]").forEach(
    (b) =>
      (b.onclick = () => {
        changeType = b.dataset.changeType;
        render();
      }),
  );
  document.querySelector("#change-type")?.addEventListener("change", (e) => {
    changeType = e.target.value;
    render();
  });
  document.querySelector("#change-search")?.addEventListener("change", (e) => {
    changeQuery = e.target.value;
    render();
  });
  document
    .querySelector("#clear-change-filters")
    ?.addEventListener("click", () => {
      changeQuery = "";
      changeType = "all";
      render();
    });
  document
    .querySelector("#export-changes")
    ?.addEventListener("click", exportChanges);
  const move = (amount) => {
    const [y, m] = calendarMonth.split("-").map(Number);
    const d = new Date(y, m - 1 + amount, 1);
    calendarMonth =
      d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0");
    render();
  };
  document
    .querySelector("#calendar-prev")
    ?.addEventListener("click", () => move(-1));
  document
    .querySelector("#calendar-next")
    ?.addEventListener("click", () => move(1));
  document.querySelector("#calendar-reset")?.addEventListener("click", () => {
    calendarMonth = "";
    render();
  });
  document
    .querySelectorAll("[data-calendar-date]")
    .forEach(
      (b) => (b.onclick = () => showCalendarDay(b.dataset.calendarDate)),
    );
}

function comparisonPresets() {
  return `<div class="comparison-presets"><span>Quick comparisons</span><button data-preset="latest">Latest revision</button><button data-preset="tentative">${kind === "EXAM" ? "Tentative → final" : "Original → first update"}</button><button data-preset="whole">First → latest</button><small>${versions().length} versions available</small></div>`;
}
