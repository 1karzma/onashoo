/**
 * Onashoo Cloudflare Worker + D1 API
 * Endpoints:
 *   GET  /api/health
 *   GET  /api/catalog                 - Public published titles + episodes
 *   POST /api/events                  - Log play, complete, track, rate, search
 *   POST /api/auth/session            - Create/refresh 30-day user session
 *   GET  /api/me                      - Read authenticated user profile & state
 *   PUT  /api/me/state                - Save authenticated user preferences & watch history
 *   POST /api/auth/logout             - Revoke current session token
 *   GET  /api/analytics               - [Admin] Daily/Weekly/Monthly/All-Time insights
 *   GET  /api/admin/titles            - [Admin] List all titles (including drafts)
 *   POST /api/admin/titles            - [Admin] Create or update a title
 *   DELETE /api/admin/titles/:id      - [Admin] Delete a title
 *   POST /api/admin/episodes          - [Admin] Create or update an episode
 *   DELETE /api/admin/episodes/:id    - [Admin] Delete an episode
 */

const SESSION_DAYS = 30;
const VALID_AUDIO = new Set([
  "Swahili",
  "Swahili · EN",
  "English",
  "Swahili · Sub EN",
  "Other"
]);
const VALID_EVENTS = new Set(["play", "complete", "track", "rate", "search"]);

function corsHeaders(request, env) {
  const origin = request.headers.get("Origin") || "*";
  const allowed = (env.ALLOWED_ORIGINS || "*").trim();
  let allowOrigin = "*";
  if (allowed !== "*") {
    const list = allowed.split(",").map((s) => s.trim()).filter(Boolean);
    allowOrigin = list.includes(origin) ? origin : list[0] || "*";
  }
  return {
    "Access-Control-Allow-Origin": allowOrigin,
    "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Admin-Key",
    "Access-Control-Max-Age": "86400"
  };
}

function json(data, status = 200, request, env) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      ...corsHeaders(request, env)
    }
  });
}

function requireAdmin(request, env) {
  if (!env.ADMIN_KEY) return false;
  const provided = request.headers.get("X-Admin-Key") || "";
  return provided.length > 0 && provided === env.ADMIN_KEY;
}

function generateToken(prefix = "tok") {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  return `${prefix}_${hex}`;
}

function isoPlusDays(days) {
  return new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString();
}

async function getAuthedUser(request, env) {
  const auth = request.headers.get("Authorization") || "";
  if (!auth.startsWith("Bearer ")) return null;
  const token = auth.slice(7).trim();
  if (!token) return null;

  const row = await env.DB.prepare(
    `SELECT s.token, s.expires_at, u.*
     FROM sessions s
     JOIN users u ON u.user_id = s.user_id
     WHERE s.token = ?`
  )
    .bind(token)
    .first();

  if (!row) return null;
  if (row.status !== "active" || new Date(row.expires_at).getTime() <= Date.now()) {
    await env.DB.prepare("DELETE FROM sessions WHERE token = ?").bind(token).run();
    return null;
  }
  return row;
}

async function handleGetCatalog(request, env) {
  const [titlesRes, episodesRes, ratingsRes, engagementRes] = await Promise.all([
    env.DB.prepare(
      `SELECT id, title, type, genre, year, rating, trending, creator, audio,
              runtime, play_url, poster_url, synopsis, status, created_at, updated_at
       FROM titles
       WHERE status = 'published'
       ORDER BY year DESC, title ASC`
    ).all(),
    env.DB.prepare(
      `SELECT id, title_id, season, episode_number, episode_title, duration, play_url
       FROM episodes
       WHERE status = 'published'
       ORDER BY title_id ASC, season ASC, episode_number ASC`
    ).all(),
    env.DB.prepare(
      `SELECT title_id, ROUND(AVG(score), 1) AS avg_score, COUNT(*) AS vote_count
       FROM user_ratings
       GROUP BY title_id`
    ).all(),
    env.DB.prepare(
      `SELECT title_id,
              SUM(
                CASE event_type
                  WHEN 'complete' THEN 5
                  WHEN 'track' THEN 4
                  WHEN 'play' THEN 3
                  WHEN 'rate' THEN 2
                  ELSE 0
                END * CASE WHEN timestamp >= datetime('now', '-3 days') THEN 1.5 ELSE 1.0 END
              ) + COUNT(DISTINCT user_id) * 2 AS score
       FROM watch_events
       WHERE title_id != ''
         AND timestamp >= datetime('now', '-14 days')
       GROUP BY title_id`
    ).all()
  ]);

  const ratingMap = new Map();
  for (const r of ratingsRes.results || []) {
    ratingMap.set(r.title_id, { avg: String(r.avg_score), votes: r.vote_count });
  }

  const engagementMap = new Map();
  for (const e of engagementRes.results || []) {
    engagementMap.set(e.title_id, Number(e.score) || 0);
  }

  const epMap = new Map();
  for (const ep of episodesRes.results || []) {
    if (!epMap.has(ep.title_id)) epMap.set(ep.title_id, new Map());
    const seasons = epMap.get(ep.title_id);
    if (!seasons.has(ep.season)) seasons.set(ep.season, []);
    seasons.get(ep.season).push({
      id: `s${ep.season}e${ep.episode_number}`,
      season: ep.season,
      number: ep.episode_number,
      code: `E${String(ep.episode_number).padStart(2, "0")}`,
      title: ep.episode_title,
      duration: ep.duration || "",
      playUrl: ep.play_url || ""
    });
  }

  const catalog = (titlesRes.results || []).map((row) => {
    const liveRating = ratingMap.get(row.id);
    const effectiveRating = liveRating ? liveRating.avg : (row.rating || "").trim();
    const eventScore = engagementMap.get(row.id) || 0;
    const ratingScore = liveRating
      ? liveRating.votes * 1.5 + (Number(liveRating.avg) || 0) * 0.2
      : (Number(effectiveRating) || 0) * 0.1;
    const trendingScore = Math.round((eventScore + ratingScore) * 100) / 100;

    const toIsoUtc = (ts) => {
      if (!ts) return "";
      const s = String(ts).trim();
      return s.includes("T") ? s : s.replace(" ", "T") + "Z";
    };

    const item = {
      id: row.id,
      title: row.title,
      type: row.type,
      genre: row.genre || "",
      year: row.year,
      rating: effectiveRating,
      ratingVotes: liveRating ? liveRating.votes : 0,
      trending: false,
      trendingScore,
      creator: row.creator || "",
      audio: row.audio || "Swahili",
      posterUrl: row.poster_url || "",
      synopsis: row.synopsis || "",
      createdAt: toIsoUtc(row.created_at),
      updatedAt: toIsoUtc(row.updated_at)
    };

    if (row.type === "simulizi") {
      const seasonsMap = epMap.get(row.id) || new Map();
      const sortedSeasons = Array.from(seasonsMap.keys()).sort((a, b) => a - b);
      item.seasons = sortedSeasons.map((sNum) => ({
        season: sNum,
        episodes: seasonsMap.get(sNum)
      }));
    } else {
      item.runtime = row.runtime || "";
      item.playUrl = row.play_url || "";
    }
    return item;
  });

  // Sort by automatic trending score, then newest year, then title
  catalog.sort((a, b) => {
    if (b.trendingScore !== a.trendingScore) return b.trendingScore - a.trendingScore;
    if ((b.year || 0) !== (a.year || 0)) return (b.year || 0) - (a.year || 0);
    return a.title.localeCompare(b.title);
  });

  const trendingLimit = Math.min(8, catalog.length);
  for (let i = 0; i < trendingLimit; i++) {
    catalog[i].trending = true;
  }

  return json({ ok: true, count: catalog.length, catalog }, 200, request, env);
}

async function handlePostEvent(request, env) {
  let body;
  try {
    body = await request.json();
  } catch {
    return json({ ok: false, error: "Invalid JSON body" }, 400, request, env);
  }

  const eventType = String(body.event_type || "").trim().toLowerCase();
  if (!VALID_EVENTS.has(eventType)) {
    return json({ ok: false, error: "Invalid event_type" }, 400, request, env);
  }

  const authed = await getAuthedUser(request, env);
  const userId = authed ? authed.user_id : String(body.user_id || "guest").slice(0, 64);
  const titleId = String(body.title_id || "").trim().slice(0, 120);
  const season = body.season != null ? Number(body.season) || null : null;
  const episodeNumber = body.episode_number != null ? Number(body.episode_number) || null : null;
  const watchMinutes = Math.max(0, Math.min(600, Number(body.watch_minutes) || 0));
  const searchQuery = String(body.search_query || "").trim().slice(0, 160);

  if (eventType === "rate" && titleId && body.score != null) {
    const score = Number(body.score);
    if (score >= 1 && score <= 10) {
      await env.DB.prepare(
        `INSERT INTO user_ratings (user_id, title_id, score, updated_at)
         VALUES (?, ?, ?, datetime('now'))
         ON CONFLICT(user_id, title_id) DO UPDATE SET score = excluded.score, updated_at = datetime('now')`
      )
        .bind(userId, titleId, score)
        .run();
    }
  }

  await env.DB.prepare(
    `INSERT INTO watch_events
      (event_date, timestamp, user_id, event_type, title_id, season, episode_number, watch_minutes, search_query)
     VALUES (date('now'), datetime('now'), ?, ?, ?, ?, ?, ?, ?)`
  )
    .bind(userId, eventType, titleId, season, episodeNumber, watchMinutes, searchQuery)
    .run();

  return json({ ok: true }, 201, request, env);
}

async function handleGoogleAuth(request, env) {
  let body;
  try {
    body = await request.json();
  } catch {
    return json({ ok: false, error: "Invalid JSON body" }, 400, request, env);
  }

  const credential = String(body.credential || body.id_token || "").trim();
  if (!credential) {
    return json({ ok: false, error: "Google credential is required" }, 400, request, env);
  }

  const verifyRes = await fetch(
    "https://oauth2.googleapis.com/tokeninfo?id_token=" + encodeURIComponent(credential)
  );
  if (!verifyRes.ok) {
    return json({ ok: false, error: "Invalid or expired Google token" }, 401, request, env);
  }

  const payload = await verifyRes.json();
  const email = String(payload.email || "").trim().toLowerCase();
  const emailVerified = payload.email_verified === true || payload.email_verified === "true";

  if (!email || !emailVerified) {
    return json({ ok: false, error: "Google account email is not verified" }, 401, request, env);
  }

  if (env.GOOGLE_CLIENT_ID && payload.aud !== env.GOOGLE_CLIENT_ID) {
    return json({ ok: false, error: "Google token audience mismatch" }, 401, request, env);
  }

  const displayName = String(payload.name || payload.given_name || email.split("@")[0])
    .trim()
    .slice(0, 48);
  const defaultUsername = displayName.replace(/\s+/g, "").toLowerCase() || email.split("@")[0];
  const avatarUrl = String(payload.picture || "").trim().slice(0, 500);
  const language = body.language === "sw" ? "sw" : "en";

  const nowIso = new Date().toISOString();
  const expiresIso = isoPlusDays(SESSION_DAYS);

  let user = await env.DB.prepare("SELECT * FROM users WHERE email = ?").bind(email).first();
  if (!user) {
    const newUserId = generateToken("usr").slice(0, 18);
    await env.DB.prepare(
      `INSERT INTO users (user_id, username, email, avatar_url, language, last_login_at, session_expires_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    )
      .bind(newUserId, defaultUsername, email, avatarUrl, language, nowIso, expiresIso)
      .run();
    user = await env.DB.prepare("SELECT * FROM users WHERE user_id = ?").bind(newUserId).first();
  } else {
    if (user.status !== "active") {
      return json({ ok: false, error: "Account suspended" }, 403, request, env);
    }
    const nextAvatar = user.avatar_url || avatarUrl;
    await env.DB.prepare(
      `UPDATE users SET last_login_at = ?, session_expires_at = ?, avatar_url = ? WHERE user_id = ?`
    )
      .bind(nowIso, expiresIso, nextAvatar, user.user_id)
      .run();
    user = await env.DB.prepare("SELECT * FROM users WHERE user_id = ?").bind(user.user_id).first();
  }

  const token = generateToken("ona");
  await env.DB.prepare(
    `INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, ?)`
  )
    .bind(token, user.user_id, expiresIso)
    .run();

  return json(
    {
      ok: true,
      token,
      expiresAt: expiresIso,
      sessionDays: SESSION_DAYS,
      user: formatUser(user)
    },
    200,
    request,
    env
  );
}

async function handleCreateSession(request, env) {
  return json(
    { ok: false, error: "Sign-in is only allowed with a Google account." },
    400,
    request,
    env
  );
}

function formatUser(row) {
  const safeParse = (str, fallback) => {
    try {
      return JSON.parse(str);
    } catch {
      return fallback;
    }
  };
  return {
    userId: row.user_id,
    username: row.username,
    email: row.email,
    avatarUrl: row.avatar_url || "",
    prefs: {
      lang: row.language || "en",
      episodeReminders: Boolean(row.episode_reminders),
      autoTrackWatched: Boolean(row.auto_track_watched)
    },
    trackedIds: safeParse(row.tracked_ids_json, []),
    watchedMovieIds: safeParse(row.watched_movie_ids_json, []),
    watchedEpisodes: safeParse(row.watched_episodes_json, {})
  };
}

async function handleGetMe(request, env) {
  const user = await getAuthedUser(request, env);
  if (!user) return json({ ok: false, error: "Unauthorized or session expired" }, 401, request, env);
  return json({ ok: true, expiresAt: user.expires_at, user: formatUser(user) }, 200, request, env);
}

async function handleUpdateMeState(request, env) {
  const user = await getAuthedUser(request, env);
  if (!user) return json({ ok: false, error: "Unauthorized or session expired" }, 401, request, env);

  let body;
  try {
    body = await request.json();
  } catch {
    return json({ ok: false, error: "Invalid JSON body" }, 400, request, env);
  }

  const username = body.username ? String(body.username).trim().slice(0, 48) : user.username;
  const avatarUrl = body.avatarUrl !== undefined ? String(body.avatarUrl).trim().slice(0, 500) : user.avatar_url;
  const language = body.prefs && body.prefs.lang === "sw" ? "sw" : body.prefs && body.prefs.lang === "en" ? "en" : user.language;
  const episodeReminders = body.prefs && body.prefs.episodeReminders !== undefined ? (body.prefs.episodeReminders ? 1 : 0) : user.episode_reminders;
  const autoTrackWatched = body.prefs && body.prefs.autoTrackWatched !== undefined ? (body.prefs.autoTrackWatched ? 1 : 0) : user.auto_track_watched;
  const trackedJson = Array.isArray(body.trackedIds) ? JSON.stringify(body.trackedIds) : user.tracked_ids_json;
  const watchedMoviesJson = Array.isArray(body.watchedMovieIds) ? JSON.stringify(body.watchedMovieIds) : user.watched_movie_ids_json;
  const watchedEpsJson = body.watchedEpisodes && typeof body.watchedEpisodes === "object" ? JSON.stringify(body.watchedEpisodes) : user.watched_episodes_json;

  await env.DB.prepare(
    `UPDATE users
     SET username = ?, avatar_url = ?, language = ?, episode_reminders = ?,
         auto_track_watched = ?, tracked_ids_json = ?, watched_movie_ids_json = ?,
         watched_episodes_json = ?
     WHERE user_id = ?`
  )
    .bind(
      username,
      avatarUrl,
      language,
      episodeReminders,
      autoTrackWatched,
      trackedJson,
      watchedMoviesJson,
      watchedEpsJson,
      user.user_id
    )
    .run();

  return json({ ok: true }, 200, request, env);
}

async function handleLogout(request, env) {
  const auth = request.headers.get("Authorization") || "";
  if (auth.startsWith("Bearer ")) {
    const token = auth.slice(7).trim();
    if (token) {
      await env.DB.prepare("DELETE FROM sessions WHERE token = ?").bind(token).run();
    }
  }
  return json({ ok: true }, 200, request, env);
}

const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December"
];
const MONTH_SHORT = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"
];

async function handleGetAnalytics(request, env, url) {
  if (!requireAdmin(request, env)) {
    return json({ ok: false, error: "Forbidden" }, 403, request, env);
  }

  const now = new Date();
  const currentYear = now.getUTCFullYear();
  const currentMonthStr = now.toISOString().slice(0, 7);

  const reqYearRaw = (url && url.searchParams.get("year")) || "";
  const reqMonthRaw = (url && url.searchParams.get("month")) || "";

  let selectedMonth = /^\d{4}-\d{2}$/.test(reqMonthRaw) ? reqMonthRaw : currentMonthStr;
  let selectedYear = /^\d{4}$/.test(reqYearRaw) ? Number(reqYearRaw) : Number(selectedMonth.slice(0, 4));
  if (!/^\d{4}-\d{2}$/.test(reqMonthRaw) && /^\d{4}$/.test(reqYearRaw)) {
    selectedMonth = `${selectedYear}-${selectedMonth.slice(5, 7)}`;
  } else if (/^\d{4}-\d{2}$/.test(reqMonthRaw)) {
    selectedYear = Number(selectedMonth.slice(0, 4));
  }

  const selMonthNum = Math.min(12, Math.max(1, Number(selectedMonth.slice(5, 7)) || 1));
  const selectedYearStr = String(selectedYear);
  const selectedMonthLabel = `${MONTH_NAMES[selMonthNum - 1]} ${selectedYear}`;
  const selectedMonthShort = `${MONTH_SHORT[selMonthNum - 1]} ${selectedYear}`;

  const [kpiRow, showsRes, formatRes, searchRes, genreEventsRes, monthlyRes, yearsRes] = await Promise.all([
    env.DB.prepare(
      `SELECT
        SUM(CASE WHEN event_type = 'play' AND event_date = date('now') THEN 1 ELSE 0 END) AS plays_today,
        SUM(CASE WHEN event_type = 'play' AND event_date >= date('now', '-6 days') THEN 1 ELSE 0 END) AS plays_7d,
        SUM(CASE WHEN event_type = 'play' AND substr(event_date, 1, 7) = ? THEN 1 ELSE 0 END) AS plays_month,
        SUM(CASE WHEN event_type = 'play' THEN 1 ELSE 0 END) AS plays_all_time,
        SUM(CASE WHEN event_type = 'complete' THEN 1 ELSE 0 END) AS total_completions,
        SUM(CASE WHEN event_type = 'complete' AND substr(event_date, 1, 7) = ? THEN 1 ELSE 0 END) AS completions_month,
        ROUND(COALESCE(SUM(watch_minutes), 0) / 60.0, 1) AS total_watch_hours,
        ROUND(COALESCE(SUM(CASE WHEN substr(event_date, 1, 7) = ? THEN watch_minutes ELSE 0 END), 0) / 60.0, 1) AS watch_hours_month
       FROM watch_events`
    ).bind(selectedMonth, selectedMonth, selectedMonth).first(),
    env.DB.prepare(
      `SELECT
        t.id, t.title, t.type, t.genre,
        SUM(CASE WHEN e.event_type = 'play' AND e.event_date = date('now') THEN 1 ELSE 0 END) AS plays_today,
        SUM(CASE WHEN e.event_type = 'play' AND e.event_date >= date('now', '-6 days') THEN 1 ELSE 0 END) AS plays_7d,
        SUM(CASE WHEN e.event_type = 'play' AND substr(e.event_date, 1, 7) = ? THEN 1 ELSE 0 END) AS plays_month,
        SUM(CASE WHEN e.event_type = 'play' THEN 1 ELSE 0 END) AS plays_all_time,
        SUM(CASE WHEN e.event_type = 'complete' THEN 1 ELSE 0 END) AS completions,
        SUM(CASE WHEN e.event_type = 'track' THEN 1 ELSE 0 END) AS tracks
       FROM titles t
       LEFT JOIN watch_events e ON e.title_id = t.id
       GROUP BY t.id
       ORDER BY plays_all_time DESC, plays_month DESC, t.title ASC`
    ).bind(selectedMonth).all(),
    env.DB.prepare(
      `SELECT
        t.type AS format,
        SUM(CASE WHEN e.event_type = 'play' AND e.event_date >= date('now', '-6 days') THEN 1 ELSE 0 END) AS plays_7d,
        SUM(CASE WHEN e.event_type = 'play' AND substr(e.event_date, 1, 7) = ? THEN 1 ELSE 0 END) AS plays_month,
        SUM(CASE WHEN e.event_type = 'play' THEN 1 ELSE 0 END) AS plays_all_time,
        SUM(CASE WHEN e.event_type = 'complete' THEN 1 ELSE 0 END) AS completions
       FROM titles t
       LEFT JOIN watch_events e ON e.title_id = t.id
       GROUP BY t.type`
    ).bind(selectedMonth).all(),
    env.DB.prepare(
      `SELECT LOWER(TRIM(search_query)) AS query, COUNT(*) AS count
       FROM watch_events
       WHERE event_type = 'search' AND TRIM(search_query) != ''
       GROUP BY LOWER(TRIM(search_query))
       ORDER BY count DESC
       LIMIT 25`
    ).all(),
    env.DB.prepare(
      `SELECT e.event_type, e.event_date, t.genre
       FROM watch_events e
       JOIN titles t ON t.id = e.title_id
       WHERE e.event_type IN ('play', 'complete')`
    ).all(),
    env.DB.prepare(
      `SELECT
        substr(e.event_date, 1, 7) AS ym,
        SUM(CASE WHEN e.event_type = 'play' THEN 1 ELSE 0 END) AS plays,
        SUM(CASE WHEN e.event_type = 'complete' THEN 1 ELSE 0 END) AS completions,
        SUM(CASE WHEN e.event_type = 'track' THEN 1 ELSE 0 END) AS tracks,
        SUM(CASE WHEN e.event_type = 'search' THEN 1 ELSE 0 END) AS searches,
        ROUND(COALESCE(SUM(e.watch_minutes), 0) / 60.0, 1) AS watch_hours,
        SUM(CASE WHEN e.event_type = 'play' AND t.type = 'bongo' THEN 1 ELSE 0 END) AS bongo_plays,
        SUM(CASE WHEN e.event_type = 'play' AND t.type = 'simulizi' THEN 1 ELSE 0 END) AS simulizi_plays
       FROM watch_events e
       LEFT JOIN titles t ON t.id = e.title_id
       WHERE substr(e.event_date, 1, 4) = ?
       GROUP BY substr(e.event_date, 1, 7)`
    ).bind(selectedYearStr).all(),
    env.DB.prepare(
      `SELECT DISTINCT substr(event_date, 1, 4) AS yr
       FROM watch_events
       WHERE length(event_date) >= 4
       ORDER BY yr DESC`
    ).all()
  ]);

  const todayStr = now.toISOString().slice(0, 10);
  const d7Str = new Date(now.getTime() - 6 * 86400000).toISOString().slice(0, 10);

  const genreStats = new Map();
  let totalGenrePlays = 0;

  for (const row of genreEventsRes.results || []) {
    const parts = String(row.genre || "")
      .split(/[·,/|]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    for (const g of parts) {
      if (!genreStats.has(g)) {
        genreStats.set(g, { genre: g, plays_today: 0, plays_7d: 0, plays_month: 0, plays_all_time: 0, completions: 0 });
      }
      const stat = genreStats.get(g);
      if (row.event_type === "play") {
        stat.plays_all_time += 1;
        totalGenrePlays += 1;
        if (row.event_date === todayStr) stat.plays_today += 1;
        if (row.event_date >= d7Str) stat.plays_7d += 1;
        if (String(row.event_date || "").slice(0, 7) === selectedMonth) stat.plays_month += 1;
      } else if (row.event_type === "complete") {
        stat.completions += 1;
      }
    }
  }

  const genres = Array.from(genreStats.values())
    .map((g) => ({
      ...g,
      share_pct: totalGenrePlays > 0 ? Math.round((g.plays_all_time / totalGenrePlays) * 1000) / 10 : 0
    }))
    .sort((a, b) => b.plays_all_time - a.plays_all_time);

  const shows = (showsRes.results || []).map((s) => ({
    ...s,
    completion_rate_pct: s.plays_all_time > 0 ? Math.round((s.completions / s.plays_all_time) * 1000) / 10 : 0
  }));

  const formats = (formatRes.results || []).map((f) => ({
    ...f,
    completion_rate_pct: f.plays_all_time > 0 ? Math.round((f.completions / f.plays_all_time) * 1000) / 10 : 0
  }));

  const monthlyMap = new Map();
  for (const r of monthlyRes.results || []) {
    monthlyMap.set(r.ym, r);
  }
  const monthlyBreakdown = MONTH_NAMES.map((name, idx) => {
    const mm = String(idx + 1).padStart(2, "0");
    const ym = `${selectedYearStr}-${mm}`;
    const r = monthlyMap.get(ym) || {};
    const plays = Number(r.plays) || 0;
    const completions = Number(r.completions) || 0;
    return {
      month: ym,
      monthIndex: idx + 1,
      label: name,
      shortLabel: MONTH_SHORT[idx],
      plays,
      completions,
      completion_rate_pct: plays > 0 ? Math.round((completions / plays) * 1000) / 10 : 0,
      tracks: Number(r.tracks) || 0,
      searches: Number(r.searches) || 0,
      watch_hours: Number(r.watch_hours) || 0,
      bongo_plays: Number(r.bongo_plays) || 0,
      simulizi_plays: Number(r.simulizi_plays) || 0
    };
  });

  const yearSet = new Set([currentYear, selectedYear]);
  for (const r of yearsRes.results || []) {
    const y = Number(r.yr);
    if (y >= 2020 && y <= 2100) yearSet.add(y);
  }
  const availableYears = Array.from(yearSet).sort((a, b) => b - a);

  return json(
    {
      ok: true,
      generatedAt: now.toISOString(),
      selectedYear,
      selectedMonth,
      selectedMonthLabel,
      selectedMonthShort,
      availableYears,
      kpis: kpiRow || {},
      monthlyBreakdown,
      shows,
      genres,
      formats,
      topSearches: searchRes.results || []
    },
    200,
    request,
    env
  );
}

async function handleAdminListUsers(request, env) {
  if (!requireAdmin(request, env)) return json({ ok: false, error: "Forbidden" }, 403, request, env);

  const res = await env.DB.prepare(
    `SELECT user_id, username, email, avatar_url, language, status,
            tracked_ids_json, watched_movie_ids_json, watched_episodes_json,
            last_login_at, created_at
     FROM users
     ORDER BY last_login_at DESC, created_at DESC`
  ).all();

  const safeJson = (str, fallback) => {
    try {
      return JSON.parse(str);
    } catch {
      return fallback;
    }
  };

  const users = (res.results || []).map((row) => {
    const tracked = safeJson(row.tracked_ids_json, []);
    const watchedMovies = safeJson(row.watched_movie_ids_json, []);
    const watchedEpsObj = safeJson(row.watched_episodes_json, {});
    const watchedEpsCount =
      watchedEpsObj && typeof watchedEpsObj === "object"
        ? Object.values(watchedEpsObj).reduce(
            (sum, arr) => sum + (Array.isArray(arr) ? arr.length : 0),
            0
          )
        : 0;
    return {
      userId: row.user_id,
      username: row.username || "",
      email: row.email || "",
      avatarUrl: row.avatar_url || "",
      language: row.language || "en",
      status: row.status || "active",
      trackedCount: Array.isArray(tracked) ? tracked.length : 0,
      watchedMoviesCount: Array.isArray(watchedMovies) ? watchedMovies.length : 0,
      watchedEpisodesCount: watchedEpsCount,
      lastLoginAt: row.last_login_at || "",
      createdAt: row.created_at || ""
    };
  });

  const activeUsers = users.filter((u) => u.status === "active").length;
  const suspendedUsers = users.filter((u) => u.status === "suspended").length;

  return json(
    {
      ok: true,
      summary: {
        totalUsers: users.length,
        activeUsers,
        suspendedUsers
      },
      users
    },
    200,
    request,
    env
  );
}

async function handleAdminUpdateUser(request, env, path) {
  if (!requireAdmin(request, env)) return json({ ok: false, error: "Forbidden" }, 403, request, env);
  const userId = decodeURIComponent(path.slice("/api/admin/users/".length));
  if (!userId) return json({ ok: false, error: "Missing user_id" }, 400, request, env);

  let body;
  try {
    body = await request.json();
  } catch {
    return json({ ok: false, error: "Invalid JSON body" }, 400, request, env);
  }

  const status = body.status === "suspended" ? "suspended" : "active";
  await env.DB.prepare("UPDATE users SET status = ? WHERE user_id = ?").bind(status, userId).run();
  if (status === "suspended") {
    await env.DB.prepare("DELETE FROM sessions WHERE user_id = ?").bind(userId).run();
  }
  return json({ ok: true, userId, status }, 200, request, env);
}

async function handleAdminListTitles(request, env) {
  if (!requireAdmin(request, env)) return json({ ok: false, error: "Forbidden" }, 403, request, env);
  const res = await env.DB.prepare(
    `SELECT t.*,
            (SELECT COUNT(*) FROM episodes e WHERE e.title_id = t.id) AS episode_count
     FROM titles t
     ORDER BY t.updated_at DESC`
  ).all();
  return json({ ok: true, titles: res.results || [] }, 200, request, env);
}

async function handleAdminUpsertTitle(request, env) {
  if (!requireAdmin(request, env)) return json({ ok: false, error: "Forbidden" }, 403, request, env);
  let b;
  try {
    b = await request.json();
  } catch {
    return json({ ok: false, error: "Invalid JSON" }, 400, request, env);
  }
  const id = String(b.id || "").trim();
  const title = String(b.title || "").trim();
  const type = b.type === "simulizi" ? "simulizi" : "bongo";
  if (!id || !title) return json({ ok: false, error: "id and title are required" }, 400, request, env);

  const audio = VALID_AUDIO.has(b.audio) ? b.audio : "Swahili";
  const status = ["published", "draft", "archived"].includes(b.status) ? b.status : "published";

  const existing = await env.DB.prepare(
    "SELECT source_url, source_playlist_id, source_kind, auto_sync, sync_season, sync_keyword FROM titles WHERE id = ?"
  ).bind(id).first();

  const sourceUrl = b.source_url !== undefined ? String(b.source_url || "").trim() : (existing?.source_url || "");
  let sourcePlaylistId = existing?.source_playlist_id || "";
  let sourceKind = existing?.source_kind || "";
  const autoSync = type === "simulizi" && status === "published"
    ? (b.auto_sync !== undefined ? (b.auto_sync ? 1 : 0) : (existing?.auto_sync || 0))
    : 0;
  const syncSeason = Math.max(1, Number(b.sync_season ?? existing?.sync_season) || 1);
  const syncKeyword = b.sync_keyword !== undefined ? String(b.sync_keyword || "").trim() : (existing?.sync_keyword || "");

  if (type === "simulizi") {
    if (!sourceUrl) {
      sourcePlaylistId = "";
      sourceKind = "";
    } else if (sourceUrl !== (existing?.source_url || "") || !sourcePlaylistId) {
      const apiKey = (env.YOUTUBE_API_KEY || "").trim();
      if (apiKey) {
        const resolved = await resolveSyncSourceFromUrl(sourceUrl, apiKey);
        if (resolved) {
          sourcePlaylistId = resolved.playlistId;
          sourceKind = resolved.kind;
        }
      }
    }
  } else {
    sourcePlaylistId = "";
    sourceKind = "";
  }

  await env.DB.prepare(
    `INSERT INTO titles (
       id, title, type, genre, year, rating, trending, creator, audio, runtime,
       play_url, poster_url, synopsis, source_url, source_playlist_id, source_kind,
       auto_sync, sync_season, sync_keyword, status, updated_at
     )
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
     ON CONFLICT(id) DO UPDATE SET
       title = excluded.title,
       type = excluded.type,
       genre = excluded.genre,
       year = excluded.year,
       rating = excluded.rating,
       trending = excluded.trending,
       creator = excluded.creator,
       audio = excluded.audio,
       runtime = excluded.runtime,
       play_url = excluded.play_url,
       poster_url = excluded.poster_url,
       synopsis = excluded.synopsis,
       source_url = excluded.source_url,
       source_playlist_id = excluded.source_playlist_id,
       source_kind = excluded.source_kind,
       auto_sync = excluded.auto_sync,
       sync_season = excluded.sync_season,
       sync_keyword = excluded.sync_keyword,
       status = excluded.status,
       updated_at = datetime('now')`
  )
    .bind(
      id,
      title,
      type,
      String(b.genre || "").trim(),
      Number(b.year) || new Date().getFullYear(),
      b.rating !== undefined && b.rating !== null ? String(b.rating).trim() : "",
      b.trending ? 1 : 0,
      String(b.creator || "").trim(),
      audio,
      String(b.runtime || "").trim(),
      String(b.play_url || "").trim(),
      String(b.poster_url || "").trim(),
      String(b.synopsis || "").trim(),
      sourceUrl,
      sourcePlaylistId,
      sourceKind,
      autoSync,
      syncSeason,
      syncKeyword,
      status
    )
    .run();

  return json({ ok: true, id, source_playlist_id: sourcePlaylistId, source_kind: sourceKind }, 200, request, env);
}

async function handleAdminListCreators(request, env) {
  if (!requireAdmin(request, env)) return json({ ok: false, error: "Forbidden" }, 403, request, env);
  const res = await env.DB.prepare(
    `SELECT c.id, c.name, c.channel_url, c.uploads_playlist_id, c.auto_discover,
            c.discover_format, c.min_movie_views, c.last_discovered_at, c.notes,
            c.created_at, c.updated_at,
            (SELECT COUNT(*) FROM titles t WHERE LOWER(TRIM(t.creator)) = LOWER(TRIM(c.name))) AS titles_count
     FROM creators c
     ORDER BY LOWER(c.name) ASC`
  ).all();
  return json({ ok: true, creators: res.results || [] }, 200, request, env);
}

async function handleAdminUpsertCreator(request, env) {
  if (!requireAdmin(request, env)) return json({ ok: false, error: "Forbidden" }, 403, request, env);
  let b;
  try {
    b = await request.json();
  } catch {
    return json({ ok: false, error: "Invalid JSON" }, 400, request, env);
  }

  const id = b.id ? Number(b.id) : null;
  const name = String(b.name || "").trim();
  const channelUrl = String(b.channel_url || "").trim();
  const notes = String(b.notes || "").trim();
  const autoDiscover = b.auto_discover === undefined ? 1 : (b.auto_discover ? 1 : 0);
  const discoverFormat = ["both", "simulizi", "bongo"].includes(b.discover_format) ? b.discover_format : "both";
  const minMovieViews = Math.max(0, Number(b.min_movie_views ?? 100000) || 0);

  if (!name || !channelUrl) {
    return json({ ok: false, error: "name and channel_url are required" }, 400, request, env);
  }

  let uploadsPlaylistId = "";
  const existing = id
    ? await env.DB.prepare("SELECT channel_url, uploads_playlist_id FROM creators WHERE id = ?").bind(id).first()
    : await env.DB.prepare("SELECT channel_url, uploads_playlist_id FROM creators WHERE name = ?").bind(name).first();

  if (existing && existing.channel_url === channelUrl && existing.uploads_playlist_id) {
    uploadsPlaylistId = existing.uploads_playlist_id;
  } else {
    const apiKey = (env.YOUTUBE_API_KEY || "").trim();
    if (apiKey) {
      try {
        const resolved = await resolveSyncSourceFromUrl(channelUrl, apiKey);
        if (resolved && resolved.playlistId) uploadsPlaylistId = resolved.playlistId;
      } catch (err) {
        console.warn("Could not pre-resolve creator uploads playlist:", err.message);
      }
    }
  }

  if (id) {
    await env.DB.prepare(
      `UPDATE creators
       SET name = ?, channel_url = ?, uploads_playlist_id = ?, auto_discover = ?,
           discover_format = ?, min_movie_views = ?, notes = ?, updated_at = datetime('now')
       WHERE id = ?`
    ).bind(name, channelUrl, uploadsPlaylistId, autoDiscover, discoverFormat, minMovieViews, notes, id).run();
    return json({ ok: true, id, uploads_playlist_id: uploadsPlaylistId }, 200, request, env);
  }

  const res = await env.DB.prepare(
    `INSERT INTO creators (
       name, channel_url, uploads_playlist_id, auto_discover, discover_format, min_movie_views, notes, updated_at
     )
     VALUES (?, ?, ?, ?, ?, ?, ?, datetime('now'))
     ON CONFLICT(name) DO UPDATE SET
       channel_url = excluded.channel_url,
       uploads_playlist_id = CASE WHEN excluded.uploads_playlist_id != '' THEN excluded.uploads_playlist_id ELSE creators.uploads_playlist_id END,
       auto_discover = excluded.auto_discover,
       discover_format = excluded.discover_format,
       min_movie_views = excluded.min_movie_views,
       notes = CASE WHEN excluded.notes != '' THEN excluded.notes ELSE creators.notes END,
       updated_at = datetime('now')`
  ).bind(name, channelUrl, uploadsPlaylistId, autoDiscover, discoverFormat, minMovieViews, notes).run();

  return json({ ok: true, id: res.meta?.last_row_id || null, uploads_playlist_id: uploadsPlaylistId }, 200, request, env);
}

async function handleAdminListEpisodes(request, env, url) {
  if (!requireAdmin(request, env)) return json({ ok: false, error: "Forbidden" }, 403, request, env);
  const titleId = (url.searchParams.get("title_id") || "").trim();
  const res = titleId
    ? await env.DB.prepare(
        "SELECT * FROM episodes WHERE title_id = ? ORDER BY season ASC, episode_number ASC"
      ).bind(titleId).all()
    : await env.DB.prepare(
        "SELECT * FROM episodes ORDER BY title_id ASC, season ASC, episode_number ASC"
      ).all();
  return json({ ok: true, episodes: res.results || [] }, 200, request, env);
}

async function handleAdminUpsertEpisode(request, env) {
  if (!requireAdmin(request, env)) return json({ ok: false, error: "Forbidden" }, 403, request, env);
  let b;
  try {
    b = await request.json();
  } catch {
    return json({ ok: false, error: "Invalid JSON" }, 400, request, env);
  }
  const titleId = String(b.title_id || "").trim();
  const season = Number(b.season) || 1;
  const epNum = Number(b.episode_number) || 1;
  const epTitle = String(b.episode_title || `Episode ${epNum}`).trim();
  const status = b.status === "draft" ? "draft" : "published";
  if (!titleId) return json({ ok: false, error: "title_id is required" }, 400, request, env);

  await env.DB.prepare(
    `INSERT INTO episodes (title_id, season, episode_number, episode_title, duration, play_url, status)
     VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(title_id, season, episode_number) DO UPDATE SET
       episode_title = excluded.episode_title,
       duration = excluded.duration,
       play_url = excluded.play_url,
       status = excluded.status`
  )
    .bind(titleId, season, epNum, epTitle, String(b.duration || "").trim(), String(b.play_url || "").trim(), status)
    .run();

  return json({ ok: true }, 200, request, env);
}

/* ==========================================================================
   YouTube Data API v3 Importer (Admin)
   ========================================================================== */

function slugifyTitle(str) {
  return String(str || "")
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 96);
}

function normalizeMatchText(str) {
  return String(str || "")
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9\s]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function parseIsoDuration(iso) {
  const m = String(iso || "").match(/^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/);
  if (!m) return { seconds: 0, label: "" };
  const h = Number(m[1] || 0);
  const min = Number(m[2] || 0);
  const s = Number(m[3] || 0);
  const totalSec = h * 3600 + min * 60 + s;
  const roundedMin = Math.max(1, Math.round(totalSec / 60));
  if (h > 0) {
    const remMin = Math.round((totalSec - h * 3600) / 60);
    return { seconds: totalSec, label: remMin > 0 ? `${h}h ${remMin}m` : `${h}h` };
  }
  return { seconds: totalSec, label: `${roundedMin}m` };
}

function pickBestThumbnail(thumbs) {
  if (!thumbs || typeof thumbs !== "object") return "";
  for (const key of ["maxres", "standard", "high", "medium", "default"]) {
    if (thumbs[key] && thumbs[key].url) return thumbs[key].url;
  }
  return "";
}

function cleanSynopsis(desc) {
  const raw = String(desc || "").trim();
  if (!raw) return "";
  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !/^https?:\/\//i.test(l) && !/^#/.test(l) && !/^(subscribe|follow|like|share)\b/i.test(l));
  const joined = lines.slice(0, 3).join(" ").replace(/https?:\/\/\S+/g, "").replace(/\s+/g, " ").trim();
  return joined.length > 320 ? joined.slice(0, 317).trimEnd() + "..." : joined;
}

async function generateSwahiliSynopsis(env, ctx) {
  if (!env.AI || typeof env.AI.run !== "function") {
    return null;
  }

  const formatLabel = ctx.type === "simulizi" ? "Simulizi ya vipindi (Series)" : "Filamu ya Bongo Movie";
  const cleanedDesc = cleanSynopsis(ctx.primaryDescription);
  const tagsText = Array.isArray(ctx.tags) && ctx.tags.length > 0 ? ctx.tags.slice(0, 12).join(", ") : "";
  const epLines = Array.isArray(ctx.sampleEpisodes) && ctx.sampleEpisodes.length > 0
    ? ctx.sampleEpisodes
        .slice(0, 5)
        .map((ep, i) => {
          const epDesc = cleanSynopsis(ep.description || "");
          return `${i + 1}. ${ep.title}${epDesc ? ` — ${epDesc.slice(0, 140)}` : ""}`;
        })
        .join("\n")
    : "";

  const metadataLines = [
    `Kichwa: ${ctx.title}`,
    `Aina: ${formatLabel}`,
    ctx.creator ? `Mwandaaji / Mtayarishaji: ${ctx.creator}` : "",
    ctx.genre ? `Mtindo (Genre): ${ctx.genre}` : "",
    tagsText ? `Lebo (Tags): ${tagsText}` : "",
    cleanedDesc ? `Maelezo ya YouTube: ${cleanedDesc}` : "",
    epLines ? `Sampuli ya Vipindi:\n${epLines}` : ""
  ].filter(Boolean);

  const systemPrompt =
    "Wewe ni mhariri wa maudhui wa jukwaa la kutazama filamu na simulizi la Onashoo. " +
    "Andika muhtasari mfupi na wa kuvutia (synopsis) kwa KISWAHILI fasaha na cha asili, kama maelezo ya Netflix au Showmax. " +
    "Kanuni:\n" +
    "- Andika sentensi 2 hadi 3 fupi (chini ya herufi 320), bila kutoa siri za mwisho (spoiler-free).\n" +
    "- Tumia taarifa ulizopewa pekee; usibuni majina ya waigizaji au matukio yasiyopo kwenye taarifa.\n" +
    "- Puuza matangazo ya YouTube kama subscribe, namba za simu, viungo (links), au salamu.\n" +
    "- Ikiwa maelezo ya YouTube ni machache au hayapo, andika muhtasari wa kuvutia unaoendana na kichwa, aina, na mtindo wa kazi hiyo.\n" +
    "- Rudisha maandishi ya muhtasari pekee bila kichwa, alama za nukuu, au neno 'Muhtasari:'.";

  const userPrompt = `Tafadhali andika muhtasari wa Kiswahili kwa kazi hii:\n\n${metadataLines.join("\n")}`;

  try {
    const aiRes = await env.AI.run("@cf/meta/llama-3.1-8b-instruct", {
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: userPrompt }
      ],
      max_tokens: 180,
      temperature: 0.4
    });

    const rawText =
      typeof aiRes === "string"
        ? aiRes
        : aiRes?.response || aiRes?.choices?.[0]?.message?.content || "";

    const cleaned = String(rawText)
      .replace(/^\s*(?:muhtasari|synopsis)\s*:\s*/i, "")
      .replace(/^["'“”]+|["'“”]+$/g, "")
      .replace(/\s+/g, " ")
      .trim();

    if (!cleaned || cleaned.length < 20) return null;
    return cleaned.length > 360 ? cleaned.slice(0, 357).trimEnd() + "..." : cleaned;
  } catch (err) {
    console.error("Workers AI synopsis generation failed:", err);
    return null;
  }
}

function parseEpisodeNumbers(videoTitle, defaultSeason = 1) {
  const t = String(videoTitle || "");
  const seasonMatch = t.match(/\b(?:season|msimu|s)\s*0*(\d{1,2})\b/i);
  const season = seasonMatch ? Number(seasonMatch[1]) : defaultSeason;

  const isFinal =
    /\b(?:sehemu\s+ya\s+mwisho|kipindi\s+cha\s+mwisho|episode\s+ya\s+mwisho|ep\.?\s+ya\s+mwisho|final\s+episode|season\s+finale|last\s+episode|finale)\b/i.test(t) ||
    /[\(\[\|\-\–\—]\s*mwisho\s*[\)\]]?\s*$/i.test(t);

  const patterns = [
    /\b(?:sehemu\s*(?:ya)?|episode|ep\.?|kipindi\s*(?:cha)?|part|pt\.?)\s*0*(\d{1,4})\b/i,
    /\bs\d{1,2}\s*e0*(\d{1,4})\b/i,
    /#0*(\d{1,4})\b/,
    /[\|\-\–\—]\s*0*(\d{1,4})\s*$/
  ];
  for (const re of patterns) {
    const m = t.match(re);
    if (m) return { season, epNum: Number(m[1]), isFinal };
  }
  return { season, epNum: null, isFinal };
}

function videoMatchesTitle(videoTitle, targetTitle) {
  const normVideo = normalizeMatchText(videoTitle);
  const normTarget = normalizeMatchText(targetTitle);
  if (!normTarget) return false;
  if (normVideo.includes(normTarget)) return true;

  const stop = new Set(["the", "and", "ya", "wa", "za", "la", "na", "kwa", "of", "in", "a", "an"]);
  const words = normTarget.split(" ").filter((w) => w.length >= 2 && !stop.has(w));
  if (words.length === 0) return false;
  return words.every((w) => normVideo.includes(w));
}

async function ytApiFetch(endpoint, params, apiKey) {
  const u = new URL(`https://www.googleapis.com/youtube/v3/${endpoint}`);
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== "") u.searchParams.set(k, String(v));
  }
  u.searchParams.set("key", apiKey);
  const res = await fetch(u.toString());
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = (data && data.error && data.error.message) || `YouTube API error (${res.status})`;
    throw new Error(msg);
  }
  return data;
}

async function resolveYoutubeSource(rawUrl, apiKey) {
  const trimmed = String(rawUrl || "").trim();
  let parsed;
  try {
    parsed = new URL(trimmed.startsWith("http") ? trimmed : "https://" + trimmed);
  } catch {
    throw new Error("Invalid YouTube URL");
  }

  const host = parsed.hostname.replace(/^www\./, "").toLowerCase();
  const path = parsed.pathname.replace(/\/+$/, "");

  // Direct video URL
  if (host === "youtu.be" && path.length > 1) {
    return { kind: "video", videoId: path.slice(1).split("/")[0] };
  }
  if (parsed.searchParams.get("v")) {
    return { kind: "video", videoId: parsed.searchParams.get("v") };
  }
  // Playlist URL
  if (parsed.searchParams.get("list")) {
    return { kind: "playlist", playlistId: parsed.searchParams.get("list") };
  }

  // Channel ID: /channel/UC...
  const chMatch = path.match(/^\/channel\/(UC[\w-]+)/i);
  if (chMatch) {
    const data = await ytApiFetch("channels", { part: "id,snippet,contentDetails", id: chMatch[1] }, apiKey);
    const ch = (data.items || [])[0];
    if (!ch) throw new Error("YouTube channel not found");
    return {
      kind: "channel",
      channelId: ch.id,
      channelTitle: ch.snippet?.title || "",
      uploadsPlaylistId: ch.contentDetails?.relatedPlaylists?.uploads || ""
    };
  }

  // Handle: /@handle
  const handleMatch = path.match(/^\/(@[^/]+)/);
  if (handleMatch) {
    const handle = decodeURIComponent(handleMatch[1]);
    const data = await ytApiFetch("channels", { part: "id,snippet,contentDetails", forHandle: handle }, apiKey);
    const ch = (data.items || [])[0];
    if (!ch) throw new Error(`YouTube channel handle ${handle} not found`);
    return {
      kind: "channel",
      channelId: ch.id,
      channelTitle: ch.snippet?.title || "",
      uploadsPlaylistId: ch.contentDetails?.relatedPlaylists?.uploads || ""
    };
  }

  // Legacy /user/NAME or /c/NAME or /NAME
  const seg = path.replace(/^\/(user|c)\//i, "").replace(/^\//, "").split("/")[0];
  if (seg) {
    const byUser = await ytApiFetch("channels", { part: "id,snippet,contentDetails", forUsername: seg }, apiKey);
    if (byUser.items && byUser.items[0]) {
      const ch = byUser.items[0];
      return {
        kind: "channel",
        channelId: ch.id,
        channelTitle: ch.snippet?.title || "",
        uploadsPlaylistId: ch.contentDetails?.relatedPlaylists?.uploads || ""
      };
    }
    const search = await ytApiFetch("search", { part: "snippet", type: "channel", q: seg, maxResults: 1 }, apiKey);
    const foundId = search.items?.[0]?.id?.channelId;
    if (foundId) {
      const data = await ytApiFetch("channels", { part: "id,snippet,contentDetails", id: foundId }, apiKey);
      const ch = (data.items || [])[0];
      if (ch) {
        return {
          kind: "channel",
          channelId: ch.id,
          channelTitle: ch.snippet?.title || "",
          uploadsPlaylistId: ch.contentDetails?.relatedPlaylists?.uploads || ""
        };
      }
    }
  }

  throw new Error("Could not recognize YouTube channel, playlist, or video URL");
}

async function fetchPlaylistVideoIds(playlistId, apiKey, maxPages = 4) {
  const items = [];
  let pageToken = "";
  for (let p = 0; p < maxPages; p++) {
    const data = await ytApiFetch(
      "playlistItems",
      { part: "snippet,contentDetails", playlistId, maxResults: 50, pageToken },
      apiKey
    );
    for (const it of data.items || []) {
      const videoId = it.contentDetails?.videoId || it.snippet?.resourceId?.videoId;
      if (videoId) {
        items.push({
          videoId,
          title: it.snippet?.title || "",
          publishedAt: it.contentDetails?.videoPublishedAt || it.snippet?.publishedAt || ""
        });
      }
    }
    pageToken = data.nextPageToken || "";
    if (!pageToken) break;
  }
  return items;
}

async function fetchVideoDetailsBatch(videoIds, apiKey) {
  const details = [];
  for (let i = 0; i < videoIds.length; i += 50) {
    const chunk = videoIds.slice(i, i + 50);
    const data = await ytApiFetch("videos", { part: "snippet,contentDetails,statistics", id: chunk.join(",") }, apiKey);
    for (const v of data.items || []) {
      const dur = parseIsoDuration(v.contentDetails?.duration);
      details.push({
        videoId: v.id,
        title: v.snippet?.title || "",
        description: v.snippet?.description || "",
        tags: Array.isArray(v.snippet?.tags) ? v.snippet.tags.slice(0, 15) : [],
        channelId: v.snippet?.channelId || "",
        channelTitle: v.snippet?.channelTitle || "",
        publishedAt: v.snippet?.publishedAt || "",
        year: Number(String(v.snippet?.publishedAt || "").slice(0, 4)) || new Date().getFullYear(),
        durationSeconds: dur.seconds,
        duration: dur.label,
        viewCount: Number(v.statistics?.viewCount) || 0,
        thumbnail: pickBestThumbnail(v.snippet?.thumbnails),
        playUrl: `https://www.youtube.com/watch?v=${v.id}`
      });
    }
  }
  return details;
}

/* ==========================================================================
   2:3 Poster Regeneration (Gemini Image API) + GitHub / jsDelivr Upload
   ========================================================================== */

async function uploadPosterToGithub(slugId, base64Data, mimeType, env) {
  const token = (env.GITHUB_TOKEN || "").trim();
  if (!token) {
    throw new Error("GITHUB_TOKEN secret is not configured on the Worker");
  }
  const repo = (env.GITHUB_REPO || "1karzma/onashoo").trim();
  const branch = (env.GITHUB_BRANCH || "main").trim();
  const ext = mimeType.includes("png") ? "png" : mimeType.includes("webp") ? "webp" : "jpg";
  const filePath = `posters/${slugId}.${ext}`;
  const apiUrl = `https://api.github.com/repos/${repo}/contents/${filePath}`;

  const ghHeaders = {
    Authorization: `Bearer ${token}`,
    Accept: "application/vnd.github+json",
    "User-Agent": "onashoo-api-worker",
    "Content-Type": "application/json"
  };

  // Check if poster already exists to fetch its SHA for overwrite
  let existingSha = "";
  const checkRes = await fetch(`${apiUrl}?ref=${encodeURIComponent(branch)}`, { headers: ghHeaders });
  if (checkRes.ok) {
    const existing = await checkRes.json().catch(() => ({}));
    if (existing && existing.sha) existingSha = existing.sha;
  }

  const putBody = {
    message: `Add 2:3 poster for ${slugId}`,
    content: base64Data,
    branch
  };
  if (existingSha) putBody.sha = existingSha;

  const putRes = await fetch(apiUrl, {
    method: "PUT",
    headers: ghHeaders,
    body: JSON.stringify(putBody)
  });
  const putData = await putRes.json().catch(() => ({}));
  if (!putRes.ok) {
    throw new Error(putData?.message || `GitHub upload failed (${putRes.status})`);
  }

  const ref = putData?.commit?.sha || branch;
  return `https://cdn.jsdelivr.net/gh/${repo}@${ref}/${filePath}`;
}

async function handleAdminUploadPoster(request, env) {
  if (!requireAdmin(request, env)) return json({ ok: false, error: "Forbidden" }, 403, request, env);

  let b;
  try {
    b = await request.json();
  } catch {
    return json({ ok: false, error: "Invalid JSON" }, 400, request, env);
  }

  const rawId = String(b.title_id || "").trim();
  const slugId = slugifyTitle(rawId);
  if (!slugId) {
    return json({ ok: false, error: "title_id is required" }, 400, request, env);
  }

  let mimeType = String(b.mime_type || "image/jpeg").trim().toLowerCase();
  let base64 = String(b.base64 || "").trim();

  if (!base64 && typeof b.data_url === "string") {
    const m = b.data_url.match(/^data:(image\/[a-z0-9.+-]+);base64,(.+)$/i);
    if (m) {
      mimeType = m[1].toLowerCase();
      base64 = m[2].trim();
    }
  }

  if (!base64) {
    return json({ ok: false, error: "Image data is required" }, 400, request, env);
  }
  if (!/^image\/(jpeg|jpg|png|webp)$/i.test(mimeType)) {
    return json({ ok: false, error: "Unsupported image format (use JPG, PNG, or WebP)" }, 400, request, env);
  }
  if (base64.length > 10 * 1024 * 1024) {
    return json({ ok: false, error: "Image is too large (max ~7 MB)" }, 413, request, env);
  }

  const cdnUrl = await uploadPosterToGithub(slugId, base64, mimeType, env);

  if (b.update_db !== false) {
    await env.DB.prepare(
      `UPDATE titles SET poster_url = ?, updated_at = datetime('now') WHERE id = ?`
    )
      .bind(cdnUrl, rawId)
      .run();
  }

  return json({ ok: true, title_id: rawId, poster_url: cdnUrl }, 200, request, env);
}

async function handleAdminImportYoutube(request, env) {
  if (!requireAdmin(request, env)) return json({ ok: false, error: "Forbidden" }, 403, request, env);
  const apiKey = (env.YOUTUBE_API_KEY || "").trim();
  if (!apiKey) {
    return json(
      { ok: false, error: "YOUTUBE_API_KEY secret is not configured on the Worker." },
      500,
      request,
      env
    );
  }

  let b;
  try {
    b = await request.json();
  } catch {
    return json({ ok: false, error: "Invalid JSON" }, 400, request, env);
  }

  const mode = b.mode === "preview" ? "preview" : "publish";
  const targetStatus = b.status === "draft" ? "draft" : "published";
  const channelUrl = String(b.channel_url || "").trim();
  const creatorInput = String(b.creator || "").trim();
  const titleInput = String(b.title || "").trim();
  const type = b.format === "simulizi" ? "simulizi" : "bongo";
  const genre = String(b.genre || "").trim();
  const audio = VALID_AUDIO.has(b.audio) ? b.audio : "Swahili";
  const defaultSeason = Math.max(1, Number(b.season) || 1);
  const manualSynopsis = String(b.synopsis || "").trim();
  const selectedIds = Array.isArray(b.selected_video_ids) && b.selected_video_ids.length > 0
    ? new Set(b.selected_video_ids.map((x) => String(x)))
    : null;

  if (!channelUrl || !titleInput) {
    return json({ ok: false, error: "channel_url and title are required" }, 400, request, env);
  }

  let source = await resolveYoutubeSource(channelUrl, apiKey);
  let matchedIds = [];
  let channelTitle = source.channelTitle || "";

  // If importing a Simulizi from a single video link, resolve its channel so we can fetch from Episode 1
  if (source.kind === "video" && type === "simulizi" && !selectedIds) {
    try {
      const seedVids = await fetchVideoDetailsBatch([source.videoId], apiKey);
      const seedChId = seedVids[0]?.channelId;
      if (seedChId) {
        const chRes = await ytApiFetch("channels", { part: "id,snippet,contentDetails", id: seedChId }, apiKey);
        const ch = chRes.items?.[0];
        if (ch?.contentDetails?.relatedPlaylists?.uploads) {
          source = {
            kind: "channel",
            channelId: ch.id,
            channelTitle: ch.snippet?.title || seedVids[0]?.channelTitle || "",
            uploadsPlaylistId: ch.contentDetails.relatedPlaylists.uploads
          };
          channelTitle = source.channelTitle;
        }
      }
    } catch (err) {
      console.warn("Could not expand single video to channel for Simulizi import:", err.message);
    }
  }

  if (source.kind === "video") {
    matchedIds = [source.videoId];
  } else if (source.kind === "playlist") {
    const plItems = await fetchPlaylistVideoIds(source.playlistId, apiKey, 6);
    const filtered = plItems.filter((it) => videoMatchesTitle(it.title, titleInput));
    matchedIds = (filtered.length > 0 ? filtered : plItems).map((it) => it.videoId);
  } else {
    const uploads = source.uploadsPlaylistId
      ? await fetchPlaylistVideoIds(source.uploadsPlaylistId, apiKey, 6)
      : [];
    const matchedMap = new Map();
    for (const it of uploads) {
      if (it.videoId && videoMatchesTitle(it.title, titleInput)) {
        matchedMap.set(it.videoId, it);
      }
    }

    const hasEpisodeOne = () =>
      Array.from(matchedMap.values()).some(
        (it) => parseEpisodeNumbers(it.title, defaultSeason).epNum === 1
      );

    // Search the channel if no matches were found OR if a Simulizi is missing Episode 1 (mid-season)
    if (source.channelId && (matchedMap.size === 0 || (type === "simulizi" && !hasEpisodeOne()))) {
      try {
        const searchRes = await ytApiFetch(
          "search",
          {
            part: "snippet",
            channelId: source.channelId,
            type: "video",
            q: titleInput,
            maxResults: 50
          },
          apiKey
        );
        for (const it of searchRes.items || []) {
          const vid = it.id?.videoId;
          const vTitle = it.snippet?.title || "";
          if (vid && !matchedMap.has(vid) && videoMatchesTitle(vTitle, titleInput)) {
            matchedMap.set(vid, {
              videoId: vid,
              title: vTitle,
              publishedAt: it.snippet?.publishedAt || ""
            });
          }
        }
      } catch (err) {
        console.warn("Channel search fallback failed:", err.message);
      }

      // Second targeted search specifically for Episode 1 if still missing on large channels
      if (type === "simulizi" && !hasEpisodeOne()) {
        try {
          const ep1Res = await ytApiFetch(
            "search",
            {
              part: "snippet",
              channelId: source.channelId,
              type: "video",
              q: `${titleInput} 1`,
              maxResults: 25
            },
            apiKey
          );
          for (const it of ep1Res.items || []) {
            const vid = it.id?.videoId;
            const vTitle = it.snippet?.title || "";
            if (vid && !matchedMap.has(vid) && videoMatchesTitle(vTitle, titleInput)) {
              matchedMap.set(vid, {
                videoId: vid,
                title: vTitle,
                publishedAt: it.snippet?.publishedAt || ""
              });
            }
          }
        } catch (err) {
          console.warn("Channel Ep 1 search fallback failed:", err.message);
        }
      }
    }

    matchedIds = Array.from(matchedMap.keys());
  }

  if (selectedIds) {
    matchedIds = matchedIds.filter((id) => selectedIds.has(id));
  }

  if (matchedIds.length === 0) {
    return json(
      { ok: false, error: `No videos matching "${titleInput}" were found on this YouTube source.` },
      404,
      request,
      env
    );
  }

  let videos = await fetchVideoDetailsBatch(matchedIds, apiKey);
  if (videos.length === 0) {
    return json({ ok: false, error: "Matched videos could not be loaded from YouTube." }, 404, request, env);
  }
  if (type === "simulizi" && !selectedIds) {
    const cleaned = videos.filter((v) => !isLikelyNonEpisode(v, source.kind !== "playlist"));
    if (cleaned.length > 0) videos = cleaned;
  }

  const slugId = slugifyTitle(titleInput) || `title-${Date.now()}`;
  const creator = creatorInput || channelTitle || videos[0].channelTitle || "";

  let titleRecord;
  let episodes = [];
  let posterSourceVideoId = "";
  let synopsisContext = null;

  if (type === "bongo") {
    // Prefer the longest matching video (avoids picking a 2-minute trailer over the full movie)
    const sorted = [...videos].sort((a, b) => b.durationSeconds - a.durationSeconds);
    const primary = sorted[0];
    posterSourceVideoId = primary.videoId || "";
    synopsisContext = {
      title: titleInput,
      type: "bongo",
      creator,
      genre,
      audio,
      primaryDescription: primary.description,
      tags: primary.tags || [],
      sampleEpisodes: []
    };
    titleRecord = {
      id: slugId,
      title: titleInput,
      type: "bongo",
      genre,
      year: primary.year,
      rating: "",
      trending: 0,
      creator,
      audio,
      runtime: primary.duration,
      play_url: primary.playUrl,
      poster_url: primary.thumbnail,
      synopsis: cleanSynopsis(primary.description),
      status: targetStatus
    };
  } else {
    // Parse season & episode numbers, sort cleanly, and fill any missing numbers sequentially
    const parsedEps = videos.map((v) => {
      const { season, epNum, isFinal } = parseEpisodeNumbers(v.title, defaultSeason);
      return { ...v, season, parsedEpNum: epNum, isFinal };
    });

    parsedEps.sort((a, b) => {
      if (a.season !== b.season) return a.season - b.season;
      const aUnnumberedFinal = a.isFinal && a.parsedEpNum === null;
      const bUnnumberedFinal = b.isFinal && b.parsedEpNum === null;
      if (aUnnumberedFinal !== bUnnumberedFinal) return aUnnumberedFinal ? 1 : -1;
      if (a.parsedEpNum !== null && b.parsedEpNum !== null && a.parsedEpNum !== b.parsedEpNum) {
        return a.parsedEpNum - b.parsedEpNum;
      }
      if (a.parsedEpNum !== null && b.parsedEpNum === null) return -1;
      if (a.parsedEpNum === null && b.parsedEpNum !== null) return 1;
      return String(a.publishedAt).localeCompare(String(b.publishedAt));
    });

    const usedPerSeason = new Map();
    const maxPerSeason = new Map();
    const nextNumForSeason = (s, afterMax = false) => {
      if (!usedPerSeason.has(s)) usedPerSeason.set(s, new Set());
      const set = usedPerSeason.get(s);
      let n = afterMax ? (maxPerSeason.get(s) || 0) + 1 : 1;
      while (set.has(n)) n++;
      set.add(n);
      maxPerSeason.set(s, Math.max(maxPerSeason.get(s) || 0, n));
      return n;
    };

    episodes = parsedEps.map((ep) => {
      const s = ep.season;
      if (!usedPerSeason.has(s)) usedPerSeason.set(s, new Set());
      const set = usedPerSeason.get(s);
      let epNum = ep.parsedEpNum;
      if (!epNum || epNum < 1 || set.has(epNum)) {
        epNum = nextNumForSeason(s, ep.isFinal);
      } else {
        set.add(epNum);
        maxPerSeason.set(s, Math.max(maxPerSeason.get(s) || 0, epNum));
      }
      return {
        videoId: ep.videoId,
        title_id: slugId,
        season: s,
        episode_number: epNum,
        episode_title: ep.title,
        duration: ep.duration,
        play_url: ep.playUrl,
        thumbnail: ep.thumbnail,
        isFinal: Boolean(ep.isFinal),
        status: "published"
      };
    });

    const first = parsedEps[0];
    posterSourceVideoId = first.videoId || "";
    synopsisContext = {
      title: titleInput,
      type: "simulizi",
      creator,
      genre,
      audio,
      primaryDescription: first.description,
      tags: first.tags || [],
      sampleEpisodes: parsedEps.slice(0, 5).map((ep) => ({
        title: ep.title,
        description: ep.description
      }))
    };
    titleRecord = {
      id: slugId,
      title: titleInput,
      type: "simulizi",
      genre,
      year: first.year,
      rating: "",
      trending: 0,
      creator,
      audio,
      runtime: "",
      play_url: "",
      poster_url: first.thumbnail,
      synopsis: cleanSynopsis(first.description),
      status: targetStatus
    };
  }

  let synopsisSource = "youtube";
  if (manualSynopsis) {
    titleRecord.synopsis = manualSynopsis;
    synopsisSource = "manual";
  } else if (synopsisContext) {
    const aiSynopsis = await generateSwahiliSynopsis(env, synopsisContext);
    if (aiSynopsis) {
      titleRecord.synopsis = aiSynopsis;
      synopsisSource = "ai";
    }
  }

  if (mode === "preview") {
    return json(
      {
        ok: true,
        mode: "preview",
        title: titleRecord,
        synopsisSource,
        episodes,
        matchedCount: videos.length,
        candidates: type === "bongo" ? videos : undefined
      },
      200,
      request,
      env
    );
  }

  // Resolve durable sync source (playlist or channel's built-in UU... uploads playlist)
  let syncPlaylistId = "";
  let syncKind = "";
  if (type === "simulizi") {
    if (source.kind === "playlist" && source.playlistId) {
      syncPlaylistId = source.playlistId;
      syncKind = "playlist";
    } else if (source.kind === "channel" && source.uploadsPlaylistId) {
      syncPlaylistId = source.uploadsPlaylistId;
      syncKind = "channel";
    } else if (videos[0]?.channelId) {
      const chRes = await ytApiFetch("channels", { part: "contentDetails", id: videos[0].channelId }, apiKey);
      const uploadsId = chRes.items?.[0]?.contentDetails?.relatedPlaylists?.uploads || "";
      if (uploadsId) {
        syncPlaylistId = uploadsId;
        syncKind = "channel";
      }
    }
  }

  const latestImportedSeason = episodes.length > 0
    ? Math.max(...episodes.map((e) => e.season || 1))
    : defaultSeason;
  const importedHasFinale = episodes.some((e) => e.isFinal && (e.season || 1) === latestImportedSeason);
  const initialAutoSync =
    targetStatus === "published" && type === "simulizi" && syncPlaylistId && !importedHasFinale ? 1 : 0;

  // Publish or save as draft to Cloudflare D1 (keep existing poster_url & synopsis if already customized)
  const statements = [
    env.DB.prepare(
      `INSERT INTO titles (
         id, title, type, genre, year, rating, trending, creator, audio, runtime,
         play_url, poster_url, synopsis, source_url, source_playlist_id, source_kind,
         auto_sync, sync_season, sync_keyword, last_synced_at, status, updated_at
       )
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'), ?, datetime('now'))
       ON CONFLICT(id) DO UPDATE SET
         title = excluded.title,
         type = excluded.type,
         genre = CASE WHEN excluded.genre != '' THEN excluded.genre ELSE titles.genre END,
         year = excluded.year,
         creator = excluded.creator,
         audio = excluded.audio,
         runtime = excluded.runtime,
         play_url = excluded.play_url,
         poster_url = CASE WHEN titles.poster_url != '' THEN titles.poster_url ELSE excluded.poster_url END,
         synopsis = CASE WHEN ? != '' THEN ? WHEN titles.synopsis != '' THEN titles.synopsis ELSE excluded.synopsis END,
         source_url = CASE WHEN excluded.source_url != '' THEN excluded.source_url ELSE titles.source_url END,
         source_playlist_id = CASE WHEN excluded.source_playlist_id != '' THEN excluded.source_playlist_id ELSE titles.source_playlist_id END,
         source_kind = CASE WHEN excluded.source_kind != '' THEN excluded.source_kind ELSE titles.source_kind END,
         auto_sync = CASE
           WHEN (CASE WHEN titles.status = 'published' AND excluded.status = 'draft' THEN 'published' ELSE excluded.status END) != 'published' THEN 0
           WHEN excluded.type = 'simulizi' AND excluded.source_playlist_id != '' THEN excluded.auto_sync
           ELSE titles.auto_sync
         END,
         sync_season = excluded.sync_season,
         last_synced_at = datetime('now'),
         status = CASE WHEN titles.status = 'published' AND excluded.status = 'draft' THEN 'published' ELSE excluded.status END,
         updated_at = datetime('now')`
    ).bind(
      titleRecord.id,
      titleRecord.title,
      titleRecord.type,
      titleRecord.genre,
      titleRecord.year,
      titleRecord.rating,
      titleRecord.trending,
      titleRecord.creator,
      titleRecord.audio,
      titleRecord.runtime,
      titleRecord.play_url,
      titleRecord.poster_url,
      titleRecord.synopsis,
      type === "simulizi" ? channelUrl : "",
      syncPlaylistId,
      syncKind,
      initialAutoSync,
      defaultSeason,
      "",
      targetStatus,
      manualSynopsis,
      manualSynopsis
    )
  ];

  for (const ep of episodes) {
    statements.push(
      env.DB.prepare(
        `INSERT INTO episodes (title_id, season, episode_number, episode_title, duration, play_url, status)
         VALUES (?, ?, ?, ?, ?, ?, 'published')
         ON CONFLICT(title_id, season, episode_number) DO UPDATE SET
           episode_title = excluded.episode_title,
           duration = excluded.duration,
           play_url = excluded.play_url,
           status = 'published'`
      ).bind(
        ep.title_id,
        ep.season,
        ep.episode_number,
        ep.episode_title,
        ep.duration,
        ep.play_url
      )
    );
  }

  if (b.save_creator && creator && channelUrl) {
    statements.push(
      env.DB.prepare(
        `INSERT INTO creators (name, channel_url, updated_at)
         VALUES (?, ?, datetime('now'))
         ON CONFLICT(name) DO UPDATE SET
           channel_url = excluded.channel_url,
           updated_at = datetime('now')`
      ).bind(creator, channelUrl)
    );
  }

  await env.DB.batch(statements);

  return json(
    {
      ok: true,
      mode: "publish",
      title: titleRecord,
      episodesImported: episodes.length
    },
    200,
    request,
    env
  );
}

/* ==========================================================================
   Automatic Simulizi Episode Sync (Cron + Admin Trigger)
   ========================================================================== */

function extractYoutubeVideoId(rawUrl) {
  const s = String(rawUrl || "").trim();
  if (!s) return "";
  try {
    const u = new URL(s.startsWith("http") ? s : "https://" + s);
    if (u.hostname.includes("youtu.be")) return u.pathname.replace(/^\/+/, "").split("/")[0] || "";
    const v = u.searchParams.get("v");
    if (v) return v;
    const m = u.pathname.match(/\/(?:embed|shorts|live)\/([^/?#]+)/i);
    if (m) return m[1];
  } catch {
    const m = s.match(/(?:v=|youtu\.be\/)([A-Za-z0-9_-]{6,})/);
    if (m) return m[1];
  }
  return "";
}

async function resolveSyncSourceFromUrl(rawUrl, apiKey) {
  if (!rawUrl || !apiKey) return null;
  const source = await resolveYoutubeSource(rawUrl, apiKey);
  if (source.kind === "playlist" && source.playlistId) {
    return { playlistId: source.playlistId, kind: "playlist" };
  }
  if (source.kind === "channel" && source.uploadsPlaylistId) {
    return { playlistId: source.uploadsPlaylistId, kind: "channel" };
  }
  if (source.kind === "video" && source.videoId) {
    const vids = await fetchVideoDetailsBatch([source.videoId], apiKey);
    const chId = vids[0]?.channelId;
    if (chId) {
      const chRes = await ytApiFetch("channels", { part: "contentDetails", id: chId }, apiKey);
      const uploadsId = chRes.items?.[0]?.contentDetails?.relatedPlaylists?.uploads || "";
      if (uploadsId) {
        return { playlistId: uploadsId, kind: "channel" };
      }
    }
  }
  return null;
}

function isLikelyNonEpisode(video, isChannelFeed) {
  const title = String(video.title || "");
  if (/\b(trailer|teaser|promo|preview|#shorts|shorts)\b/i.test(title)) return true;
  const minSec = isChannelFeed ? 180 : 120;
  if (video.durationSeconds > 0 && video.durationSeconds < minSec) return true;
  return false;
}

const AUTO_SYNC_INACTIVE_DAYS = 30;

function isInactiveOverDays(ts, days = AUTO_SYNC_INACTIVE_DAYS) {
  if (!ts) return false;
  const raw = String(ts).trim();
  const iso = raw.includes("T") ? raw : raw.replace(" ", "T") + "Z";
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return false;
  return Date.now() - ms >= days * 24 * 60 * 60 * 1000;
}

function latestSeasonHasFinale(eps) {
  if (!Array.isArray(eps) || eps.length === 0) return false;
  const maxSeason = Math.max(...eps.map((e) => Number(e.season) || 1));
  return eps.some((e) => Boolean(e.isFinal) && (Number(e.season) || 1) === maxSeason);
}

async function syncSimuliziEpisodes(env, opts = {}) {
  const apiKey = (env.YOUTUBE_API_KEY || "").trim();
  if (!apiKey) {
    return { ok: false, error: "YOUTUBE_API_KEY secret is not configured on the Worker.", checked: 0, addedTotal: 0, results: [] };
  }

  const targetTitleId = opts.titleId ? String(opts.titleId).trim() : "";
  const query = targetTitleId
    ? env.DB.prepare(
        `SELECT id, title, source_url, source_playlist_id, source_kind, auto_sync, sync_season, sync_keyword, created_at, updated_at
         FROM titles
         WHERE id = ? AND type = 'simulizi'`
      ).bind(targetTitleId)
    : env.DB.prepare(
        `SELECT id, title, source_url, source_playlist_id, source_kind, auto_sync, sync_season, sync_keyword, created_at, updated_at
         FROM titles
         WHERE type = 'simulizi' AND status = 'published' AND auto_sync = 1
           AND (source_playlist_id != '' OR source_url != '')`
      );

  const { results: shows = [] } = await query.all();
  if (shows.length === 0) {
    return { ok: true, checked: 0, addedTotal: 0, results: [] };
  }

  // Group shows by resolved playlistId so shared channels are fetched only once
  const byPlaylist = new Map();
  const perShowResults = [];

  for (const show of shows) {
    let playlistId = String(show.source_playlist_id || "").trim();
    let kind = String(show.source_kind || "").trim() || "channel";

    if (!playlistId && show.source_url) {
      try {
        const resolved = await resolveSyncSourceFromUrl(show.source_url, apiKey);
        if (resolved) {
          playlistId = resolved.playlistId;
          kind = resolved.kind;
          await env.DB.prepare(
            "UPDATE titles SET source_playlist_id = ?, source_kind = ? WHERE id = ?"
          ).bind(playlistId, kind, show.id).run();
        }
      } catch (err) {
        perShowResults.push({ id: show.id, title: show.title, added: 0, error: err.message });
        continue;
      }
    }

    if (!playlistId) {
      perShowResults.push({ id: show.id, title: show.title, added: 0, error: "No YouTube source URL configured" });
      continue;
    }

    if (!byPlaylist.has(playlistId)) byPlaylist.set(playlistId, []);
    byPlaylist.get(playlistId).push({ ...show, source_playlist_id: playlistId, source_kind: kind });
  }

  let addedTotal = 0;

  for (const [playlistId, groupShows] of byPlaylist.entries()) {
    let feedItems = [];
    try {
      // 1 page = up to 50 latest uploads/playlist items (1 YouTube API quota unit)
      feedItems = await fetchPlaylistVideoIds(playlistId, apiKey, 1);
    } catch (err) {
      for (const s of groupShows) {
        perShowResults.push({ id: s.id, title: s.title, added: 0, error: err.message });
      }
      continue;
    }

    for (const show of groupShows) {
      try {
        const epRes = await env.DB.prepare(
          "SELECT season, episode_number, play_url FROM episodes WHERE title_id = ?"
        ).bind(show.id).all();
        const existingEps = epRes.results || [];

        const existingVideoIds = new Set();
        const usedPerSeason = new Map();
        const maxPerSeason = new Map();

        for (const ep of existingEps) {
          const vid = extractYoutubeVideoId(ep.play_url);
          if (vid) existingVideoIds.add(vid);
          const s = Number(ep.season) || 1;
          const n = Number(ep.episode_number) || 0;
          if (!usedPerSeason.has(s)) usedPerSeason.set(s, new Set());
          usedPerSeason.get(s).add(n);
          maxPerSeason.set(s, Math.max(maxPerSeason.get(s) || 0, n));
        }

        const isChannelFeed = show.source_kind !== "playlist";
        const keyword = String(show.sync_keyword || "").trim() || show.title;
        const defaultSeason = Math.max(1, Number(show.sync_season) || 1);

        // If this show is missing Episode 1 of its earliest season, scan deeper uploads to backfill earlier episodes
        const earliestSeason = existingEps.length > 0
          ? Math.min(...existingEps.map((e) => Number(e.season) || 1))
          : defaultSeason;
        const hasEpisodeOne = existingEps.some(
          (e) => (Number(e.season) || 1) === earliestSeason && Number(e.episode_number) === 1
        );
        let sourceFeed = feedItems;
        if (existingEps.length > 0 && !hasEpisodeOne) {
          try {
            sourceFeed = await fetchPlaylistVideoIds(playlistId, apiKey, 6);
          } catch {
            sourceFeed = feedItems;
          }
        }

        const candidateIds = [];
        const candidateSet = new Set();
        for (const item of sourceFeed) {
          if (!item.videoId || existingVideoIds.has(item.videoId) || candidateSet.has(item.videoId)) continue;
          if (isChannelFeed || show.sync_keyword) {
            if (!videoMatchesTitle(item.title, keyword)) continue;
          }
          candidateIds.push(item.videoId);
          candidateSet.add(item.videoId);
        }

        if (candidateIds.length === 0) {
          const stopInactive = Number(show.auto_sync) === 1 && isInactiveOverDays(show.updated_at || show.created_at, AUTO_SYNC_INACTIVE_DAYS);
          await env.DB.prepare(
            stopInactive
              ? "UPDATE titles SET auto_sync = 0, last_synced_at = datetime('now') WHERE id = ?"
              : "UPDATE titles SET last_synced_at = datetime('now') WHERE id = ?"
          )
            .bind(show.id)
            .run();
          perShowResults.push({ id: show.id, title: show.title, added: 0, ...(stopInactive ? { autoSyncStopped: "inactive_30d" } : {}) });
          continue;
        }

        const details = await fetchVideoDetailsBatch(candidateIds, apiKey);
        const validNew = details.filter((v) => !isLikelyNonEpisode(v, isChannelFeed));

        if (validNew.length === 0) {
          const stopInactive = Number(show.auto_sync) === 1 && isInactiveOverDays(show.updated_at || show.created_at, AUTO_SYNC_INACTIVE_DAYS);
          await env.DB.prepare(
            stopInactive
              ? "UPDATE titles SET auto_sync = 0, last_synced_at = datetime('now') WHERE id = ?"
              : "UPDATE titles SET last_synced_at = datetime('now') WHERE id = ?"
          )
            .bind(show.id)
            .run();
          perShowResults.push({ id: show.id, title: show.title, added: 0, ...(stopInactive ? { autoSyncStopped: "inactive_30d" } : {}) });
          continue;
        }

        const parsedNew = validNew.map((v) => {
          const { season, epNum, isFinal } = parseEpisodeNumbers(v.title, defaultSeason);
          return { ...v, season, parsedEpNum: epNum, isFinal };
        });

        parsedNew.sort((a, b) => {
          if (a.season !== b.season) return a.season - b.season;
          const aUnnumberedFinal = a.isFinal && a.parsedEpNum === null;
          const bUnnumberedFinal = b.isFinal && b.parsedEpNum === null;
          if (aUnnumberedFinal !== bUnnumberedFinal) return aUnnumberedFinal ? 1 : -1;
          if (a.parsedEpNum !== null && b.parsedEpNum !== null && a.parsedEpNum !== b.parsedEpNum) {
            return a.parsedEpNum - b.parsedEpNum;
          }
          if (a.parsedEpNum !== null && b.parsedEpNum === null) return -1;
          if (a.parsedEpNum === null && b.parsedEpNum !== null) return 1;
          return String(a.publishedAt).localeCompare(String(b.publishedAt));
        });

        const statements = [];
        let addedForShow = 0;

        for (const ep of parsedNew) {
          const s = ep.season;
          if (!usedPerSeason.has(s)) usedPerSeason.set(s, new Set());
          const usedSet = usedPerSeason.get(s);
          let epNum = ep.parsedEpNum;
          if (!epNum || epNum < 1 || usedSet.has(epNum)) {
            epNum = (maxPerSeason.get(s) || 0) + 1;
            while (usedSet.has(epNum)) epNum++;
          }
          usedSet.add(epNum);
          maxPerSeason.set(s, Math.max(maxPerSeason.get(s) || 0, epNum));

          statements.push(
            env.DB.prepare(
              `INSERT OR IGNORE INTO episodes (title_id, season, episode_number, episode_title, duration, play_url, status)
               VALUES (?, ?, ?, ?, ?, ?, 'published')`
            ).bind(show.id, s, epNum, ep.title, ep.duration, ep.playUrl)
          );
          addedForShow++;
        }

        const highestSeason = Math.max(
          ...Array.from(maxPerSeason.keys()),
          ...parsedNew.map((ep) => ep.season || 1)
        );
        const endedByFinale = parsedNew.some((ep) => ep.isFinal && (ep.season || 1) === highestSeason);

        statements.push(
          env.DB.prepare(
            endedByFinale
              ? "UPDATE titles SET auto_sync = 0, last_synced_at = datetime('now'), updated_at = datetime('now') WHERE id = ?"
              : "UPDATE titles SET last_synced_at = datetime('now'), updated_at = datetime('now') WHERE id = ?"
          ).bind(show.id)
        );

        await env.DB.batch(statements);
        addedTotal += addedForShow;
        perShowResults.push({
          id: show.id,
          title: show.title,
          added: addedForShow,
          ...(endedByFinale ? { autoSyncStopped: "finale" } : {})
        });
      } catch (err) {
        perShowResults.push({ id: show.id, title: show.title, added: 0, error: err.message });
      }
    }
  }

  return {
    ok: true,
    checked: shows.length,
    addedTotal,
    results: perShowResults
  };
}

async function handleAdminSyncEpisodes(request, env) {
  if (!requireAdmin(request, env)) return json({ ok: false, error: "Forbidden" }, 403, request, env);
  let body = {};
  try {
    body = await request.json();
  } catch {
    body = {};
  }
  const summary = await syncSimuliziEpisodes(env, { titleId: body.title_id || null });
  return json(summary, summary.ok ? 200 : 500, request, env);
}

/* ==========================================================================
   Automatic New Show & 100K+ Movie Discovery from Saved Creators (Drafts)
   ========================================================================== */

const MIN_DISCOVER_MOVIE_SECONDS = 35 * 60; // 35 minutes

function extractBaseShowTitle(videoTitle) {
  let s = String(videoTitle || "").trim();
  // Remove hashtags and bracketed promos
  s = s.replace(/#\S+/g, " ");
  s = s.replace(/[\(\[]\s*(?:official|full\s*movie|bongo\s*movie|swahili\s*movie|simulizi\s*mpya|new\s*movie|mwisho|hd|4k|20\d\d)[^\)\]]*[\)\]]/gi, " ");
  // Cut at episode / season markers and take what precedes them if meaningful
  const markerRe = /\b(?:season\s*\d+|msimu\s*(?:wa\s*)?\d+|sehemu\s*(?:ya\s*)?(?:\d+|mwisho)|kipindi\s*(?:cha\s*)?(?:\d+|mwisho)|episode\s*(?:ya\s*)?(?:\d+|mwisho)|ep\.?\s*(?:ya\s*)?(?:\d+|mwisho)|part\s*\d+|pt\.?\s*\d+|s\d{1,2}\s*e\d{1,4}|final\s+episode|season\s+finale|last\s+episode)\b/i;
  const m = s.match(markerRe);
  if (m && m.index > 2) {
    s = s.slice(0, m.index);
  } else {
    s = s.replace(markerRe, " ");
  }
  // Take primary segment before pipe/separator if it looks like a show title
  const pipeParts = s.split(/\s*[\|•]\s*/).map((p) => p.trim()).filter(Boolean);
  if (pipeParts.length > 1) {
    const nonGeneric = pipeParts.find(
      (p) => p.length >= 3 && !/^(simulizi|bongo\s*movie|filamu|tamthilia|new|mpya|official|full\s*movie|swahili)/i.test(p)
    );
    if (nonGeneric) s = nonGeneric;
  }
  // Strip common prefix/suffix noise
  s = s
    .replace(/^(?:simulizi\s*(?:ya|mpya)?|bongo\s*movie|filamu\s*(?:ya|mpya)?|tamthilia\s*(?:ya)?)\s*[:\-–—]?\s*/i, "")
    .replace(/[\s:\-–—\/]+(?:full\s*movie|bongo\s*movie|swahili\s*movie|simulizi\s*mpya|official\s*movie|mwisho|20\d\d)\s*$/i, "")
    .replace(/^[\s:\-–—\|"'“”]+|[\s:\-–—\|"'“”]+$/g, "")
    .replace(/\s+/g, " ")
    .trim();

  // Convert ALL CAPS titles to clean Title Case
  if (s && s === s.toUpperCase() && /[A-Z]/.test(s)) {
    s = s
      .toLowerCase()
      .replace(/(^|\s)([a-z])/g, (_, sp, ch) => sp + ch.toUpperCase());
  }
  return s;
}

async function discoverCreatorShows(env, opts = {}) {
  const apiKey = (env.YOUTUBE_API_KEY || "").trim();
  if (!apiKey) {
    return { ok: false, error: "YOUTUBE_API_KEY secret is not configured on the Worker.", checkedCreators: 0, discoveredSimulizi: 0, discoveredMovies: 0, results: [] };
  }

  const targetCreatorId = opts.creatorId ? Number(opts.creatorId) : null;
  const creatorsQuery = targetCreatorId
    ? env.DB.prepare(
        `SELECT id, name, channel_url, uploads_playlist_id, auto_discover, discover_format, min_movie_views
         FROM creators WHERE id = ?`
      ).bind(targetCreatorId)
    : env.DB.prepare(
        `SELECT id, name, channel_url, uploads_playlist_id, auto_discover, discover_format, min_movie_views
         FROM creators WHERE auto_discover = 1`
      );

  const [creatorsRes, titlesRes, episodesRes, ignoredRes] = await Promise.all([
    creatorsQuery.all(),
    env.DB.prepare("SELECT id, title, type, play_url, creator, auto_sync, status FROM titles").all(),
    env.DB.prepare("SELECT title_id, season, episode_number, play_url FROM episodes").all(),
    env.DB.prepare("SELECT video_id FROM ignored_videos").all()
  ]);

  const creators = creatorsRes.results || [];
  if (creators.length === 0) {
    return { ok: true, checkedCreators: 0, discoveredSimulizi: 0, discoveredMovies: 0, results: [] };
  }

  const existingTitles = titlesRes.results || [];
  const existingSlugs = new Set(existingTitles.map((t) => t.id));
  const knownVideoIds = new Set();
  const maxSeasonByTitleId = new Map();

  for (const t of existingTitles) {
    const vid = extractYoutubeVideoId(t.play_url);
    if (vid) knownVideoIds.add(vid);
  }
  for (const ep of episodesRes.results || []) {
    const vid = extractYoutubeVideoId(ep.play_url);
    if (vid) knownVideoIds.add(vid);
    const s = Number(ep.season) || 1;
    maxSeasonByTitleId.set(ep.title_id, Math.max(maxSeasonByTitleId.get(ep.title_id) || 0, s));
  }
  for (const ig of ignoredRes.results || []) {
    if (ig.video_id) knownVideoIds.add(ig.video_id);
  }

  let discoveredSimulizi = 0;
  let discoveredMovies = 0;
  const results = [];

  for (const creator of creators) {
    try {
      let uploadsPlaylistId = String(creator.uploads_playlist_id || "").trim();
      if (!uploadsPlaylistId && creator.channel_url) {
        const resolved = await resolveSyncSourceFromUrl(creator.channel_url, apiKey);
        if (resolved && resolved.playlistId) {
          uploadsPlaylistId = resolved.playlistId;
          await env.DB.prepare("UPDATE creators SET uploads_playlist_id = ? WHERE id = ?")
            .bind(uploadsPlaylistId, creator.id)
            .run();
        }
      }

      if (!uploadsPlaylistId) {
        results.push({ creator: creator.name, simulizi: 0, movies: 0, error: "Could not resolve channel uploads playlist" });
        continue;
      }

      const feedItems = await fetchPlaylistVideoIds(uploadsPlaylistId, apiKey, 1);
      const unseenIds = feedItems
        .map((it) => it.videoId)
        .filter((vid) => vid && !knownVideoIds.has(vid));

      if (unseenIds.length === 0) {
        await env.DB.prepare("UPDATE creators SET last_discovered_at = datetime('now') WHERE id = ?")
          .bind(creator.id)
          .run();
        results.push({ creator: creator.name, simulizi: 0, movies: 0 });
        continue;
      }

      const details = await fetchVideoDetailsBatch(unseenIds, apiKey);
      const candidates = details.filter((v) => !isLikelyNonEpisode(v, true));

      const format = creator.discover_format || "both";
      const allowSimulizi = format === "both" || format === "simulizi";
      const allowMovies = format === "both" || format === "bongo";
      const minViews = Math.max(0, Number(creator.min_movie_views ?? 100000) || 0);

      // Parse every candidate to separate episodic Simulizi from standalone Bongo Movies
      const parsed = candidates.map((v) => {
        const { season, epNum, isFinal } = parseEpisodeNumbers(v.title, 1);
        const baseTitle = extractBaseShowTitle(v.title);
        const normBase = normalizeMatchText(baseTitle);
        return { ...v, season, parsedEpNum: epNum, isFinal, baseTitle, normBase };
      });

      const baseCounts = new Map();
      for (const p of parsed) {
        if (p.normBase && p.normBase.length >= 3) {
          baseCounts.set(p.normBase, (baseCounts.get(p.normBase) || 0) + 1);
        }
      }

      const simuliziGroups = new Map();
      const movieCandidates = [];

      for (const p of parsed) {
        const looksEpisodic = p.parsedEpNum !== null || p.isFinal || (p.normBase && (baseCounts.get(p.normBase) || 0) >= 2);
        if (looksEpisodic) {
          if (allowSimulizi && p.baseTitle && p.baseTitle.length >= 2 && p.normBase) {
            if (!simuliziGroups.has(p.normBase)) {
              simuliziGroups.set(p.normBase, { baseTitle: p.baseTitle, videos: [] });
            }
            simuliziGroups.get(p.normBase).videos.push(p);
          }
        } else if (allowMovies) {
          if (p.durationSeconds >= MIN_DISCOVER_MOVIE_SECONDS && p.viewCount >= minViews) {
            movieCandidates.push(p);
          }
        }
      }

      let creatorSimulizi = 0;
      let creatorMovies = 0;
      let deepFeedItems = null;

      // 1) Create draft Simulizi for genuinely new series (or revive auto_sync if a new season drops)
      for (const [, group] of simuliziGroups.entries()) {
        const freshVideos = group.videos.filter((v) => !knownVideoIds.has(v.videoId));
        if (freshVideos.length === 0) continue;

        const showTitle = group.baseTitle;
        const slugId = slugifyTitle(showTitle);
        if (!slugId) continue;

        const existingMatch = existingTitles.find(
          (t) =>
            t.type === "simulizi" &&
            (t.id === slugId || videoMatchesTitle(showTitle, t.title) || videoMatchesTitle(t.title, showTitle))
        );

        if (existingMatch) {
          // If auto_sync was previously stopped (e.g. after Season 1 finale) and Season 2+ appears, revive it (published titles only)
          if (existingMatch.status === "published" && Number(existingMatch.auto_sync) === 0) {
            const prevMaxSeason = maxSeasonByTitleId.get(existingMatch.id) || 1;
            const nextSeasonEps = freshVideos.filter((v) => (Number(v.season) || 1) > prevMaxSeason);
            if (nextSeasonEps.length > 0) {
              nextSeasonEps.sort((a, b) => {
                if (a.season !== b.season) return a.season - b.season;
                const aUnnumberedFinal = a.isFinal && a.parsedEpNum === null;
                const bUnnumberedFinal = b.isFinal && b.parsedEpNum === null;
                if (aUnnumberedFinal !== bUnnumberedFinal) return aUnnumberedFinal ? 1 : -1;
                if (a.parsedEpNum !== null && b.parsedEpNum !== null && a.parsedEpNum !== b.parsedEpNum) {
                  return a.parsedEpNum - b.parsedEpNum;
                }
                return String(a.publishedAt).localeCompare(String(b.publishedAt));
              });
              const usedPerSeason = new Map();
              const maxPerSeason = new Map();
              const newMaxSeason = Math.max(...nextSeasonEps.map((e) => e.season || 1));
              const newSeasonEnded = latestSeasonHasFinale(nextSeasonEps);
              const reviveStmts = [];
              for (const ep of nextSeasonEps) {
                const s = ep.season || 1;
                if (!usedPerSeason.has(s)) usedPerSeason.set(s, new Set());
                const usedSet = usedPerSeason.get(s);
                let epNum = ep.parsedEpNum;
                if (!epNum || epNum < 1 || usedSet.has(epNum)) {
                  epNum = ep.isFinal ? (maxPerSeason.get(s) || 0) + 1 : 1;
                  while (usedSet.has(epNum)) epNum++;
                }
                usedSet.add(epNum);
                maxPerSeason.set(s, Math.max(maxPerSeason.get(s) || 0, epNum));
                reviveStmts.push(
                  env.DB.prepare(
                    `INSERT OR IGNORE INTO episodes (title_id, season, episode_number, episode_title, duration, play_url, status)
                     VALUES (?, ?, ?, ?, ?, ?, 'published')`
                  ).bind(existingMatch.id, s, epNum, ep.title, ep.duration, ep.playUrl)
                );
                knownVideoIds.add(ep.videoId);
              }
              reviveStmts.push(
                env.DB.prepare(
                  `UPDATE titles
                   SET auto_sync = ?, sync_season = ?, source_playlist_id = CASE WHEN source_playlist_id != '' THEN source_playlist_id ELSE ? END,
                       source_kind = CASE WHEN source_kind != '' THEN source_kind ELSE 'channel' END,
                       last_synced_at = datetime('now'), updated_at = datetime('now')
                   WHERE id = ?`
                ).bind(newSeasonEnded ? 0 : 1, newMaxSeason, uploadsPlaylistId, existingMatch.id)
              );
              await env.DB.batch(reviveStmts);
              existingMatch.auto_sync = newSeasonEnded ? 0 : 1;
              maxSeasonByTitleId.set(existingMatch.id, newMaxSeason);
            }
          }
          continue;
        }
        if (existingSlugs.has(slugId)) continue;

        let eps = [...freshVideos];

        // If discovered mid-season (missing Episode 1), backfill earlier episodes from deeper uploads + channel search
        const minSeasonFound = Math.min(...eps.map((e) => e.season || 1));
        const hasEp1 = eps.some((e) => (e.season || 1) === minSeasonFound && e.parsedEpNum === 1);
        if (!hasEp1) {
          if (deepFeedItems === null) {
            try {
              deepFeedItems = await fetchPlaylistVideoIds(uploadsPlaylistId, apiKey, 6);
            } catch {
              deepFeedItems = feedItems;
            }
          }

          const existingInGroup = new Set(eps.map((e) => e.videoId));
          const backfillIds = [];
          const backfillSet = new Set();

          for (const item of deepFeedItems) {
            if (!item.videoId || existingInGroup.has(item.videoId) || knownVideoIds.has(item.videoId) || backfillSet.has(item.videoId)) {
              continue;
            }
            if (videoMatchesTitle(item.title, showTitle)) {
              backfillIds.push(item.videoId);
              backfillSet.add(item.videoId);
            }
          }

          const foundEp1InUploads = deepFeedItems.some(
            (it) => videoMatchesTitle(it.title, showTitle) && parseEpisodeNumbers(it.title, 1).epNum === 1
          );
          const channelId = eps.find((e) => e.channelId)?.channelId || "";
          if (!foundEp1InUploads && channelId) {
            try {
              const searchRes = await ytApiFetch(
                "search",
                { part: "snippet", channelId, type: "video", q: showTitle, maxResults: 50 },
                apiKey
              );
              for (const it of searchRes.items || []) {
                const vid = it.id?.videoId;
                const vTitle = it.snippet?.title || "";
                if (!vid || existingInGroup.has(vid) || knownVideoIds.has(vid) || backfillSet.has(vid)) continue;
                if (videoMatchesTitle(vTitle, showTitle)) {
                  backfillIds.push(vid);
                  backfillSet.add(vid);
                }
              }
            } catch (err) {
              console.warn("Discovery backfill channel search failed:", err.message);
            }
          }

          if (backfillIds.length > 0) {
            const extraDetails = await fetchVideoDetailsBatch(backfillIds, apiKey);
            const validExtra = extraDetails
              .filter((v) => !isLikelyNonEpisode(v, true))
              .map((v) => {
                const { season, epNum, isFinal } = parseEpisodeNumbers(v.title, 1);
                return { ...v, season, parsedEpNum: epNum, isFinal };
              });
            if (validExtra.length > 0) {
              eps = [...eps, ...validExtra];
            }
          }
        }
        eps.sort((a, b) => {
          if (a.season !== b.season) return a.season - b.season;
          const aUnnumberedFinal = a.isFinal && a.parsedEpNum === null;
          const bUnnumberedFinal = b.isFinal && b.parsedEpNum === null;
          if (aUnnumberedFinal !== bUnnumberedFinal) return aUnnumberedFinal ? 1 : -1;
          if (a.parsedEpNum !== null && b.parsedEpNum !== null && a.parsedEpNum !== b.parsedEpNum) {
            return a.parsedEpNum - b.parsedEpNum;
          }
          if (a.parsedEpNum !== null && b.parsedEpNum === null) return -1;
          if (a.parsedEpNum === null && b.parsedEpNum !== null) return 1;
          return String(a.publishedAt).localeCompare(String(b.publishedAt));
        });

        const first = eps[0];
        const discoveredEnded = latestSeasonHasFinale(eps);
        let synopsis = cleanSynopsis(first.description);
        const aiSynopsis = await generateSwahiliSynopsis(env, {
          title: showTitle,
          type: "simulizi",
          creator: creator.name,
          genre: "",
          audio: "Swahili",
          primaryDescription: first.description,
          tags: first.tags || [],
          sampleEpisodes: eps.slice(0, 5).map((e) => ({ title: e.title, description: e.description }))
        });
        if (aiSynopsis) synopsis = aiSynopsis;

        const usedPerSeason = new Map();
        const maxPerSeason = new Map();
        const statements = [
          env.DB.prepare(
            `INSERT INTO titles (
               id, title, type, genre, year, rating, trending, creator, audio, runtime,
               play_url, poster_url, synopsis, source_url, source_playlist_id, source_kind,
               auto_sync, sync_season, sync_keyword, last_synced_at, status, updated_at
             )
             VALUES (?, ?, 'simulizi', '', ?, '', 0, ?, 'Swahili', '', '', ?, ?, ?, ?, 'channel', ?, ?, '', datetime('now'), 'draft', datetime('now'))`
          ).bind(
            slugId,
            showTitle,
            first.year,
            creator.name,
            first.thumbnail,
            synopsis,
            creator.channel_url,
            uploadsPlaylistId,
            0,
            first.season || 1
          )
        ];

        for (const ep of eps) {
          const s = ep.season || 1;
          if (!usedPerSeason.has(s)) usedPerSeason.set(s, new Set());
          const usedSet = usedPerSeason.get(s);
          let epNum = ep.parsedEpNum;
          if (!epNum || epNum < 1 || usedSet.has(epNum)) {
            epNum = ep.isFinal ? (maxPerSeason.get(s) || 0) + 1 : 1;
            while (usedSet.has(epNum)) epNum++;
          }
          usedSet.add(epNum);
          maxPerSeason.set(s, Math.max(maxPerSeason.get(s) || 0, epNum));

          statements.push(
            env.DB.prepare(
              `INSERT OR IGNORE INTO episodes (title_id, season, episode_number, episode_title, duration, play_url, status)
               VALUES (?, ?, ?, ?, ?, ?, 'published')`
            ).bind(slugId, s, epNum, ep.title, ep.duration, ep.playUrl)
          );
          knownVideoIds.add(ep.videoId);
        }

        await env.DB.batch(statements);
        existingSlugs.add(slugId);
        existingTitles.push({ id: slugId, title: showTitle, type: "simulizi", play_url: "", creator: creator.name });
        creatorSimulizi++;
        discoveredSimulizi++;
      }

      // 2) Create draft Bongo Movies meeting 35m+ & viewCount >= minViews
      for (const mv of movieCandidates) {
        const movieTitle = mv.baseTitle && mv.baseTitle.length >= 2 ? mv.baseTitle : mv.title;
        const slugId = slugifyTitle(movieTitle);
        if (!slugId) continue;

        const alreadyExists =
          existingSlugs.has(slugId) ||
          existingTitles.some(
            (t) => t.type === "bongo" && (videoMatchesTitle(movieTitle, t.title) || videoMatchesTitle(t.title, movieTitle))
          );
        if (alreadyExists) continue;

        let synopsis = cleanSynopsis(mv.description);
        const aiSynopsis = await generateSwahiliSynopsis(env, {
          title: movieTitle,
          type: "bongo",
          creator: creator.name,
          genre: "",
          audio: "Swahili",
          primaryDescription: mv.description,
          tags: mv.tags || [],
          sampleEpisodes: []
        });
        if (aiSynopsis) synopsis = aiSynopsis;

        await env.DB.prepare(
          `INSERT INTO titles (
             id, title, type, genre, year, rating, trending, creator, audio, runtime,
             play_url, poster_url, synopsis, source_url, status, updated_at
           )
           VALUES (?, ?, 'bongo', '', ?, '', 0, ?, 'Swahili', ?, ?, ?, ?, ?, 'draft', datetime('now'))`
        ).bind(
          slugId,
          movieTitle,
          mv.year,
          creator.name,
          mv.duration,
          mv.playUrl,
          mv.thumbnail,
          synopsis,
          creator.channel_url
        ).run();

        existingSlugs.add(slugId);
        knownVideoIds.add(mv.videoId);
        existingTitles.push({ id: slugId, title: movieTitle, type: "bongo", play_url: mv.playUrl, creator: creator.name });
        creatorMovies++;
        discoveredMovies++;
      }

      await env.DB.prepare("UPDATE creators SET last_discovered_at = datetime('now') WHERE id = ?")
        .bind(creator.id)
        .run();

      results.push({ creator: creator.name, simulizi: creatorSimulizi, movies: creatorMovies });
    } catch (err) {
      results.push({ creator: creator.name, simulizi: 0, movies: 0, error: err.message });
    }
  }

  return {
    ok: true,
    checkedCreators: creators.length,
    discoveredSimulizi,
    discoveredMovies,
    results
  };
}

async function handleAdminDiscoverShows(request, env) {
  if (!requireAdmin(request, env)) return json({ ok: false, error: "Forbidden" }, 403, request, env);
  let body = {};
  try {
    body = await request.json();
  } catch {
    body = {};
  }
  const summary = await discoverCreatorShows(env, { creatorId: body.creator_id || null });
  return json(summary, summary.ok ? 200 : 500, request, env);
}

/* ==========================================================================
   On-Demand Swahili Synopsis Generation from Drafted Episodes
   ========================================================================== */

async function handleAdminGenerateSynopsis(request, env) {
  if (!requireAdmin(request, env)) return json({ ok: false, error: "Forbidden" }, 403, request, env);
  let body = {};
  try {
    body = await request.json();
  } catch {
    body = {};
  }

  const titleId = String(body.title_id || "").trim();
  if (!titleId) {
    return json({ ok: false, error: "title_id is required" }, 400, request, env);
  }

  const titleRow = await env.DB.prepare(
    "SELECT id, title, type, creator, genre, play_url FROM titles WHERE id = ?"
  ).bind(titleId).first();

  const epRes = await env.DB.prepare(
    `SELECT season, episode_number, episode_title, play_url
     FROM episodes
     WHERE title_id = ?
     ORDER BY season ASC, episode_number ASC
     LIMIT 10`
  ).bind(titleId).all();
  const episodes = epRes.results || [];

  const title = String(body.title || titleRow?.title || "").trim();
  const type = (body.type || titleRow?.type) === "simulizi" ? "simulizi" : "bongo";
  const creator = String(body.creator ?? titleRow?.creator ?? "").trim();
  const genre = String(body.genre ?? titleRow?.genre ?? "").trim();
  const playUrl = String(body.play_url ?? titleRow?.play_url ?? "").trim();

  if (!title) {
    return json({ ok: false, error: "Title is required to generate a synopsis." }, 400, request, env);
  }
  if (type === "simulizi" && episodes.length === 0) {
    return json({ ok: false, error: "Draft at least one episode before auto-generating a synopsis." }, 400, request, env);
  }

  // Optionally enrich with YouTube descriptions/tags (1 quota unit) if API key is configured
  const videoDetailById = new Map();
  const apiKey = (env.YOUTUBE_API_KEY || "").trim();
  if (apiKey) {
    const candidateUrls = episodes.length > 0
      ? episodes.slice(0, 5).map((ep) => ep.play_url)
      : (playUrl ? [playUrl] : []);
    const videoIds = Array.from(
      new Set(candidateUrls.map((u) => extractYoutubeVideoId(u)).filter(Boolean))
    );
    if (videoIds.length > 0) {
      try {
        const details = await fetchVideoDetailsBatch(videoIds, apiKey);
        for (const d of details) {
          if (d.videoId) videoDetailById.set(d.videoId, d);
        }
      } catch (err) {
        console.error("YouTube enrichment for synopsis generation failed:", err);
      }
    }
  }

  const sampleEpisodes = episodes.slice(0, 6).map((ep) => {
    const vid = extractYoutubeVideoId(ep.play_url);
    const yt = vid ? videoDetailById.get(vid) : null;
    return {
      title: ep.episode_title || `S${ep.season} E${ep.episode_number}`,
      description: yt?.description || ""
    };
  });

  const firstVideoDetail = videoDetailById.values().next().value || null;
  const primaryDescription = firstVideoDetail?.description || "";
  const tags = firstVideoDetail?.tags || [];

  const aiSynopsis = await generateSwahiliSynopsis(env, {
    title,
    type,
    creator,
    genre,
    primaryDescription,
    tags,
    sampleEpisodes
  });

  const finalSynopsis = aiSynopsis || cleanSynopsis(primaryDescription);
  if (!finalSynopsis) {
    return json(
      { ok: false, error: "Could not generate synopsis automatically right now. Please try again." },
      502,
      request,
      env
    );
  }

  return json(
    {
      ok: true,
      synopsis: finalSynopsis,
      source: aiSynopsis ? "ai" : "youtube",
      episodeCount: episodes.length
    },
    200,
    request,
    env
  );
}

/* ==========================================================================
   Trending Niche Videos & New Creator Discovery (Manual Refresh + D1 Cache)
   Fixed parameters: Last 30 days · 1K+ views/day · New creators only
   ========================================================================== */

const TRENDING_CACHE_KEY = "all:30";
const TRENDING_DAYS = 30;
const TRENDING_MIN_VIEWS_PER_DAY = 1000;

function normalizeChannelUrlKey(rawUrl) {
  const s = String(rawUrl || "").trim().toLowerCase();
  if (!s) return "";
  try {
    const u = new URL(s.startsWith("http") ? s : "https://" + s);
    return u.pathname.replace(/\/+$/, "").toLowerCase();
  } catch {
    return s.replace(/\/+$/, "");
  }
}

async function annotateTrendingWithSavedCreators(env, items) {
  const creatorsRes = await env.DB.prepare(
    "SELECT id, name, channel_url, uploads_playlist_id FROM creators"
  ).all();
  const creators = creatorsRes.results || [];

  const savedPlaylists = new Set();
  const savedUrlKeys = new Set();
  const savedNames = new Set();

  for (const c of creators) {
    if (c.uploads_playlist_id) savedPlaylists.add(String(c.uploads_playlist_id).trim());
    const urlKey = normalizeChannelUrlKey(c.channel_url);
    if (urlKey) savedUrlKeys.add(urlKey);
    const n = String(c.name || "").trim().toLowerCase();
    if (n) savedNames.add(n);
  }

  return (items || []).map((item) => {
    const urlKey = normalizeChannelUrlKey(item.channelUrl);
    const chIdKey = item.channelId ? `/channel/${String(item.channelId).toLowerCase()}` : "";
    const chName = String(item.channelTitle || "").trim().toLowerCase();
    const isSavedCreator = Boolean(
      (item.uploadsPlaylistId && savedPlaylists.has(String(item.uploadsPlaylistId).trim())) ||
      (urlKey && savedUrlKeys.has(urlKey)) ||
      (chIdKey && savedUrlKeys.has(chIdKey)) ||
      (chName && savedNames.has(chName))
    );
    return { ...item, isSavedCreator };
  });
}

async function handleAdminGetTrending(request, env) {
  if (!requireAdmin(request, env)) return json({ ok: false, error: "Forbidden" }, 403, request, env);

  const row = await env.DB.prepare(
    "SELECT items_json, fetched_at FROM trending_cache WHERE cache_key = ?"
  ).bind(TRENDING_CACHE_KEY).first();

  if (!row) {
    return json({ ok: true, fetchedAt: null, items: [] }, 200, request, env);
  }

  let parsed = [];
  try {
    parsed = JSON.parse(row.items_json || "[]");
    if (!Array.isArray(parsed)) parsed = [];
  } catch {
    parsed = [];
  }

  const annotated = await annotateTrendingWithSavedCreators(env, parsed);
  const filtered = annotated
    .filter((it) => !it.isSavedCreator && (Number(it.viewsPerDay) || 0) >= TRENDING_MIN_VIEWS_PER_DAY)
    .sort((a, b) => (b.viewsPerDay || 0) - (a.viewsPerDay || 0) || (b.viewCount || 0) - (a.viewCount || 0));

  return json(
    { ok: true, fetchedAt: row.fetched_at || null, items: filtered },
    200,
    request,
    env
  );
}

async function handleAdminRefreshTrending(request, env) {
  if (!requireAdmin(request, env)) return json({ ok: false, error: "Forbidden" }, 403, request, env);
  const apiKey = (env.YOUTUBE_API_KEY || "").trim();
  if (!apiKey) {
    return json(
      { ok: false, error: "YOUTUBE_API_KEY secret is not configured on the Worker." },
      500,
      request,
      env
    );
  }

  const publishedAfter = new Date(Date.now() - TRENDING_DAYS * 24 * 60 * 60 * 1000).toISOString();

  const [simuliziRes, bongoRes] = await Promise.all([
    ytApiFetch(
      "search",
      {
        part: "snippet",
        type: "video",
        q: "simulizi mpya | simulizi sehemu",
        order: "viewCount",
        regionCode: "TZ",
        relevanceLanguage: "sw",
        publishedAfter,
        maxResults: 50
      },
      apiKey
    ),
    ytApiFetch(
      "search",
      {
        part: "snippet",
        type: "video",
        q: "bongo movie | swahili movie full",
        videoDuration: "long",
        order: "viewCount",
        regionCode: "TZ",
        relevanceLanguage: "sw",
        publishedAfter,
        maxResults: 50
      },
      apiKey
    )
  ]);

  const videoNicheMap = new Map();
  for (const it of bongoRes.items || []) {
    const vid = it.id?.videoId;
    if (vid && !videoNicheMap.has(vid)) videoNicheMap.set(vid, "bongo");
  }
  for (const it of simuliziRes.items || []) {
    const vid = it.id?.videoId;
    if (vid && !videoNicheMap.has(vid)) videoNicheMap.set(vid, "simulizi");
  }

  const videoIds = Array.from(videoNicheMap.keys());
  let items = [];

  if (videoIds.length > 0) {
    const details = await fetchVideoDetailsBatch(videoIds, apiKey);
    const nowMs = Date.now();

    const filtered = details
      .map((v) => {
        const niche = videoNicheMap.get(v.videoId) || "simulizi";
        const pubMs = Date.parse(v.publishedAt || "");
        const ageDays = Number.isNaN(pubMs) ? 1 : Math.max(1, (nowMs - pubMs) / (24 * 60 * 60 * 1000));
        const viewsPerDay = Math.round((v.viewCount || 0) / ageDays);
        return { ...v, niche, viewsPerDay };
      })
      .filter((v) => {
        if (isLikelyNonEpisode(v, true)) return false;
        const minDurationSec = v.niche === "bongo" ? MIN_DISCOVER_MOVIE_SECONDS : 180;
        if (v.durationSeconds > 0 && v.durationSeconds < minDurationSec) return false;
        if (v.viewsPerDay < TRENDING_MIN_VIEWS_PER_DAY) return false;
        return true;
      });

    const uniqueChannelIds = Array.from(
      new Set(filtered.map((v) => v.channelId).filter(Boolean))
    );
    const channelMap = new Map();

    for (let i = 0; i < uniqueChannelIds.length; i += 50) {
      const chunk = uniqueChannelIds.slice(i, i + 50);
      const chRes = await ytApiFetch(
        "channels",
        { part: "snippet,statistics,contentDetails", id: chunk.join(",") },
        apiKey
      );
      for (const ch of chRes.items || []) {
        const customUrl = String(ch.snippet?.customUrl || "").trim();
        const channelUrl = customUrl
          ? `https://www.youtube.com/${customUrl.startsWith("@") ? customUrl : "@" + customUrl.replace(/^\/+/, "")}`
          : `https://www.youtube.com/channel/${ch.id}`;
        channelMap.set(ch.id, {
          channelUrl,
          subscriberCount: Number(ch.statistics?.subscriberCount) || 0,
          uploadsPlaylistId: ch.contentDetails?.relatedPlaylists?.uploads || ""
        });
      }
    }

    const candidates = filtered.map((v) => {
      const ch = channelMap.get(v.channelId) || {
        channelUrl: v.channelId ? `https://www.youtube.com/channel/${v.channelId}` : "",
        subscriberCount: 0,
        uploadsPlaylistId: ""
      };
      const suggestedTitle = extractBaseShowTitle(v.title) || v.title;

      return {
        videoId: v.videoId,
        niche: v.niche,
        title: v.title,
        suggestedTitle,
        playUrl: v.playUrl,
        thumbnail: v.thumbnail,
        duration: v.duration,
        durationSeconds: v.durationSeconds,
        viewCount: v.viewCount || 0,
        viewsPerDay: v.viewsPerDay,
        publishedAt: v.publishedAt || "",
        channelId: v.channelId || "",
        channelTitle: v.channelTitle || "",
        channelUrl: ch.channelUrl,
        subscriberCount: ch.subscriberCount,
        uploadsPlaylistId: ch.uploadsPlaylistId
      };
    });

    const annotatedAll = await annotateTrendingWithSavedCreators(env, candidates);
    items = annotatedAll
      .filter((it) => !it.isSavedCreator)
      .sort((a, b) => (b.viewsPerDay || 0) - (a.viewsPerDay || 0) || (b.viewCount || 0) - (a.viewCount || 0))
      .slice(0, 50);
  }

  const fetchedAt = new Date().toISOString();
  await env.DB.prepare(
    `INSERT INTO trending_cache (cache_key, niche, days, items_json, fetched_at)
     VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(cache_key) DO UPDATE SET
       items_json = excluded.items_json,
       fetched_at = excluded.fetched_at`
  ).bind(TRENDING_CACHE_KEY, "all", TRENDING_DAYS, JSON.stringify(items), fetchedAt).run();

  return json(
    { ok: true, fetchedAt, items },
    200,
    request,
    env
  );
}

export default {
  async fetch(request, env) {
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: corsHeaders(request, env) });
    }

    const url = new URL(request.url);
    const path = url.pathname.replace(/\/+$/, "") || "/";

    try {
      if (request.method === "GET" && path === "/api/health") {
        return json({ ok: true, service: "onashoo-api", db: "d1" }, 200, request, env);
      }
      if (request.method === "GET" && path === "/api/catalog") {
        return await handleGetCatalog(request, env);
      }
      if (request.method === "POST" && path === "/api/events") {
        return await handlePostEvent(request, env);
      }
      if (request.method === "POST" && path === "/api/auth/google") {
        return await handleGoogleAuth(request, env);
      }
      if (request.method === "POST" && path === "/api/auth/session") {
        return await handleCreateSession(request, env);
      }
      if (request.method === "GET" && path === "/api/me") {
        return await handleGetMe(request, env);
      }
      if (request.method === "PUT" && path === "/api/me/state") {
        return await handleUpdateMeState(request, env);
      }
      if (request.method === "POST" && path === "/api/auth/logout") {
        return await handleLogout(request, env);
      }
      if (request.method === "GET" && path === "/api/analytics") {
        return await handleGetAnalytics(request, env, url);
      }
      if (request.method === "GET" && path === "/api/admin/users") {
        return await handleAdminListUsers(request, env);
      }
      if (request.method === "PATCH" && path.startsWith("/api/admin/users/")) {
        return await handleAdminUpdateUser(request, env, path);
      }
      if (request.method === "GET" && path === "/api/admin/titles") {
        return await handleAdminListTitles(request, env);
      }
      if (request.method === "POST" && path === "/api/admin/titles") {
        return await handleAdminUpsertTitle(request, env);
      }
      if (request.method === "DELETE" && path.startsWith("/api/admin/titles/")) {
        if (!requireAdmin(request, env)) return json({ ok: false, error: "Forbidden" }, 403, request, env);
        const id = decodeURIComponent(path.slice("/api/admin/titles/".length));
        const titleRow = await env.DB.prepare("SELECT title, play_url FROM titles WHERE id = ?").bind(id).first();
        const epRows = await env.DB.prepare("SELECT play_url FROM episodes WHERE title_id = ?").bind(id).all();
        const ignoreStmts = [];
        const addIgnore = (url) => {
          const vid = extractYoutubeVideoId(url);
          if (vid) {
            ignoreStmts.push(
              env.DB.prepare(
                "INSERT OR IGNORE INTO ignored_videos (video_id, title, reason) VALUES (?, ?, 'deleted')"
              ).bind(vid, titleRow?.title || id)
            );
          }
        };
        if (titleRow?.play_url) addIgnore(titleRow.play_url);
        for (const ep of epRows.results || []) addIgnore(ep.play_url);
        ignoreStmts.push(env.DB.prepare("DELETE FROM titles WHERE id = ?").bind(id));
        await env.DB.batch(ignoreStmts);
        return json({ ok: true, deleted: id }, 200, request, env);
      }
      if (request.method === "GET" && path === "/api/admin/creators") {
        return await handleAdminListCreators(request, env);
      }
      if (request.method === "POST" && path === "/api/admin/creators") {
        return await handleAdminUpsertCreator(request, env);
      }
      if (request.method === "DELETE" && path.startsWith("/api/admin/creators/")) {
        if (!requireAdmin(request, env)) return json({ ok: false, error: "Forbidden" }, 403, request, env);
        const id = Number(path.slice("/api/admin/creators/".length));
        await env.DB.prepare("DELETE FROM creators WHERE id = ?").bind(id).run();
        return json({ ok: true, deleted: id }, 200, request, env);
      }
      if (request.method === "GET" && path === "/api/admin/episodes") {
        return await handleAdminListEpisodes(request, env, url);
      }
      if (request.method === "POST" && path === "/api/admin/episodes") {
        return await handleAdminUpsertEpisode(request, env);
      }
      if (request.method === "POST" && path === "/api/admin/import-youtube") {
        return await handleAdminImportYoutube(request, env);
      }
      if (request.method === "POST" && path === "/api/admin/sync-episodes") {
        return await handleAdminSyncEpisodes(request, env);
      }
      if (request.method === "POST" && path === "/api/admin/discover-shows") {
        return await handleAdminDiscoverShows(request, env);
      }
      if (request.method === "GET" && path === "/api/admin/trending") {
        return await handleAdminGetTrending(request, env);
      }
      if (request.method === "POST" && path === "/api/admin/trending/refresh") {
        return await handleAdminRefreshTrending(request, env);
      }
      if (request.method === "POST" && path === "/api/admin/generate-synopsis") {
        return await handleAdminGenerateSynopsis(request, env);
      }
      if (request.method === "POST" && path === "/api/admin/upload-poster") {
        return await handleAdminUploadPoster(request, env);
      }
      if (request.method === "DELETE" && path.startsWith("/api/admin/episodes/")) {
        if (!requireAdmin(request, env)) return json({ ok: false, error: "Forbidden" }, 403, request, env);
        const id = Number(path.slice("/api/admin/episodes/".length));
        await env.DB.prepare("DELETE FROM episodes WHERE id = ?").bind(id).run();
        return json({ ok: true, deleted: id }, 200, request, env);
      }

      return json({ ok: false, error: "Not found" }, 404, request, env);
    } catch (err) {
      return json({ ok: false, error: err && err.message ? err.message : "Internal error" }, 500, request, env);
    }
  },

  async scheduled(event, env, ctx) {
    ctx.waitUntil(
      (async () => {
        try {
          const syncRes = await syncSimuliziEpisodes(env);
          console.log("Scheduled Simulizi sync:", JSON.stringify(syncRes));
        } catch (err) {
          console.error("Scheduled Simulizi sync error:", err);
        }
        try {
          const discoverRes = await discoverCreatorShows(env);
          console.log("Scheduled Creator discovery:", JSON.stringify(discoverRes));
        } catch (err) {
          console.error("Scheduled Creator discovery error:", err);
        }
      })()
    );
  }
};
