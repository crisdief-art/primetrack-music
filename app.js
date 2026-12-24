// PrimeTrack Music: the app's screens, ported from the Flutter v0.2 release studio.
{
  const PT = window.PT;
  const LOCAL_KEY = 'primetrack.workspace.v1';
  const app = document.getElementById('app');
  const S = {
    cfg: PT.defaultConfig(), releases: [], view: 'home', detail: null, editor: null, query: '',
    store: 'loading', localOnly: null, busy: false, offerUpload: false,
  };
  let db = null, uid = null;

  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const tr = (pt, en) => (S.cfg.language === 'en' ? en : pt);
  const dayOf = (iso) => (iso ? iso.slice(0, 10) : '');
  function fmtDate(iso) {
    if (!iso) return '';
    const d = iso.length > 10 && /Z|[+-]\d\d:\d\d$/.test(iso) ? new Date(iso) : new Date(dayOf(iso) + 'T12:00:00');
    return d.toLocaleDateString(S.cfg.language === 'en' ? 'en-US' : 'pt-BR', { day: 'numeric', month: 'short', year: 'numeric' });
  }
  const sorted = () => [...S.releases].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const find = (id) => S.releases.find((r) => r.id === id);

  // ---------- storage ----------
  function readLocal() {
    try { const t = localStorage.getItem(LOCAL_KEY); return t ? PT.decode(t) : null; } catch (_) { return null; }
  }
  function writeLocal() {
    try { localStorage.setItem(LOCAL_KEY, PT.encode(S.cfg, S.releases)); return true; } catch (_) { return false; }
  }
  const MAKE_KEY = 'primetrack.make.v1';
  let makeMem = null;
  function readMake() {
    try { const j = JSON.parse(localStorage.getItem(MAKE_KEY) || 'null'); if (j && typeof j.url === 'string' && typeof j.key === 'string') return j; } catch (_) {}
    return makeMem || { url: '', key: '' };
  }
  function writeMake(m) {
    makeMem = m;
    try { localStorage.setItem(MAKE_KEY, JSON.stringify(m)); return true; } catch (_) { return false; }
  }
  async function sendToMake(r) {
    const m = readMake();
    if (!PT.allowedHookUrl(m.url) || !m.key) {
      toast(tr('Cole o endereço e a chave do Make em Configurações.', 'Paste the Make address and key in Settings.'), true);
      S.detail = null; S.view = 'settings'; render(); return;
    }
    S.busy = true; render();
    const now = new Date().toISOString();
    let ok = false;
    try {
      const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 30000);
      const res = await fetch(m.url, { method: 'POST', body: new URLSearchParams(PT.makePayload(r, m.key, now)), signal: ctl.signal });
      clearTimeout(t);
      const j = await res.json().catch(() => null);
      ok = res.ok && !!j && j.ok === true;
    } catch (_) { ok = false; }
    S.busy = false;
    if (ok) { await saveRelease({ ...find(r.id), makeSentAt: now }); toast(tr('Enviado ao Make.', 'Sent to Make.')); }
    else toast(tr('O Make não confirmou o envio. Confira o endereço e a chave em Configurações.', 'Make did not confirm. Check the address and key in Settings.'), true);
    render();
  }
  const releasePath = (id) => 'data/users/' + uid + '/' + id;
  const configPath = () => 'data/users/' + uid + '/lists/config/main';

  async function saveRelease(r) {
    const prev = find(r.id);
    S.releases = [r, ...S.releases.filter((x) => x.id !== r.id)];
    render();
    try {
      if (S.store === 'cloud') await db.doc(releasePath(r.id)).set(r);
      else if (!writeLocal()) throw new Error('local');
      return true;
    } catch (_) {
      S.releases = prev ? [prev, ...S.releases.filter((x) => x.id !== r.id)] : S.releases.filter((x) => x.id !== r.id);
      toast(tr('Não foi possível salvar. Tente outra vez.', 'Unable to save. Please try again.'), true);
      render();
      return false;
    }
  }
  async function deleteRelease(id) {
    const prev = S.releases;
    S.releases = S.releases.filter((x) => x.id !== id);
    try {
      if (S.store === 'cloud') await db.doc(releasePath(id)).delete();
      else if (!writeLocal()) throw new Error('local');
      return true;
    } catch (_) { S.releases = prev; toast(tr('Não foi possível remover.', 'Unable to remove.'), true); return false; }
  }
  async function saveConfig(cfg) {
    const prev = S.cfg;
    S.cfg = cfg;
    try {
      if (S.store === 'cloud') await db.doc(configPath()).set(cfg);
      else if (!writeLocal()) throw new Error('local');
      return true;
    } catch (_) { S.cfg = prev; toast(tr('Não foi possível salvar. Tente outra vez.', 'Unable to save. Please try again.'), true); return false; }
  }

  async function connectCloud() {
    const local = readLocal();
    if (local) { S.cfg = local.config; S.releases = local.releases; }
    S.localOnly = local;
    render();
    const timer = setTimeout(() => { if (S.store === 'loading') { S.store = 'local'; render(); } }, 10000);
    try {
      const use = window.claude?.use;
      const [d, user] = use ? await Promise.all([use('db'), use('user')]) : [null, null];
      const id = d && user ? await user.id() : null;
      if (!d || !id) throw new Error('no db');
      db = d; uid = id;
      db.collection('data/users/' + uid).onSnapshot((snap) => {
        clearTimeout(timer);
        const list = [];
        for (const doc of snap.docs) { try { list.push(PT.release({ ...doc.data(), id: doc.id })); } catch (_) {} }
        S.releases = list;
        S.store = 'cloud';
        if (!snap.metadata?.fromCache) {
          S.offerUpload = list.length === 0 && !!local && local.releases.length > 0;
        }
        render();
      }, () => { clearTimeout(timer); if (S.store !== 'cloud') { S.store = 'local'; render(); } });
      db.doc(configPath()).onSnapshot((snap) => {
        if (snap.exists) { S.cfg = PT.config(snap.data()); render(); }
      }, () => {});
    } catch (_) {
      clearTimeout(timer);
      S.store = 'local';
      render();
    }
  }

  async function uploadLocal() {
    const local = S.localOnly;
    if (!local || S.store !== 'cloud') return;
    S.busy = true; render();
    try {
      for (const r of local.releases) await db.doc(releasePath(r.id)).set(r);
      await db.doc(configPath()).set(local.config);
      S.offerUpload = false;
      toast(tr('Dados deste aparelho guardados na sua conta.', 'This device\'s data is now saved to your account.'));
    } catch (_) { toast(tr('Não foi possível copiar os dados.', 'Unable to copy the data.'), true); }
    S.busy = false; render();
  }

  // ---------- small UI helpers ----------
  let toastTimer;
  function toast(text, important) {
    const t = document.getElementById('toast');
    t.textContent = text;
    t.className = 'show' + (important ? ' bad' : '');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => (t.className = ''), 3200);
  }
  let askResolve = null;
  function ask(title, message, action, destructive) {
    const d = document.getElementById('dialog');
    d.innerHTML = '<div class="box" role="dialog" aria-modal="true"><h3' + (destructive ? ' class="bad"' : '') + '>' + esc(title) + '</h3><p>' + esc(message) +
      '</p><div class="row end"><button class="text" data-act="ask-no">' + esc(tr('Cancelar', 'Cancel')) + '</button><button class="' + (destructive ? 'danger' : 'fill') + '" data-act="ask-yes">' + esc(action) + '</button></div></div>';
    d.hidden = false;
    d.querySelector('[data-act=ask-yes]').focus();
    return new Promise((res) => (askResolve = res));
  }
  function closeAsk(v) { const d = document.getElementById('dialog'); d.hidden = true; d.innerHTML = ''; askResolve?.(v); askResolve = null; }
  async function copy(text, done) {
    try { await navigator.clipboard.writeText(text); toast(done); }
    catch (_) {
      const d = document.getElementById('dialog');
      d.innerHTML = '<div class="box"><h3>' + esc(tr('Copie o texto abaixo', 'Copy the text below')) + '</h3><textarea id="copybox" rows="8" readonly>' + esc(text) +
        '</textarea><div class="row end"><button class="fill" data-act="ask-no">OK</button></div></div>';
      d.hidden = false; const b = document.getElementById('copybox'); b.focus(); b.select();
    }
  }

  const icon = (name) => '<span class="ic" aria-hidden="true">' + (ICONS[name] || '') + '</span>';
  const ICONS = {
    home: '<svg viewBox="0 0 24 24"><path d="M4 11 12 4l8 7v9h-5v-6H9v6H4z"/></svg>',
    lib: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="2.5"/></svg>',
    cal: '<svg viewBox="0 0 24 24"><rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M9 3v4M15 3v4"/></svg>',
    gear: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M5.6 18.4l2.1-2.1M16.3 7.7l2.1-2.1"/></svg>',
    plus: '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>',
    back: '<svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg>',
    note: '<svg viewBox="0 0 24 24"><path d="M9 18V6l10-2v12"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="16.5" cy="16" r="2.5"/></svg>',
    ok: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8"/><path d="m8.5 12 2.5 2.5 4.5-5"/></svg>',
    todo: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8"/></svg>',
    folder: '<svg viewBox="0 0 24 24"><path d="M3 7h6l2 2h10v10H3z"/></svg>',
    link: '<svg viewBox="0 0 24 24"><path d="M14 4h6v6M20 4l-9 9M18 14v6H4V6h6"/></svg>',
    copy: '<svg viewBox="0 0 24 24"><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V4H4v12h4"/></svg>',
    edit: '<svg viewBox="0 0 24 24"><path d="M4 20h4L19 9l-4-4L4 16z"/></svg>',
    trash: '<svg viewBox="0 0 24 24"><path d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13"/></svg>',
    cloud: '<svg viewBox="0 0 24 24"><path d="M7 18a4 4 0 0 1-.5-8A6 6 0 0 1 18 9a4.5 4.5 0 0 1-.5 9z"/><path d="m9.5 13.5 2 2 3.5-4"/></svg>',
    movie: '<svg viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m10 9 5 3-5 3z"/></svg>',
  };

  function statusOf(r) {
    if (PT.allConfirmed(r)) return [tr('Confirmado manualmente', 'Manually confirmed'), 'st4'];
    if (r.sentAt) return [tr('Enviado (manual)', 'Sent (manual)'), 'st3'];
    if (PT.ready(r)) return [tr('Pronto para envio', 'Ready to send'), 'st2'];
    return [tr('Rascunho', 'Draft'), 'st1'];
  }
  function item(r) {
    const [st, cls] = statusOf(r);
    return '<button class="item" data-act="open" data-id="' + esc(r.id) + '"><span class="art">' + icon(r.kind === 'album' ? 'lib' : 'note') +
      '</span><span class="grow"><b>' + esc(r.title) + '</b><small>' + esc(r.artist) + ' · ' + esc(r.kind === 'album' ? tr('Álbum', 'Album') : 'Single') +
      '</small><small class="' + cls + '">' + esc(st) + '</small>' + (r.plannedDate ? '<small>' + esc(fmtDate(r.plannedDate)) + '</small>' : '') + '</span></button>';
  }
  const empty = (title, msg) => '<div class="empty">' + icon('lib') + '<h3>' + esc(title) + '</h3><p>' + esc(msg) +
    '</p><button class="fill" data-act="new">' + icon('plus') + esc(tr('Criar lançamento', 'Create release')) + '</button></div>';
  const linkBtn = (url, valid, label, ic) => valid
    ? '<a class="btn" href="' + esc(url) + '" target="_blank" rel="noopener">' + icon(ic) + esc(label) + '</a>'
    : '<button class="btn" data-act="need-link">' + icon(ic) + esc(label) + '</button>';

  // ---------- screens ----------
  function home() {
    const rs = sorted();
    const tile = (t, n, ic) => '<div class="tile">' + icon(ic) + '<strong>' + n + '</strong><small>' + esc(t) + '</small></div>';
    return '<h1>' + esc(tr('Estúdio de lançamentos', 'Release studio')) + '</h1><p class="artist">' + esc(S.cfg.artist) + '</p>' +
      '<button class="fill" data-act="new">' + icon('plus') + esc(tr('Novo lançamento', 'New release')) + '</button>' +
      '<div class="tiles">' + tile(tr('Lançamentos', 'Releases'), rs.length, 'lib') +
      tile(tr('Prontos para envio', 'Ready to send'), rs.filter((r) => PT.ready(r) && !r.sentAt).length, 'movie') +
      tile(tr('Enviados', 'Sent'), rs.filter((r) => r.sentAt).length, 'cloud') + '</div>' +
      '<div class="row between"><h2>' + esc(tr('Recentes', 'Recent releases')) + '</h2><button class="text" data-act="nav" data-view="library">' + esc(tr('Ver todos', 'View all')) + '</button></div>' +
      (rs.length ? rs.slice(0, 4).map(item).join('') : empty(tr('Sua biblioteca começa aqui', 'Your library starts here'), tr('Cadastre o primeiro single ou álbum inédito.', 'Register your first unreleased single or album.'))) +
      '<section class="card"><h3>' + esc(tr('Distribuição via Make', 'Distribution via Make')) + '</h3><p>' +
      esc(tr('O Make monitora a pasta PUBLICAR. Abra a pasta, envie o MP4 e acompanhe o resultado no cenário.', 'Make monitors the PUBLICAR folder. Open the folder, upload the MP4 and check the scenario.')) +
      '</p><div class="row wrap">' + linkBtn(S.cfg.driveUrl, PT.allowedDriveUrl(S.cfg.driveUrl), tr('Abrir Drive', 'Open Drive'), 'folder') +
      linkBtn(S.cfg.makeUrl, PT.allowedMakeUrl(S.cfg.makeUrl), 'Make', 'link') + '</div></section>';
  }
  function library() {
    const q = S.query.trim().toLowerCase();
    const rs = sorted().filter((r) => (r.title + ' ' + r.artist).toLowerCase().includes(q));
    return '<div class="row between"><h1>' + esc(tr('Biblioteca', 'Library')) + '</h1><button class="round" data-act="new" aria-label="' + esc(tr('Novo lançamento', 'New release')) + '">' + icon('plus') + '</button></div>' +
      '<input id="search" type="search" value="' + esc(S.query) + '" placeholder="' + esc(tr('Buscar título ou artista', 'Search title or artist')) + '">' +
      '<div id="results">' + results(rs) + '</div>';
  }
  function results(rs) {
    if (!rs.length && !S.releases.length) return empty(tr('Nenhum lançamento cadastrado', 'No releases yet'), tr('Adicione músicas e vídeos para organizar a distribuição.', 'Add music and videos to organize distribution.'));
    if (!rs.length) return '<p>' + esc(tr('Nenhum resultado.', 'No results.')) + '</p>';
    return rs.map(item).join('');
  }
  function agenda() {
    const rs = S.releases.filter((r) => r.plannedDate).sort((a, b) => dayOf(a.plannedDate).localeCompare(dayOf(b.plannedDate)));
    return '<h1>' + esc(tr('Agenda', 'Calendar')) + '</h1><p>' + esc(tr('Datas de planejamento. Elas não agendam publicações no Make.', 'Planning dates. These do not schedule Make posts.')) + '</p>' +
      (rs.length ? rs.map(item).join('') : empty(tr('Nenhuma data planejada', 'No planned dates'), tr('Escolha uma data ao cadastrar um lançamento.', 'Choose a date when registering a release.')));
  }
  function settings() {
    const c = S.cfg;
    const where = S.store === 'cloud'
      ? tr('A biblioteca fica guardada na sua conta Claude e aparece em qualquer aparelho em que você abrir esta página. Os arquivos originais não são guardados aqui.', 'The library is saved to your Claude account and shows on any device where you open this page. Original files are not stored here.')
      : tr('A biblioteca está salva só neste navegador. Os arquivos originais não são guardados aqui.', 'The library is saved in this browser only. Original files are not stored here.');
    return '<h1>' + esc(tr('Configurações', 'Settings')) + '</h1><form id="cfgform" novalidate>' +
      '<label>' + esc(tr('Artista padrão', 'Default artist')) + '<input id="c-artist" value="' + esc(c.artist) + '"></label><em id="e-artist" class="err"></em>' +
      '<label>' + esc(tr('Idioma', 'Language')) + '<select id="c-lang"><option value="pt"' + (c.language === 'pt' ? ' selected' : '') + '>Português</option><option value="en"' + (c.language === 'en' ? ' selected' : '') + '>English</option></select></label>' +
      '<h2>' + esc(tr('Conexões de distribuição', 'Distribution links')) + '</h2><p>' + esc(tr('Os links abrem os serviços. Eles não autorizam uploads nem confirmam que o Make está conectado.', 'Links open services. They do not authorize uploads or verify that Make is connected.')) + '</p>' +
      '<label>' + esc(tr('Pasta PUBLICAR do Google Drive', 'Google Drive PUBLICAR folder')) + '<input id="c-drive" type="url" inputmode="url" value="' + esc(c.driveUrl) + '" placeholder="https://drive.google.com/drive/folders/..."></label><em id="e-drive" class="err"></em>' +
      '<label>' + esc(tr('Link do cenário Make', 'Make scenario URL')) + '<input id="c-make" type="url" inputmode="url" value="' + esc(c.makeUrl) + '" placeholder="https://us2.make.com/.../scenarios/..."></label><em id="e-make" class="err"></em>' +
      '<button class="fill" type="submit">' + esc(tr('Salvar configurações', 'Save settings')) + '</button></form>' +
      makeSection() +
      '<h2>' + esc(tr('Seus dados', 'Your data')) + '</h2><p>' + esc(where) + '</p>' +
      '<div class="row wrap"><button class="btn" data-act="backup">' + icon('copy') + esc(tr('Copiar backup JSON', 'Copy JSON backup')) + '</button></div>' +
      '<h3>' + esc(tr('Trazer um backup', 'Restore a backup')) + '</h3><p>' + esc(tr('Cole aqui o backup JSON copiado na versão antiga do app. Lançamentos com o mesmo código são substituídos.', 'Paste a JSON backup copied from the earlier app. Releases with the same id are replaced.')) + '</p>' +
      '<textarea id="importbox" rows="4" placeholder="{&quot;version&quot;:1, ...}"></textarea><button class="btn" data-act="import">' + esc(tr('Importar backup', 'Import backup')) + '</button>';
  }

  function makeSection() {
    const m = readMake();
    return '<h2>' + esc(tr('Envio para o Make', 'Sending to Make')) + '</h2><p>' + esc(tr('Cole uma vez o endereço e a chave do cenário PrimeTrack Music. Eles ficam guardados só neste aparelho, fora do backup.', 'Paste the PrimeTrack Music scenario address and key once. They stay on this device only, outside the backup.')) + '</p>' +
      '<form id="makeform" novalidate><label>' + esc(tr('Endereço do cenário (webhook)', 'Scenario address (webhook)')) + '<input id="m-url" type="url" inputmode="url" autocomplete="off" value="' + esc(m.url) + '" placeholder="https://hook.us2.make.com/..."></label><em id="e-murl" class="err"></em>' +
      '<label>' + esc(tr('Chave', 'Key')) + '<input id="m-key" type="password" autocomplete="off" value="' + esc(m.key) + '" placeholder="pt-..."></label><em id="e-mkey" class="err"></em>' +
      '<button class="fill" type="submit">' + esc(tr('Salvar envio para o Make', 'Save Make sending')) + '</button></form>';
  }
  function detail(r) {
    const [st] = statusOf(r);
    const check = (done, t, s) => '<li>' + icon(done ? 'ok' : 'todo') + '<span><b>' + esc(t) + '</b><small>' + esc(s) + '</small></span></li>';
    const canSend = PT.ready(r) && !r.sentAt && !S.busy;
    const driveOk = PT.allowedDriveUrl(S.cfg.driveUrl);
    return '<div class="row between bar"><button class="round" data-act="close" aria-label="' + esc(tr('Voltar', 'Back')) + '">' + icon('back') + '</button><span class="grow">' + esc(tr('Lançamento', 'Release')) +
      '</span><button class="round" data-act="edit" data-id="' + esc(r.id) + '" aria-label="' + esc(tr('Editar', 'Edit')) + '">' + icon('edit') + '</button><button class="round bad" data-act="delete" data-id="' + esc(r.id) + '" aria-label="' + esc(tr('Remover cadastro', 'Remove entry')) + '">' + icon('trash') + '</button></div>' +
      '<div class="head"><span class="art big">' + icon(r.kind === 'album' ? 'lib' : 'note') + '</span><div><h1>' + esc(r.title) + '</h1><p>' + esc(r.artist) + '</p>' + (r.plannedDate ? '<small>' + esc(fmtDate(r.plannedDate)) + '</small>' : '') + '<small class="pill">' + esc(st) + '</small></div></div>' +
      '<h2>' + esc(tr('Preparação', 'Preparation')) + '</h2><ul class="card checks">' +
      check(r.tracks.length > 0, tr('Faixas MP3', 'MP3 tracks'), r.tracks.length + ' ' + tr('referências', 'references')) +
      check(!!r.cover, tr('Capa', 'Cover'), r.cover ? r.cover.name : tr('Opcional', 'Optional')) +
      check(PT.ready(r), tr('Vídeo final MP4', 'Final MP4 video'), r.video ? r.video.name + ' · ' + PT.prettyBytes(r.video.bytes) : tr('Ainda não selecionado', 'Not selected yet')) + '</ul>' +
      (r.video && !PT.socialSizeEligible(r) ? '<p class="warn">' + esc(tr('O cenário atual limita Instagram e TikTok a arquivos menores que 45 MB. Prepare um vídeo menor para essas plataformas.', 'The current scenario limits Instagram and TikTok to files below 45 MB. Prepare a smaller video for them.')) + '</p>' : '') +
      '<h2>' + esc(tr('Legenda', 'Caption')) + '</h2><pre class="card cap">' + esc(PT.caption(r)) + '</pre><button class="btn" data-act="copycap" data-id="' + esc(r.id) + '">' + icon('copy') + esc(tr('Copiar legenda', 'Copy caption')) + '</button>' +
      '<h2>' + esc(tr('Distribuição', 'Distribution')) + '</h2><p>' + esc(tr('Confira se o vídeo é inédito e possui áudio. Envie o MP4 para PUBLICAR no Drive. O cenário Make fará as ações configuradas; esta tela não transmite arquivos.', 'Make sure the video is new and has audio. Upload the MP4 to PUBLICAR in Drive. Make handles its configured actions; this screen does not transmit files.')) + '</p>' +
      (canSend && driveOk ? '<a class="fill" href="' + esc(S.cfg.driveUrl) + '" target="_blank" rel="noopener">' + icon('folder') + esc(tr('Abrir pasta para enviar MP4', 'Open folder to upload MP4')) + '</a>'
        : '<button class="fill" ' + (canSend ? 'data-act="need-link"' : 'disabled') + '>' + icon('folder') + esc(tr('Abrir pasta para enviar MP4', 'Open folder to upload MP4')) + '</button>') +
      (r.sentAt ? '<p class="okline">' + esc(tr('Envio informado manualmente em', 'Upload manually recorded on') + ' ' + fmtDate(r.sentAt)) + '</p>'
        : '<button class="btn" data-act="sent" data-id="' + esc(r.id) + '"' + (canSend ? '' : ' disabled') + '>' + icon('cloud') + esc(tr('Marcar envio realizado', 'Mark upload completed')) + '</button>') +
      '<h3>' + esc(tr('Confirmação manual nas redes', 'Manual social confirmation')) + '</h3><p class="warn small">' + esc(tr('Marque apenas após verificar a publicação real na rede.', 'Check only after verifying the actual post on the platform.')) + '</p>' +
      PT.platforms.map((p) => '<label class="tick"><input type="checkbox" data-act="confirm" data-id="' + esc(r.id) + '" data-p="' + p + '"' + (r.confirmed.includes(p) ? ' checked' : '') + (r.sentAt && !S.busy ? '' : ' disabled') + '> ' + p + '</label>').join('') +
      '<h3>' + esc(tr('Registro no Make', 'Record in Make')) + '</h3><p class="small">' + esc(tr('Manda título, artista, legenda, data e nomes dos arquivos para o banco PrimeTrack Music no Make. Não publica nada nas redes.', 'Sends title, artist, caption, date and file names to the PrimeTrack Music store in Make. It does not post anything.')) + '</p>' +
      (r.makeSentAt ? '<p class="okline">' + esc(tr('Enviado ao Make em', 'Sent to Make on') + ' ' + fmtDate(r.makeSentAt)) + '</p>' : '') +
      '<button class="btn" data-act="tomake" data-id="' + esc(r.id) + '"' + (S.busy ? ' disabled' : '') + '>' + icon('link') + esc(r.makeSentAt ? tr('Enviar de novo para o Make', 'Send to Make again') : tr('Enviar para o Make', 'Send to Make')) + '</button>';
  }

  function editorView() {
    const e = S.editor, d = e.draft;
    const media = (key, title, ic, items, accept, multi) => '<div class="card media">' + '<div class="row">' + icon(ic) + '<b class="grow">' + esc(title) + '</b>' +
      (items.length ? '<button class="round" type="button" data-act="clear-' + key + '" aria-label="' + esc(tr('Remover referência', 'Remove reference')) + '">×</button>' : '') + '</div>' +
      items.map((m) => '<small>' + esc(m.name) + ' · ' + esc(PT.prettyBytes(m.bytes)) + '</small>').join('') +
      '<label class="btn file">' + esc(items.length ? tr('Substituir', 'Replace') : tr('Selecionar', 'Select')) + '<input type="file" data-media="' + key + '" accept="' + accept + '"' + (multi ? ' multiple' : '') + '></label></div>';
    return '<div class="row between bar"><button class="round" data-act="cancel-edit" aria-label="' + esc(tr('Voltar', 'Back')) + '">' + icon('back') + '</button><span class="grow">' +
      esc(e.originalId ? tr('Editar lançamento', 'Edit release') : tr('Novo lançamento', 'New release')) + '</span></div>' +
      '<form id="relform" novalidate><h2>' + esc(tr('Informações do lançamento', 'Release details')) + '</h2>' +
      '<label>' + esc(tr('Título', 'Title')) + '<input id="r-title" value="' + esc(d.title) + '"></label><em id="e-title" class="err"></em>' +
      '<label>' + esc(tr('Artista ou projeto', 'Artist or project')) + '<input id="r-artist" value="' + esc(d.artist) + '"></label><em id="e-rartist" class="err"></em>' +
      '<label>' + esc(tr('Formato', 'Format')) + '<select id="r-kind"><option value="single"' + (d.kind === 'single' ? ' selected' : '') + '>Single</option><option value="album"' + (d.kind === 'album' ? ' selected' : '') + '>' + esc(tr('Álbum / set', 'Album / set')) + '</option></select></label>' +
      '<label>' + esc(tr('Descrição', 'Description')) + '<textarea id="r-desc" rows="4">' + esc(d.description) + '</textarea></label>' +
      '<label>' + esc(tr('Data planejada (opcional)', 'Planned date (optional)')) + '<input id="r-date" type="date" value="' + esc(dayOf(d.plannedDate)) + '"></label>' +
      '<h2>' + esc(tr('Arquivos do projeto', 'Project files')) + '</h2><p class="small">' + esc(tr('O cadastro guarda apenas nomes e tamanhos. Os arquivos originais permanecem no seu aparelho ou Drive.', 'The catalog stores file names and sizes only. Original files stay on your device or Drive.')) + '</p>' +
      media('tracks', tr('Faixas MP3', 'MP3 tracks'), 'note', d.tracks, '.mp3,audio/mpeg', true) +
      media('cover', tr('Capa (JPG ou PNG)', 'Cover (JPG or PNG)'), 'lib', d.cover ? [d.cover] : [], '.png,.jpg,.jpeg,image/png,image/jpeg', false) +
      media('video', tr('Vídeo final MP4', 'Final MP4 video'), 'movie', d.video ? [d.video] : [], '.mp4,video/mp4', false) +
      (d.video && d.video.bytes >= PT.socialVideoLimit ? '<p class="warn">' + esc(tr('Arquivo com 45 MB ou mais: o fluxo Make atual pode ignorá-lo no Instagram e TikTok.', '45 MB or larger: the current Make flow may skip Instagram and TikTok.')) + '</p>' : '') +
      (e.originalId && find(e.originalId)?.sentAt ? '<p class="warn">' + esc(tr('Alterar a referência do vídeo limpa a marcação de envio. Isso não remove posts existentes.', 'Changing the video reference clears the sent status. It does not remove existing posts.')) + '</p>' : '') +
      '<button class="fill" type="submit">' + esc(tr('Salvar lançamento', 'Save release')) + '</button></form>';
  }

  function render() {
    const nav = [['home', tr('Início', 'Home'), 'home'], ['library', tr('Biblioteca', 'Library'), 'lib'], ['agenda', tr('Agenda', 'Calendar'), 'cal'], ['settings', tr('Configurações', 'Settings'), 'gear']];
    const focus = document.activeElement?.id;
    const r = S.detail ? find(S.detail) : null;
    if (S.detail && !r && S.store !== 'loading') S.detail = null;
    let body;
    if (S.editor) body = editorView();
    else if (r) body = detail(r);
    else body = { home, library, agenda, settings }[S.view]();
    const banner = S.store === 'loading' ? '<p class="note">' + esc(tr('Carregando sua biblioteca…', 'Loading your library…')) + '</p>'
      : S.offerUpload ? '<div class="card note">' + esc(tr('Há lançamentos salvos só neste navegador.', 'Some releases are saved in this browser only.')) + ' <button class="btn" data-act="upload"' + (S.busy ? ' disabled' : '') + '>' + esc(tr('Guardar na minha conta', 'Save to my account')) + '</button></div>'
      : S.store === 'local' ? '<p class="note">' + esc(tr('Salvando só neste navegador.', 'Saving in this browser only.')) + '</p>' : '';
    app.innerHTML = '<header><img src="' + (window.PT_LOGO || '') + '" alt="" width="40" height="40"><div><b>PrimeTrack</b><span>MUSIC</span></div></header>' +
      '<nav class="rail">' + nav.map(([v, l, ic]) => '<button data-act="nav" data-view="' + v + '"' + (S.view === v && !S.editor && !r ? ' aria-current="page"' : '') + '>' + icon(ic) + '<span>' + esc(l) + '</span></button>').join('') + '</nav>' +
      '<main>' + banner + body + '</main>' +
      '<nav class="bottom">' + nav.map(([v, l, ic]) => '<button data-act="nav" data-view="' + v + '"' + (S.view === v && !S.editor && !r ? ' aria-current="page"' : '') + '>' + icon(ic) + '<span>' + esc(l) + '</span></button>').join('') + '</nav>';
    if (focus === 'search') { const s = document.getElementById('search'); s.focus(); s.setSelectionRange(s.value.length, s.value.length); }
    document.documentElement.lang = S.cfg.language === 'en' ? 'en' : 'pt-BR';
  }

  // ---------- actions ----------
  function readDraft() {
    const d = S.editor.draft, v = (id) => document.getElementById(id)?.value ?? '';
    if (!document.getElementById('r-title')) return d;
    d.title = v('r-title'); d.artist = v('r-artist'); d.kind = v('r-kind') === 'album' ? 'album' : 'single';
    d.description = v('r-desc'); const day = v('r-date'); d.plannedDate = day ? day + 'T00:00:00.000' : null;
    return d;
  }
  function openEditor(id) {
    const o = id ? find(id) : null;
    S.editor = { originalId: o ? o.id : null, draft: o ? JSON.parse(JSON.stringify(o)) : { title: '', artist: S.cfg.artist, kind: 'single', description: '', plannedDate: null, tracks: [], cover: null, video: null } };
    render(); scrollTo(0, 0);
  }
  async function submitEditor() {
    const d = readDraft();
    const et = document.getElementById('e-title'), ea = document.getElementById('e-rartist');
    et.textContent = d.title.trim() ? '' : tr('Informe o título', 'Enter a title');
    ea.textContent = d.artist.trim() ? '' : tr('Informe o artista', 'Enter an artist');
    if (!d.title.trim() || !d.artist.trim()) return;
    const old = S.editor.originalId ? find(S.editor.originalId) : null;
    const changedVideo = !!old && (old.video?.name !== d.video?.name || old.video?.bytes !== d.video?.bytes);
    const r = PT.release({
      id: old ? old.id : String(Date.now() * 1000), title: d.title.trim(), artist: d.artist.trim(), kind: d.kind, description: d.description.trim(),
      createdAt: old ? old.createdAt : new Date().toISOString(), plannedDate: d.plannedDate, tracks: d.tracks, cover: d.cover, video: d.video,
      sentAt: changedVideo ? null : old?.sentAt ?? null, confirmed: changedVideo ? [] : old?.confirmed ?? [],
    });
    S.busy = true;
    const ok = await saveRelease(r);
    S.busy = false;
    if (ok) { S.editor = null; S.detail = r.id; toast(tr('Lançamento salvo', 'Release saved')); render(); scrollTo(0, 0); }
  }

  app.addEventListener('click', async (ev) => {
    const el = ev.target.closest('[data-act]');
    if (!el || el.disabled) return;
    const act = el.dataset.act, id = el.dataset.id;
    if (act === 'confirm') return;
    if (act === 'nav') { S.view = el.dataset.view; S.detail = null; S.editor = null; render(); scrollTo(0, 0); }
    else if (act === 'new') openEditor(null);
    else if (act === 'open') { S.detail = id; render(); scrollTo(0, 0); }
    else if (act === 'close') { S.detail = null; render(); }
    else if (act === 'edit') openEditor(id);
    else if (act === 'cancel-edit') { S.editor = null; render(); }
    else if (act.startsWith('clear-')) { readDraft(); const k = act.slice(6); S.editor.draft[k] = k === 'tracks' ? [] : null; render(); }
    else if (act === 'need-link') { toast(tr('Configure o link em Configurações.', 'Configure the link in Settings.'), true); S.detail = null; S.editor = null; S.view = 'settings'; render(); }
    else if (act === 'copycap') copy(PT.caption(find(id)), tr('Legenda copiada', 'Caption copied'));
    else if (act === 'backup') copy(PT.encode(S.cfg, S.releases), tr('Backup de metadados copiado.', 'Metadata backup copied.'));
    else if (act === 'upload') uploadLocal();
    else if (act === 'tomake') sendToMake(find(id));
    else if (act === 'import') {
      let data;
      try { data = PT.decode(document.getElementById('importbox').value.trim()); }
      catch (_) { toast(tr('Esse texto não é um backup válido do app.', 'That text is not a valid app backup.'), true); return; }
      if (!(await ask(tr('Importar backup?', 'Import backup?'), tr('Vou adicionar ' + data.releases.length + ' lançamento(s). Os que tiverem o mesmo código serão substituídos.', 'This adds ' + data.releases.length + ' release(s). Ones with the same id are replaced.'), tr('Importar', 'Import')))) return;
      S.busy = true;
      let ok = true;
      for (const r of data.releases) ok = (await saveRelease(r)) && ok;
      S.busy = false;
      toast(ok ? tr('Backup importado.', 'Backup imported.') : tr('Parte do backup não foi salva.', 'Part of the backup was not saved.'), !ok);
      render();
    } else if (act === 'sent') {
      const r = find(id);
      if (await ask(tr('Confirmar envio ao Drive', 'Confirm upload to Drive'), tr('Você já enviou o vídeo final à pasta PUBLICAR? O PrimeTrack Music não envia nem verifica arquivos nesta versão. O Make poderá publicá-lo nas redes habilitadas.', 'Have you uploaded the final video to PUBLICAR? This version does not upload or verify files. Make may publish it on the enabled networks.'), tr('Já enviei', 'I uploaded it'))) {
        S.busy = true; await saveRelease(PT.markSent(r, new Date().toISOString())); S.busy = false; render();
      }
    } else if (act === 'delete') {
      if (await ask(tr('Remover lançamento local?', 'Remove local release?'), tr('Isso exclui apenas o cadastro deste lançamento. Não exclui áudios, vídeos ou publicações das redes.', 'This deletes only the catalog entry. It does not delete audio, video or social posts.'), tr('Remover', 'Remove'), true)) {
        if (await deleteRelease(id)) { S.detail = null; render(); }
      }
    }
  });
  document.getElementById('dialog').addEventListener('click', (ev) => {
    const a = ev.target.closest('[data-act]')?.dataset.act;
    if (a === 'ask-yes') closeAsk(true); else if (a === 'ask-no' || ev.target.id === 'dialog') closeAsk(false);
  });
  addEventListener('keydown', (ev) => { if (ev.key === 'Escape' && !document.getElementById('dialog').hidden) closeAsk(false); });

  app.addEventListener('change', async (ev) => {
    const t = ev.target;
    if (t.dataset.act === 'confirm') {
      const r = find(t.dataset.id);
      S.busy = true; await saveRelease(PT.confirm(r, t.dataset.p, t.checked)); S.busy = false; render();
    } else if (t.dataset.media) {
      readDraft();
      const files = [...t.files].filter((f) => f.size > 0).map((f) => ({ name: f.name, bytes: f.size }));
      if (!files.length) { toast(tr('Não foi possível selecionar o arquivo.', 'Unable to select the file.'), true); return; }
      const k = t.dataset.media;
      S.editor.draft[k] = k === 'tracks' ? files : files[0];
      render();
    }
  });
  app.addEventListener('input', (ev) => {
    if (ev.target.id === 'search') {
      S.query = ev.target.value;
      const q = S.query.trim().toLowerCase();
      document.getElementById('results').innerHTML = results(sorted().filter((r) => (r.title + ' ' + r.artist).toLowerCase().includes(q)));
    }
  });
  app.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    if (ev.target.id === 'relform') return submitEditor();
    if (ev.target.id === 'makeform') {
      const url = document.getElementById('m-url').value.trim(), key = document.getElementById('m-key').value.trim();
      const eu = url && !PT.allowedHookUrl(url) ? tr('Use o endereço de webhook do Make (https://hook...make.com/...)', 'Use the Make webhook address (https://hook...make.com/...)') : '';
      const ek = url && !key ? tr('Cole a chave também', 'Paste the key too') : '';
      document.getElementById('e-murl').textContent = eu; document.getElementById('e-mkey').textContent = ek;
      if (eu || ek) return;
      toast(writeMake({ url, key }) ? tr('Envio para o Make salvo neste aparelho.', 'Make sending saved on this device.') : tr('Salvo só até fechar o app: este navegador não guarda dados.', 'Saved until you close the app: this browser does not keep data.'), false);
      return;
    }
    if (ev.target.id === 'cfgform') {
      const v = (id) => document.getElementById(id).value.trim();
      const artist = v('c-artist'), drive = v('c-drive'), make = v('c-make');
      const ea = !artist ? tr('Informe um artista', 'Enter an artist') : '';
      const ed = drive && !PT.allowedDriveUrl(drive) ? tr('Use um link de pasta do Google Drive', 'Use a Google Drive folder URL') : '';
      const em = make && !PT.allowedMakeUrl(make) ? tr('Use um link de cenário Make', 'Use a Make scenario URL') : '';
      document.getElementById('e-artist').textContent = ea; document.getElementById('e-drive').textContent = ed; document.getElementById('e-make').textContent = em;
      if (ea || ed || em) return;
      if (await saveConfig({ artist, driveUrl: drive, makeUrl: make, language: v('c-lang') === 'en' ? 'en' : 'pt' })) { render(); toast(tr('Configurações salvas', 'Settings saved')); }
    }
  });

  // Keep the open screen and an unsaved draft across a page update.
  const hot = window.claude?.hot;
  hot?.snapshot(() => { if (S.editor) readDraft(); return { view: S.view, detail: S.detail, editor: S.editor, query: S.query }; });
  const boot = (d) => {
    if (d && typeof d === 'object') { S.view = d.view || 'home'; S.detail = d.detail || null; S.editor = d.editor || null; S.query = d.query || ''; }
    connectCloud();
  };
  hot?.ready ? hot.ready(boot) : boot(hot?.data ?? {});
}
