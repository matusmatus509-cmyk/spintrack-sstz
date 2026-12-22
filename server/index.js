import { sstzGuard } from './sstzRequestGuard.js';
import { recommendations } from './tournamentRecommendations.js';
import express from 'express';
import cors from 'cors';
import path from 'path';
import fs from 'fs';
import os from 'os';
import { fileURLToPath } from 'url';
import {
  searchSSTZ,
  getPlayerProfile,
  getTeamSchedule,
  getLeagueData,
  getPopularLeagues,
  getAllSlovakLeagues
} from './sstzScraper.js';
import { loadSnapshot, listSnapshots } from './sstzStore.js';
import { searchSstzTournamentPlayers, getSstzTournamentProfile } from './sstzTournaments.js';
import { getOfficialPlayerRankings } from './sstzRankings.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = process.env.PORT || 3001;

app.use(cors());
app.use(express.json());

// Health check
app.get('/api/health', (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json({ status: 'ok', time: new Date().toISOString(), revision: process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) || 'local', region: process.env.VERCEL_REGION || 'local' });
});

// Omnisearch
app.get('/api/sstz/search', async (req, res) => {
  const query = req.query.q;
  if (!query) {
    return res.status(400).json({ error: 'Missing query parameter "q"' });
  }
  try {
    const results = await searchSSTZ(query.toString());
    res.json(results);
  } catch (err) {
    res.status(err.status === 404 ? 404 : err.status === 429 ? 429 : 500).json({ error: err.message });
  }
});

app.get('/api/sstz/tournaments/recommendations/:id', async (req, res) => {
  if (!/^\d{1,10}$/.test(req.params.id)) return res.status(400).json({ error: 'Neplatné SSTZ ID hráča.' });
  try { res.set('Cache-Control', 'no-store'); res.json(await recommendations(req.params.id, {refresh:req.query.refresh === '1'})); }
  catch (err) { res.status(502).json({ error: err.message || 'Odporúčania SSTZ sa nepodarilo načítať.' }); }
});

// Tournament player search uses the separate registration IDs on sstz.sk.
app.get('/api/sstz/tournaments/search', async (req, res) => {
  const query = String(req.query.q || '').trim();
  if (query.length < 2) return res.status(400).json({ error: 'Zadaj aspoň 2 znaky mena hráča.' });
  try {
    res.json(await searchSstzTournamentPlayers(query));
  } catch (err) {
    res.status(err.status === 404 ? 404 : 502).json({ error: err.message || 'Vyhľadávanie hráčov SSTZ zlyhalo.' });
  }
});

// Import every official tournament match only after all published pages agree on the total.
app.get('/api/sstz/tournaments/player/:id', async (req, res) => {
  const { id } = req.params;
  if (!/^\d+$/.test(id)) return res.status(400).json({ error: 'Neplatné SSTZ ID hráča.' });
  try {
    res.json(await sstzGuard.load(`tournaments:${id}`, () => getSstzTournamentProfile(id)));
  } catch (err) {
    res.status(err.status === 404 ? 404 : 502).json({ error: err.message || 'Import turnajov SSTZ zlyhal.' });
  }
});

// Official ranking table for a player from www.sstz.sk/hraci/{id}/rebricky (registry ID, NOT league ID).
app.get('/api/sstz/player/:id/rankings', async (req, res) => {
  const { id } = req.params;
  if (!/^\d{1,10}$/.test(id)) return res.status(400).json({ error: 'Neplatné SSTZ registračné ID hráča.' });
  try {
    const data = await sstzGuard.load(`official-rankings:${id}`, () => getOfficialPlayerRankings(id));
    res.set('Cache-Control', 'public, max-age=300');
    res.json(data);
  } catch (err) {
    res.status(err.status === 400 ? 400 : err.status === 404 ? 404 : err.status === 429 ? 429 : 502).json({ error: err.message || 'Oficiálny rebríček sa z sstz.sk nepodarilo načítať.' });
  }
});

// Player profile (supports ?allSeasons=true)
app.get('/api/sstz/player/:id', async (req, res) => {
  const { id } = req.params;
  const allSeasons = req.query.allSeasons !== 'false';
  try {
    const profile = await sstzGuard.load(`player:${id}:${allSeasons}`, () => getPlayerProfile(id, { allSeasons }));
    if (!profile) {
      return res.status(404).json({ error: `Player ${id} not found` });
    }
    res.json(profile);
  } catch (err) {
    res.status(err.status === 404 ? 404 : 502).json({ error: err.message });
  }
});

// Team schedule / calendar (supports specific club or entire league)
app.get('/api/sstz/team-schedule', async (req, res) => {
  const { leagueSlug, clubId } = req.query;
  if (!leagueSlug) {
    return res.status(400).json({ error: 'Missing parameter: leagueSlug' });
  }
  try {
    const schedule = await getTeamSchedule(leagueSlug.toString(), clubId ? clubId.toString() : null);
    if (!schedule) {
      return res.status(400).json({ error: 'Missing parameter: leagueSlug' });
    }
    res.json(schedule);
  } catch (err) {
    res.status(err.status || 502).json({ error: err.message });
  }
});

// League info & standings
app.get('/api/sstz/league/:slug', async (req, res) => {
  const { slug } = req.params;
  try {
    const data = await getLeagueData(slug);
    if (!data) {
      return res.status(400).json({ error: 'Missing parameter: slug' });
    }
    res.json(data);
  } catch (err) {
    res.status(err.status || 502).json({ error: err.message });
  }
});

// All leagues grouped by region
app.get('/api/sstz/all-leagues', async (req, res) => {
  try {
    const leagues = await getAllSlovakLeagues();
    res.json(leagues);
  } catch (err) {
    res.status(err.status === 404 ? 404 : err.status === 429 ? 429 : 500).json({ error: err.message });
  }
});

// Default player profile (Matúš Očovan #5353024)
app.get('/api/sstz/default-player', (req, res) => {
  const snapshot = loadSnapshot('5353024');
  if (snapshot) {
    return res.json(snapshot);
  }
  res.status(404).json({ error: 'Default player snapshot not found' });
});

// Direct snapshot by player ID
app.get('/api/sstz/snapshot/:id', (req, res) => {
  const { id } = req.params;
  const snapshot = loadSnapshot(id);
  if (snapshot) {
    return res.json(snapshot);
  }
  res.status(404).json({ error: `Snapshot for player ${id} not found` });
});

// List all available snapshots
app.get('/api/sstz/snapshots', (req, res) => {
  res.json(listSnapshots());
});

// System info & local mobile IP detection
app.get('/api/info', (req, res) => {
  const interfaces = os.networkInterfaces();
  const addresses = [];
  for (const k in interfaces) {
    for (const addr of interfaces[k]) {
      if (addr.family === 'IPv4' && !addr.internal) {
        addresses.push(addr.address);
      }
    }
  }
  const mainIp = addresses[0] || '127.0.0.1';
  res.json({
    status: 'ok',
    networkIp: mainIp,
    port: PORT,
    mobileViteUrl: `http://${mainIp}:5173/`,
    mobileServerUrl: `http://${mainIp}:${PORT}/`
  });
});

// Popular leagues list
app.get('/api/sstz/popular-leagues', (req, res) => {
  res.json(getPopularLeagues());
});

// Serve frontend dist if available
const distPath = path.join(__dirname, '..', 'dist');
if (fs.existsSync(distPath)) {
  app.use(express.static(distPath));
  app.get('*', (req, res) => {
    res.sendFile(path.join(distPath, 'index.html'));
  });
}

if (process.env.NODE_ENV !== 'test') {
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`SpinTrack SSTZ backend running on http://0.0.0.0:${PORT}`);
    console.log(`Mobile access ready: http://localhost:${PORT}`);
  });
}

export default app;
