// PrimeTrack Music: data model, ported from apps/mobile/lib/models/release.dart (v0.2).
// The JSON shape is the same as the Flutter app's backup (version 1), so backups move both ways.
(function (root) {
  const platforms = ['YouTube', 'Instagram', 'TikTok'];
  const socialVideoLimit = 45000000;

  const isMp4 = (m) => !!m && typeof m.name === 'string' && m.name.toLowerCase().endsWith('.mp4') && m.bytes > 0;
  const ready = (r) => r.title.trim() !== '' && r.artist.trim() !== '' && isMp4(r.video);
  const socialSizeEligible = (r) => ready(r) && r.video.bytes < socialVideoLimit;
  const allConfirmed = (r) => !!r.sentAt && platforms.every((p) => r.confirmed.includes(p));
  const caption = (r) => [
    'NEW RELEASE FROM ' + r.artist.trim().toUpperCase() + ' ©️',
    r.title.trim(),
    ...(r.description.trim() ? [r.description.trim()] : []),
  ].join('\n\n');

  const markSent = (r, time) => (!ready(r) ? r : { ...r, sentAt: time });
  function confirm(r, platform, active) {
    if (!platforms.includes(platform) || !r.sentAt) return r;
    const next = r.confirmed.filter((p) => p !== platform);
    if (active) next.push(platform);
    return { ...r, confirmed: platforms.filter((p) => next.includes(p)) };
  }

  function mediaRef(j) {
    if (!j || typeof j !== 'object' || typeof j.name !== 'string') return null;
    const bytes = Number(j.bytes);
    return Number.isFinite(bytes) ? { name: j.name, bytes } : null;
  }
  const str = (v, d = '') => (typeof v === 'string' ? v : d);
  const dateOrNull = (v) => (typeof v === 'string' && !isNaN(Date.parse(v.length === 10 ? v + 'T00:00:00' : v)) ? v : null);

  function release(j) {
    if (!j || typeof j !== 'object' || typeof j.id !== 'string') throw new Error('bad release');
    return {
      id: j.id, title: str(j.title), artist: str(j.artist), kind: j.kind === 'album' ? 'album' : 'single',
      description: str(j.description), createdAt: dateOrNull(j.createdAt) || new Date().toISOString(),
      plannedDate: dateOrNull(j.plannedDate), sentAt: dateOrNull(j.sentAt), makeSentAt: dateOrNull(j.makeSentAt),
      tracks: Array.isArray(j.tracks) ? j.tracks.map(mediaRef).filter(Boolean) : [],
      cover: mediaRef(j.cover), video: mediaRef(j.video),
      confirmed: Array.isArray(j.confirmed) ? platforms.filter((p) => j.confirmed.includes(p)) : [],
    };
  }

  const defaultConfig = () => ({ artist: 'KING BALE', driveUrl: '', makeUrl: '', language: 'pt' });
  function config(j) {
    const d = defaultConfig();
    if (!j || typeof j !== 'object') return d;
    return { artist: str(j.artist, d.artist) || d.artist, driveUrl: str(j.driveUrl), makeUrl: str(j.makeUrl), language: j.language === 'en' ? 'en' : 'pt' };
  }

  function parseUrl(v) { try { return new URL(v); } catch (_) { return null; } }
  function allowedDriveUrl(v) {
    const u = parseUrl(v);
    const seg = u ? u.pathname.split('/').filter(Boolean) : [];
    return !!u && u.protocol === 'https:' && u.hostname === 'drive.google.com' && seg.length >= 3 && seg[0] === 'drive' && seg[1] === 'folders';
  }
  function allowedMakeUrl(v) {
    const u = parseUrl(v);
    return !!u && u.protocol === 'https:' && (u.hostname === 'make.com' || u.hostname.endsWith('.make.com')) && u.pathname.split('/').includes('scenarios');
  }

  function allowedHookUrl(v) {
    const u = parseUrl(v);
    return !!u && u.protocol === 'https:' && /^hook\.[a-z0-9-]+\.make\.com$/.test(u.hostname) && u.pathname.length > 8 && !u.search && !u.username;
  }
  // What the app sends to the PrimeTrack Music scenario in Make (no files, only names and sizes).
  const makePayload = (r, key, now) => ({
    key, release_id: r.id, title: r.title, artist: r.artist, kind: r.kind, caption: caption(r),
    planned_date: r.plannedDate ? r.plannedDate.slice(0, 10) : '', video_name: r.video ? r.video.name : '',
    video_bytes: r.video ? String(r.video.bytes) : '', tracks: r.tracks.map((t) => t.name).join('\n'),
    cover_name: r.cover ? r.cover.name : '', sent_at: now,
  });

  const encode = (cfg, releases) => JSON.stringify({ version: 1, config: cfg, releases });
  function decode(text) {
    const j = JSON.parse(text);
    if (!j || j.version !== 1) throw new Error('Unsupported workspace version');
    if (!Array.isArray(j.releases)) throw new Error('No releases');
    return { config: config(j.config), releases: j.releases.map(release) };
  }

  const prettyBytes = (n) => (n >= 1000000 ? (n / 1000000).toFixed(1) + ' MB' : (n / 1000).toFixed(0) + ' KB');

  root.PT = { platforms, socialVideoLimit, isMp4, ready, socialSizeEligible, allConfirmed, caption, markSent, confirm,
    release, config, defaultConfig, allowedDriveUrl, allowedMakeUrl, allowedHookUrl, makePayload, encode, decode, prettyBytes };
})(typeof window !== 'undefined' ? window : globalThis);
