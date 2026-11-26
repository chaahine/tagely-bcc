// GET /api/lineup?code=<code portail>
//
// Écran « Line-up » du bar (lineup.html) : affiché sur l'iPad du comptoir,
// sans connexion. Lecture seule, et volontairement minimale : pour aujourd'hui
// et demain (heure de Paris), chaque séance avec la liste des humoristes dans
// l'ordre de passage (le premier = MC). Seuls les PRÉNOMS/NOMS de scène sortent
// d'ici : jamais d'email, de téléphone, de dispo, de cachet ni de chapeau.
// Le club vient du code portail (même règle que data-read.js), jamais d'un
// club_id envoyé par le client.

import { applyCors, sbAdmin, clubOrFilter, resolveClubByPortalCode, isNonEmptyString } from './_lib.js';

const DAYS = ['Dimanche', 'Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi'];
const MONTHS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];

// Date du jour à Paris décalée de `offset` jours → { ymd: 'YYYY-MM-DD', wd, label }
export function parisDay(offset = 0, now = new Date()) {
  const ymd = new Intl.DateTimeFormat('fr-CA', { timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
  const [y, m, d] = ymd.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + offset));
  const out = dt.toISOString().slice(0, 10);
  const wd = dt.getUTCDay();
  return { ymd: out, wd, label: `${DAYS[wd]} ${dt.getUTCDate()} ${MONTHS[dt.getUTCMonth()]}` };
}

const suffixOf = (t) => String(t || '').slice(0, 5).replace(':', 'H').toUpperCase();
const SLOT_RE = /^(\d{4}-\d{2}-\d{2})-(\d{2}H\d{2})$/i;

// Assemble les séances d'une journée. Pure, testée à part.
export function buildDay(day, { templates, events, assignments, names, rooms }) {
  const shows = new Map(); // slot_key -> { time, room, label }
  const roomName = (id) => (id && rooms[id]) || null;
  for (const t of templates) {
    if (t.active === false || Number(t.weekday) !== day.wd) continue;
    const key = `${day.ymd}-${suffixOf(t.time)}`;
    if (!shows.has(key)) shows.set(key, { room: roomName(t.room_id), label: null });
  }
  for (const e of events) {
    if (!e || e.cancelled || typeof e.slot_key !== 'string' || !e.slot_key.startsWith(day.ymd + '-')) continue;
    shows.set(e.slot_key, { room: roomName(e.room_id), label: e.label || null });
  }
  const byKey = {};
  for (const a of assignments) {
    if (!a || typeof a.slot_key !== 'string' || !a.slot_key.startsWith(day.ymd + '-')) continue;
    (byKey[a.slot_key] ||= []);
    if (!byKey[a.slot_key].includes(a.comedian_id)) byKey[a.slot_key].push(a.comedian_id);
    if (!shows.has(a.slot_key)) shows.set(a.slot_key, { room: null, label: null });
  }
  for (const e of events) {
    if (e && e.cancelled && typeof e.slot_key === 'string') shows.delete(e.slot_key);
  }
  return {
    date: day.ymd,
    label: day.label,
    shows: [...shows.entries()]
      .map(([key, s]) => {
        const m = SLOT_RE.exec(key);
        if (!m) return null;
        const lineup = (byKey[key] || []).map(id => names[id]).filter(Boolean);
        return { time: m[2].toUpperCase().replace('H', ':'), room: s.room, label: s.label, lineup };
      })
      .filter(Boolean)
      .sort((a, b) => a.time.localeCompare(b.time)),
  };
}

export default async function handler(req, res) {
  applyCors(res);
  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });

  const code = req.query && req.query.code;
  if (!isNonEmptyString(code, 40)) return res.status(401).json({ error: 'Lien incomplet' });
  try {
    const club = await resolveClubByPortalCode(code);
    if (!club) return res.status(403).json({ error: 'Lien invalide' });
    const scope = clubOrFilter(club.id);
    const days = [parisDay(0), parisDay(1)];
    const like = (d) => `slot_key.like.${d.ymd}-*`;
    const dayFilter = `or=(${days.map(like).join(',')})`;

    const [templates, events, assignments, roomRows] = await Promise.all([
      sbAdmin('schedule_templates', { params: `?${scope}&select=weekday,time,room_id,active` }),
      sbAdmin('events', { params: `?${scope}&${dayFilter}&select=slot_key,cancelled,label,room_id` }),
      sbAdmin('assignments', { params: `?${scope}&${dayFilter}&select=slot_key,comedian_id&order=id` }),
      sbAdmin('rooms', { params: `?${scope}&select=id,name` }).catch(() => []),
    ]);
    const asg = Array.isArray(assignments) ? assignments : [];
    const ids = [...new Set(asg.map(a => a.comedian_id).filter(id => typeof id === 'string'))];
    const names = {};
    if (ids.length) {
      const list = ids.map(id => `"${id.replace(/["\\]/g, '')}"`).join(',');
      const rows = await sbAdmin('comedians', { params: `?${scope}&id=in.(${encodeURIComponent(list)})&select=id,name` });
      for (const r of Array.isArray(rows) ? rows : []) names[r.id] = r.name;
    }
    const rooms = {};
    for (const r of Array.isArray(roomRows) ? roomRows : []) rooms[r.id] = r.name;
    // Une seule salle : inutile de l'afficher sur chaque séance.
    const multiRoom = Object.keys(rooms).length > 1;
    const data = {
      templates: Array.isArray(templates) ? templates : [],
      events: Array.isArray(events) ? events : [],
      assignments: asg, names, rooms: multiRoom ? rooms : {},
    };
    res.setHeader('Cache-Control', 'no-store');
    return res.status(200).json({ club: club.name, days: days.map(d => buildDay(d, data)), at: new Date().toISOString() });
  } catch (e) {
    return res.status(500).json({ error: 'Erreur serveur' });
  }
}
