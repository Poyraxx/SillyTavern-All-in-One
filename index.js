const URL = 'http://127.0.0.1:8771';
const ctx = () => SillyTavern.getContext();

async function call(name, args) {
    const r = await fetch(`${URL}/tool/${name}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Daevrim': '1' },
        body: JSON.stringify(args ?? {}),
    });
    const j = await r.json();
    refresh();
    return j.result;
}

const str = { type: 'string' };
const list = { type: 'array', items: { type: 'string' } };
const obj = (properties, required = []) => ({ $schema: 'http://json-schema.org/draft-04/schema#', type: 'object', properties, required });

const TOOLS = [
    ['gecmis_ara', 'Geçmişi ara', 'Kampanya kaydında eski olayları, konuşmaları ve kişileri arar. Geçmişte ne olduğundan emin değilsen önce bunu kullan.',
        obj({ sorgu: { type: 'string', description: 'Aranacak isim, yer veya olay' } }, ['sorgu'])],
    ['kisi_bilgisi', 'Kişi bilgisi', 'Kayıtlı bir NPC hakkında oyuncunun bildiği bilgileri ve oyuncuyla ilişkisini getirir.',
        obj({ ad: str }, ['ad'])],
    ['sahne_guncelle', 'Sahne', 'Tarih, saat, yer veya sahnedeki kişiler değiştiğinde sahneyi kaydeder.',
        obj({ tarih: { type: 'string', description: 'Örn. 26 Ekim 850, 14.00' }, yer: str, sahnedekiler: list, durum: { type: 'string', description: 'Sahnenin kısa özeti' } })],
    ['oyuncu_guncelle', 'Oyuncu durumu', 'Oyuncunun sağlık (0-10), enerji (0-10) veya ODM gazı (0-100) değiştiğinde kaydeder.',
        obj({ saglik: { type: 'integer' }, enerji: { type: 'integer' }, gaz: { type: 'integer' } })],
    ['envanter_guncelle', 'Envanter', 'Oyuncu eşya aldığında, kaybettiğinde veya para harcadığında/kazandığında kaydeder. Para değişimini artı/eksi olarak ver; bakiye bilinmiyorsa ve sahnede netleştiyse gumus/bakir ile toplamı ver.',
        obj({ ekle: list, cikar: list, gumus_degisim: { type: 'integer' }, bakir_degisim: { type: 'integer' }, gumus: { type: 'integer' }, bakir: { type: 'integer' } })],
    ['iliski_guncelle', 'İlişki', 'Oyuncunun bir NPC ile ilişkisi belirgin biçimde değiştiğinde yeni durumu kaydeder.',
        obj({ ad: str, durum: str }, ['ad', 'durum'])],
    ['olay_kaydet', 'Olay', 'Hikâyede önemli bir olay olduğunda zaman çizelgesine kısa bir kayıt ekler.',
        obj({ baslik: str, aciklama: str }, ['baslik'])],
    ['mektup_yaz', 'Mektup', 'Hikâyede bir mektup, not, emir, rapor veya belge yazıldığında ya da oyuncuya verildiğinde tam metnini kaydeder; oyuncu panelde kâğıt olarak görür. Oyuncu mektubu verirse, gönderirse veya kaybederse aynı başlıkla envanter_guncelle ile çıkar.',
        obj({ baslik: str, kimden: str, kime: str, metin: str }, ['baslik', 'metin'])],
    ['plan_guncelle', 'Plan', 'Oyuncu bir plan yaptığında, plan değiştiğinde veya tamamlandığında kaydeder. Tamamlandıysa bitti=true ver.',
        obj({ baslik: str, sonraki: { type: 'string', description: 'Sıradaki adım' }, bitti: { type: 'boolean' } }, ['baslik'])],
    ['hatirla', 'Bellek', 'Oyuncu kalıcı bir kural veya tercih belirttiğinde (oyun dışı, parantez içinde) kaydeder.',
        obj({ metin: str }, ['metin'])],
];

function registerTools() {
    for (const [name, displayName, description, parameters] of TOOLS) {
        ctx().registerFunctionTool({
            name, displayName, description, parameters,
            action: (args) => call(name, args),
            formatMessage: () => '',
            shouldRegister: () => true,
            stealth: false,
        });
    }
}

async function inject() {
    try {
        const j = await (await fetch(`${URL}/context`)).json();
        const c = ctx();
        c.setExtensionPrompt('daevrim', j.text, c.extensionPromptTypes?.IN_CHAT ?? 1, 2, false, 0);
    } catch (e) {
        console.warn('[Daevrim] köprü yok', e);
    }
}

const EVERY = 4;
let count = 0;
let syncing = false;

const SYNC_PROMPT = (done) => `[OOC: Bu bir kayıt görevidir, hikâyeye devam etme.]
Son ${EVERY * 2} mesajı oku ve Daevrim kaydında eksik kalan değişiklikleri çıkar. Yalnızca JSON döndür, başka hiçbir şey yazma:
{"sahne": {"tarih": "", "yer": "", "sahnedekiler": [], "durum": ""} veya null,
 "oyuncu": {"saglik": 0-10, "enerji": 0-10, "gaz": 0-100} veya null,
 "envanter": {"ekle": [], "cikar": [], "gumus_degisim": 0, "bakir_degisim": 0} veya null,
 "iliskiler": [{"ad": "", "durum": ""}],
 "olaylar": [{"baslik": "", "aciklama": ""}]}
Sadece sohbette gerçekten olan değişiklikleri yaz. Değişmeyen alanı null veya boş bırak. Uydurma.
Bu değişiklikler zaten kaydedildi, tekrar yazma:
${done || 'yok'}`;

async function sync() {
    if (syncing) return;
    syncing = true;
    try {
        const done = (await (await fetch(`${URL}/recent`)).json()).text;
        const raw = await ctx().generateQuietPrompt({ quietPrompt: SYNC_PROMPT(done), responseLength: 800 });
        const m = String(raw).match(/\{[\s\S]*\}/);
        if (!m) return;
        const out = await call('sync', JSON.parse(m[0]));
        console.log('[Daevrim] otomatik kayıt', out);
        count = 0;
    } catch (e) {
        console.warn('[Daevrim] otomatik kayıt başarısız', e);
    } finally {
        syncing = false;
    }
}

const sent = new Set();
const keyOf = (m, id) => `${m.send_date}-${id}-${m.swipe_id || 0}`;

async function rewind(upto) {
    const chat = ctx().chat;
    const keys = [];
    for (let i = Math.min(upto, chat.length - 1); i >= 0 && keys.length < 400; i--) keys.push(keyOf(chat[i], i));
    const out = await call('rewind', { keys });
    console.log('[Daevrim]', out);
    count = 0;
}

async function rewindHere(id) {
    const c = ctx();
    const ok = await c.callGenericPopup('Bu mesajdan sonraki her şey silinecek ve Daevrim kaydı bu ana dönecek.', c.POPUP_TYPE.CONFIRM);
    if (!ok) return;
    if (id < c.chat.length - 1) await c.executeSlashCommandsWithOptions(`/cut ${id + 1}-${c.chat.length - 1}`);
    await rewind(id);
}

function buttons() {
    document.querySelectorAll('#chat .mes').forEach((el) => {
        const box = el.querySelector('.extraMesButtons');
        if (!box || box.querySelector('.daevrim_rw')) return;
        const b = document.createElement('div');
        b.className = 'mes_button daevrim_rw fa-solid fa-clock-rotate-left';
        b.title = 'Buraya geri dön';
        b.addEventListener('click', () => rewindHere(Number(el.getAttribute('mesid'))));
        box.prepend(b);
    });
}
async function logTurn(id) {
    const m = ctx().chat[id];
    if (!m || m.is_system || m.extra?.tool_invocations || !m.mes) return;
    const key = keyOf(m, id);
    if (sent.has(key)) return;
    sent.add(key);
    if (!m.is_user && ++count >= EVERY) setTimeout(sync, 1500);
    try {
        await fetch(`${URL}/tool/turn`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'X-Daevrim': '1' },
            body: JSON.stringify({ id: key, rol: m.is_user ? 'oyuncu' : 'gm', metin: m.mes }),
        });
    } catch { }
}

const esc = (s) => String(s ?? '—').replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);

let tab = 'durum';

const bar = (v, max = 100) => `<div class="d_bar"><span style="width:${Math.max(0, Math.min(100, (Number(v) || 0) / max * 100))}%"></span></div>`;

function views(s) {
    const o = s.oyuncu;
    const k = s.kartlar;
    const stats = s.yetenekler ? Object.entries(s.yetenekler).filter(([x]) => x !== 'scale') : [];
    return {
        durum: `
<div class="d_sec"><b>${esc(s.tarih)}</b><br>${esc(s.yer)}<br><small>${esc(s.sahnedekiler.join(', '))}</small></div>
<div class="d_sec"><b>${esc(o.ad)}</b> — ${esc(o.rütbe)}
<div class="d_row">Sağlık ${esc(o.sağlık)}/10 ${bar(o.sağlık, 10)}</div>
<div class="d_row">Enerji ${esc(o.enerji)}/10 ${bar(o.enerji, 10)}</div>
<div class="d_row">Titan %${esc(o.titan_rezerv)} ${bar(o.titan_rezerv)}</div>
${o.gaz != null ? `<div class="d_row">Gaz %${esc(o.gaz)} ${bar(o.gaz)}</div>` : ''}</div>
<div class="d_sec"><b>Para</b> ${esc(s.para)}<br><b>Eşyalar</b> ${esc(s.üzerindekiler.join(', ') || '—')}</div>
<div class="d_sec"><b>İlişkiler</b>${s.ilişkiler.map((r) => `<div><i>${esc(r.ad)}</i>: ${esc(r.durum)}</div>`).join('')}</div>
<div class="d_sec"><b>Son olaylar</b>${s.olaylar.slice().reverse().map((e) => `<div><i>${esc(e.tarih)}</i> ${esc(e.başlık)}</div>`).join('') || '<div>—</div>'}</div>
${s.bellek.length ? `<div class="d_sec"><b>Bellek</b>${s.bellek.map((b) => `<div>${esc(b)}</div>`).join('')}</div>` : ''}`,
        yetenek: `
<div class="d_stats">${stats.map(([x, v]) => `<div class="d_stat"><small>${esc(x)}</small><b>${esc(v)}</b>${bar(v, s.yetenekler.scale || 20)}</div>`).join('')}</div>
<div class="d_cards">${k.kartlar.map((c) => `<div class="d_card d_t_${esc(String(c.tier || '').toLowerCase())}"><div class="d_tier">${esc(c.tier)}</div><b>${esc(c.name)}</b>${c.level != null ? `<small>Seviye ${esc(c.level)}</small>` : ''}</div>`).join('')}</div>
<div class="d_card d_titan"><b>${esc(k.titan.ad)}</b><small>Alındı: ${esc(k.titan.alındı)} · Önceki: ${esc(k.titan.önceki)}</small>
<div class="d_row">Rezerv %${esc(k.titan.rezerv)} ${bar(k.titan.rezerv)}</div><small>Lanetin sonu: ${esc(k.titan.lanet_sonu)}</small>
${Object.entries(k.titan_yetenekleri).map(([x, v]) => `<div class="d_row">${esc(x)} %${esc(v)} ${bar(v)}</div>`).join('')}</div>
${Object.keys(k.gelişen).length ? `<div class="d_card"><b>Gelişen yetenekler</b>${Object.entries(k.gelişen).map(([x, v]) => `<div class="d_row">${esc(x)} %${esc(v)} ${bar(v)}</div>`).join('')}</div>` : ''}
${k.ackerman ? `<div class="d_card"><b>Ackerman</b><small>${esc(k.ackerman)}</small></div>` : ''}
${Object.keys(k.eğitim).length ? `<div class="d_sec"><b>Eğitim</b>${Object.entries(k.eğitim).map(([x, v]) => `<div><i>${esc(x)}</i>: ${esc(typeof v === 'object' ? JSON.stringify(v) : v)}</div>`).join('')}</div>` : ''}`,
        plan: s.planlar.map((p) => `<div class="d_plan d_${esc(p.durum)}"><div class="d_pst">${esc(p.durum)}</div><b>${esc(p.başlık)}</b>
${p.sonraki ? `<div>→ ${esc(p.sonraki)}</div>` : ''}${p.kimler.length ? `<small>${esc(p.kimler.join(', '))}</small>` : ''}</div>`).join('') || '<div class="d_sec">Açık plan yok.</div>',
        mektup: s.mektuplar.slice().reverse().map((m) => `<div class="d_paper"><div class="d_ptitle">${esc(m.başlık)}</div>
${m.kimden || m.kime ? `<small>${m.kimden ? 'Kimden: ' + esc(m.kimden) : ''} ${m.kime ? 'Kime: ' + esc(m.kime) : ''}</small>` : ''}
${m.tarih ? `<small>${esc(m.tarih)}</small>` : ''}<div class="d_ptext">${esc(m.metin || '—')}</div></div>`).join('') || '<div class="d_sec">Mektup yok.</div>',
    };
}

async function refresh() {
    const el = document.getElementById('daevrim_body');
    if (!el) return;
    try {
        const s = await (await fetch(`${URL}/state`)).json();
        el.innerHTML = views(s)[tab];
    } catch {
        el.innerHTML = '<div class="d_sec">Daevrim köprüsü kapalı.</div>';
    }
}

function panel() {
    const box = document.createElement('div');
    box.id = 'daevrim_panel';
    box.innerHTML = `<div id="daevrim_head">Daevrim</div><div id="daevrim_tabs">${[['durum', 'Durum'], ['yetenek', 'Yetenekler'], ['plan', 'Planlar'], ['mektup', 'Mektuplar']].map(([k, v]) => `<span data-tab="${k}" class="${k === tab ? 'on' : ''}">${v}</span>`).join('')}</div><div id="daevrim_body"></div>`;
    document.body.appendChild(box);
    box.querySelectorAll('#daevrim_tabs span').forEach((x) => x.addEventListener('click', () => {
        tab = x.dataset.tab;
        box.querySelectorAll('#daevrim_tabs span').forEach((y) => y.classList.toggle('on', y === x));
        refresh();
    }));
    if (localStorage.getItem('daevrim_open') !== '0') box.classList.add('open');
    document.getElementById('daevrim_head').addEventListener('click', () => {
        box.classList.toggle('open');
        localStorage.setItem('daevrim_open', box.classList.contains('open') ? '1' : '0');
        if (box.classList.contains('open')) refresh();
    });
}

jQuery(() => {
    const { eventSource, eventTypes } = ctx();
    registerTools();
    panel();
    eventSource.on(eventTypes.GENERATION_AFTER_COMMANDS, inject);
    eventSource.on(eventTypes.MESSAGE_SENT, logTurn);
    eventSource.on(eventTypes.MESSAGE_RECEIVED, logTurn);
    eventSource.on(eventTypes.CHAT_CHANGED, () => { refresh(); setTimeout(buttons, 500); });
    eventSource.on(eventTypes.USER_MESSAGE_RENDERED, buttons);
    eventSource.on(eventTypes.CHARACTER_MESSAGE_RENDERED, buttons);
    eventSource.on(eventTypes.MORE_MESSAGES_LOADED, buttons);
    eventSource.on(eventTypes.MESSAGE_DELETED, (n) => rewind(n - 1));
    eventSource.on(eventTypes.MESSAGE_SWIPED, (id) => rewind(id));
    eventSource.on(eventTypes.GENERATION_STARTED, async (type, _o, dry) => {
        if (dry || type !== 'regenerate') return;
        const chat = ctx().chat;
        await rewind(chat.length - 1 - (chat.at(-1)?.is_user ? 0 : 1));
    });
    refresh();
    setInterval(() => document.getElementById('daevrim_panel')?.classList.contains('open') && refresh(), 15000);
});
