package schedulediff;

import static schedulediff.Store.*;

import java.nio.file.*;
import java.sql.*;
import java.time.*;
import java.util.*;

final class Schedules {
  static final class Validation extends RuntimeException {
    Validation(String message) {
      super(message);
    }
  }

  final Store db;

  Schedules(Store db) throws Exception {
    this.db = db;
    try (Connection c = db.open()) {
      if (q(c, "SELECT id FROM versions").isEmpty()) seed();
    }
    extendComparisonLibrary();
  }

  /** Install additional fictional comparisons once without replacing saved publications. */
  private void extendComparisonLibrary() throws Exception {
    try (Connection c = db.open()) {
      u(c, "CREATE TABLE IF NOT EXISTS sample_packs(name TEXT PRIMARY KEY)");
      if (!q(c, "SELECT name FROM sample_packs WHERE name='comparison-library-2'").isEmpty())
        return;
    }
    List<Map<String, Object>> exams, classes;
    try (Connection c = db.open()) {
      exams =
          q(
              c,
              "SELECT * FROM events WHERE version_id=(SELECT MIN(id) FROM versions WHERE"
                  + " kind='EXAM') ORDER BY code");
      classes =
          q(
              c,
              "SELECT * FROM events WHERE version_id=(SELECT MIN(id) FROM versions WHERE"
                  + " kind='CLASS') ORDER BY event_id");
    }
    Files.createDirectories(Path.of("samples"));
    for (int revision = 2; revision <= 6; revision++) {
      List<Map<String, Object>> rows = new ArrayList<>();
      for (var original : exams) {
        var e = new LinkedHashMap<String, Object>(original);
        int index = Integer.parseInt(e.get("code").toString().substring(2)) - 201;
        if (index == 5 && (revision == 3 || revision == 5)) continue;
        if (index == 0) e.put("date", LocalDate.of(2027, 5, 2 + revision).toString());
        else if (index == 1) {
          e.put("start", revision == 5 ? "09:00" : revision == 3 ? "14:00" : "10:00");
          e.put("end", revision == 5 ? "12:00" : revision == 3 ? "17:00" : "13:00");
        } else if (index == 2)
          e.put("room", "Block " + (char) ('A' + revision % 3) + " Room " + (200 + revision * 10));
        else if (index == 3) e.put("teacher", "Teacher " + (revision % 5 + 1));
        else if (index == 4)
          e.put(
              "status",
              revision == 2 || revision == 3 || revision == 6 ? "CANCELLED" : "SCHEDULED");
        else if (index >= 6) {
          if (index % 3 == revision % 3)
            e.put(
                "date",
                LocalDate.parse(e.get("date").toString()).plusDays(revision % 3 + 1).toString());
          if (index % 4 == revision % 4) {
            e.put("start", "10:00");
            e.put("end", "13:00");
          }
          if (index % 5 == revision % 5) e.put("room", "Exam Hall " + (revision + 1));
          if (index % 6 == revision % 6) e.put("teacher", "Teacher " + (revision % 5 + 1));
        }
        rows.add(e);
      }
      installSample(
          "Semester exams · Revision " + revision, "EXAM", rows, "exam-r" + revision + ".csv");
    }
    for (int revision = 2; revision <= 6; revision++) {
      List<Map<String, Object>> rows = new ArrayList<>();
      for (var original : classes) {
        var e = new LinkedHashMap<String, Object>(original);
        int id = Integer.parseInt(e.get("event_id").toString().substring(4));
        if (id == 5 && revision == 6) continue;
        if (id == 1) e.put("date", LocalDate.of(2027, 4, 5 + revision % 2).toString());
        if (id == 2) e.put("room", "Room " + (200 + revision * 10));
        if (id == 3) e.put("teacher", "Teacher " + (revision % 5 + 1));
        if (id == 4 && revision == 6) e.put("status", "CANCELLED");
        if (id >= 6 && id % 3 == revision % 3) {
          int hour = 10 + (id / 5) * 2;
          e.put("start", String.format("%02d:00", hour));
          e.put("end", String.format("%02d:00", hour + 1));
        }
        rows.add(e);
      }
      try (Connection c = db.open()) {
        for (var course :
            q(
                c,
                "SELECT code,title FROM courses WHERE code>='CS207' AND code<='CS236' AND"
                    + " length(code)=5 ORDER BY code")) {
          int index = Integer.parseInt(course.get("code").toString().substring(2)) - 207;
          for (int session = 0; session < 3; session++) {
            int hour = 9 + session * 2;
            rows.add(
                Json.object(
                    "event_id",
                    "LEC-" + course.get("code") + "-" + session,
                    "code",
                    course.get("code"),
                    "subject",
                    course.get("title"),
                    "date",
                    LocalDate.of(2027, 4, 5)
                        .plusDays((index + session * 2 + revision % 2) % 5)
                        .toString(),
                    "start",
                    String.format("%02d:00", hour),
                    "end",
                    String.format("%02d:00", hour + 1),
                    "room",
                    "Room " + (300 + index % 8 + revision),
                    "teacher",
                    "Teacher " + ((index + revision) % 5 + 1),
                    "status",
                    "SCHEDULED"));
          }
        }
      }
      if (revision == 6)
        rows.add(
            Json.object(
                "event_id",
                "LEC-CS201-WORKSHOP",
                "code",
                "CS201",
                "subject",
                "Java Programming Workshop",
                "date",
                "2027-04-09",
                "start",
                "15:00",
                "end",
                "16:00",
                "room",
                "Lab 204",
                "teacher",
                "Teacher 2",
                "status",
                "SCHEDULED"));
      installSample(
          "Teaching week · Revision " + revision, "CLASS", rows, "teaching-r" + revision + ".csv");
    }
    try (Connection c = db.open()) {
      u(c, "INSERT OR IGNORE INTO sample_packs VALUES('comparison-library-2')");
    }
  }

  private void installSample(
      String label, String kind, List<Map<String, Object>> rows, String filename) throws Exception {
    try (Connection c = db.open()) {
      if (!q(c, "SELECT id FROM versions WHERE label=? AND kind=?", label, kind).isEmpty()) return;
    }
    StringBuilder csv =
        new StringBuilder("event_id,course_code,subject,date,start,end,room,teacher,status\n");
    for (var row : rows) {
      List<String> cells = new ArrayList<>();
      for (String key :
          List.of(
              "event_id", "code", "subject", "date", "start", "end", "room", "teacher", "status"))
        cells.add("\"" + row.get(key).toString().replace("\"", "\"\"") + "\"");
      csv.append(String.join(",", cells)).append('\n');
    }
    publish(label, kind, "REVISED", csv.toString(), "Sample comparison library");
    Files.writeString(Path.of("samples/" + filename), csv);
  }

  static List<List<String>> csv(String source) {
    List<List<String>> rows = new ArrayList<>();
    List<String> row = new ArrayList<>();
    StringBuilder field = new StringBuilder();
    boolean quoted = false;
    source = source.replaceFirst("^\\uFEFF", "");
    for (int i = 0; i < source.length(); i++) {
      char ch = source.charAt(i);
      if (ch == '"') {
        if (quoted && i + 1 < source.length() && source.charAt(i + 1) == '"') {
          field.append('"');
          i++;
        } else if (field.length() == 0 || quoted) quoted = !quoted;
        else throw new Validation("Unexpected quote in CSV.");
      } else if (ch == ',' && !quoted) {
        row.add(field.toString().trim());
        field.setLength(0);
      } else if ((ch == '\n' || ch == '\r') && !quoted) {
        if (ch == '\r' && i + 1 < source.length() && source.charAt(i + 1) == '\n') i++;
        row.add(field.toString().trim());
        field.setLength(0);
        if (row.stream().anyMatch(v -> !v.isBlank())) rows.add(row);
        row = new ArrayList<>();
      } else field.append(ch);
    }
    if (quoted) throw new Validation("Unclosed quoted field.");
    row.add(field.toString().trim());
    if (row.stream().anyMatch(v -> !v.isBlank())) rows.add(row);
    return rows;
  }

  static List<Map<String, Object>> parse(String content, String kind) {
    if (!Set.of("EXAM", "CLASS").contains(kind)) throw new Validation("Choose exams or classes.");
    List<List<String>> rows = csv(content);
    List<String> header =
        List.of(
            "event_id",
            "course_code",
            "subject",
            "date",
            "start",
            "end",
            "room",
            "teacher",
            "status");
    if (rows.size() < 2 || !rows.get(0).equals(header))
      throw new Validation("Use the supplied CSV template with the exact nine column headings.");
    if (rows.size() > 2001) throw new Validation("Maximum 2000 events per version.");
    Set<String> ids = new HashSet<>(), examCourses = new HashSet<>();
    List<Map<String, Object>> events = new ArrayList<>();
    for (int i = 1; i < rows.size(); i++) {
      List<String> r = rows.get(i);
      try {
        if (r.size() != 9 || r.stream().anyMatch(String::isBlank))
          throw new IllegalArgumentException();
        if (r.stream().anyMatch(v -> v.length() > 160)) throw new IllegalArgumentException();
        String code = r.get(1).toUpperCase(Locale.ROOT);
        if (!code.matches("[A-Z0-9_-]{2,30}") || !r.get(0).matches("[A-Za-z0-9_-]{1,60}"))
          throw new IllegalArgumentException();
        LocalDate.parse(r.get(3));
        LocalTime start = LocalTime.parse(r.get(4)), end = LocalTime.parse(r.get(5));
        if (!r.get(4).matches("\\d{2}:\\d{2}")
            || !r.get(5).matches("\\d{2}:\\d{2}")
            || !start.isBefore(end)) throw new IllegalArgumentException();
        if (!Set.of("SCHEDULED", "CANCELLED").contains(r.get(8)))
          throw new IllegalArgumentException();
        if (!ids.add(r.get(0))) throw new Validation("Duplicate event ID on row " + (i + 1));
        if (kind.equals("EXAM") && !examCourses.add(code))
          throw new Validation(
              "One exam per course per date sheet; duplicate course on row " + (i + 1));
        Map<String, Object> e = new LinkedHashMap<>();
        String[] keys = {
          "event_id", "code", "subject", "date", "start", "end", "room", "teacher", "status"
        };
        for (int j = 0; j < 9; j++) e.put(keys[j], j == 1 ? code : r.get(j));
        events.add(e);
      } catch (Validation e) {
        throw e;
      } catch (Exception e) {
        throw new Validation(
            "Row "
                + (i + 1)
                + ": check fields, YYYY-MM-DD dates, HH:mm times, start before end, and"
                + " SCHEDULED/CANCELLED status.");
      }
    }
    return events;
  }

  synchronized int publish(String label, String kind, String stage, String content, String actor)
      throws Exception {
    if (label.isBlank()
        || label.length() > 80
        || !Set.of("TENTATIVE", "FINAL", "REVISED").contains(stage))
      throw new Validation("Enter a version title and valid stage.");
    List<Map<String, Object>> events = parse(content, kind);
    try (Connection c = db.open()) {
      c.setAutoCommit(false);
      try {
        for (var e : events) {
          var old =
              q(
                  c,
                  "SELECT e.code FROM events e JOIN versions v ON v.id=e.version_id WHERE"
                      + " e.event_id=? AND v.kind=? LIMIT 1",
                  e.get("event_id"),
                  kind);
          if (!old.isEmpty() && !old.get(0).get("code").equals(e.get("code")))
            throw new Validation(
                "Event ID "
                    + e.get("event_id")
                    + " was previously used for another course. Keep IDs stable.");
        }
        u(
            c,
            "INSERT INTO versions(label,kind,stage,created) VALUES(?,?,?,?)",
            label,
            kind,
            stage,
            Instant.now().toString());
        int id = ((Number) q(c, "SELECT last_insert_rowid() id").get(0).get("id")).intValue();
        for (var e : events) {
          u(
              c,
              "INSERT INTO courses VALUES(?,?) ON CONFLICT(code) DO UPDATE SET"
                  + " title=excluded.title",
              e.get("code"),
              e.get("subject"));
          u(
              c,
              "INSERT INTO events VALUES(?,?,?,?,?,?,?,?,?,?)",
              id,
              e.get("event_id"),
              e.get("code"),
              e.get("subject"),
              e.get("date"),
              e.get("start"),
              e.get("end"),
              e.get("room"),
              e.get("teacher"),
              e.get("status"));
        }
        u(
            c,
            "INSERT INTO audit(actor,action,created) VALUES(?,?,?)",
            actor,
            "Published " + label + " (" + events.size() + " events)",
            Instant.now().toString());
        c.commit();
        return id;
      } catch (Exception e) {
        c.rollback();
        throw e;
      }
    }
  }

  synchronized void enroll(int user, String codes) throws Exception {
    try (Connection c = db.open()) {
      c.setAutoCommit(false);
      try {
        u(c, "DELETE FROM enrollment WHERE user_id=?", user);
        for (String code : new LinkedHashSet<>(Arrays.asList(codes.split(","))))
          if (!code.isBlank()) {
            if (q(c, "SELECT code FROM courses WHERE code=?", code).isEmpty())
              throw new Validation("Unknown course " + code);
            u(c, "INSERT INTO enrollment VALUES(?,?)", user, code);
          }
        c.commit();
      } catch (Exception e) {
        c.rollback();
        throw e;
      }
    }
  }

  Map<String, Object> state(Map<String, Object> user) throws Exception {
    try (Connection c = db.open()) {
      boolean teacher = user.get("role").equals("TEACHER");
      return Json.object(
          "user",
          user,
          "versions",
          q(c, "SELECT * FROM versions ORDER BY id DESC"),
          "events",
          q(c, "SELECT * FROM events ORDER BY date,start,code"),
          "courses",
          q(c, "SELECT * FROM courses ORDER BY code"),
          "enrolled",
          q(c, "SELECT code FROM enrollment WHERE user_id=?", user.get("id")),
          "seen",
          q(c, "SELECT version_id FROM seen WHERE user_id=?", user.get("id")),
          "students",
          teacher ? q(c, "SELECT id,name,email FROM users WHERE role='STUDENT'") : List.of(),
          "audit",
          teacher ? q(c, "SELECT * FROM audit ORDER BY id DESC LIMIT 50") : List.of());
    }
  }

  static List<Map<String, Object>> diff(
      List<Map<String, Object>> before, List<Map<String, Object>> after) {
    Map<String, Map<String, Object>> a = new LinkedHashMap<>(), b = new LinkedHashMap<>();
    before.forEach(e -> a.put(e.get("event_id").toString(), e));
    after.forEach(e -> b.put(e.get("event_id").toString(), e));
    Set<String> ids = new LinkedHashSet<>(a.keySet());
    ids.addAll(b.keySet());
    List<Map<String, Object>> changes = new ArrayList<>();
    for (String id : ids) {
      var old = a.get(id);
      var next = b.get(id);
      List<String> fields = new ArrayList<>();
      if (old == null) fields.add("Added");
      else if (next == null) fields.add("Removed");
      else
        for (String field : List.of("date", "start", "end", "room", "teacher", "subject", "status"))
          if (!Objects.equals(old.get(field), next.get(field))) fields.add(field);
      if (!fields.isEmpty())
        changes.add(Json.object("event_id", id, "before", old, "after", next, "fields", fields));
    }
    return changes;
  }

  void seed() throws Exception {
    String header = "event_id,course_code,subject,date,start,end,room,teacher,status\n";
    String[] names = {
      "Java Programming",
      "Database Systems",
      "Operating Systems",
      "Computer Networks",
      "Discrete Mathematics",
      "Software Engineering",
      "Artificial Intelligence",
      "Computer Graphics",
      "Compiler Design",
      "Information Security",
      "Cloud Computing",
      "Data Science"
    };
    for (int version = 0; version < 3; version++) {
      StringBuilder csv = new StringBuilder(header);
      for (int i = 0; i < 36; i++) {
        String code = String.format("CS%03d", 201 + i);
        if (version == 2 && i == 5) continue;
        String day =
            LocalDate.of(2027, 5, 3)
                .plusDays(i / 2 * 2 + (version > 0 && i == 0 ? 1 : 0))
                .toString();
        String start = i % 2 == 0 ? "09:00" : "14:00", end = i % 2 == 0 ? "12:00" : "17:00";
        if (version > 0 && i == 1) {
          start = "10:00";
          end = "13:00";
        }
        if (version == 2 && i == 2) {
          day = "2027-05-04";
          start = "10:00";
          end = "13:00";
        }
        String status = version == 2 && i == 4 ? "CANCELLED" : "SCHEDULED";
        csv.append("EX-")
            .append(code)
            .append(',')
            .append(code)
            .append(',')
            .append(names[i % 12])
            .append(i >= 12 ? " " + (i / 12 + 1) : "")
            .append(',')
            .append(day)
            .append(',')
            .append(start)
            .append(',')
            .append(end)
            .append(',')
            .append(version > 0 && i == 3 ? "Block B Room 204" : "Block A Room " + (101 + i % 8))
            .append(',')
            .append("Teacher " + (i % 5 + 1))
            .append(',')
            .append(status)
            .append('\n');
      }
      publish(
          new String[] {
                "Semester exams · Tentative",
                "Semester exams · Final",
                "Semester exams · Revision 1"
              }
              [version],
          "EXAM",
          new String[] {"TENTATIVE", "FINAL", "REVISED"}[version],
          csv.toString(),
          "Sample data");
      Files.createDirectories(Path.of("samples"));
      Files.writeString(Path.of("samples/exams-" + version + ".csv"), csv);
    }
    for (int version = 0; version < 2; version++) {
      StringBuilder csv = new StringBuilder(header);
      for (int i = 0; i < 18; i++)
        csv.append("LEC-")
            .append(i + 1)
            .append(',')
            .append(String.format("CS%03d", 201 + i % 6))
            .append(',')
            .append(names[i % 6])
            .append(',')
            .append(LocalDate.of(2027, 4, 5).plusDays(i % 5 + (version == 1 && i == 0 ? 1 : 0)))
            .append(',')
            .append(String.format("%02d:00,%02d:00", 9 + (i / 5) * 2, 10 + (i / 5) * 2))
            .append(',')
            .append(version == 1 && i == 1 ? "Room 210" : "Room 101")
            .append(",Teacher " + (version == 1 && i == 2 ? "5" : "1") + ",SCHEDULED\n");
      publish(
          "Teaching week · " + (version == 0 ? "Original" : "Revised"),
          "CLASS",
          version == 0 ? "TENTATIVE" : "REVISED",
          csv.toString(),
          "Sample data");
      Files.writeString(Path.of("samples/classes-" + version + ".csv"), csv);
    }
    for (int student = 1; student <= 12; student++) {
      List<String> codes = new ArrayList<>();
      for (int i = 0; i < 6; i++)
        codes.add(String.format("CS%03d", 201 + (student <= 3 ? i : ((student - 1) * 2 + i) % 36)));
      enroll(student + 1, String.join(",", codes));
    }
  }
}
