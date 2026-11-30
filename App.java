package schedulediff;

import com.sun.net.httpserver.*;
import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.sql.*;
import java.time.*;
import java.util.*;
import java.util.concurrent.*;
import java.util.logging.*;

public final class App {
  record Session(Map<String, Object> user, String csrf, Instant expiry) {}

  final Map<String, Session> sessions = new ConcurrentHashMap<>();
  final Map<String, Deque<Instant>> attempts = new ConcurrentHashMap<>();
  final Store store;
  final Schedules schedules;

  static String publicOrigin() {
    String value = System.getenv().getOrDefault("PUBLIC_ORIGIN", "");
    if (value.isBlank()) value = System.getenv().getOrDefault("RENDER_EXTERNAL_URL", "");
    return value.replaceAll("/+$", "");
  }

  App(String file) throws Exception {
    store = new Store(file);
    schedules = new Schedules(store);
  }

  public static void main(String[] args) throws Exception {
    int port = Integer.parseInt(System.getenv().getOrDefault("PORT", "8090"));
    String db = System.getenv().getOrDefault("DATABASE_PATH", "data/schedulediff.db");
    for (String a : args) {
      if (a.startsWith("--port=")) port = Integer.parseInt(a.substring(7));
      if (a.startsWith("--database=")) db = a.substring(11);
    }
    App app = new App(db);
    HttpServer server =
        HttpServer.create(
            new InetSocketAddress(System.getenv().getOrDefault("HOST", "127.0.0.1"), port), 0);
    server.createContext("/", app::handle);
    var pool = Executors.newFixedThreadPool(10);
    server.setExecutor(pool);
    Runtime.getRuntime()
        .addShutdownHook(
            new Thread(
                () -> {
                  server.stop(1);
                  pool.shutdown();
                }));
    server.start();
    System.out.println("ScheduleDiff ready at http://127.0.0.1:" + port);
  }

  void handle(HttpExchange x) throws IOException {
    try {
      x.getResponseHeaders().set("X-Content-Type-Options", "nosniff");
      x.getResponseHeaders().set("X-Frame-Options", "DENY");
      x.getResponseHeaders()
          .set(
              "Content-Security-Policy",
              "default-src 'self'; style-src 'self'; script-src 'self'; img-src 'self' data:;"
                  + " frame-ancestors 'none'; base-uri 'self'");
      x.getResponseHeaders().set("Cache-Control", "no-store");
      String path = x.getRequestURI().getPath();
      if (path.equals("/healthz")) {
        json(x, 200, Json.object("application", "ScheduleDiff", "status", "ok"));
        return;
      }
      if (!path.startsWith("/api/")) {
        String file =
            switch (path) {
              case "/" -> "index.html";
              case "/app.js" -> "app.js";
              case "/style.css" -> "style.css";
              default -> null;
            };
        if (file == null) {
          send(x, 404, "text/plain", "Not found");
          return;
        }
        try (InputStream in = App.class.getResourceAsStream("/web/" + file)) {
          send(
              x,
              200,
              file.endsWith("js")
                  ? "text/javascript"
                  : file.endsWith("css") ? "text/css" : "text/html; charset=utf-8",
              new String(in.readAllBytes(), StandardCharsets.UTF_8));
        }
        return;
      }
      Map<String, String> form = new HashMap<>();
      if (x.getRequestMethod().equals("POST")) {
        String origin = x.getRequestHeaders().getFirst("Origin");
        String expected = publicOrigin().isBlank()
            ? "http://" + x.getRequestHeaders().getFirst("Host") : publicOrigin();
        if (origin != null && !origin.equals(expected))
          throw new Schedules.Validation("Cross-site request rejected.");
        byte[] body = x.getRequestBody().readNBytes(2_000_001);
        if (body.length > 2_000_000)
          throw new Schedules.Validation("Upload must be smaller than 2 MB.");
        for (String item : new String(body, StandardCharsets.UTF_8).split("&")) {
          String[] pair = item.split("=", 2);
          form.put(
              URLDecoder.decode(pair[0], StandardCharsets.UTF_8),
              pair.length > 1 ? URLDecoder.decode(pair[1], StandardCharsets.UTF_8) : "");
        }
      }
      if (path.equals("/api/login") && x.getRequestMethod().equals("POST")) {
        String address = x.getRemoteAddress().getAddress().getHostAddress();
        Deque<Instant> history = attempts.computeIfAbsent(address, k -> new ArrayDeque<>());
        synchronized (history) {
          history.removeIf(t -> t.isBefore(Instant.now().minusSeconds(60)));
          if (history.size() > 60)
            throw new Schedules.Validation("Too many sign-in attempts. Wait one minute.");
          history.add(Instant.now());
        }
        try (Connection c = store.open()) {
          var rows =
              Store.q(
                  c,
                  "SELECT * FROM users WHERE email=?",
                  form.getOrDefault("email", "").trim().toLowerCase(Locale.ROOT));
          if (rows.isEmpty()
              || !Passwords.verify(
                  form.getOrDefault("password", ""), rows.get(0).get("password").toString()))
            throw new Schedules.Validation("Email or password is incorrect.");
          var user = new LinkedHashMap<>(rows.get(0));
          user.remove("password");
          String token = Passwords.token();
          sessions.entrySet().removeIf(e -> e.getValue().expiry.isBefore(Instant.now()));
          Session session = new Session(user, Passwords.token(), Instant.now().plusSeconds(28800));
          sessions.put(token, session);
          x.getResponseHeaders()
              .add(
                  "Set-Cookie",
                  "sd_session="
                      + token
                      + "; HttpOnly; SameSite=Strict; Path=/"
                      + (publicOrigin().startsWith("https://")
                          ? "; Secure"
                          : ""));
          json(x, 200, Json.object("csrf", session.csrf));
          return;
        }
      }
      String cookie = x.getRequestHeaders().getFirst("Cookie"), token = "";
      if (cookie != null)
        for (String part : cookie.split(";"))
          if (part.trim().startsWith("sd_session=")) token = part.trim().substring(11);
      Session session = sessions.get(token);
      if (session == null || session.expiry.isBefore(Instant.now())) {
        json(x, 401, Json.object("error", "Please sign in."));
        return;
      }
      if (path.equals("/api/state") && x.getRequestMethod().equals("GET")) {
        var data = schedules.state(session.user);
        data.put("csrf", session.csrf);
        json(x, 200, data);
        return;
      }
      if (!x.getRequestMethod().equals("POST")) {
        json(x, 405, Json.object("error", "Method not allowed"));
        return;
      }
      if (!session.csrf.equals(x.getRequestHeaders().getFirst("X-CSRF-Token"))) {
        json(x, 403, Json.object("error", "Refresh and try again."));
        return;
      }
      boolean teacher = session.user.get("role").equals("TEACHER");
      switch (path) {
        case "/api/logout" -> sessions.remove(token);
        case "/api/subjects" ->
            schedules.enroll(
                ((Number) session.user.get("id")).intValue(), form.getOrDefault("codes", ""));
        case "/api/seen" -> {
          try (Connection c = store.open()) {
            if (Store.q(c, "SELECT id FROM versions WHERE id=?", form.get("version")).isEmpty())
              throw new Schedules.Validation("Version not found.");
            Store.u(
                c,
                "INSERT OR IGNORE INTO seen VALUES(?,?)",
                session.user.get("id"),
                form.get("version"));
          }
        }
        case "/api/preview", "/api/publish" -> {
          if (!teacher) throw new Schedules.Validation("Teacher access required.");
          String content = form.getOrDefault("csv", "");
          if (path.endsWith("preview")) {
            json(x, 200, Json.object("events", Schedules.parse(content, form.get("kind"))));
            return;
          }
          schedules.publish(
              form.getOrDefault("label", ""),
              form.get("kind"),
              form.get("stage"),
              content,
              session.user.get("name").toString());
        }
        case "/api/compare" -> {
          int from = Integer.parseInt(form.get("from")), to = Integer.parseInt(form.get("to"));
          try (Connection c = store.open()) {
            var a = Store.q(c, "SELECT * FROM versions WHERE id=?", from);
            var b = Store.q(c, "SELECT * FROM versions WHERE id=?", to);
            if (a.isEmpty() || b.isEmpty() || !a.get(0).get("kind").equals(b.get(0).get("kind")))
              throw new Schedules.Validation("Choose two versions of the same schedule type.");
            var changes =
                Schedules.diff(
                    Store.q(c, "SELECT * FROM events WHERE version_id=?", from),
                    Store.q(c, "SELECT * FROM events WHERE version_id=?", to));
            json(x, 200, Json.object("changes", changes));
            return;
          }
        }
        default -> throw new Schedules.Validation("Unknown action.");
      }
      json(x, 200, Json.object("ok", true));
    } catch (Schedules.Validation | IllegalArgumentException e) {
      json(x, 400, Json.object("error", e.getMessage()));
    } catch (Exception e) {
      Logger.getLogger("ScheduleDiff").log(Level.SEVERE, "Request failed", e);
      json(x, 500, Json.object("error", "Unable to complete this operation."));
    } finally {
      x.close();
    }
  }

  static void json(HttpExchange x, int status, Object body) throws IOException {
    send(x, status, "application/json; charset=utf-8", Json.write(body));
  }

  static void send(HttpExchange x, int status, String type, String body) throws IOException {
    byte[] bytes = body.getBytes(StandardCharsets.UTF_8);
    x.getResponseHeaders().set("Content-Type", type);
    x.sendResponseHeaders(status, bytes.length);
    x.getResponseBody().write(bytes);
  }
}
