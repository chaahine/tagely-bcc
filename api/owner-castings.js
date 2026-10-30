// POST /api/owner-castings   header: Authorization: Bearer <token admin>
//
// Relais pour la page /projets.html, branche castings : renvoie la liste
// d'annonces de l'appli castings (castme-three.vercel.app/api/castings).
// Même raison que owner-fairytails.js : l'appli n'envoie pas d'en-têtes
// CORS, le navigateur ne peut pas l'appeler depuis stagely.fr. Même garde
// aussi : seul le fondateur du BCC.

import { applyCors, verifyAdminToken } from './_lib.js';
import { isOwner } from './owner-signups.js';

export const config = { maxDuration: 60 };

const CASTINGS_URL = 'https://castme-three.vercel.app/api/castings';

export default async function handler(req, res) {
  applyCors(res);
  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const auth = verifyAdminToken(req);
  if (!auth) return res.status(401).json({ error: 'Non autorisé — reconnecte-toi en admin' });

  try {
    if (!(await isOwner(auth.admin_id))) {
      return res.status(403).json({ error: 'Page réservée au propriétaire de Stagely' });
    }
    const r = await fetch(CASTINGS_URL, { cache: 'no-store' });
    if (!r.ok) return res.status(502).json({ error: `L'appli castings a répondu ${r.status}` });
    const d = await r.json();
    // Le texte complet des annonces pèse lourd et la page ne s'en sert pas.
    const castings = (d.castings || []).map(({ texte, ...c }) => c);
    return res.status(200).json({ castings, parSource: d.parSource, maj: d.maj });
  } catch (e) {
    console.error('owner-castings:', e && e.message);
    return res.status(502).json({ error: 'L’appli castings ne répond pas' });
  }
}
