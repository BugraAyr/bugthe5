/* Shared data store, CSV/ZIP parser, Demo dataset & optional TMDB enrichment */
(function (window) {
  const DB_NAME = 'lbxd_stats_studio_v1';
  const DB_VERSION = 1;
  const STORE_DATA = 'datasets';
  const STORE_TMDB = 'tmdb_cache';
  const SETTINGS_KEY = 'lbxd_stats_settings_v1';

  const DEFAULT_SETTINGS = {
    profileName: 'Buğra',
    letterboxdUsername: 'Bugthe',
    autoSyncRss: true,
    cinemaTags: 'paribu, cineverse, cinetime, cinemapink, sinema, cinema, theater, theatre, imax, dolby, gold-class, eff',
    streamTags: 'stream, netflix, mubi, prime, apple, disney, hbo, max, hulu, criterion, blu-ray, bluray, dvd',
    plexTags: 'plex, jellyfin, local, nas, kodi',
    tmdbApiKey: ''
  };

  function getSettings() {
    try {
      const saved = JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}');
      const merged = { ...DEFAULT_SETTINGS, ...saved };
      if (merged.cinemaTags && !merged.cinemaTags.toLowerCase().includes('cinetime')) {
        merged.cinemaTags = DEFAULT_SETTINGS.cinemaTags;
      }
      return merged;
    } catch {
      return { ...DEFAULT_SETTINGS };
    }
  }

  function saveSettings(next) {
    const merged = { ...getSettings(), ...next };
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(merged));
    return merged;
  }

  function openDB() {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_DATA)) db.createObjectStore(STORE_DATA);
        if (!db.objectStoreNames.contains(STORE_TMDB)) db.createObjectStore(STORE_TMDB);
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  async function idbGet(store, key) {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(store, 'readonly');
      const req = tx.objectStore(store).get(key);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  async function idbSet(store, key, val) {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(store, 'readwrite');
      const req = tx.objectStore(store).put(val, key);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  }

  async function idbDel(store, key) {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(store, 'readwrite');
      const req = tx.objectStore(store).delete(key);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  }

  /* RFC-4180 CSV parser */
  function parseCSV(text) {
    if (!text) return [];
    const clean = text.replace(/^\uFEFF/, '');
    const rows = [];
    let row = [];
    let cell = '';
    let inQuotes = false;

    for (let i = 0; i < clean.length; i++) {
      const ch = clean[i];
      const next = clean[i + 1];
      if (inQuotes) {
        if (ch === '"' && next === '"') {
          cell += '"';
          i++;
        } else if (ch === '"') {
          inQuotes = false;
        } else {
          cell += ch;
        }
      } else {
        if (ch === '"') {
          inQuotes = true;
        } else if (ch === ',') {
          row.push(cell);
          cell = '';
        } else if (ch === '\r' && next === '\n') {
          row.push(cell);
          rows.push(row);
          row = [];
          cell = '';
          i++;
        } else if (ch === '\n' || ch === '\r') {
          row.push(cell);
          rows.push(row);
          row = [];
          cell = '';
        } else {
          cell += ch;
        }
      }
    }
    if (cell.length > 0 || row.length > 0) {
      row.push(cell);
      rows.push(row);
    }
    if (!rows.length) return [];
    const headers = rows[0].map(h => h.trim());
    const out = [];
    for (let r = 1; r < rows.length; r++) {
      const vals = rows[r];
      if (vals.length === 1 && !vals[0].trim()) continue;
      const obj = {};
      for (let c = 0; c < headers.length; c++) {
        obj[headers[c]] = (vals[c] ?? '').trim();
      }
      out.push(obj);
    }
    return out;
  }

  function splitTags(tagStr) {
    if (!tagStr) return [];
    return tagStr.split(',').map(t => t.trim()).filter(Boolean);
  }

  function parseCSVList(val) {
    return (val || '').split(',').map(s => s.trim().toLowerCase()).filter(Boolean);
  }

  function classifyVenue(tags, settings) {
    const s = settings || getSettings();
    const cinemaSet = parseCSVList(s.cinemaTags);
    const streamSet = parseCSVList(s.streamTags);
    const plexSet = parseCSVList(s.plexTags);
    const lowerTags = (tags || []).map(t => t.toLowerCase());

    if (lowerTags.some(t => cinemaSet.some(k => t === k || t.includes(k)))) return 'cinema';
    if (lowerTags.some(t => plexSet.some(k => t === k || t.includes(k)))) return 'plex';
    if (lowerTags.some(t => streamSet.some(k => t === k || t.includes(k)))) return 'stream';
    // Sinema etiketi yoksa varsayılan olarak stream say
    return 'stream';
  }

  const VENUE_META = {
    cinema: { label: 'Cinema', emoji: '🍿', color: '#00C030' },
    stream: { label: 'Stream', emoji: '💳', color: '#40BCF4' },
    plex: { label: 'Plex / Local', emoji: '🌐', color: '#FF8000' },
    other: { label: 'Other', emoji: '🎬', color: '#8b949e' }
  };

  function filmKey(name, year) {
    return `${(name || '').toLowerCase().trim()}__${year || ''}`;
  }

  /* Import Letterboxd ZIP or CSV file list */
  async function importFiles(fileList) {
    const files = Array.from(fileList || []);
    const texts = {};
    const listFiles = [];

    for (const file of files) {
      const lower = file.name.toLowerCase();
      if (lower.endsWith('.zip')) {
        if (!window.JSZip) {
          throw new Error('JSZip failed to load. Please check your internet connection or upload individual CSV files.');
        }
        const zip = await window.JSZip.loadAsync(file);
        for (const [path, entry] of Object.entries(zip.files)) {
          if (entry.dir) continue;
          const p = path.toLowerCase();
          if (p.endsWith('/diary.csv') || p === 'diary.csv') texts.diary = await entry.async('string');
          else if (p.endsWith('/watched.csv') || p === 'watched.csv') texts.watched = await entry.async('string');
          else if (p.endsWith('/ratings.csv') || p === 'ratings.csv') texts.ratings = await entry.async('string');
          else if (p.endsWith('/watchlist.csv') || p === 'watchlist.csv') texts.watchlist = await entry.async('string');
          else if (p.endsWith('/reviews.csv') || p === 'reviews.csv') texts.reviews = await entry.async('string');
          else if (p.endsWith('likes/films.csv')) texts.likes = await entry.async('string');
          else if (p.endsWith('/profile.csv') || p === 'profile.csv') texts.profile = await entry.async('string');
          else if (p.includes('lists/') && p.endsWith('.csv') && !p.includes('deleted/')) {
            const name = path.split('/').pop().replace(/\.csv$/i, '').replace(/[-_]+/g, ' ');
            listFiles.push({ name, text: await entry.async('string') });
          }
        }
      } else if (lower.endsWith('.csv')) {
        const content = await file.text();
        if (lower.includes('diary')) texts.diary = content;
        else if (lower.includes('watched')) texts.watched = content;
        else if (lower.includes('rating')) texts.ratings = content;
        else if (lower.includes('watchlist')) texts.watchlist = content;
        else if (lower.includes('review')) texts.reviews = content;
        else if (lower.includes('films')) texts.likes = content;
        else if (lower.includes('profile')) texts.profile = content;
      }
    }

    if (!texts.diary && !texts.watched && !texts.ratings) {
      throw new Error('Could not find diary.csv, watched.csv, or ratings.csv in the uploaded files.');
    }

    const ratingsMap = new Map();
    parseCSV(texts.ratings).forEach(r => {
      const rating = parseFloat(r.Rating);
      if (!isNaN(rating)) ratingsMap.set(filmKey(r.Name, r.Year), rating);
    });

    const likesSet = new Set();
    parseCSV(texts.likes).forEach(r => likesSet.add(filmKey(r.Name, r.Year)));

    const reviewsMap = new Map();
    parseCSV(texts.reviews).forEach(r => {
      const k = filmKey(r.Name, r.Year);
      reviewsMap.set(k, (r.Review || '').trim());
    });

    const diary = parseCSV(texts.diary).map(r => {
      const name = r.Name || '';
      const year = parseInt(r.Year, 10) || null;
      const k = filmKey(name, year);
      const rating = r.Rating !== '' ? parseFloat(r.Rating) : (ratingsMap.get(k) ?? null);
      const watchedDate = r['Watched Date'] || r.Date || '';
      const tags = splitTags(r.Tags);
      return {
        name,
        year,
        uri: r['Letterboxd URI'] || '',
        date: watchedDate,
        loggedDate: r.Date || watchedDate,
        rating: isNaN(rating) ? null : rating,
        rewatch: (r.Rewatch || '').toLowerCase() === 'yes',
        tags,
        liked: likesSet.has(k),
        reviewed: reviewsMap.has(k) && reviewsMap.get(k).length > 0
      };
    }).filter(d => d.name && /^\d{4}-\d{2}-\d{2}$/.test(d.date));

    const watched = parseCSV(texts.watched).map(r => {
      const name = r.Name || '';
      const year = parseInt(r.Year, 10) || null;
      const k = filmKey(name, year);
      return {
        name,
        year,
        uri: r['Letterboxd URI'] || '',
        date: r.Date || '',
        rating: ratingsMap.get(k) ?? null
      };
    }).filter(w => w.name);

    const watchlist = parseCSV(texts.watchlist).map(r => ({
      name: r.Name || '',
      year: parseInt(r.Year, 10) || null,
      uri: r['Letterboxd URI'] || '',
      date: r.Date || ''
    })).filter(w => w.name);

    const lists = listFiles.map(lf => {
      const rows = parseCSV(lf.text);
      let title = lf.name;
      const films = [];
      let headerFound = false;
      rows.forEach(r => {
        const vals = Object.values(r);
        if (r.Name) {
          films.push({ name: r.Name, year: parseInt(r.Year, 10) || null, uri: r.URL || r['Letterboxd URI'] || '' });
          headerFound = true;
        } else if (!headerFound && vals[1]) {
          title = vals[1];
        }
      });
      // Fallback parse for Letterboxd list CSVs that have metadata header rows
      if (!films.length) {
        const lines = lf.text.split(/\r?\n/);
        const idx = lines.findIndex(l => l.startsWith('Position,Name,Year'));
        if (idx >= 0) {
          const parsed = parseCSV(lines.slice(idx).join('\n'));
          parsed.forEach(r => {
            if (r.Name) films.push({ name: r.Name, year: parseInt(r.Year, 10) || null, uri: r.URL || '' });
          });
        }
      }
      return { name: title, films };
    }).filter(l => l.films.length >= 2);

    const profileRows = parseCSV(texts.profile);
    let profileName = getSettings().profileName;
    if (profileRows.length && profileRows[0].Username) {
      profileName = profileRows[0]['Given Name'] || profileRows[0].Username;
      saveSettings({ profileName, letterboxdUsername: profileRows[0].Username });
    }

    const dataset = {
      isDemo: false,
      zipImported: true,
      importedAt: new Date().toISOString(),
      profileName,
      diary,
      watched,
      watchlist,
      lists
    };
    await idbSet(STORE_DATA, 'active', dataset);
    return dataset;
  }

  /* Seeded PRNG for deterministic, realistic demo data */
  function mulberry32(a) {
    return function () {
      let t = a += 0x6D2B79F5;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function buildDemoDataset() {
    const rand = mulberry32(20261219);
    const catalog = [
      ['Oppenheimer', 2023, 180, 'Christopher Nolan', 'Drama, History', 'USA', 'English', 8.1],
      ['Dune: Part Two', 2024, 166, 'Denis Villeneuve', 'Sci-Fi, Adventure', 'USA', 'English', 8.3],
      ['Past Lives', 2023, 106, 'Celine Song', 'Drama, Romance', 'USA', 'English', 7.8],
      ['Anatomy of a Fall', 2023, 151, 'Justine Triet', 'Drama, Thriller', 'France', 'French', 7.7],
      ['Poor Things', 2023, 141, 'Yorgos Lanthimos', 'Comedy, Sci-Fi', 'Ireland', 'English', 7.8],
      ['The Zone of Interest', 2023, 105, 'Jonathan Glazer', 'Drama, History', 'UK', 'German', 7.4],
      ['Parasite', 2019, 132, 'Bong Joon-ho', 'Thriller, Drama', 'South Korea', 'Korean', 8.5],
      ['In the Mood for Love', 2000, 98, 'Wong Kar-wai', 'Romance, Drama', 'Hong Kong', 'Cantonese', 8.1],
      ['Mulholland Drive', 2001, 147, 'David Lynch', 'Mystery, Thriller', 'USA', 'English', 7.8],
      ['Aftersun', 2022, 102, 'Charlotte Wells', 'Drama', 'UK', 'English', 7.7],
      ['Perfect Days', 2023, 124, 'Wim Wenders', 'Drama', 'Japan', 'Japanese', 7.9],
      ['Anora', 2024, 139, 'Sean Baker', 'Comedy, Drama', 'USA', 'English', 7.5],
      ['The Brutalist', 2024, 215, 'Brady Corbet', 'Drama', 'USA', 'English', 7.9],
      ['Challengers', 2024, 131, 'Luca Guadagnino', 'Drama, Romance', 'USA', 'English', 7.1],
      ['The Substance', 2024, 141, 'Coralie Fargeat', 'Horror, Sci-Fi', 'France', 'English', 7.3],
      ['Conclave', 2024, 120, 'Edward Berger', 'Thriller, Drama', 'UK', 'English', 7.4],
      ['Heat', 1995, 170, 'Michael Mann', 'Crime, Action', 'USA', 'English', 7.9],
      ['Blade Runner 2049', 2017, 164, 'Denis Villeneuve', 'Sci-Fi, Mystery', 'USA', 'English', 7.6],
      ['Portrait of a Lady on Fire', 2019, 122, 'Céline Sciamma', 'Romance, Drama', 'France', 'French', 8.1],
      ['Spirited Away', 2001, 125, 'Hayao Miyazaki', 'Animation, Fantasy', 'Japan', 'Japanese', 8.5],
      ['The Godfather', 1972, 175, 'Francis Ford Coppola', 'Crime, Drama', 'USA', 'English', 8.7],
      ['Seven Samurai', 1954, 207, 'Akira Kurosawa', 'Action, Drama', 'Japan', 'Japanese', 8.5],
      ['Stalker', 1979, 162, 'Andrei Tarkovsky', 'Sci-Fi, Drama', 'USSR', 'Russian', 8.1],
      ['La Haine', 1995, 98, 'Mathieu Kassovitz', 'Drama, Crime', 'France', 'French', 8.1],
      ['City of God', 2002, 130, 'Fernando Meirelles', 'Crime, Drama', 'Brazil', 'Portuguese', 8.4],
      ['Fallen Angels', 1995, 99, 'Wong Kar-wai', 'Crime, Romance', 'Hong Kong', 'Cantonese', 7.6],
      ['Everything Everywhere All at Once', 2022, 139, 'Daniels', 'Sci-Fi, Adventure', 'USA', 'English', 7.8],
      ['Decision to Leave', 2022, 138, 'Park Chan-wook', 'Mystery, Romance', 'South Korea', 'Korean', 7.3],
      ['Drive My Car', 2021, 179, 'Ryusuke Hamaguchi', 'Drama', 'Japan', 'Japanese', 7.5],
      ['The Worst Person in the World', 2021, 128, 'Joachim Trier', 'Drama, Romance', 'Norway', 'Norwegian', 7.7],
      ['Sinners', 2025, 137, 'Ryan Coogler', 'Horror, Drama', 'USA', 'English', 7.6],
      ['One Battle After Another', 2025, 161, 'Paul Thomas Anderson', 'Drama, Action', 'USA', 'English', 8.0],
      ['Sentimental Value', 2025, 132, 'Joachim Trier', 'Drama', 'Norway', 'Norwegian', 7.9],
      ['Marty Supreme', 2025, 145, 'Josh Safdie', 'Drama, Comedy', 'USA', 'English', 7.7],
      ['No Other Choice', 2025, 139, 'Park Chan-wook', 'Thriller, Comedy', 'South Korea', 'Korean', 7.8],
      ['Mickey 17', 2025, 137, 'Bong Joon-ho', 'Sci-Fi, Comedy', 'USA', 'English', 6.9],
      ['The Odyssey', 2026, 155, 'Christopher Nolan', 'Adventure, History', 'USA', 'English', 8.2],
      ['Dune: Messiah', 2026, 158, 'Denis Villeneuve', 'Sci-Fi, Drama', 'USA', 'English', 8.1],
      ['Project Hail Mary', 2026, 148, 'Phil Lord & Chris Miller', 'Sci-Fi', 'USA', 'English', 7.9],
      ['Arrival', 2016, 116, 'Denis Villeneuve', 'Sci-Fi, Drama', 'USA', 'English', 7.6],
      ['Zodiac', 2007, 157, 'David Fincher', 'Crime, Mystery', 'USA', 'English', 7.5],
      ['Whiplash', 2014, 107, 'Damien Chazelle', 'Drama, Music', 'USA', 'English', 8.4],
      ['Goodfellas', 1990, 146, 'Martin Scorsese', 'Crime, Drama', 'USA', 'English', 8.5],
      ['Pulp Fiction', 1994, 154, 'Quentin Tarantino', 'Crime, Drama', 'USA', 'English', 8.5],
      ['The Holdovers', 2023, 133, 'Alexander Payne', 'Comedy, Drama', 'USA', 'English', 7.8],
      ['Oldboy', 2003, 120, 'Park Chan-wook', 'Thriller, Action', 'South Korea', 'Korean', 8.3],
      ['A Separation', 2011, 123, 'Asghar Farhadi', 'Drama', 'Iran', 'Persian', 7.9],
      ['Memories of Murder', 2003, 131, 'Bong Joon-ho', 'Crime, Drama', 'South Korea', 'Korean', 8.1],
      ['The Social Network', 2010, 120, 'David Fincher', 'Drama', 'USA', 'English', 7.4],
      ['There Will Be Blood', 2007, 158, 'Paul Thomas Anderson', 'Drama', 'USA', 'English', 8.1],
      ['Mad Max: Fury Road', 2015, 120, 'George Miller', 'Action, Sci-Fi', 'Australia', 'English', 7.6],
      ['Sunset Boulevard', 1950, 110, 'Billy Wilder', 'Drama, Film-Noir', 'USA', 'English', 8.3],
      ['Vertigo', 1958, 128, 'Alfred Hitchcock', 'Mystery, Romance', 'USA', 'English', 8.2],
      ['Close-Up', 1990, 98, 'Abbas Kiarostami', 'Drama, Documentary', 'Iran', 'Persian', 8.0],
      ['Yi Yi', 2000, 173, 'Edward Yang', 'Drama', 'Taiwan', 'Mandarin', 8.0],
      ['Fallen Leaves', 2023, 81, 'Aki Kaurismäki', 'Comedy, Romance', 'Finland', 'Finnish', 7.2]
    ];

    const cinemaPool = ['cinema, imax', 'cinema, arthouse', 'cinema, dolby', 'cinema, festival'];
    const streamPool = ['stream, mubi', 'stream, netflix', 'stream, criterion', 'stream, apple'];
    const plexPool = ['plex, 4k', 'plex'];

    const diary = [];
    const seen = new Set();
    const startYear = 2021;
    const endYear = 2026;
    const todayStr = '2026-12-19';

    for (let y = startYear; y <= endYear; y++) {
      const targetLogs = y === 2026 ? 215 : 140 + Math.floor(rand() * 140);
      for (let i = 0; i < targetLogs; i++) {
        const month = Math.floor(rand() * 12) + 1;
        const maxDay = new Date(y, month, 0).getDate();
        const day = Math.floor(rand() * maxDay) + 1;
        const date = `${y}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
        if (date > todayStr) continue;

        const picked = catalog[Math.floor(rand() * catalog.length)];
        const [name, year] = picked;
        if (year > y) continue;

        const k = filmKey(name, year);
        const rewatch = seen.has(k) && rand() < 0.72;
        seen.add(k);

        const vRoll = rand();
        let tags;
        if (vRoll < 0.27) tags = cinemaPool[Math.floor(rand() * cinemaPool.length)].split(', ');
        else if (vRoll < 0.70) tags = streamPool[Math.floor(rand() * streamPool.length)].split(', ');
        else if (vRoll < 0.92) tags = plexPool[Math.floor(rand() * plexPool.length)].split(', ');
        else tags = ['rewatch-night'];

        const ratingBuckets = [1.5, 2, 2.5, 2.5, 3, 3, 3, 3.5, 3.5, 3.5, 4, 4, 4, 4.5, 4.5, 5];
        const rating = ratingBuckets[Math.floor(rand() * ratingBuckets.length)];
        diary.push({
          name,
          year,
          uri: `https://letterboxd.com/film/${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}/`,
          date,
          loggedDate: date,
          rating,
          rewatch,
          tags,
          liked: rating >= 4.5 || (rating === 4 && rand() < 0.35),
          reviewed: rand() < 0.16
        });
      }
    }

    diary.sort((a, b) => a.date.localeCompare(b.date));

    const watchedMap = new Map();
    diary.forEach(d => {
      const k = filmKey(d.name, d.year);
      if (!watchedMap.has(k)) {
        watchedMap.set(k, { name: d.name, year: d.year, uri: d.uri, date: d.date, rating: d.rating });
      }
    });

    const watchlist = [
      { name: 'Cure', year: 1997, date: '2026-10-14', uri: 'https://letterboxd.com/film/cure/' },
      { name: 'Tokyo Story', year: 1953, date: '2026-09-22', uri: 'https://letterboxd.com/film/tokyo-story/' },
      { name: 'Persona', year: 1966, date: '2026-08-30', uri: 'https://letterboxd.com/film/persona/' },
      { name: 'Come and See', year: 1985, date: '2026-11-04', uri: 'https://letterboxd.com/film/come-and-see/' },
      { name: 'Mirror', year: 1975, date: '2026-07-19', uri: 'https://letterboxd.com/film/mirror/' },
      { name: 'Harakiri', year: 1962, date: '2026-12-01', uri: 'https://letterboxd.com/film/harakiri/' },
      { name: 'Paris, Texas', year: 1984, date: '2026-06-15', uri: 'https://letterboxd.com/film/paris-texas/' },
      { name: 'Chungking Express', year: 1994, date: '2026-11-28', uri: 'https://letterboxd.com/film/chungking-express/' },
      { name: 'Barry Lyndon', year: 1975, date: '2026-05-03', uri: 'https://letterboxd.com/film/barry-lyndon/' },
      { name: 'Ran', year: 1985, date: '2026-10-08', uri: 'https://letterboxd.com/film/ran/' }
    ];

    const lists = [
      {
        name: 'Sight & Sound Top 12 Sample',
        films: [
          { name: 'Vertigo', year: 1958 }, { name: 'In the Mood for Love', year: 2000 },
          { name: 'Mulholland Drive', year: 2001 }, { name: 'Tokyo Story', year: 1953 },
          { name: 'Sunset Boulevard', year: 1950 }, { name: 'Close-Up', year: 1990 },
          { name: 'Yi Yi', year: 2000 }, { name: 'Persona', year: 1966 },
          { name: 'Mirror', year: 1975 }, { name: 'Stalker', year: 1979 },
          { name: 'Portrait of a Lady on Fire', year: 2019 }, { name: 'Parasite', year: 2019 }
        ]
      },
      {
        name: 'Modern Sci-Fi Essentials',
        films: [
          { name: 'Blade Runner 2049', year: 2017 }, { name: 'Arrival', year: 2016 },
          { name: 'Dune: Part Two', year: 2024 }, { name: 'Mad Max: Fury Road', year: 2015 },
          { name: 'Everything Everywhere All at Once', year: 2022 }, { name: 'The Substance', year: 2024 },
          { name: 'Mickey 17', year: 2025 }, { name: 'Project Hail Mary', year: 2026 }
        ]
      },
      {
        name: 'Palme d’Or Highlights',
        films: [
          { name: 'Parasite', year: 2019 }, { name: 'Anatomy of a Fall', year: 2023 },
          { name: 'Anora', year: 2024 }, { name: 'Pulp Fiction', year: 1994 },
          { name: 'Drive My Car', year: 2021 }, { name: 'Sentimental Value', year: 2025 }
        ]
      },
      {
        name: 'Korean Cinema Starter Pack',
        films: [
          { name: 'Parasite', year: 2019 }, { name: 'Oldboy', year: 2003 },
          { name: 'Memories of Murder', year: 2003 }, { name: 'Decision to Leave', year: 2022 },
          { name: 'No Other Choice', year: 2025 }
        ]
      }
    ];

    const tmdbDemo = {};
    catalog.forEach(([name, year, runtime, director, genres, country, lang, voteAvg]) => {
      tmdbDemo[filmKey(name, year)] = {
        runtime,
        directors: [director],
        genres: genres.split(', '),
        countries: [country],
        languages: [lang],
        voteAverage: voteAvg,
        poster: null
      };
    });

    return {
      isDemo: true,
      importedAt: null,
      profileName: 'Demo',
      diary,
      watched: Array.from(watchedMap.values()),
      watchlist,
      lists,
      demoTmdb: tmdbDemo
    };
  }

  async function loadActiveDataset() {
    let saved = null;
    try {
      saved = await idbGet(STORE_DATA, 'active');
    } catch (e) {
      console.warn('IndexedDB read failed, checking bundled data', e);
    }
    // Always prefer the freshest bundled data (updated by GitHub Actions every few hours)
    try {
      const resp = await fetch(`assets/initial-data.json?t=${Date.now()}`, { cache: 'no-store' });
      if (resp.ok) {
        const bundled = await resp.json();
        if (bundled && Array.isArray(bundled.diary) && bundled.diary.length) {
          // Keep any locally-synced entries newer than the bundled data
          if (saved && Array.isArray(saved.diary)) {
            const lastBundled = bundled.diary.reduce((m, d) => (d.date > m ? d.date : m), '');
            const keys = new Set(bundled.diary.map(d => `${filmKey(d.name, d.year)}__${d.date}`));
            saved.diary.forEach(d => {
              const k = `${filmKey(d.name, d.year)}__${d.date}`;
              if (d.date > lastBundled && !keys.has(k)) {
                bundled.diary.push(d);
                keys.add(k);
              }
            });
            bundled.diary.sort((a, b) => a.date.localeCompare(b.date));
          }
          await idbSet(STORE_DATA, 'active', bundled);
          return bundled;
        }
      }
    } catch (e) {
      console.warn('Could not load assets/initial-data.json, using cached data', e);
    }
    if (saved && Array.isArray(saved.diary) && saved.diary.length) return saved;
    return buildDemoDataset();
  }

  async function clearActiveDataset() {
    await idbDel(STORE_DATA, 'active');
    return buildDemoDataset();
  }

  async function loadTmdbCache() {
    let shared = {};
    try {
      const resp = await fetch(`assets/tmdb-cache.json?t=${Date.now()}`, { cache: 'no-store' });
      if (resp.ok) shared = (await resp.json()) || {};
    } catch {
      shared = {};
    }
    let local = {};
    try {
      local = (await idbGet(STORE_TMDB, 'cache')) || {};
    } catch {
      local = {};
    }
    return { ...local, ...shared };
  }

  async function saveTmdbCache(cache) {
    await idbSet(STORE_TMDB, 'cache', cache);
  }

  async function enrichWithTMDB(dataset, apiKey, onProgress) {
    if (!apiKey) throw new Error('Please enter a TMDB API key first.');
    const cache = await loadTmdbCache();
    const unique = new Map();
    [...(dataset.diary || []), ...(dataset.watched || [])].forEach(d => {
      const k = filmKey(d.name, d.year);
      if (!unique.has(k)) unique.set(k, { name: d.name, year: d.year });
    });
    const toFetch = Array.from(unique.entries()).filter(([k]) => !cache[k]);
    const total = toFetch.length;
    let done = 0;

    for (const [k, film] of toFetch) {
      try {
        const yParam = film.year ? `&year=${film.year}` : '';
        const searchUrl = `https://api.themoviedb.org/3/search/movie?api_key=${encodeURIComponent(apiKey)}&query=${encodeURIComponent(film.name)}${yParam}`;
        const sr = await fetch(searchUrl);
        if (sr.status === 401) throw new Error('Invalid TMDB API key.');
        const sj = await sr.json();
        const hit = sj.results && sj.results[0];
        if (hit) {
          const detUrl = `https://api.themoviedb.org/3/movie/${hit.id}?api_key=${encodeURIComponent(apiKey)}&append_to_response=credits`;
          const dr = await fetch(detUrl);
          const dj = await dr.json();
          const directors = (dj.credits?.crew || []).filter(c => c.job === 'Director').map(c => c.name);
          const cast = (dj.credits?.cast || []).slice(0, 6).map(c => c.name);
          cache[k] = {
            id: hit.id,
            runtime: dj.runtime || null,
            directors,
            cast,
            genres: (dj.genres || []).map(g => g.name),
            countries: (dj.production_countries || []).map(c => c.name),
            languages: (dj.spoken_languages || []).map(l => l.english_name || l.name),
            studios: (dj.production_companies || []).slice(0, 3).map(s => s.name),
            voteAverage: dj.vote_average ? Math.round(dj.vote_average * 10) / 10 : null,
            poster: dj.poster_path ? `https://image.tmdb.org/t/p/w342${dj.poster_path}` : null
          };
        } else {
          cache[k] = { notFound: true };
        }
      } catch (err) {
        if (err.message.includes('Invalid TMDB')) throw err;
        cache[k] = { error: true };
      }
      done++;
      if (done % 10 === 0) await saveTmdbCache(cache);
      if (onProgress) onProgress(done, total, film.name);
      await new Promise(r => setTimeout(r, 90));
    }

    await saveTmdbCache(cache);
    return cache;
  }

  /* Stat Helpers */
  function mean(arr) {
    return arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : 0;
  }

  function stddev(arr) {
    if (arr.length < 2) return 0;
    const m = mean(arr);
    return Math.sqrt(arr.reduce((s, x) => s + (x - m) ** 2, 0) / arr.length);
  }

  function median(arr) {
    if (!arr.length) return 0;
    const s = [...arr].sort((a, b) => a - b);
    const mid = Math.floor(s.length / 2);
    return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
  }

  function formatStars(val) {
    if (val == null || isNaN(val)) return '—';
    const full = Math.floor(val);
    const half = val - full >= 0.5;
    return '★'.repeat(full) + (half ? '½' : '');
  }

  function computeStreaks(sortedUniqueDates) {
    if (!sortedUniqueDates.length) return { longest: 0, longestBreak: 0, avgGap: 0 };
    let longest = 1;
    let cur = 1;
    let longestBreak = 0;
    let totalGap = 0;
    let gaps = 0;
    for (let i = 1; i < sortedUniqueDates.length; i++) {
      const d1 = new Date(sortedUniqueDates[i - 1] + 'T00:00:00');
      const d2 = new Date(sortedUniqueDates[i] + 'T00:00:00');
      const diff = Math.round((d2 - d1) / 86400000);
      totalGap += diff;
      gaps++;
      if (diff === 1) {
        cur++;
        if (cur > longest) longest = cur;
      } else {
        cur = 1;
        if (diff - 1 > longestBreak) longestBreak = diff - 1;
      }
    }
    return { longest, longestBreak, avgGap: gaps ? totalGap / gaps : 0 };
  }

  function groupByDate(entries) {
    const map = {};
    entries.forEach(e => {
      if (!e.date) return;
      if (!map[e.date]) map[e.date] = [];
      map[e.date].push(e);
    });
    return map;
  }

  function getMarathons(entries, minCount = 2) {
    const byDate = groupByDate(entries);
    return Object.entries(byDate)
      .filter(([, list]) => list.length >= minCount)
      .map(([date, list]) => ({ date, count: list.length, films: list }))
      .sort((a, b) => b.count - a.count || b.date.localeCompare(a.date));
  }

  function enrichEntries(dataset, tmdbCache, settings) {
    const s = settings || getSettings();
    const metaSrc = dataset.isDemo ? { ...(dataset.demoTmdb || {}), ...(tmdbCache || {}) } : (tmdbCache || {});
    return dataset.diary.map(d => ({
      ...d,
      venue: classifyVenue(d.tags, s),
      watchYear: parseInt(d.date.slice(0, 4), 10),
      watchMonth: parseInt(d.date.slice(5, 7), 10) - 1,
      tmdb: metaSrc[filmKey(d.name, d.year)] || null
    }));
  }

  function getAvailableYears(entries) {
    const set = new Set();
    entries.forEach(e => {
      if (e.watchYear) set.add(e.watchYear);
    });
    return Array.from(set).sort((a, b) => b - a);
  }

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  async function syncFromRSS(dataset, username) {
    const cleanUser = (username || '').trim().replace(/^@/, '');
    if (!cleanUser) throw new Error('Enter your Letterboxd username first.');
    const resp = await fetch(`/api/rss?username=${encodeURIComponent(cleanUser)}`, { cache: 'no-store' });
    const data = await resp.json();
    if (!resp.ok) throw new Error(data.error || `RSS sync failed (${resp.status})`);

    const base = dataset.isDemo
      ? { isDemo: false, importedAt: new Date().toISOString(), profileName: cleanUser, diary: [], watched: [], watchlist: [], lists: [] }
      : { ...dataset, diary: [...(dataset.diary || [])], watched: [...(dataset.watched || [])] };

    const existingKeys = new Set(base.diary.map(d => `${filmKey(d.name, d.year)}__${d.date}`));
    const watchedKeys = new Set(base.watched.map(w => filmKey(w.name, w.year)));
    const cache = await loadTmdbCache();
    let added = 0;

    (data.items || []).forEach(item => {
      const k = filmKey(item.name, item.year);
      const entryKey = `${k}__${item.date}`;
      if (item.poster && (!cache[k] || !cache[k].poster)) {
        cache[k] = { ...(cache[k] || {}), poster: item.poster };
      }
      if (!existingKeys.has(entryKey)) {
        base.diary.push({
          name: item.name,
          year: item.year,
          uri: item.uri || '',
          date: item.date,
          loggedDate: item.loggedDate || item.date,
          rating: item.rating,
          rewatch: !!item.rewatch,
          tags: item.tags || [],
          liked: !!item.liked,
          reviewed: !!item.reviewed
        });
        existingKeys.add(entryKey);
        added++;
      }
      if (!watchedKeys.has(k)) {
        base.watched.push({ name: item.name, year: item.year, uri: item.uri || '', date: item.date, rating: item.rating });
        watchedKeys.add(k);
      }
    });

    base.diary.sort((a, b) => a.date.localeCompare(b.date));
    base.lastRssSync = new Date().toISOString();
    await idbSet(STORE_DATA, 'active', base);
    await saveTmdbCache(cache);
    saveSettings({ letterboxdUsername: cleanUser });
    return { dataset: base, tmdbCache: cache, added, fetched: (data.items || []).length };
  }

  window.LbxdStore = {
    VENUE_META,
    getSettings,
    saveSettings,
    importFiles,
    syncFromRSS,
    loadActiveDataset,
    clearActiveDataset,
    loadTmdbCache,
    enrichWithTMDB,
    classifyVenue,
    filmKey,
    mean,
    stddev,
    median,
    formatStars,
    computeStreaks,
    groupByDate,
    getMarathons,
    enrichEntries,
    getAvailableYears,
    escapeHtml
  };
})(window);
