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
              runtime, play_url, poster_url, synopsis, status, created_at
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
      synopsis: row.synopsis || ""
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
  const res = await env.DB.prepare("SELECT * FROM titles ORDER BY updated_at DESC").all();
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

  await env.DB.prepare(
    `INSERT INTO titles (id, title, type, genre, year, rating, trending, creator, audio, runtime, play_url, poster_url, synopsis, status, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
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
      status
    )
    .run();

  return json({ ok: true, id }, 200, request, env);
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
        await env.DB.prepare("DELETE FROM titles WHERE id = ?").bind(id).run();
        return json({ ok: true, deleted: id }, 200, request, env);
      }
      if (request.method === "GET" && path === "/api/admin/episodes") {
        return await handleAdminListEpisodes(request, env, url);
      }
      if (request.method === "POST" && path === "/api/admin/episodes") {
        return await handleAdminUpsertEpisode(request, env);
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
  }
};
