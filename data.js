/* ==========================================================================
   Onashoo — Catalog Data & Procedural Matte-Cinematic SVG Posters
   ========================================================================== */

(function () {
  function escXml(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function makePoster({ title, subtitle, c1, c2, accent, motif }) {
    const words = title.toUpperCase().split(" ");
    let line1 = title.toUpperCase();
    let line2 = "";
    if (words.length >= 2 && title.length > 10) {
      const mid = Math.ceil(words.length / 2);
      line1 = words.slice(0, mid).join(" ");
      line2 = words.slice(mid).join(" ");
    }

    let motifSvg = "";
    if (motif === "horizon") {
      motifSvg = `
        <circle cx="150" cy="155" r="56" fill="${accent}" fill-opacity="0.22"/>
        <circle cx="150" cy="155" r="34" fill="${accent}" fill-opacity="0.34"/>
        <path d="M0 245 Q90 215 150 232 T300 225 L300 450 L0 450 Z" fill="#111316" fill-opacity="0.88"/>
        <path d="M142 232 L150 185 L158 232 Z" fill="#d8dadc" fill-opacity="0.75"/>`;
    } else if (motif === "noir") {
      motifSvg = `
        <rect x="44" y="90" width="46" height="190" fill="#0d0f12" fill-opacity="0.65"/>
        <rect x="102" y="64" width="60" height="216" fill="#101318" fill-opacity="0.72"/>
        <rect x="176" y="108" width="76" height="172" fill="#0d0f12" fill-opacity="0.62"/>
        <circle cx="150" cy="158" r="78" fill="${accent}" fill-opacity="0.16"/>
        <ellipse cx="150" cy="212" rx="22" ry="26" fill="#0f1114"/>
        <path d="M108 292 C112 246 188 246 192 292 Z" fill="#0f1114"/>`;
    } else if (motif === "orbit") {
      motifSvg = `
        <circle cx="155" cy="145" r="64" fill="#0c0e11" stroke="${accent}" stroke-opacity="0.45" stroke-width="1.5"/>
        <path d="M98 122 A64 64 0 0 1 208 175 A56 56 0 0 0 98 122 Z" fill="${accent}" fill-opacity="0.4"/>
        <circle cx="72" cy="82" r="2" fill="#d8dadc" fill-opacity="0.7"/>
        <circle cx="228" cy="96" r="1.6" fill="#d8dadc" fill-opacity="0.6"/>
        <circle cx="240" cy="210" r="2" fill="#d8dadc" fill-opacity="0.5"/>
        <path d="M0 285 Q150 250 300 285 L300 450 L0 450 Z" fill="#0f1114"/>`;
    } else if (motif === "neon") {
      motifSvg = `
        <line x1="20" y1="90" x2="280" y2="90" stroke="${accent}" stroke-opacity="0.28" stroke-width="1"/>
        <line x1="20" y1="145" x2="280" y2="145" stroke="${accent}" stroke-opacity="0.18" stroke-width="1"/>
        <polygon points="150,74 226,204 74,204" fill="none" stroke="${accent}" stroke-opacity="0.42" stroke-width="2"/>
        <circle cx="150" cy="162" r="32" fill="${accent}" fill-opacity="0.24"/>`;
    } else {
      motifSvg = `
        <circle cx="150" cy="150" r="72" fill="${accent}" fill-opacity="0.18"/>
        <path d="M0 260 Q75 220 150 255 T300 245 L300 450 L0 450 Z" fill="#0f1114" fill-opacity="0.88"/>
        <path d="M60 255 L110 155 L160 255 Z" fill="#13161b" fill-opacity="0.75"/>
        <path d="M135 255 L195 135 L255 255 Z" fill="#0d0f12" fill-opacity="0.85"/>`;
    }

    const titleY1 = line2 ? 356 : 374;
    const titleBlock = line2
      ? `<text x="150" y="${titleY1}" text-anchor="middle" fill="#e6e8ea" font-family="Inter, sans-serif" font-size="25" font-weight="800" letter-spacing="1.4">${escXml(line1)}</text>
         <text x="150" y="${titleY1 + 28}" text-anchor="middle" fill="#e6e8ea" font-family="Inter, sans-serif" font-size="25" font-weight="800" letter-spacing="1.4">${escXml(line2)}</text>`
      : `<text x="150" y="${titleY1}" text-anchor="middle" fill="#e6e8ea" font-family="Inter, sans-serif" font-size="26" font-weight="800" letter-spacing="1.4">${escXml(line1)}</text>`;

    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 450" width="300" height="450">
      <defs>
        <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="${c1}"/>
          <stop offset="100%" stop-color="${c2}"/>
        </linearGradient>
        <linearGradient id="fade" x1="0" y1="0" x2="0" y2="1">
          <stop offset="35%" stop-color="#121417" stop-opacity="0"/>
          <stop offset="100%" stop-color="#0d0e10" stop-opacity="0.96"/>
        </linearGradient>
      </defs>
      <rect width="300" height="450" fill="url(#bg)"/>
      ${motifSvg}
      <rect width="300" height="450" fill="url(#fade)"/>
      ${titleBlock}
      <text x="150" y="410" text-anchor="middle" fill="#9ea3a9" font-family="Inter, sans-serif" font-size="11.5" font-weight="600" letter-spacing="2.2">${escXml(subtitle.toUpperCase())}</text>
    </svg>`;

    return "data:image/svg+xml;charset=UTF-8," + encodeURIComponent(svg);
  }

  function buildEpisodes(showSlug, seasonNum, titles) {
    return titles.map((t, idx) => {
      const epNum = idx + 1;
      const code = `E${String(epNum).padStart(2, "0")}`;
      const q = encodeURIComponent(`${showSlug} season ${seasonNum} episode ${epNum}`);
      return {
        id: `s${seasonNum}e${epNum}`,
        season: seasonNum,
        number: epNum,
        code,
        title: t,
        duration: `${38 + ((epNum * 7) % 14)}m`,
        playUrl: `https://www.youtube.com/results?search_query=${q}`
      };
    });
  }

  const NIGHTFALL_S1 = buildEpisodes("Nightfall Simulizi", 1, [
    "Harbor Lights",
    "Broken Signal",
    "The Ferryman",
    "Silent Docks",
    "Cold Ledger",
    "Kariakoo Mist",
    "Paper Trail",
    "Crossfire",
    "Night Shift",
    "False Alibi",
    "Glass Pier",
    "Undercurrent",
    "Midnight Call",
    "Shadows in the Port",
    "The Silent Witness",
    "Zero Tide"
  ]);

  const NIGHTFALL_S2 = buildEpisodes("Nightfall Simulizi", 2, [
    "Low Tide",
    "Second Witness",
    "Harbor Watch",
    "Shadows in the Port",
    "The Silent Witness",
    "Final Mooring"
  ]);

  const DETECTIVE_S1 = buildEpisodes("Gritty Detective Simulizi", 1, [
    "Case One",
    "Rain on Samora",
    "Missing Reel",
    "Third Floor",
    "Dust & Ink",
    "Night Desk",
    "The Informant",
    "Last Train",
    "Closed File",
    "Cold Verdict"
  ]);

  const SIRI_S1 = buildEpisodes("Siri ya Bandari Simulizi", 1, [
    "Mwanzo wa Safari",
    "Barua ya Siri",
    "Kivuli cha Usiku",
    "Mlango wa Nyuma",
    "Sauti ya Bahari",
    "Shahidi wa Kwanza",
    "Kumbukumbu",
    "Mtego",
    "Ukweli Mchungu",
    "Hukumu"
  ]);

  const KIVULI_S1 = buildEpisodes("Kivuli cha Mji Simulizi", 1, [
    "Mtaa wa Kati",
    "Taa za Usiku",
    "Ahadi",
    "Kosa Moja",
    "Safari Fupi",
    "Siri ya Familia",
    "Mwisho wa Njia",
    "Mwanga Mpya"
  ]);

  const NURU_S1 = buildEpisodes("Nuru ya Usiku Simulizi", 1, [
    "Usiku wa Kwanza",
    "Ndoto",
    "Kioo",
    "Sauti Kimya",
    "Njia Panda",
    "Asubuhi Njema"
  ]);

  window.ONASHOO_CATALOG = [
    {
      id: "the-horizon",
      title: "The Horizon",
      type: "bongo",
      genre: "Sci-Fi · Thriller",
      year: 2025,
      runtime: "2h 14m",
      rating: "8.8",
      trending: true,
      creator: "Juma K. Mussa",
      audio: "Swahili · EN",
      playUrl: "https://www.youtube.com/results?search_query=The+Horizon+Bongo+Movie",
      synopsis:
        "After a distress signal echoes from beyond the reef, a young navigator leads an unlikely crew across uncharted waters to uncover the truth.",
      poster: makePoster({
        title: "The Horizon",
        subtitle: "Bongo Movie",
        c1: "#25313d",
        c2: "#16191d",
        accent: "#6ea4d8",
        motif: "horizon"
      })
    },
    {
      id: "nightfall",
      title: "Nightfall",
      type: "simulizi",
      genre: "Thriller · Mystery",
      year: 2025,
      rating: "8.5",
      trending: true,
      creator: "Salma R. Kondo",
      audio: "Swahili · EN",
      synopsis:
        "When a midnight disappearance shakes the city, a relentless investigator uncovers a tangled web of secrets hidden beneath the harbor.",
      seasons: [
        { season: 1, episodes: NIGHTFALL_S1 },
        { season: 2, episodes: NIGHTFALL_S2 }
      ],
      poster: makePoster({
        title: "Nightfall",
        subtitle: "Simulizi",
        c1: "#1d2733",
        c2: "#131518",
        accent: "#5386ba",
        motif: "noir"
      })
    },
    {
      id: "echoes",
      title: "Echoes",
      type: "bongo",
      genre: "Fantasy · Drama",
      year: 2025,
      runtime: "1h 58m",
      rating: "9.1",
      trending: true,
      creator: "Neema L. Bakari",
      audio: "Swahili",
      playUrl: "https://www.youtube.com/results?search_query=Echoes+Bongo+Movie",
      synopsis:
        "A coastal musician discovers an heirloom drum whose rhythms awaken memories from generations past, forcing her to choose between legacy and freedom.",
      poster: makePoster({
        title: "Echoes",
        subtitle: "Bongo Movie",
        c1: "#332a24",
        c2: "#16171a",
        accent: "#c49a6c",
        motif: "mountain"
      })
    },
    {
      id: "cyberpunk-drama",
      title: "Cyberpunk",
      type: "bongo",
      genre: "Drama · Action",
      year: 2026,
      runtime: "2h 05m",
      rating: "8.9",
      trending: true,
      creator: "Baraka M. Omari",
      audio: "Swahili · EN",
      playUrl: "https://www.youtube.com/results?search_query=Cyberpunk+Bongo+Movie",
      synopsis:
        "In a rain-slicked future Dar es Salaam, a courier intercepts an encrypted memory drive that puts every syndicate in the city on her trail.",
      poster: makePoster({
        title: "Cyberpunk",
        subtitle: "Bongo Movie",
        c1: "#272336",
        c2: "#14161a",
        accent: "#8879b8",
        motif: "neon"
      })
    },
    {
      id: "gritty-detective",
      title: "Gritty Detective",
      type: "simulizi",
      genre: "Crime · Drama",
      year: 2025,
      rating: "8.3",
      trending: true,
      creator: "Hassan T. Mbwana",
      audio: "Swahili",
      synopsis:
        "A veteran detective nearing retirement reopens a decade-old cold case when a familiar signature appears across three downtown precincts.",
      seasons: [{ season: 1, episodes: DETECTIVE_S1 }],
      poster: makePoster({
        title: "Gritty Detective",
        subtitle: "Simulizi",
        c1: "#2b2a25",
        c2: "#151618",
        accent: "#9ca396",
        motif: "noir"
      })
    },
    {
      id: "outer-space",
      title: "Outer Space",
      type: "bongo",
      genre: "Sci-Fi · Adventure",
      year: 2026,
      runtime: "2h 09m",
      rating: "9.0",
      trending: true,
      creator: "Amina S. Lyimo",
      audio: "Swahili · EN",
      playUrl: "https://www.youtube.com/results?search_query=Outer+Space+Bongo+Movie",
      synopsis:
        "Stranded aboard an orbital relay station, an engineer races to restore contact with ground control before the station slips out of orbit.",
      poster: makePoster({
        title: "Outer Space",
        subtitle: "Bongo Movie",
        c1: "#1a2430",
        c2: "#101215",
        accent: "#729ac2",
        motif: "orbit"
      })
    },
    {
      id: "siri-ya-bandari",
      title: "Siri ya Bandari",
      type: "simulizi",
      genre: "Drama · Thriller",
      year: 2026,
      rating: "8.7",
      trending: true,
      creator: "Rehema J. Msangi",
      audio: "Swahili",
      synopsis:
        "When a cargo ship vanishes outside the harbor, two siblings follow a trail of coded letters that threatens to expose their own family.",
      seasons: [{ season: 1, episodes: SIRI_S1 }],
      poster: makePoster({
        title: "Siri ya Bandari",
        subtitle: "Simulizi",
        c1: "#1f2e38",
        c2: "#141618",
        accent: "#5e93b8",
        motif: "horizon"
      })
    },
    {
      id: "machozi-ya-dhahabu",
      title: "Machozi ya Dhahabu",
      type: "bongo",
      genre: "Drama · Romance",
      year: 2025,
      runtime: "1h 46m",
      rating: "8.4",
      trending: false,
      creator: "Kelvin D. Mushi",
      audio: "Swahili",
      playUrl: "https://www.youtube.com/results?search_query=Machozi+ya+Dhahabu+Bongo+Movie",
      synopsis:
        "An ambitious goldsmith returns home after five years abroad only to find his family's workshop entangled in a rival's debt.",
      poster: makePoster({
        title: "Machozi ya Dhahabu",
        subtitle: "Bongo Movie",
        c1: "#362e22",
        c2: "#161718",
        accent: "#c2a16b",
        motif: "mountain"
      })
    },
    {
      id: "kivuli-cha-mji",
      title: "Kivuli cha Mji",
      type: "simulizi",
      genre: "Crime · Mystery",
      year: 2026,
      rating: "8.6",
      trending: false,
      creator: "Iddi N. Kessy",
      audio: "Swahili",
      synopsis:
        "A late-night radio host starts receiving anonymous callers who predict downtown events hours before they happen.",
      seasons: [{ season: 1, episodes: KIVULI_S1 }],
      poster: makePoster({
        title: "Kivuli cha Mji",
        subtitle: "Simulizi",
        c1: "#23262c",
        c2: "#141517",
        accent: "#8d99a6",
        motif: "noir"
      })
    },
    {
      id: "safari-ya-pwani",
      title: "Safari ya Pwani",
      type: "bongo",
      genre: "Adventure · Comedy",
      year: 2025,
      runtime: "1h 52m",
      rating: "8.2",
      trending: false,
      creator: "Zainab H. Mwinyi",
      audio: "Swahili",
      playUrl: "https://www.youtube.com/results?search_query=Safari+ya+Pwani+Bongo+Movie",
      synopsis:
        "Three childhood friends set off on a chaotic coastal road trip from Bagamoyo to Tanga to deliver a wedding ring before sundown.",
      poster: makePoster({
        title: "Safari ya Pwani",
        subtitle: "Bongo Movie",
        c1: "#1f3033",
        c2: "#141618",
        accent: "#6aa6ad",
        motif: "horizon"
      })
    },
    {
      id: "nuru-ya-usiku",
      title: "Nuru ya Usiku",
      type: "simulizi",
      genre: "Drama · Family",
      year: 2025,
      rating: "8.4",
      trending: false,
      creator: "Mariam A. Juma",
      audio: "Swahili",
      synopsis:
        "Inside a bustling neighborhood clinic, a young doctor balances night shifts, community secrets, and her own quiet ambitions.",
      seasons: [{ season: 1, episodes: NURU_S1 }],
      poster: makePoster({
        title: "Nuru ya Usiku",
        subtitle: "Simulizi",
        c1: "#252932",
        c2: "#141518",
        accent: "#7c94b3",
        motif: "orbit"
      })
    },
    {
      id: "mtego-wa-moyo",
      title: "Mtego wa Moyo",
      type: "bongo",
      genre: "Thriller · Romance",
      year: 2026,
      runtime: "1h 55m",
      rating: "8.6",
      trending: false,
      creator: "Denis P. Shirima",
      audio: "Swahili · EN",
      playUrl: "https://www.youtube.com/results?search_query=Mtego+wa+Moyo+Bongo+Movie",
      synopsis:
        "A quiet architect agrees to design a secluded cliffside villa, unaware that his client is hiding a past tied to his own.",
      poster: makePoster({
        title: "Mtego wa Moyo",
        subtitle: "Bongo Movie",
        c1: "#2e2428",
        c2: "#151618",
        accent: "#ad7b88",
        motif: "neon"
      })
    }
  ];

  /* ========================================================================
     Cloudflare Workers + D1 Live API Connector
     Set ONASHOO_API_BASE to your deployed Worker URL (e.g. https://onashoo-api.<subdomain>.workers.dev)
     ======================================================================== */

  const API_BASE = "https://onashoo-api.1archarisma.workers.dev";
  const LIVE_CACHE_KEY = "onashoo_live_catalog_d1_v1";

  const FALLBACK_PALETTES = [
    { c1: "#25313d", c2: "#16191d", accent: "#6ea4d8", motif: "horizon" },
    { c1: "#1d2733", c2: "#131518", accent: "#5386ba", motif: "noir" },
    { c1: "#332a24", c2: "#16171a", accent: "#c49a6c", motif: "mountain" },
    { c1: "#272336", c2: "#14161a", accent: "#8879b8", motif: "neon" },
    { c1: "#1a2430", c2: "#101215", accent: "#729ac2", motif: "orbit" }
  ];

  function hashIndex(str, len) {
    let h = 0;
    for (let i = 0; i < str.length; i++) {
      h = (h * 31 + str.charCodeAt(i)) >>> 0;
    }
    return h % len;
  }

  function hydrateCatalogItem(item) {
    const palette = FALLBACK_PALETTES[hashIndex(item.id || "x", FALLBACK_PALETTES.length)];
    const posterUrl = item.posterUrl ? String(item.posterUrl).trim() : "";
    return {
      ...item,
      rating:
        item.rating !== null && item.rating !== undefined
          ? String(item.rating).trim()
          : "",
      poster:
        posterUrl ||
        makePoster({
          title: item.title || "Untitled",
          subtitle: item.type === "simulizi" ? "Simulizi" : "Bongo Movie",
          ...palette
        })
    };
  }

  window.ONASHOO_API_BASE = API_BASE;
  window.ONASHOO_GOOGLE_CLIENT_ID = "PASTE_YOUR_CLIENT_ID_HERE.apps.googleusercontent.com"; // Paste your Google OAuth 2.0 Web Client ID here

  window.ONASHOO_GET_CACHED_CATALOG = function () {
    if (!API_BASE) return null;
    try {
      const raw = localStorage.getItem(LIVE_CACHE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : null;
    } catch {
      return null;
    }
  };

  window.ONASHOO_FETCH_LIVE_CATALOG = async function () {
    if (!API_BASE) return null;
    const res = await fetch(API_BASE.replace(/\/+$/, "") + "/api/catalog", {
      cache: "no-store"
    });
    if (!res.ok) throw new Error("Catalog API failed: " + res.status);
    const data = await res.json();
    const rows = Array.isArray(data && data.catalog) ? data.catalog : [];
    const hydrated = rows.map(hydrateCatalogItem);
    try {
      localStorage.setItem(LIVE_CACHE_KEY, JSON.stringify(hydrated));
    } catch {
      // Ignore storage quota errors
    }
    return hydrated;
  };

  window.ONASHOO_LOG_EVENT = function (payload) {
    if (!API_BASE || !payload || !payload.event_type) return;
    const endpoint = API_BASE.replace(/\/+$/, "") + "/api/events";
    const headers = { "Content-Type": "application/json" };
    try {
      const token = localStorage.getItem("onashoo_session_token");
      if (token) headers.Authorization = "Bearer " + token;
    } catch {
      // Ignore storage errors
    }
    fetch(endpoint, {
      method: "POST",
      headers,
      body: JSON.stringify(payload),
      keepalive: true
    }).catch(() => {});
  };
})();
