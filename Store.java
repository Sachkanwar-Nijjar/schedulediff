package schedulediff;

import java.nio.file.*;
import java.sql.*;
import java.util.*;

final class Store {
  final String url;

  Store(String file) throws Exception {
    Path p = Path.of(file).toAbsolutePath();
    Files.createDirectories(p.getParent());
    url = "jdbc:sqlite:" + p;
    Class.forName("org.sqlite.JDBC");
    try (Connection c = open()) {
      for (String sql :
          List.of(
              "CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY,name TEXT,email TEXT"
                  + " UNIQUE,password TEXT,role TEXT)",
              "CREATE TABLE IF NOT EXISTS courses(code TEXT PRIMARY KEY,title TEXT)",
              "CREATE TABLE IF NOT EXISTS enrollment(user_id INTEGER REFERENCES users(id),code TEXT"
                  + " REFERENCES courses(code),PRIMARY KEY(user_id,code))",
              "CREATE TABLE IF NOT EXISTS versions(id INTEGER PRIMARY KEY AUTOINCREMENT,label"
                  + " TEXT,kind TEXT,stage TEXT,created TEXT)",
              "CREATE TABLE IF NOT EXISTS events(version_id INTEGER REFERENCES"
                  + " versions(id),event_id TEXT,code TEXT REFERENCES courses(code),subject"
                  + " TEXT,date TEXT,start TEXT,end TEXT,room TEXT,teacher TEXT,status TEXT,PRIMARY"
                  + " KEY(version_id,event_id))",
              "CREATE TABLE IF NOT EXISTS seen(user_id INTEGER,version_id INTEGER,PRIMARY"
                  + " KEY(user_id,version_id))",
              "CREATE TABLE IF NOT EXISTS audit(id INTEGER PRIMARY KEY,actor TEXT,action"
                  + " TEXT,created TEXT)"))
        try (Statement s = c.createStatement()) {
          s.execute(sql);
        }
      if (q(c, "SELECT id FROM users").isEmpty()) {
        String hash = Passwords.hash("Demo@123");
        u(c, "INSERT INTO users VALUES(1,'Teacher 1','teacher1@demo.edu',?,'TEACHER')", hash);
        for (int i = 1; i <= 12; i++)
          u(
              c,
              "INSERT INTO users VALUES(?,?,?,?,'STUDENT')",
              i + 1,
              "Student " + i,
              "student" + i + "@demo.edu",
              hash);
      }
    }
  }

  Connection open() throws SQLException {
    Connection c = DriverManager.getConnection(url);
    try (Statement s = c.createStatement()) {
      s.execute("PRAGMA foreign_keys=ON");
      s.execute("PRAGMA busy_timeout=5000");
    }
    return c;
  }

  static List<Map<String, Object>> q(Connection c, String sql, Object... args) throws SQLException {
    try (PreparedStatement p = c.prepareStatement(sql)) {
      for (int i = 0; i < args.length; i++) p.setObject(i + 1, args[i]);
      try (ResultSet r = p.executeQuery()) {
        List<Map<String, Object>> out = new ArrayList<>();
        while (r.next()) {
          Map<String, Object> row = new LinkedHashMap<>();
          for (int i = 1; i <= r.getMetaData().getColumnCount(); i++)
            row.put(r.getMetaData().getColumnLabel(i), r.getObject(i));
          out.add(row);
        }
        return out;
      }
    }
  }

  static void u(Connection c, String sql, Object... args) throws SQLException {
    try (PreparedStatement p = c.prepareStatement(sql)) {
      for (int i = 0; i < args.length; i++) p.setObject(i + 1, args[i]);
      p.executeUpdate();
    }
  }
}
