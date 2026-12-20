/* ==========================================================================
   Onashoo — Interactive Mobile Web App (1K Theme)
   ========================================================================== */

(function () {
  const STORAGE_KEY = "onashoo_state_v2";
  const LEGACY_STORAGE_KEY = "onashoo_state_v1";
  const SESSION_TOKEN_KEY = "onashoo_session_token";
  const SESSION_DURATION_MS = 30 * 24 * 60 * 60 * 1000; // 30 days
  const CACHED_CATALOG =
    typeof window.ONASHOO_GET_CACHED_CATALOG === "function" ? window.ONASHOO_GET_CACHED_CATALOG() : null;
  let CATALOG = Array.isArray(CACHED_CATALOG)
    ? CACHED_CATALOG
    : window.ONASHOO_API_BASE
      ? []
      : window.ONASHOO_CATALOG || [];

  const I18N = {
    en: {
      navHome: "Home",
      navDiscover: "Discover",
      navProfile: "Profile",
      all: "All",
      bongoMovies: "Bongo Movies",
      simulizi: "Simulizi",
      newTab: "New",
      trending: "Trending",
      upNext: "Up Next",
      watchNext: "WATCH NEXT",
      markSeen: "Mark Seen",
      unwatchedCount: "{count} Unwatched",
      unwatched: "Unwatched",
      watchedLabel: "Watched",
      movieTag: "MOVIE",
      simuliziTag: "SIMULIZI",
      nextEpisode: "Next Episode",
      searchPlaceholder: "Search Bongo movies, simulizi...",
      tracked: "Tracked",
      watched: "Watched",
      preferences: "Preferences",
      episodeReminders: "Episode Reminders",
      autoTrackWatched: "Auto-Track Watched",
      language: "Language",
      manageAccount: "Manage Account",
      edit: "Edit",
      editProfile: "Edit Profile",
      changePhoto: "Change Photo",
      username: "Username",
      saveChanges: "Save Changes",
      cancel: "Cancel",
      email: "Email",
      connectedDevices: "Connected Devices",
      activeDevices: "1 active",
      deviceCurrent: "Current session",
      rateTitle: "Your Rating",
      rateHint: "Tap 1–5 to rate",
      toastRated: "Rated {score}/5",
      signOut: "Sign Out",
      playMovie: "Play Movie",
      play: "Play",
      tracking: "Tracking",
      track: "Track",
      markWatched: "Mark Watched",
      watchedBtn: "Watched",
      episodes: "Episodes",
      season: "Season",
      markSeason: "Mark season",
      seasonDone: "Season watched",
      creator: "Creator",
      audio: "Audio",
      bongoMovieBadge: "Bongo Movie",
      simuliziBadge: "Simulizi",
      catchUpPrompt: "Also mark {range} as watched?",
      yesCatchUp: "Yes, catch up",
      justEp: "Just {code}",
      noTrackedTitle: "Nothing tracked yet",
      noTrackedSub: "Explore Discover to start tracking Bongo Movies and Simulizi.",
      caughtUpTitle: "Caught Up",
      caughtUpSub: "You've watched every episode in your tracked list.",
      browseDiscover: "Browse Discover",
      noResultsTitle: "No matches found",
      noResultsSub: "Try another title, genre, or category.",
      authSubtitle: "Track your Bongo Movies and Simulizi in one place.",
      googleNotConfigured: "Google Sign-In Client ID is not configured yet. Add ONASHOO_GOOGLE_CLIENT_ID in data.js.",
      authErrorNetwork: "Could not sign in with Google right now. Please try again.",
      toastSaved: "Profile updated",
      toastSignedOut: "Signed out",
      toastSignedIn: "Signed in with Google",
      toastTracked: "Added to Home",
      toastUntracked: "Removed from Home",
      toastCaughtUp: "Marked {range} as watched",
      toastEpWatched: "Marked {code} as watched",
      newBadge: "New"
    },
    sw: {
      navHome: "Nyumbani",
      navDiscover: "Gundua",
      navProfile: "Wasifu",
      all: "Zote",
      bongoMovies: "Bongo Movies",
      simulizi: "Simulizi",
      newTab: "Mpya",
      trending: "Zinazovuma",
      upNext: "Inayofuata",
      watchNext: "TAZAMA INAYOFUATA",
      markSeen: "Tayari",
      unwatchedCount: "{count} Hazijatazamwa",
      unwatched: "Haijatazamwa",
      watchedLabel: "Imetazamwa",
      movieTag: "FILAMU",
      simuliziTag: "SIMULIZI",
      nextEpisode: "Sehemu Inayofuata",
      searchPlaceholder: "Tafuta Bongo movies, simulizi...",
      tracked: "Zinazofuatiliwa",
      watched: "Zilizotazamwa",
      preferences: "Mipangilio",
      episodeReminders: "Kikumbusho cha Sehemu",
      autoTrackWatched: "Fuatilia Otomatiki",
      language: "Lugha",
      manageAccount: "Simamia Akaunti",
      edit: "Hariri",
      editProfile: "Hariri Wasifu",
      changePhoto: "Badili Picha",
      username: "Jina la mtumiaji",
      saveChanges: "Hifadhi Mabadiliko",
      cancel: "Ghairi",
      email: "Barua pepe",
      connectedDevices: "Vifaa Vilivyounganishwa",
      activeDevices: "1 kiko hewani",
      deviceCurrent: "Kipindi cha sasa",
      rateTitle: "Ukadiriaji Wako",
      rateHint: "Gusa 1–5 kukadiria",
      toastRated: "Umekadiria {score}/5",
      signOut: "Ondoka",
      playMovie: "Cheza Filamu",
      play: "Cheza",
      tracking: "Inafuatiliwa",
      track: "Fuatilia",
      markWatched: "Imetazamwa",
      watchedBtn: "Imetazamwa",
      episodes: "Sehemu",
      season: "Msimu",
      markSeason: "Maliza msimu",
      seasonDone: "Msimu umekamilika",
      creator: "Mtayarishaji",
      audio: "Sauti",
      bongoMovieBadge: "Bongo Movie",
      simuliziBadge: "Simulizi",
      catchUpPrompt: "Weka pia {range} kuwa zimetazamwa?",
      yesCatchUp: "Ndiyo, weka zote",
      justEp: "{code} pekee",
      noTrackedTitle: "Hakuna unachofuatilia",
      noTrackedSub: "Nenda Gundua kuanza kufuatilia Bongo Movies na Simulizi.",
      caughtUpTitle: "Umekamilisha",
      caughtUpSub: "Umetazama vipindi vyote kwenye orodha yako.",
      browseDiscover: "Fungua Gundua",
      noResultsTitle: "Hakuna matokeo",
      noResultsSub: "Jaribu jina jingine au kategoria nyingine.",
      authSubtitle: "Fuatilia Bongo Movies na Simulizi zako sehemu moja.",
      googleNotConfigured: "Google Sign-In Client ID haijawekwa bado. Weka ONASHOO_GOOGLE_CLIENT_ID kwenye data.js.",
      authErrorNetwork: "Imeshindwa kuingia kwa Google sasa hivi. Tafadhali jaribu tena.",
      toastSaved: "Wasifu umehifadhiwa",
      toastSignedOut: "Umeondoka kwenye akaunti",
      toastSignedIn: "Umeingia kwa Google",
      toastTracked: "Imeongezwa Nyumbani",
      toastUntracked: "Imeondolewa Nyumbani",
      toastCaughtUp: "Zimewekwa {range} kuwa zimetazamwa",
      toastEpWatched: "{code} imewekwa kuwa imetazamwa",
      newBadge: "Mpya"
    }
  };

  function createDefaultState() {
    return {
      activeTab: "home",
      homeFilter: "all", // all | bongo | simulizi
      discoverTab: "trending", // trending | bongo | simulizi
      searchQuery: "",
      signedIn: false,
      sessionExpiresAt: null,
      user: {
        userId: "",
        username: "",
        email: "",
        avatarDataUrl: ""
      },
      prefs: {
        episodeReminders: true,
        autoTrackWatched: true,
        lang: "en" // en | sw
      },
      trackedIds: [],
      watchedMovieIds: [],
      watchedEpisodes: {},
      ratings: {},
      devices: []
    };
  }

  function getSessionToken() {
    try {
      return localStorage.getItem(SESSION_TOKEN_KEY) || "";
    } catch {
      return "";
    }
  }

  function setSessionToken(token) {
    try {
      if (token) {
        localStorage.setItem(SESSION_TOKEN_KEY, token);
      } else {
        localStorage.removeItem(SESSION_TOKEN_KEY);
      }
    } catch {
      // Ignore storage errors
    }
  }

  function loadState() {
    try {
      localStorage.removeItem(LEGACY_STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return createDefaultState();
      const parsed = JSON.parse(raw);
      const def = createDefaultState();
      const merged = {
        ...def,
        ...parsed,
        user: { ...def.user, ...(parsed.user || {}) },
        prefs: { ...def.prefs, ...(parsed.prefs || {}) },
        watchedEpisodes: { ...def.watchedEpisodes, ...(parsed.watchedEpisodes || {}) },
        ratings: { ...def.ratings, ...(parsed.ratings || {}) },
        devices: Array.isArray(parsed.devices) ? parsed.devices : def.devices
      };
      const hasToken = Boolean(getSessionToken());
      if (!hasToken || !merged.user.email) {
        merged.signedIn = false;
        merged.sessionExpiresAt = null;
      } else if (merged.signedIn && merged.sessionExpiresAt && Date.now() > Number(merged.sessionExpiresAt)) {
        merged.signedIn = false;
        merged.sessionExpiresAt = null;
        setSessionToken("");
      }
      return merged;
    } catch {
      return createDefaultState();
    }
  }

  let state = loadState();
  let activeModal = null; // { type: 'title' | 'editProfile' | 'manageAccount', id?, season?, catchUp?, showDevices? }
  let toastTimer = null;
  let syncTimer = null;

  function applyRemoteUser(apiUser, expiresAtIso) {
    if (!apiUser) return;
    state.signedIn = true;
    state.sessionExpiresAt = expiresAtIso ? new Date(expiresAtIso).getTime() : Date.now() + SESSION_DURATION_MS;
    state.user = {
      userId: apiUser.userId || state.user.userId || "",
      username: apiUser.username || (apiUser.email ? apiUser.email.split("@")[0] : "viewer"),
      email: apiUser.email || state.user.email || "",
      avatarDataUrl: apiUser.avatarUrl || state.user.avatarDataUrl || ""
    };
    if (apiUser.prefs && typeof apiUser.prefs === "object") {
      state.prefs = {
        ...state.prefs,
        lang: apiUser.prefs.lang === "sw" ? "sw" : "en",
        episodeReminders:
          apiUser.prefs.episodeReminders !== undefined
            ? Boolean(apiUser.prefs.episodeReminders)
            : state.prefs.episodeReminders,
        autoTrackWatched:
          apiUser.prefs.autoTrackWatched !== undefined
            ? Boolean(apiUser.prefs.autoTrackWatched)
            : state.prefs.autoTrackWatched
      };
    }
    if (Array.isArray(apiUser.trackedIds)) state.trackedIds = apiUser.trackedIds;
    if (Array.isArray(apiUser.watchedMovieIds)) state.watchedMovieIds = apiUser.watchedMovieIds;
    if (apiUser.watchedEpisodes && typeof apiUser.watchedEpisodes === "object") {
      state.watchedEpisodes = apiUser.watchedEpisodes;
    }
  }

  function scheduleServerSync() {
    const apiBase = (window.ONASHOO_API_BASE || "").replace(/\/+$/, "");
    const token = getSessionToken();
    if (!apiBase || !token || !state.signedIn) return;
    clearTimeout(syncTimer);
    syncTimer = setTimeout(() => {
      const avatarToSend =
        state.user.avatarDataUrl && !state.user.avatarDataUrl.startsWith("data:")
          ? state.user.avatarDataUrl
          : "";
      fetch(apiBase + "/api/me/state", {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer " + token
        },
        body: JSON.stringify({
          username: state.user.username,
          avatarUrl: avatarToSend,
          prefs: state.prefs,
          trackedIds: state.trackedIds,
          watchedMovieIds: state.watchedMovieIds,
          watchedEpisodes: state.watchedEpisodes
        })
      }).catch(() => {});
    }, 400);
  }

  function saveState(skipRemoteSync) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore storage quota errors
    }
    if (!skipRemoteSync) {
      scheduleServerSync();
    }
  }

  function t(key, vars) {
    const dict = I18N[state.prefs.lang] || I18N.en;
    let str = dict[key] || I18N.en[key] || key;
    if (vars) {
      Object.keys(vars).forEach((k) => {
        str = str.replace(new RegExp(`\\{${k}\\}`, "g"), vars[k]);
      });
    }
    return str;
  }

  function esc(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function formatRating(rating) {
    const clean = rating !== null && rating !== undefined ? String(rating).trim() : "";
    return clean ? `★ ${esc(clean)}` : esc(t("newBadge"));
  }

  function getItem(id) {
    return CATALOG.find((item) => item.id === id) || null;
  }

  function getAllEpisodes(item) {
    if (!item || item.type !== "simulizi" || !item.seasons) return [];
    return item.seasons.flatMap((s) => s.episodes);
  }

  function getYouTubeVideoId(url) {
    if (!url || typeof url !== "string") return null;
    try {
      const u = new URL(url.trim());
      const host = u.hostname.replace(/^www\./, "").toLowerCase();
      let id = null;
      if (host === "youtu.be") {
        id = u.pathname.split("/").filter(Boolean)[0] || null;
      } else if (
        host === "youtube.com" ||
        host === "m.youtube.com" ||
        host === "music.youtube.com" ||
        host === "youtube-nocookie.com"
      ) {
        if (u.pathname === "/watch") {
          id = u.searchParams.get("v");
        } else {
          const m = u.pathname.match(/^\/(?:embed|shorts|live|v)\/([A-Za-z0-9_-]{11})/);
          if (m) id = m[1];
        }
      }
      if (id && /^[A-Za-z0-9_-]{11}$/.test(id)) return id;
    } catch {
      // ignore invalid URLs
    }
    return null;
  }

  function attachThumbFallbacks(root) {
    if (!root) return;
    root.querySelectorAll("img[data-yt-id]").forEach((img) => {
      const vid = img.getAttribute("data-yt-id");
      const fallback = img.getAttribute("data-fallback-src") || "";
      const stepDown = () => {
        const stage = Number(img.getAttribute("data-yt-stage") || "0");
        if (stage === 0 && vid) {
          img.setAttribute("data-yt-stage", "1");
          img.src = `https://i.ytimg.com/vi/${vid}/mqdefault.jpg`;
        } else if (stage < 2 && fallback) {
          img.setAttribute("data-yt-stage", "2");
          img.src = fallback;
        }
      };
      img.addEventListener("error", stepDown);
      img.addEventListener("load", () => {
        if (Number(img.getAttribute("data-yt-stage") || "0") === 0 && img.naturalWidth <= 120) {
          stepDown();
        }
      });
      if (img.complete && img.naturalWidth <= 120) {
        stepDown();
      }
    });
  }

  function getWatchedEpSet(itemId) {
    return new Set(state.watchedEpisodes[itemId] || []);
  }

  function getSimuliziProgress(item) {
    const allEps = getAllEpisodes(item);
    const watchedSet = getWatchedEpSet(item.id);
    const watchedCount = allEps.filter((e) => watchedSet.has(e.id)).length;
    const nextEp = allEps.find((e) => !watchedSet.has(e.id)) || null;
    const pct = allEps.length ? Math.round((watchedCount / allEps.length) * 100) : 0;
    return { total: allEps.length, watchedCount, nextEp, pct, complete: allEps.length > 0 && !nextEp };
  }

  function isMovieWatched(id) {
    return state.watchedMovieIds.includes(id);
  }

  function isTracked(id) {
    return state.trackedIds.includes(id);
  }

  function getStats() {
    const trackedCount = state.trackedIds.length;
    let watchedCount = state.watchedMovieIds.length;
    Object.values(state.watchedEpisodes).forEach((arr) => {
      if (Array.isArray(arr)) watchedCount += arr.length;
    });
    return { trackedCount, watchedCount };
  }

  function showToast(msg) {
    const el = document.getElementById("toast");
    if (!el) return;
    el.textContent = msg;
    el.classList.remove("hidden");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      el.classList.add("hidden");
    }, 2200);
  }

  /* ========================================================================
     SVG Icon Helpers
     ======================================================================== */

  const ICONS = {
    play: `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><polygon points="6.5 4.5 19.5 12 6.5 19.5 6.5 4.5"/></svg>`,
    check: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg>`,
    plus: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>`,
    eye: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.8-6.5 10-6.5S22 12 22 12s-3.8 6.5-10 6.5S2 12 2 12z"/><circle cx="12" cy="12" r="2.8"/></svg>`,
    close: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>`,
    extArrow: `<svg class="ext-arrow" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="7" y1="17" x2="17" y2="7"/><polyline points="9 7 17 7 17 15"/></svg>`,
    search: `<svg class="search-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="7.2"/><line x1="20" y1="20" x2="16.2" y2="16.2"/></svg>`,
    chevronDown: `<svg class="season-select-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="6 9 12 15 18 9"/></svg>`,
    chevronLeft: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="15 18 9 12 15 6"/></svg>`,
    chevronRight: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="9 6 15 12 9 18"/></svg>`,
    moreDots: `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/></svg>`,
    user: `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="12" cy="8.5" r="4"/><path d="M4.5 20c.9-3.8 3.9-5.8 7.5-5.8s6.6 2 7.5 5.8H4.5z"/></svg>`,
    bell: `<svg class="settings-row-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 8a6 6 0 1 0-12 0c0 7-3 8.5-3 8.5h18s-3-1.5-3-8.5"/><path d="M13.7 21a2 2 0 0 1-3.4 0"/></svg>`,
    checkCircle: `<svg class="settings-row-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><polyline points="8.5 12.5 11 15 15.8 9.8"/></svg>`,
    globe: `<svg class="settings-row-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><line x1="3" y1="12" x2="21" y2="12"/><path d="M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/></svg>`,
    mail: `<svg class="settings-row-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2"/><polyline points="3 7 12 13 21 7"/></svg>`,
    devices: `<svg class="settings-row-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2.5" y="5" width="13" height="10" rx="1.5"/><line x1="6" y1="19" x2="12" y2="19"/><rect x="17" y="9" width="4.5" height="9" rx="1"/></svg>`,
    lock: `<svg class="lock-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 1 1 8 0v4"/></svg>`,
    editSmall: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 1 1 3 3L7 19l-4 1 1-4 12.5-12.5z"/></svg>`
  };

  /* ========================================================================
     State Mutations
     ======================================================================== */

  function logAnalyticsEvent(payload) {
    if (typeof window.ONASHOO_LOG_EVENT === "function") {
      window.ONASHOO_LOG_EVENT(payload);
    }
  }

  let searchLogTimer = null;

  function toggleTrack(itemId) {
    if (isTracked(itemId)) {
      state.trackedIds = state.trackedIds.filter((id) => id !== itemId);
      showToast(t("toastUntracked"));
    } else {
      state.trackedIds.unshift(itemId);
      showToast(t("toastTracked"));
      logAnalyticsEvent({ event_type: "track", title_id: itemId });
    }
    saveState();
    renderAll();
  }

  function ensureAutoTracked(itemId) {
    if (state.prefs.autoTrackWatched && !isTracked(itemId)) {
      state.trackedIds.unshift(itemId);
    }
  }

  function toggleMovieWatched(itemId) {
    if (isMovieWatched(itemId)) {
      state.watchedMovieIds = state.watchedMovieIds.filter((id) => id !== itemId);
    } else {
      state.watchedMovieIds.push(itemId);
      ensureAutoTracked(itemId);
      logAnalyticsEvent({ event_type: "complete", title_id: itemId });
    }
    saveState();
    renderAll();
  }

  function markAllSimuliziWatched(item) {
    const allEps = getAllEpisodes(item);
    const prog = getSimuliziProgress(item);
    if (prog.complete) {
      state.watchedEpisodes[item.id] = [];
    } else {
      state.watchedEpisodes[item.id] = allEps.map((e) => e.id);
      ensureAutoTracked(item.id);
    }
    saveState();
    renderAll();
  }

  function markEpisodeWatched(itemId, ep, fromUpNext) {
    const item = getItem(itemId);
    if (!item) return;
    const set = getWatchedEpSet(itemId);
    const wasWatched = set.has(ep.id);

    if (wasWatched) {
      set.delete(ep.id);
      if (activeModal && activeModal.type === "title" && activeModal.id === itemId) {
        activeModal.catchUp = null;
      }
    } else {
      set.add(ep.id);
      ensureAutoTracked(itemId);
      logAnalyticsEvent({
        event_type: "complete",
        title_id: itemId,
        season: ep.season,
        episode_number: ep.number
      });
      if (fromUpNext) {
        showToast(t("toastEpWatched", { code: `S${ep.season} · ${ep.code}` }));
      } else if (activeModal && activeModal.type === "title" && activeModal.id === itemId) {
        // Check if earlier episodes in the same season are still unchecked -> One-Tap Catch Up
        const seasonObj = item.seasons.find((s) => s.season === ep.season);
        if (seasonObj) {
          const priorUnwatched = seasonObj.episodes.filter(
            (e) => e.number < ep.number && !set.has(e.id)
          );
          if (priorUnwatched.length > 0) {
            const first = priorUnwatched[0].code;
            const last = priorUnwatched[priorUnwatched.length - 1].code;
            activeModal.catchUp = {
              season: ep.season,
              upToNumber: ep.number,
              epCode: ep.code,
              rangeLabel: priorUnwatched.length === 1 ? first : `${first}–${last}`,
              idsToMark: priorUnwatched.map((e) => e.id)
            };
          } else {
            activeModal.catchUp = null;
          }
        }
      }
    }

    state.watchedEpisodes[itemId] = Array.from(set);
    saveState();
    renderAll();
  }

  function applyCatchUp(itemId) {
    if (!activeModal || !activeModal.catchUp) return;
    const { idsToMark, rangeLabel } = activeModal.catchUp;
    const set = getWatchedEpSet(itemId);
    idsToMark.forEach((id) => set.add(id));
    state.watchedEpisodes[itemId] = Array.from(set);
    ensureAutoTracked(itemId);
    activeModal.catchUp = null;
    saveState();
    showToast(t("toastCaughtUp", { range: rangeLabel }));
    renderAll();
  }

  function toggleSeasonWatched(itemId, seasonNum) {
    const item = getItem(itemId);
    if (!item) return;
    const seasonObj = item.seasons.find((s) => s.season === seasonNum);
    if (!seasonObj) return;
    const set = getWatchedEpSet(itemId);
    const allWatched = seasonObj.episodes.every((e) => set.has(e.id));

    if (allWatched) {
      seasonObj.episodes.forEach((e) => set.delete(e.id));
    } else {
      seasonObj.episodes.forEach((e) => set.add(e.id));
      ensureAutoTracked(itemId);
    }
    if (activeModal) activeModal.catchUp = null;
    state.watchedEpisodes[itemId] = Array.from(set);
    saveState();
    renderAll();
  }

  /* ========================================================================
     Render: Home Page (Watch Next Carousel + Poster Queue Rail)
     ======================================================================== */

  let selectedWatchNextId = null;

  function pad2(n) {
    return String(Number(n) || 0).padStart(2, "0");
  }

  function isItemUnwatched(item) {
    if (!item) return false;
    if (item.type === "simulizi") {
      return Boolean(getSimuliziProgress(item).nextEp);
    }
    return !isMovieWatched(item.id);
  }

  function getHomeQueueBuckets() {
    const filter = state.homeFilter;
    const trackedItems = state.trackedIds
      .map((id) => getItem(id))
      .filter(Boolean)
      .filter((item) => {
        if (filter === "bongo") return item.type === "bongo";
        if (filter === "simulizi") return item.type === "simulizi";
        return true;
      });

    const unwatched = [];
    const completed = [];
    trackedItems.forEach((item) => {
      if (isItemUnwatched(item)) unwatched.push(item);
      else completed.push(item);
    });
    return { unwatched, completed, all: [...unwatched, ...completed] };
  }

  function getHomeQueueItems() {
    return getHomeQueueBuckets().unwatched;
  }

  function renderHome() {
    const filter = state.homeFilter;
    const { unwatched, all } = getHomeQueueBuckets();

    let html = `
      <div class="segmented-bar" role="tablist" aria-label="Home Filter">
        <button class="segment-btn ${filter === "all" ? "active" : ""}" data-home-filter="all" role="tab" aria-selected="${filter === "all"}">${esc(t("all"))}</button>
        <button class="segment-btn ${filter === "bongo" ? "active" : ""}" data-home-filter="bongo" role="tab" aria-selected="${filter === "bongo"}">${esc(t("bongoMovies"))}</button>
        <button class="segment-btn ${filter === "simulizi" ? "active" : ""}" data-home-filter="simulizi" role="tab" aria-selected="${filter === "simulizi"}">${esc(t("simulizi"))}</button>
      </div>
    `;

    if (all.length === 0) {
      html += `
        <div class="empty-state">
          <div class="empty-state-title">${esc(t("noTrackedTitle"))}</div>
          <div class="empty-state-sub">${esc(t("noTrackedSub"))}</div>
          <button class="btn-primary-pill" style="max-width: 190px; margin-top: 4px;" type="button" data-jump-discover="1">
            ${esc(t("browseDiscover"))}
          </button>
        </div>
      `;
      return html;
    }

    let activeItem = null;
    if (unwatched.length === 0) {
      selectedWatchNextId = null;
      html += `
        <section class="watch-next-stage" aria-label="${esc(t("caughtUpTitle"))}">
          <div class="wn-caught-up">
            <div class="wn-caught-up-icon" aria-hidden="true">${ICONS.check}</div>
            <div class="wn-caught-up-title">${esc(t("caughtUpTitle"))}</div>
            <div class="wn-caught-up-sub">${esc(t("caughtUpSub"))}</div>
            <button class="btn-primary-pill" style="max-width: 190px; margin-top: 6px;" type="button" data-jump-discover="1">
              ${esc(t("browseDiscover"))}
            </button>
          </div>
        </section>
      `;
    } else {
      let activeIdx = unwatched.findIndex((x) => x.id === selectedWatchNextId);
      if (activeIdx < 0) {
        activeIdx = 0;
        selectedWatchNextId = unwatched[0].id;
      }
      activeItem = unwatched[activeIdx];
      const isSimulizi = activeItem.type === "simulizi";
      const prog = isSimulizi ? getSimuliziProgress(activeItem) : null;
      const nextEp = prog ? prog.nextEp : null;

      const playUrl = isSimulizi
        ? (nextEp ? nextEp.playUrl : "#")
        : (activeItem.playUrl || "#");
      const ytId = getYouTubeVideoId(playUrl);
      const thumbSrc = ytId
        ? `https://i.ytimg.com/vi/${ytId}/maxresdefault.jpg`
        : activeItem.poster;

      const codeLabel = isSimulizi
        ? (nextEp ? `S${pad2(nextEp.season)} E${pad2(nextEp.number)}` : t("simuliziTag"))
        : (activeItem.runtime ? `${t("movieTag")} · ${activeItem.runtime}` : t("movieTag"));

      const hasMultiple = unwatched.length > 1;

      html += `
        <section class="watch-next-stage" aria-label="${esc(t("watchNext"))}">
          <div class="watch-next-heading">${esc(t("watchNext"))}</div>

          <div class="watch-next-carousel">
            <button class="wn-arrow-btn" type="button" data-wn-nav="prev" aria-label="Previous" ${!hasMultiple ? "disabled" : ""}>
              ${ICONS.chevronLeft}
            </button>

            <div class="wn-hero-card" id="wn-hero-card" data-open-title="${esc(activeItem.id)}">
              <img class="wn-hero-img" src="${esc(thumbSrc)}"${ytId ? ` data-yt-id="${esc(ytId)}" data-fallback-src="${esc(activeItem.poster)}"` : ""} alt="${esc(activeItem.title)}" />
              <div class="wn-hero-scrim"></div>

              <button class="wn-mark-seen-pill" type="button" data-wn-mark-seen="${esc(activeItem.id)}"${nextEp ? ` data-ep-id="${esc(nextEp.id)}"` : ""} data-stop-prop="1">
                ${ICONS.check}
                <span>${esc(t("markSeen"))}</span>
              </button>

              <a class="wn-play-circle" href="${esc(playUrl)}" target="_blank" rel="noopener noreferrer" data-stop-prop="1" data-play-title="${esc(activeItem.id)}"${nextEp ? ` data-play-season="${nextEp.season}" data-play-ep="${nextEp.number}"` : ""} aria-label="${esc(t("play"))} ${esc(activeItem.title)}">
                ${ICONS.play}
              </a>

              <div class="wn-hero-bottom">
                <span class="wn-ep-code">${esc(codeLabel)}</span>
                <button class="wn-more-btn" type="button" data-open-title="${esc(activeItem.id)}" data-stop-prop="1" aria-label="Details">
                  ${ICONS.moreDots}
                </button>
              </div>
            </div>

            <button class="wn-arrow-btn" type="button" data-wn-nav="next" aria-label="Next" ${!hasMultiple ? "disabled" : ""}>
              ${ICONS.chevronRight}
            </button>
          </div>

          <button class="wn-hero-title" type="button" data-open-title="${esc(activeItem.id)}">
            ${esc(activeItem.title)}
          </button>
        </section>
      `;
    }

    html += `
      <div class="wn-rail" id="wn-rail" role="listbox" aria-label="${esc(t("watchNext"))}">
        ${all
          .map((item) => {
            const unwatchedItem = isItemUnwatched(item);
            const isSelected = Boolean(activeItem && item.id === activeItem.id);
            let countText = "";
            let badgeText = "";
            if (item.type === "simulizi") {
              const p = getSimuliziProgress(item);
              const remaining = Math.max(0, p.total - p.watchedCount);
              countText = remaining > 0 ? t("unwatchedCount", { count: remaining }) : t("watchedLabel");
              badgeText = t("simuliziTag");
            } else {
              countText = isMovieWatched(item.id) ? t("watchedLabel") : t("unwatched");
              badgeText = t("movieTag");
            }
            const clickAttr = unwatchedItem
              ? `data-wn-select="${esc(item.id)}"`
              : `data-open-title="${esc(item.id)}"`;
            return `
              <button class="wn-rail-item ${isSelected ? "active" : ""}" type="button" ${clickAttr} role="option" aria-selected="${isSelected}">
                <span class="wn-rail-count">${esc(countText)}</span>
                <div class="wn-rail-poster">
                  <img src="${esc(item.poster)}" alt="${esc(item.title)}" loading="lazy" />
                  <span class="wn-type-badge">${esc(badgeText)}</span>
                </div>
              </button>
            `;
          })
          .join("")}
      </div>
    `;

    return html;
  }

  /* ========================================================================
     Render: Discover Page
     ======================================================================== */

  function parseCreatedAt(item) {
    const raw = item && (item.createdAt || item.created_at);
    if (!raw) return 0;
    const str = String(raw).trim();
    const iso = str.includes("T") ? str : str.replace(" ", "T") + "Z";
    const ms = Date.parse(iso);
    return Number.isNaN(ms) ? 0 : ms;
  }

  function getCurrentDeviceLabel() {
    const ua = navigator.userAgent || "";
    const isMobile = /Android|iPhone|iPad|iPod|Mobile/i.test(ua);
    let browser = "Browser";
    if (/Edg\//i.test(ua)) browser = "Edge";
    else if (/OPR\//i.test(ua) || /Opera/i.test(ua)) browser = "Opera";
    else if (/Chrome\//i.test(ua) && !/Chromium/i.test(ua)) browser = "Chrome";
    else if (/Firefox\//i.test(ua)) browser = "Firefox";
    else if (/Safari\//i.test(ua) && !/Chrome\//i.test(ua)) browser = "Safari";

    let platform = isMobile ? "Mobile" : "Desktop";
    if (/Windows/i.test(ua)) platform = "Windows";
    else if (/Mac OS X|Macintosh/i.test(ua)) platform = "Mac";
    else if (/Linux/i.test(ua) && !/Android/i.test(ua)) platform = "Linux";
    else if (/Android/i.test(ua)) platform = "Android";
    else if (/iPhone|iPad|iPod/i.test(ua)) platform = "iOS";

    return `${platform} · ${browser}`;
  }

  function renderDiscover() {
    const q = state.searchQuery.trim().toLowerCase();
    const tab = state.discoverTab;

    let filtered = CATALOG.filter((item) => {
      if (tab === "trending" && !q && !item.trending) return false;
      if (tab === "bongo" && item.type !== "bongo") return false;
      if (tab === "simulizi" && item.type !== "simulizi") return false;
      if (q) {
        const hay = `${item.title} ${item.genre} ${item.creator} ${item.type}`.toLowerCase();
        return hay.includes(q);
      }
      return true;
    });

    if (tab === "new" || tab === "bongo" || tab === "simulizi") {
      filtered = [...filtered].sort((a, b) => {
        const timeDiff = parseCreatedAt(b) - parseCreatedAt(a);
        if (timeDiff !== 0) return timeDiff;
        const yearDiff = (Number(b.year) || 0) - (Number(a.year) || 0);
        if (yearDiff !== 0) return yearDiff;
        return String(a.title || "").localeCompare(String(b.title || ""));
      });
    }

    let html = `
      <div class="search-wrap">
        ${ICONS.search}
        <input id="discover-search" class="search-input" type="search" value="${esc(state.searchQuery)}" placeholder="${esc(t("searchPlaceholder"))}" autocomplete="off" />
        ${state.searchQuery ? `<button class="search-clear" id="discover-search-clear" type="button" aria-label="Clear">${ICONS.close}</button>` : ""}
      </div>

      <div class="discover-tabs" role="tablist" aria-label="Discover Categories">
        <button class="discover-tab ${tab === "trending" ? "active" : ""}" data-discover-tab="trending" role="tab" aria-selected="${tab === "trending"}">${esc(t("trending"))}</button>
        <button class="discover-tab ${tab === "new" ? "active" : ""}" data-discover-tab="new" role="tab" aria-selected="${tab === "new"}">${esc(t("newTab"))}</button>
        <button class="discover-tab ${tab === "bongo" ? "active" : ""}" data-discover-tab="bongo" role="tab" aria-selected="${tab === "bongo"}">${esc(t("bongoMovies"))}</button>
        <button class="discover-tab ${tab === "simulizi" ? "active" : ""}" data-discover-tab="simulizi" role="tab" aria-selected="${tab === "simulizi"}">${esc(t("simulizi"))}</button>
      </div>
    `;

    if (filtered.length > 0) {
      html += `<div class="poster-grid">`;
      filtered.forEach((item) => {
        html += `
          <article class="poster-card" data-open-title="${esc(item.id)}">
            <div class="poster-frame">
              <img src="${item.poster}" alt="${esc(item.title)}" loading="lazy" />
              <span class="rating-badge">${formatRating(item.rating)}</span>
            </div>
            <div class="poster-title">${esc(item.title)}</div>
            <div class="poster-genre">${esc(item.genre)}</div>
          </article>
        `;
      });
      html += `</div>`;
    } else {
      html += `
        <div class="empty-state">
          <div class="empty-state-title">${esc(t("noResultsTitle"))}</div>
          <div class="empty-state-sub">${esc(t("noResultsSub"))}</div>
        </div>
      `;
    }

    return html;
  }

  /* ========================================================================
     Render: Profile Page
     ======================================================================== */

  function renderProfile() {
    const stats = getStats();
    const avatarInner = state.user.avatarDataUrl
      ? `<img src="${state.user.avatarDataUrl}" alt="@${esc(state.user.username)}" />`
      : ICONS.user;
    const langLabel = state.prefs.lang === "sw" ? "Swahili" : "Swahili / EN";

    return `
      <section class="profile-card">
        <div class="avatar-circle">${avatarInner}</div>
        <div class="profile-handle">@${esc(state.user.username)}</div>
        <button class="btn-small-pill" type="button" id="btn-open-edit-profile">${esc(t("edit"))}</button>
      </section>

      <section class="stats-grid-2" aria-label="Tracking Stats">
        <div class="stat-tile">
          <div class="stat-value">${stats.trackedCount}</div>
          <div class="stat-label">${esc(t("tracked"))}</div>
        </div>
        <div class="stat-tile">
          <div class="stat-value">${stats.watchedCount}</div>
          <div class="stat-label">${esc(t("watched"))}</div>
        </div>
      </section>

      <div class="section-label">${esc(t("preferences"))}</div>

      <section class="settings-card">
        <div class="settings-row">
          <div class="settings-row-left">
            ${ICONS.bell}
            <span class="settings-row-label">${esc(t("episodeReminders"))}</span>
          </div>
          <button class="toggle-switch" type="button" role="switch" aria-checked="${state.prefs.episodeReminders}" data-toggle-pref="episodeReminders" aria-label="${esc(t("episodeReminders"))}"></button>
        </div>
        <div class="settings-row">
          <div class="settings-row-left">
            ${ICONS.checkCircle}
            <span class="settings-row-label">${esc(t("autoTrackWatched"))}</span>
          </div>
          <button class="toggle-switch" type="button" role="switch" aria-checked="${state.prefs.autoTrackWatched}" data-toggle-pref="autoTrackWatched" aria-label="${esc(t("autoTrackWatched"))}"></button>
        </div>
      </section>

      <section class="settings-card">
        <button class="settings-row" type="button" id="btn-toggle-lang">
          <div class="settings-row-left">
            ${ICONS.globe}
            <span class="settings-row-label">${esc(t("language"))}</span>
          </div>
          <div class="settings-row-right">
            <span>${esc(langLabel)}</span>
            ${ICONS.chevronRight}
          </div>
        </button>
      </section>

      <button class="btn-secondary-pill" type="button" id="btn-open-manage-account">
        ${esc(t("manageAccount"))}
      </button>
    `;
  }

  /* ========================================================================
     Render: Bottom Sheet Modals
     ======================================================================== */

  function renderTitleSheet(modal) {
    const item = getItem(modal.id);
    if (!item) return "";
    const tracked = isTracked(item.id);
    const isSimulizi = item.type === "simulizi";

    let metaLine = "";
    let playLabel = t("playMovie");
    let playUrl = item.playUrl || "";
    let watchedState = false;
    let targetEp = null;

    if (isSimulizi) {
      const seasons = Array.isArray(item.seasons) ? item.seasons : [];
      const seasonCount = seasons.length;
      const seasonWord = seasonCount === 1 ? "Season" : "Seasons";
      metaLine = `${item.year} · ${item.genre.split("·")[0].trim()} · ${seasonCount} ${seasonWord}`;
      const prog = getSimuliziProgress(item);
      watchedState = prog.complete;
      const firstSeason = seasons[0];
      targetEp = prog.nextEp || (firstSeason && firstSeason.episodes && firstSeason.episodes[0]) || null;
      if (targetEp) {
        playLabel = `${t("play")} S${targetEp.season} · ${targetEp.code}`;
        playUrl = targetEp.playUrl || "";
      } else {
        playLabel = t("play");
        playUrl = "";
      }
    } else {
      metaLine = `${item.year} · ${item.genre.split("·")[0].trim()} · ${item.runtime}`;
      watchedState = isMovieWatched(item.id);
    }

    let lowerHtml = "";
    if (isSimulizi) {
      const seasons = Array.isArray(item.seasons) ? item.seasons : [];
      if (seasons.length === 0) {
        lowerHtml = `
          <div class="episodes-header">
            <div class="section-label" style="margin:0;">${esc(t("episodes"))}</div>
          </div>
          <div class="grouped-list">
            <div class="episode-row">
              <div class="episode-info">
                <div class="episode-title" style="color:var(--text-secondary);">No episodes added yet.</div>
              </div>
            </div>
          </div>
        `;
      } else {
        const activeSeason = modal.season || (getSimuliziProgress(item).nextEp ? getSimuliziProgress(item).nextEp.season : seasons[0].season);
        modal.season = activeSeason;
        const seasonObj = seasons.find((s) => s.season === activeSeason) || seasons[0];
        const seasonEps = Array.isArray(seasonObj.episodes) ? seasonObj.episodes : [];
        const watchedSet = getWatchedEpSet(item.id);
        const seasonAllDone = seasonEps.length > 0 && seasonEps.every((e) => watchedSet.has(e.id));

        const seasonOptions = seasons
          .map(
            (s) =>
              `<option value="${s.season}" ${s.season === seasonObj.season ? "selected" : ""}>${esc(t("season"))} ${s.season}</option>`
          )
          .join("");

        let catchUpHtml = "";
        if (modal.catchUp && modal.catchUp.season === seasonObj.season) {
          const cu = modal.catchUp;
          catchUpHtml = `
            <div class="catchup-bar">
              <span class="catchup-text">${esc(t("catchUpPrompt", { range: cu.rangeLabel }))}</span>
              <div class="catchup-actions">
                <button class="catchup-btn primary" type="button" id="btn-catchup-yes">${esc(t("yesCatchUp"))}</button>
                <button class="catchup-btn" type="button" id="btn-catchup-no">${esc(t("justEp", { code: cu.epCode }))}</button>
              </div>
            </div>
          `;
        }

        const epsHtml = seasonEps
          .map((ep) => {
            const isChecked = watchedSet.has(ep.id);
            const ytId = getYouTubeVideoId(ep.playUrl);
            const thumbSrc = ytId
              ? `https://i.ytimg.com/vi/${ytId}/maxresdefault.jpg`
              : item.poster;
            return `
              <div class="episode-row">
                <a class="episode-thumb" href="${esc(ep.playUrl)}" target="_blank" rel="noopener noreferrer" data-play-title="${esc(item.id)}" data-play-season="${ep.season}" data-play-ep="${ep.number}" aria-label="${esc(t("play"))} ${esc(ep.code)}">
                  <img src="${esc(thumbSrc)}"${ytId ? ` data-yt-id="${esc(ytId)}" data-fallback-src="${esc(item.poster)}"` : ""} alt="${esc(ep.code)} · ${esc(ep.title)}" loading="lazy" />
                </a>
                <div class="episode-info">
                  <div class="episode-title">${esc(ep.code)} · ${esc(ep.title)}</div>
                  <div class="episode-dur">${esc(ep.duration)}</div>
                </div>
                <div class="episode-actions">
                  <a class="ep-btn" href="${esc(ep.playUrl)}" target="_blank" rel="noopener noreferrer" data-play-title="${esc(item.id)}" data-play-season="${ep.season}" data-play-ep="${ep.number}" aria-label="${esc(t("play"))} ${esc(ep.code)}">
                    ${ICONS.play}
                  </a>
                  <button class="ep-btn checkbox ${isChecked ? "checked" : ""}" type="button" data-toggle-ep="${esc(ep.id)}" aria-pressed="${isChecked}" aria-label="${esc(ep.code)}">
                    ${ICONS.check}
                  </button>
                </div>
              </div>
            `;
          })
          .join("");

        lowerHtml = `
          <div class="episodes-header">
            <div class="section-label" style="margin:0;">${esc(t("episodes"))}</div>
            <div class="episodes-controls">
              <button class="season-check-btn ${seasonAllDone ? "done" : ""}" type="button" id="btn-mark-season" data-season="${seasonObj.season}">
                ${ICONS.check}
                <span>${esc(seasonAllDone ? t("seasonDone") : t("markSeason"))}</span>
              </button>
              <div class="season-select-wrap">
                <select class="season-select" id="season-select" aria-label="${esc(t("season"))}">
                  ${seasonOptions}
                </select>
                ${ICONS.chevronDown}
              </div>
            </div>
          </div>
          ${catchUpHtml}
          <div class="grouped-list">${epsHtml}</div>
        `;
      }
    } else {
      // Bongo Movie: Creator & Audio details card (no Episodes)
      lowerHtml = `
        <div class="grouped-list">
          <div class="movie-meta-row">
            <span class="movie-meta-key">${esc(t("creator"))}</span>
            <span class="movie-meta-val">${esc(item.creator)}</span>
          </div>
          <div class="movie-meta-row">
            <span class="movie-meta-key">${esc(t("audio"))}</span>
            <span class="movie-meta-val">${esc(item.audio)}</span>
          </div>
        </div>
      `;
    }

    return `
      <div class="sheet-handle"></div>
      <div class="detail-top">
        <div class="detail-poster">
          <img src="${item.poster}" alt="${esc(item.title)}" />
        </div>
        <div class="detail-info">
          <h2 class="detail-title">${esc(item.title)}</h2>
          <div class="detail-meta">${esc(metaLine)}</div>
          <div class="detail-pills">
            <span class="meta-pill rating">${formatRating(item.rating)}</span>
            <span class="meta-pill">${esc(isSimulizi ? t("simuliziBadge") : t("bongoMovieBadge"))}</span>
          </div>
        </div>
        <button class="sheet-close-btn detail-close-float" type="button" data-close-sheet="1" aria-label="Close">
          ${ICONS.close}
        </button>
      </div>

      ${playUrl ? `
      <a class="play-cta" href="${esc(playUrl)}" target="_blank" rel="noopener noreferrer" data-play-title="${esc(item.id)}"${isSimulizi && targetEp ? ` data-play-season="${targetEp.season}" data-play-ep="${targetEp.number}"` : ""}>
        <span style="display:inline-flex;width:14px;height:14px;">${ICONS.play}</span>
        <span>${esc(playLabel)}</span>
        ${ICONS.extArrow}
      </a>` : ""}

      <div class="detail-actions-row">
        <button class="action-btn ${tracked ? "active" : ""}" type="button" id="btn-detail-track">
          ${tracked ? ICONS.check : ICONS.plus}
          <span>${esc(tracked ? t("tracking") : t("track"))}</span>
        </button>
        <button class="action-btn ${watchedState ? "active-blue" : ""}" type="button" id="btn-detail-watched">
          ${ICONS.eye}
          <span>${esc(watchedState ? t("watchedBtn") : t("markWatched"))}</span>
        </button>
      </div>

      <div class="rating-row" aria-label="${esc(t("rateTitle"))}">
        <span class="rating-label">${esc(t("rateTitle"))}</span>
        <div class="rating-stars" role="group" aria-label="${esc(t("rateHint"))}">
          ${[1, 2, 3, 4, 5]
            .map((score) => {
              const active = Number((state.ratings && state.ratings[item.id]) || 0) >= score;
              return `<button class="rating-star-btn ${active ? "active" : ""}" type="button" data-rate-score="${score}" aria-pressed="${active}" aria-label="Rate ${score} out of 5">★</button>`;
            })
            .join("")}
        </div>
      </div>

      <p class="detail-synopsis">${esc(item.synopsis)}</p>

      ${lowerHtml}
    `;
  }

  function renderEditProfileSheet() {
    const avatarInner = state.user.avatarDataUrl
      ? `<img src="${state.user.avatarDataUrl}" alt="@${esc(state.user.username)}" />`
      : ICONS.user;

    return `
      <div class="sheet-handle"></div>
      <div class="sheet-header-row">
        <h2 class="sheet-title">${esc(t("editProfile"))}</h2>
        <button class="sheet-close-btn" type="button" data-close-sheet="1" aria-label="Close">
          ${ICONS.close}
        </button>
      </div>

      <div class="edit-avatar-block">
        <label class="avatar-large-wrap" for="avatar-file-input">
          <div class="avatar-large" id="edit-avatar-preview">${avatarInner}</div>
          <span class="avatar-edit-badge">${ICONS.editSmall}</span>
        </label>
        <input id="avatar-file-input" type="file" accept="image/*" class="hidden" />
        <label class="change-photo-btn" for="avatar-file-input" style="cursor:pointer;">${esc(t("changePhoto"))}</label>
      </div>

      <div class="field-group">
        <label class="field-label" for="edit-username-input">${esc(t("username"))}</label>
        <input id="edit-username-input" class="field-input" type="text" value="${esc(state.user.username)}" maxlength="24" autocomplete="off" autocapitalize="none" spellcheck="false" />
      </div>

      <div class="modal-btn-stack">
        <button class="btn-primary-pill" type="button" id="btn-save-profile">${esc(t("saveChanges"))}</button>
        <button class="btn-secondary-pill muted-text" type="button" data-close-sheet="1">${esc(t("cancel"))}</button>
      </div>
    `;
  }

  function renderManageAccountSheet(modal) {
    const currentDevice = getCurrentDeviceLabel();
    const remoteDevices = Array.isArray(state.devices) && state.devices.length > 0
      ? state.devices
      : [{ label: currentDevice, current: true, meta: t("deviceCurrent") }];
    const activeCount = remoteDevices.length;
    const activeLabel = activeCount === 1
      ? (state.prefs.lang === "sw" ? "1 kiko hewani" : "1 active")
      : (state.prefs.lang === "sw" ? `${activeCount} viko hewani` : `${activeCount} active`);

    const devicesHtml = modal.showDevices
      ? `
        <div class="devices-subpanel">
          ${remoteDevices
            .map(
              (dev) => `
            <div class="device-item">
              <span class="device-name">${esc(dev.label || currentDevice)}</span>
              <span class="device-meta">${esc(dev.current ? t("deviceCurrent") : dev.meta || "")}</span>
            </div>
          `
            )
            .join("")}
        </div>
      `
      : "";

    return `
      <div class="sheet-handle"></div>
      <div class="sheet-header-row">
        <h2 class="sheet-title">${esc(t("manageAccount"))}</h2>
        <button class="sheet-close-btn" type="button" data-close-sheet="1" aria-label="Close">
          ${ICONS.close}
        </button>
      </div>

      <div class="grouped-list">
        <div class="account-row">
          <div class="settings-row-left">
            ${ICONS.mail}
            <span class="settings-row-label">${esc(t("email"))}</span>
          </div>
          <div class="settings-row-right">
            <span>${esc(state.user.email)}</span>
            ${ICONS.lock}
          </div>
        </div>

        <button class="account-row" type="button" id="btn-toggle-devices">
          <div class="settings-row-left">
            ${ICONS.devices}
            <span class="settings-row-label">${esc(t("connectedDevices"))}</span>
          </div>
          <div class="settings-row-right">
            <span>${esc(activeLabel)}</span>
            ${ICONS.chevronRight}
          </div>
        </button>
        ${devicesHtml}
      </div>

      <button class="btn-secondary-pill" type="button" id="btn-sign-out">
        ${esc(t("signOut"))}
      </button>
    `;
  }

  /* ========================================================================
     Master Render & Event Binding
     ======================================================================== */

  function renderNavAndStaticI18n() {
    document.querySelectorAll("[data-i18n]").forEach((el) => {
      el.textContent = t(el.getAttribute("data-i18n"));
    });

    document.querySelectorAll(".nav-item").forEach((btn) => {
      const isCurrent = btn.getAttribute("data-tab") === state.activeTab;
      btn.classList.toggle("active", isCurrent);
      if (isCurrent) {
        btn.setAttribute("aria-current", "page");
      } else {
        btn.removeAttribute("aria-current");
      }
    });

    const authOverlay = document.getElementById("auth-overlay");
    if (authOverlay) {
      authOverlay.classList.toggle("hidden", state.signedIn);
    }
  }

  function renderMain() {
    const main = document.getElementById("main-content");
    if (!main) return;

    const prevSearchFocused =
      document.activeElement && document.activeElement.id === "discover-search";
    const prevSelStart = prevSearchFocused ? document.activeElement.selectionStart : null;

    if (state.activeTab === "home") {
      main.innerHTML = renderHome();
    } else if (state.activeTab === "discover") {
      main.innerHTML = renderDiscover();
    } else {
      main.innerHTML = renderProfile();
    }

    if (prevSearchFocused) {
      const input = document.getElementById("discover-search");
      if (input) {
        input.focus();
        if (prevSelStart !== null) {
          input.setSelectionRange(prevSelStart, prevSelStart);
        }
      }
    }

    attachThumbFallbacks(main);
    bindMainEvents();
  }

  function renderModal() {
    const backdrop = document.getElementById("sheet-backdrop");
    const panel = document.getElementById("sheet-panel");
    if (!backdrop || !panel) return;

    if (!activeModal) {
      backdrop.classList.add("hidden");
      backdrop.setAttribute("aria-hidden", "true");
      panel.innerHTML = "";
      return;
    }

    backdrop.classList.remove("hidden");
    backdrop.setAttribute("aria-hidden", "false");

    if (activeModal.type === "title") {
      panel.innerHTML = renderTitleSheet(activeModal);
    } else if (activeModal.type === "editProfile") {
      panel.innerHTML = renderEditProfileSheet();
    } else if (activeModal.type === "manageAccount") {
      panel.innerHTML = renderManageAccountSheet(activeModal);
    }

    attachThumbFallbacks(panel);
    bindModalEvents();
  }

  function renderAll() {
    renderNavAndStaticI18n();
    renderMain();
    renderModal();
  }

  function openTitleModal(id) {
    const item = getItem(id);
    if (!item) return;
    let initialSeason = 1;
    if (item.type === "simulizi") {
      const seasons = Array.isArray(item.seasons) ? item.seasons : [];
      const prog = getSimuliziProgress(item);
      initialSeason = prog.nextEp
        ? prog.nextEp.season
        : seasons.length > 0
          ? seasons[seasons.length - 1].season
          : 1;
    }
    activeModal = { type: "title", id, season: initialSeason, catchUp: null };
    renderModal();
  }

  function closeModal() {
    activeModal = null;
    renderModal();
  }

  function bindMainEvents() {
    // Home segmented filter
    document.querySelectorAll("[data-home-filter]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.homeFilter = btn.getAttribute("data-home-filter");
        saveState();
        renderMain();
      });
    });

    // Discover underline tabs
    document.querySelectorAll("[data-discover-tab]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.discoverTab = btn.getAttribute("data-discover-tab");
        saveState();
        renderMain();
      });
    });

    // Discover search input
    const searchInput = document.getElementById("discover-search");
    if (searchInput) {
      searchInput.addEventListener("input", (e) => {
        state.searchQuery = e.target.value;
        renderMain();
        clearTimeout(searchLogTimer);
        const trimmed = state.searchQuery.trim();
        if (trimmed.length >= 3) {
          searchLogTimer = setTimeout(() => {
            logAnalyticsEvent({ event_type: "search", search_query: trimmed });
          }, 900);
        }
      });
    }

    const searchClear = document.getElementById("discover-search-clear");
    if (searchClear) {
      searchClear.addEventListener("click", () => {
        state.searchQuery = "";
        renderMain();
      });
    }

    // Stop propagation on Up Next inner action buttons
    document.querySelectorAll("[data-stop-prop]").forEach((el) => {
      el.addEventListener("click", (e) => e.stopPropagation());
    });

    // Watch Next carousel prev/next navigation
    document.querySelectorAll("[data-wn-nav]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const dir = btn.getAttribute("data-wn-nav");
        const queue = getHomeQueueItems();
        if (queue.length < 2) return;
        const curIdx = Math.max(0, queue.findIndex((x) => x.id === selectedWatchNextId));
        const nextIdx = dir === "prev"
          ? (curIdx - 1 + queue.length) % queue.length
          : (curIdx + 1) % queue.length;
        selectedWatchNextId = queue[nextIdx].id;
        renderMain();
        const activeRailEl = document.querySelector(`.wn-rail-item.active`);
        if (activeRailEl) {
          activeRailEl.scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" });
        }
      });
    });

    // Watch Next poster rail selection
    document.querySelectorAll("[data-wn-select]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.getAttribute("data-wn-select");
        if (id === selectedWatchNextId) {
          openTitleModal(id);
          return;
        }
        selectedWatchNextId = id;
        renderMain();
      });
    });

    // Watch Next Mark Seen pill
    document.querySelectorAll("[data-wn-mark-seen]").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        const itemId = btn.getAttribute("data-wn-mark-seen");
        const epId = btn.getAttribute("data-ep-id");
        const item = getItem(itemId);
        if (!item) return;
        if (item.type === "simulizi" && epId) {
          const ep = getAllEpisodes(item).find((x) => x.id === epId);
          if (ep) markEpisodeWatched(itemId, ep, true);
        } else if (item.type === "bongo") {
          toggleMovieWatched(itemId);
        }
      });
    });

    // Watch Next swipe gesture on hero card
    const heroCard = document.getElementById("wn-hero-card");
    if (heroCard) {
      let touchStartX = 0;
      heroCard.addEventListener("touchstart", (e) => {
        if (e.touches && e.touches.length === 1) touchStartX = e.touches[0].clientX;
      }, { passive: true });
      heroCard.addEventListener("touchend", (e) => {
        if (!touchStartX || !e.changedTouches || e.changedTouches.length === 0) return;
        const dx = e.changedTouches[0].clientX - touchStartX;
        touchStartX = 0;
        if (Math.abs(dx) < 42) return;
        const queue = getHomeQueueItems();
        if (queue.length < 2) return;
        const curIdx = Math.max(0, queue.findIndex((x) => x.id === selectedWatchNextId));
        const nextIdx = dx > 0
          ? (curIdx - 1 + queue.length) % queue.length
          : (curIdx + 1) % queue.length;
        selectedWatchNextId = queue[nextIdx].id;
        renderMain();
      }, { passive: true });
    }

    // Quick-check on Home Up Next cards
    document.querySelectorAll("[data-quick-check]").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        const showId = btn.getAttribute("data-quick-check");
        const epId = btn.getAttribute("data-ep-id");
        const show = getItem(showId);
        const ep = getAllEpisodes(show).find((x) => x.id === epId);
        if (ep) markEpisodeWatched(showId, ep, true);
      });
    });

    // Open Title Detail Sheet
    document.querySelectorAll("[data-open-title]").forEach((el) => {
      el.addEventListener("click", () => {
        openTitleModal(el.getAttribute("data-open-title"));
      });
    });

    // Jump to Discover from empty state
    document.querySelectorAll("[data-jump-discover]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.activeTab = "discover";
        saveState();
        renderAll();
      });
    });

    // Profile preferences toggles
    document.querySelectorAll("[data-toggle-pref]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const key = btn.getAttribute("data-toggle-pref");
        state.prefs[key] = !state.prefs[key];
        saveState();
        renderMain();
      });
    });

    // Profile Language switcher
    const langBtn = document.getElementById("btn-toggle-lang");
    if (langBtn) {
      langBtn.addEventListener("click", () => {
        state.prefs.lang = state.prefs.lang === "en" ? "sw" : "en";
        saveState();
        renderAll();
      });
    }

    // Open Edit Profile
    const editBtn = document.getElementById("btn-open-edit-profile");
    if (editBtn) {
      editBtn.addEventListener("click", () => {
        activeModal = { type: "editProfile", pendingAvatar: state.user.avatarDataUrl };
        renderModal();
      });
    }

    // Open Manage Account
    const manageBtn = document.getElementById("btn-open-manage-account");
    if (manageBtn) {
      manageBtn.addEventListener("click", () => {
        activeModal = { type: "manageAccount", showDevices: false };
        renderModal();
      });
    }
  }

  function bindModalEvents() {
    document.querySelectorAll("[data-close-sheet]").forEach((btn) => {
      btn.addEventListener("click", closeModal);
    });

    if (!activeModal) return;

    if (activeModal.type === "title") {
      const item = getItem(activeModal.id);
      if (!item) return;

      const trackBtn = document.getElementById("btn-detail-track");
      if (trackBtn) {
        trackBtn.addEventListener("click", () => toggleTrack(item.id));
      }

      const watchedBtn = document.getElementById("btn-detail-watched");
      if (watchedBtn) {
        watchedBtn.addEventListener("click", () => {
          if (item.type === "simulizi") {
            markAllSimuliziWatched(item);
          } else {
            toggleMovieWatched(item.id);
          }
        });
      }

      const seasonSelect = document.getElementById("season-select");
      if (seasonSelect) {
        seasonSelect.addEventListener("change", (e) => {
          activeModal.season = Number(e.target.value);
          activeModal.catchUp = null;
          renderModal();
        });
      }

      const markSeasonBtn = document.getElementById("btn-mark-season");
      if (markSeasonBtn) {
        markSeasonBtn.addEventListener("click", () => {
          toggleSeasonWatched(item.id, Number(markSeasonBtn.getAttribute("data-season")));
        });
      }

      const catchUpYes = document.getElementById("btn-catchup-yes");
      if (catchUpYes) {
        catchUpYes.addEventListener("click", () => applyCatchUp(item.id));
      }

      const catchUpNo = document.getElementById("btn-catchup-no");
      if (catchUpNo) {
        catchUpNo.addEventListener("click", () => {
          activeModal.catchUp = null;
          renderModal();
        });
      }

      document.querySelectorAll("[data-rate-score]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const score = Number(btn.getAttribute("data-rate-score") || "0");
          if (score < 1 || score > 5) return;
          state.ratings = state.ratings && typeof state.ratings === "object" ? state.ratings : {};
          state.ratings[item.id] = score;
          saveState();
          recordEngagementEvent("rate", item.id, null, { score });
          renderModal();
          showToast(t("toastRated", { score }));
        });
      });

      document.querySelectorAll("[data-toggle-ep]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const epId = btn.getAttribute("data-toggle-ep");
          const ep = getAllEpisodes(item).find((x) => x.id === epId);
          if (ep) markEpisodeWatched(item.id, ep, false);
        });
      });
    } else if (activeModal.type === "editProfile") {
      const usernameInput = document.getElementById("edit-username-input");
      const fileInput = document.getElementById("avatar-file-input");
      const preview = document.getElementById("edit-avatar-preview");
      const saveBtn = document.getElementById("btn-save-profile");

      // Silently enforce no spaces allowed in username
      if (usernameInput) {
        usernameInput.addEventListener("input", (e) => {
          const cleaned = e.target.value.replace(/\s+/g, "").replace(/^@+/, "");
          if (e.target.value !== cleaned) {
            e.target.value = cleaned;
          }
        });
      }

      if (fileInput) {
        fileInput.addEventListener("change", (e) => {
          const file = e.target.files && e.target.files[0];
          if (!file) return;
          const reader = new FileReader();
          reader.onload = () => {
            activeModal.pendingAvatar = String(reader.result || "");
            if (preview && activeModal.pendingAvatar) {
              preview.innerHTML = `<img src="${activeModal.pendingAvatar}" alt="Avatar" />`;
            }
          };
          reader.readAsDataURL(file);
        });
      }

      if (saveBtn) {
        saveBtn.addEventListener("click", () => {
          const cleaned = (usernameInput ? usernameInput.value : "")
            .replace(/\s+/g, "")
            .replace(/^@+/, "")
            .trim();
          if (cleaned) {
            state.user.username = cleaned;
          }
          if (typeof activeModal.pendingAvatar === "string") {
            state.user.avatarDataUrl = activeModal.pendingAvatar;
          }
          saveState();
          closeModal();
          renderMain();
          showToast(t("toastSaved"));
        });
      }
    } else if (activeModal.type === "manageAccount") {
      const devicesBtn = document.getElementById("btn-toggle-devices");
      if (devicesBtn) {
        devicesBtn.addEventListener("click", () => {
          activeModal.showDevices = !activeModal.showDevices;
          renderModal();
        });
      }

      const signOutBtn = document.getElementById("btn-sign-out");
      if (signOutBtn) {
        signOutBtn.addEventListener("click", () => {
          const apiBase = (window.ONASHOO_API_BASE || "").replace(/\/+$/, "");
          const token = getSessionToken();
          if (apiBase && token) {
            fetch(apiBase + "/api/auth/logout", {
              method: "POST",
              headers: { Authorization: "Bearer " + token }
            }).catch(() => {});
          }
          clearTimeout(syncTimer);
          setSessionToken("");
          const currentLang = state.prefs.lang;
          state = createDefaultState();
          state.prefs.lang = currentLang;
          saveState(true);
          closeModal();
          renderAll();
          showToast(t("toastSignedOut"));
        });
      }
    }
  }

  /* ========================================================================
     Global Shell Events & Init
     ======================================================================== */

  function init() {
    // Bottom Navigation
    document.querySelectorAll(".nav-item").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.activeTab = btn.getAttribute("data-tab");
        saveState();
        renderAll();
        window.scrollTo({ top: 0, behavior: "instant" });
      });
    });

    // Backdrop click closes sheet
    const backdrop = document.getElementById("sheet-backdrop");
    if (backdrop) {
      backdrop.addEventListener("click", (e) => {
        if (e.target === backdrop) closeModal();
      });
    }

    // Escape closes sheet
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && activeModal) closeModal();
    });

    // Google-Only Sign-In (Google Identity Services -> Cloudflare Worker /api/auth/google)
    function initGoogleSignIn() {
      const container = document.getElementById("google-signin-container");
      const errEl = document.getElementById("auth-error");
      if (!container) return;

      const clientId = String(window.ONASHOO_GOOGLE_CLIENT_ID || "").trim();
      if (!clientId) {
        if (errEl) {
          errEl.textContent = t("googleNotConfigured");
          errEl.classList.remove("hidden");
        }
        return;
      }

      const mountButton = () => {
        if (!window.google || !window.google.accounts || !window.google.accounts.id) return false;
        window.google.accounts.id.initialize({
          client_id: clientId,
          callback: async (response) => {
            if (!response || !response.credential) return;
            if (errEl) {
              errEl.textContent = "";
              errEl.classList.add("hidden");
            }
            try {
              const apiBase = (window.ONASHOO_API_BASE || "").replace(/\/+$/, "");
              const res = await fetch(apiBase + "/api/auth/google", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  credential: response.credential,
                  language: state.prefs.lang
                })
              });
              const data = await res.json().catch(() => ({}));
              if (!res.ok || !data.ok || !data.token) {
                throw new Error(data.error || t("authErrorNetwork"));
              }
              setSessionToken(data.token);
              applyRemoteUser(data.user, data.expiresAt);
              saveState(true);
              renderAll();
              showToast(t("toastSignedIn"));
            } catch (err) {
              if (errEl) {
                errEl.textContent = err && err.message ? err.message : t("authErrorNetwork");
                errEl.classList.remove("hidden");
              }
            }
          }
        });
        container.innerHTML = "";
        window.google.accounts.id.renderButton(container, {
          theme: "filled_black",
          size: "large",
          shape: "pill",
          text: "continue_with",
          width: 280
        });
        return true;
      };

      if (!mountButton()) {
        let attempts = 0;
        const timer = setInterval(() => {
          attempts += 1;
          if (mountButton() || attempts > 30) {
            clearInterval(timer);
          }
        }, 250);
      }
    }

    initGoogleSignIn();

    renderAll();

    // Verify existing session and hydrate latest user state from Cloudflare D1
    const existingToken = getSessionToken();
    const apiBaseForAuth = (window.ONASHOO_API_BASE || "").replace(/\/+$/, "");
    if (existingToken && apiBaseForAuth) {
      fetch(apiBaseForAuth + "/api/me", {
        headers: { Authorization: "Bearer " + existingToken },
        cache: "no-store"
      })
        .then(async (res) => {
          if (res.status === 401) {
            setSessionToken("");
            const currentLang = state.prefs.lang;
            state = createDefaultState();
            state.prefs.lang = currentLang;
            saveState(true);
            renderAll();
            return;
          }
          if (!res.ok) return;
          const data = await res.json();
          if (data && data.ok && data.user) {
            applyRemoteUser(data.user, data.expiresAt);
            saveState(true);
            renderAll();
          }
        })
        .catch(() => {
          // Keep cached session if offline
        });
    }

    // Global click listener for play analytics tracking
    document.addEventListener("click", (e) => {
      const playLink = e.target && e.target.closest ? e.target.closest("[data-play-title]") : null;
      if (!playLink) return;
      logAnalyticsEvent({
        event_type: "play",
        title_id: playLink.getAttribute("data-play-title") || "",
        season: playLink.getAttribute("data-play-season") ? Number(playLink.getAttribute("data-play-season")) : null,
        episode_number: playLink.getAttribute("data-play-ep") ? Number(playLink.getAttribute("data-play-ep")) : null
      });
    });

    // Sync live catalog from Cloudflare Workers + D1 API
    if (typeof window.ONASHOO_FETCH_LIVE_CATALOG === "function") {
      window
        .ONASHOO_FETCH_LIVE_CATALOG()
        .then((liveCatalog) => {
          if (Array.isArray(liveCatalog)) {
            CATALOG = liveCatalog;
            renderAll();
          }
        })
        .catch(() => {
          // Keep cached catalog if offline
        });
    }
  }

  document.addEventListener("DOMContentLoaded", init);
})();
