'use strict';

const $ = (s) => document.querySelector(s);
const fold = (s) => String(s ?? '').replace(/İ/g, 'i').replace(/I/g, 'ı').toLocaleLowerCase('tr');
const clone = (x) => JSON.parse(JSON.stringify(x));
const cut = (s, n) => String(s ?? '').slice(0, n);
const same = (a, b) => fold(a).trim() === fold(b).trim();
const esc = (s) => String(s ?? '—').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const tok = (s) => Math.ceil(String(s ?? '').length / 3);
const now = () => new Date().toISOString();

const A = window.Android ?? {
    load: (n) => localStorage.getItem('f_' + n) ?? '',
    save: (n, t) => { localStorage.setItem('f_' + n, t); return true; },
    asset: () => { const x = new XMLHttpRequest(); x.open('GET', '../data/bundle.json', false); x.send(); return x.responseText; },
    export: (n, t) => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([t])); a.download = n; a.click(); return n; },
    request(id, url, key, session, body, stream) {
        const ctl = new AbortController();
        (A._c ??= {})[id] = ctl;
        fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key, ...(session ? { 'x-opencode-session': session } : {}) }, body, signal: ctl.signal }).then(async (r) => {
            if (!r.ok) return net(id, 'error', r.status + ' ' + await r.text());
            if (!stream) return net(id, 'body', await r.text());
            const rd = r.body.getReader();
            const dec = new TextDecoder();
            let buf = '';
            for (;;) {
                const { done, value } = await rd.read();
                if (done) break;
                buf += dec.decode(value, { stream: true });
                const lines = buf.split('\n');
                buf = lines.pop();
                for (const l of lines) if (l.startsWith('data:')) net(id, 'data', l.slice(5).trim());
            }
        }).catch((e) => { if (!ctl.signal.aborted) net(id, 'error', '0 ' + e.message); }).finally(() => net(id, 'end', ''));
    },
    abort: (id) => A._c?.[id]?.abort(),
};

let S;
let busy = null;
let shown = 30;
let tab = 'durum';
let saveTimer = 0;
const ICON_SEND = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 19V5M5 12l7-7 7 7"/></svg>';
const ICON_STOP = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="7" y="7" width="10" height="10" rx="2" fill="currentColor"/></svg>';
const docked = matchMedia('(min-width: 1000px) and (orientation: landscape)');
docked.addEventListener('change', () => { if (S) panelBody(); });
const pending = [];

function save() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(flush, 800);
}

window.flush = () => {
    clearTimeout(saveTimer);
    if (S) A.save('state.json', JSON.stringify(S));
};

function boot() {
    const raw = A.load('state.json');
    if (raw) {
        S = JSON.parse(raw);
    } else {
        const b = JSON.parse(A.asset('data/bundle.json'));
        const head = b.sohbet.başlık ?? {};
        S = {
            v: 1,
            char: b.karakter,
            user: b.kullanıcı,
            main: b.ana_prompt,
            lore: b.lorebook,
            camp: b.kampanya ?? {},
            head: { user_name: head.user_name, character_name: head.character_name, create_date: head.create_date },
            meta: head.chat_metadata ?? {},
            msgs: b.sohbet.mesajlar ?? [],
            file: b.sohbet.dosya,
            cfg: { key: '', url: b.bağlantı.url || 'https://opencode.ai/zen/go/v1', model: b.bağlantı.model || 'deepseek-v4.1-flash', ctx: b.bağlantı.bağlam || 120000, out: b.bağlantı.çıktı || 8000, temp: b.bağlantı.sıcaklık ?? 1, effort: b.bağlantı.efor || 'low', size: 17 },
        };
        flush();
    }
    S.meta.daevrim ??= { s: blank(), snaps: {}, bellek: [] };
    S.cfg.session ||= 'daevrim-mobil-' + Array.from(crypto.getRandomValues(new Uint8Array(6)), (b) => b.toString(16).padStart(2, '0')).join('');
    applySize();
    render();
    refreshTop();
    if (!S.cfg.key) openSettings();
}

const DEFAULT_GAUGES = [{ ad: 'Sağlık', max: 10, değer: 10 }, { ad: 'Enerji', max: 10, değer: 10 }];
const blank = () => ({ sahne: {}, ölçer: {}, para: {}, para_net: {}, eklenen: [], çıkan: [], ilişki: {}, olaylar: [], mektuplar: [], planlar: [], biten: [], log: [], gizli: { plan: [], biten: [], kişiler: {}, sapmalar: [], dünya: [], bilgi: [] } });
const camp = () => S.camp ?? {};
const meta = () => S.meta.daevrim;
const st = () => meta().s;

function overlay() {
    const o = st().gizli ??= {};
    for (const [k, v] of Object.entries({ plan: [], biten: [], kişiler: {}, sapmalar: [], dünya: [], bilgi: [] })) o[k] ??= v;
    return o;
}

function secret() {
    const g = camp().gizli ?? {};
    const o = overlay();
    const done = o.biten.map(fold);
    return {
        plan: [...(g.plan ?? []), ...o.plan].filter((x) => !done.includes(fold(x))),
        sırlar: g.sırlar ?? [],
        bilgi: [...(g.bilgi ?? []), ...o.bilgi],
        kişiler: { ...(g.kişiler ?? {}), ...o.kişiler },
        sapmalar: o.sapmalar,
        dünya: o.dünya,
        kanon: g.kanon ?? '',
        gruplar: g.gruplar ?? '',
        durum: g.dünya ?? {},
    };
}

function gmText() {
    const g = secret();
    const here = (scene().sahnedekiler ?? []).map((x) => person(x)?.ad ?? x);
    const lines = [];
    if (g.kanon) lines.push('Kanondan sapmalar (kampanya başından): ' + cut(g.kanon.replace(/\s+/g, ' '), 1800));
    if (g.sapmalar.length) lines.push('Kelebek etkisi, oyuncunun seçimleriyle değişenler ve yankıları: ' + g.sapmalar.slice(-10).map((x) => cut(x, 300)).join(' | '));
    if (g.dünya.length) lines.push('Ekran dışında olanlar (oyuncu henüz bilmiyor; haber, söylenti, iz veya sonuç olarak ortaya çıkabilir): ' + g.dünya.slice(-8).map((x) => cut(x, 250)).join(' | '));
    if (g.plan.length) lines.push('İleride olacaklar ve plot twistler: ' + g.plan.map((x) => cut(x, 300)).join(' | '));
    if (g.sırlar.length) lines.push('Çözülmemiş sırlar: ' + g.sırlar.map((x) => cut(x, 300)).join(' | '));
    const know = g.bilgi.filter((b) => b.bilenler?.some((x) => here.some((y) => same(x, y))));
    if (know.length) lines.push('Kim neyi biliyor: ' + know.map((b) => `${cut(b.bilgi, 200)} (bilenler: ${b.bilenler.join(', ')})`).join(' | '));
    const npc = Object.entries(g.kişiler).filter(([ad]) => here.some((y) => same(ad, y) || fold(y).includes(fold(ad))));
    if (npc.length) lines.push('Sahnedekilerin gizli hedefleri: ' + npc.map(([ad, v]) => `${ad}: ${cut(v, 300)}`).join(' | '));
    if (!lines.length) return '[GM planı boş. Arka planda kurulacak; şimdilik sahneye ve kayda göre anlat.]';
    return cut(['[GM\'e özel plan. Oyuncuya asla doğrudan söyleme, ima ederek, ipucu ve sonuç olarak sahneye yerleştir. Bir NPC yalnız bildiğini bilir. Dünya oyuncunun seçimlerine tepki verir: kanon olaylar oyuncunun değiştirdiği yerlerde aynen olmak zorunda değil, yankılar gecikmeli de gelebilir. NPC\'ler ve gruplar oyuncu yokken de kendi hedeflerini izler. Planı zorla dayatma.]', ...lines].join('\n'), 7000);
}

function record(tool, args) {
    const s = st();
    s.log.push({ tool, args });
    s.log = s.log.slice(-40);
    save();
}

const scene = () => ({ ...(camp().sahne ?? {}), ...st().sahne });

function gauges() {
    const base = camp().ölçerler?.length ? camp().ölçerler : DEFAULT_GAUGES;
    return base.map((g) => ({ ...g, değer: st().ölçer[g.ad] ?? g.değer }));
}

function money() {
    const base = camp().para ?? {};
    const out = {};
    for (const k of new Set([...Object.keys(base), ...Object.keys(st().para), ...Object.keys(st().para_net)])) {
        if (st().para[k] != null) out[k] = st().para[k];
        else if (base[k] != null) out[k] = base[k] + (st().para_net[k] ?? 0);
        else out[k] = null;
    }
    return out;
}

function moneyText() {
    const parts = Object.entries(money()).map(([k, v]) => v == null ? `${k} bilinmiyor${st().para_net[k] ? ` (${st().para_net[k] > 0 ? '+' : ''}${st().para_net[k]})` : ''}` : `${v} ${k}`);
    return parts.join(', ') || '—';
}

const gone = () => st().çıkan.map(fold);
const items = () => [...(camp().eşyalar ?? []), ...st().eklenen].filter((x) => !gone().includes(fold(x)));
const letters = () => [...(camp().mektuplar ?? []), ...st().mektuplar].filter((m) => !gone().includes(fold(m.başlık)));

function plans() {
    const done = st().biten.map(fold);
    return [...(camp().planlar ?? []).filter((p) => !done.includes(fold(p.başlık))), ...st().planlar.map((p) => ({ ...p, durum: 'ST', kimler: [] }))];
}

function person(name) {
    const q = fold(name).trim();
    if (!q) return null;
    const all = camp().kişiler ?? [];
    const exact = all.find((n) => fold(n.ad) === q || (n.takma ?? []).some((t) => fold(t) === q));
    if (exact) return exact;
    const hits = all.filter((n) => fold(n.ad).split(/\s+/).includes(q) || (q.length > 3 && fold(n.ad).includes(q)));
    return hits.length === 1 ? hits[0] : null;
}

function relations() {
    const out = [];
    for (const x of scene().sahnedekiler ?? []) {
        const n = person(x);
        out.push({ ad: n?.ad ?? x, durum: st().ilişki[n?.ad ?? x] ?? n?.ilişki?.current_state ?? null });
    }
    for (const [ad, durum] of Object.entries(st().ilişki)) if (!out.some((r) => r.ad === ad)) out.push({ ad, durum });
    return out;
}

function contextText() {
    const sc = scene();
    const lines = ['[Daevrim kaydındaki son bilinen durum. Sohbette daha yeni bir bilgi varsa sohbet geçerlidir; o zaman ilgili güncelleme aracıyla kaydı düzelt.]',
        `Tarih: ${sc.tarih ?? '—'} | Yer: ${sc.yer ?? '—'} | Sahnede: ${(sc.sahnedekiler ?? []).join(', ') || '—'}`];
    if (sc.durum) lines.push(`Sahne: ${sc.durum}`);
    lines.push('Oyuncu: ' + gauges().map((g) => `${g.ad} ${g.değer ?? '?'}/${g.max}`).join(', ') + `. Para: ${moneyText()}.`);
    lines.push('Eşyaları: ' + (items().join(', ') || '—'));
    const p = plans().filter((x) => x.durum === 'ST' || x.durum === 'ACTIVE');
    if (p.length) lines.push('Açık planlar: ' + p.map((x) => x.başlık + (x.sonraki ? ` → ${x.sonraki}` : '')).join(' | '));
    if (st().olaylar.length) lines.push('Bu sohbette yaşananlar: ' + st().olaylar.slice(-12).map((e) => `${e.tarih ?? ''} ${e.başlık}: ${e.açıklama}`).join(' | '));
    lines.push(gmText());
    if (meta().bellek.length) lines.push('Oyuncunun kalıcı istekleri: ' + meta().bellek.join(' | '));
    lines.push('Sonucu belirsiz ve önemli bir girişimde (tırmanma, kaçma, ikna, savaş, gizlenme vb.) yazmadan önce zar_at aracını çağır, sonucu ona göre anlat. D20 kartını, zar sayısını, bonusu veya sonucu asla kendin yazma; kartı motor gösterir. Geçmiş mesajlardaki zar kartları örnek değildir.');
    lines.push('Bir karakter sahnede bir şey çizdiğinde veya gösterdiğinde (çizim, harita, taktik plan, kroki, şema) onu oyuncuya göster: <box> içine kısa bir başlık, ardından <svg viewBox="0 0 340 230"> ile sade bir çizim (path, circle, rect, line, polyline, polygon, text; renk için currentColor veya hex; öznitelikleri stroke-width, font-size gibi tireli yaz), en altta <caption> ile tek cümle. Çizim karakterin becerisine uysun: çocuk karalaması basit, asker krokisi düzenli. Her mesaja çizim koyma, yalnız gerçekten çizildiğinde.');
    lines.push('Hep hikâyenin içinde kal. OOC not, açıklama, GM yorumu veya parantez içi yazar notu yazma. Oyuncu yapay zekâ, bot, model gibi dünya dışı bir şey sorsa bile yalnızca karakterler kendi dünyalarının bilgisiyle tepki verir; kendini veya sistemi asla anlatma.');
    lines.push('Geçmişte ne olduğundan emin değilsen gecmis_ara ile kayda bak. Sahne, para, eşya, ölçerler, ilişki, plan, mektup veya önemli olay değiştiğinde ilgili güncelleme aracını çağır. Araç kullandığını anlatıda belirtme.');
    return lines.join('\n');
}

const plain = (s) => String(s ?? '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

function d20() {
    const b = new Uint32Array(1);
    const lim = Math.floor(0x100000000 / 20) * 20;
    do crypto.getRandomValues(b); while (b[0] >= lim);
    return b[0] % 20 + 1;
}

const T = {
    gecmis_ara(a) {
        const terms = String(a.sorgu ?? '').split(/\s+/).filter((t) => t.length > 2).map(fold);
        if (!terms.length) return 'Sorgu boş.';
        const need = Math.max(1, Math.ceil(terms.length / 2));
        const hit = (txt) => terms.filter((t) => fold(txt).includes(t)).length >= need;
        const out = [];
        for (const e of st().olaylar) if (hit(e.başlık + ' ' + e.açıklama)) out.push(`(bu sohbet) ${e.tarih ?? ''} — ${e.başlık}: ${e.açıklama}`);
        for (const e of camp().geçmiş ?? []) if (hit(e.başlık + ' ' + e.açıklama)) out.push(`${e.tarih} — ${e.başlık}: ${e.açıklama}`);
        for (let i = S.msgs.length - 1; i >= 0 && out.length < 14; i--) {
            const m = S.msgs[i];
            if (m.is_system || !m.mes) continue;
            const txt = plain(m.mes);
            if (!hit(txt)) continue;
            const at = Math.max(0, Math.min(...terms.map((t) => fold(txt).indexOf(t)).filter((x) => x >= 0)) - 200);
            out.push(`(mesaj ${i}, ${m.is_user ? 'oyuncu' : 'GM'}) …${txt.slice(at, at + 600)}…`);
        }
        return out.slice(0, 10).join('\n\n') || 'Kayıtta bununla ilgili bir şey yok. Uydurma.';
    },
    kisi_bilgisi(a) {
        const n = person(a.ad);
        if (!n) return 'Bu isimde kayıtlı kişi yok.';
        const rel = { ...(n.ilişki ?? {}) };
        if (st().ilişki[n.ad]) rel.current_state = st().ilişki[n.ad];
        return JSON.stringify({ ad: n.ad, ...n.bilgi, oyuncuyla_ilişki: rel });
    },
    sahne_guncelle(a) {
        const ch = {};
        if (a.tarih) ch.tarih = cut(a.tarih, 60);
        if (a.yer) ch.yer = cut(a.yer, 80);
        if (a.durum) ch.durum = cut(a.durum, 450);
        if (Array.isArray(a.sahnedekiler)) ch.sahnedekiler = a.sahnedekiler.map((x) => person(x)?.ad ?? cut(x, 60));
        if (!Object.keys(ch).length) return 'Değişiklik yok.';
        Object.assign(st().sahne, ch);
        record('sahne_guncelle', a);
        return 'Sahne kaydedildi.';
    },
    oyuncu_guncelle(a) {
        const vals = a.degerler && typeof a.degerler === 'object' ? a.degerler : {};
        const done = [];
        for (const [k, v] of Object.entries(vals)) {
            const g = gauges().find((x) => same(x.ad, k));
            if (!g) return `'${k}' diye bir ölçer yok. Ölçerler: ${gauges().map((x) => x.ad).join(', ')}. Kaydedilmedi.`;
            const n = Math.round(Number(v));
            if (!(n >= 0 && n <= g.max)) return `${g.ad} 0-${g.max} arası olmalı. Kaydedilmedi.`;
            st().ölçer[g.ad] = n;
            done.push(g.ad);
        }
        if (!done.length) return 'Değişiklik yok.';
        record('oyuncu_guncelle', a);
        return 'Kaydedildi: ' + done.join(', ');
    },
    envanter_guncelle(a) {
        const have = items().map(fold).concat(letters().map((m) => fold(m.başlık)));
        for (const x of a.cikar ?? []) if (!have.includes(fold(x))) return `'${x}' oyuncunun üzerinde değil. Kaydedilmedi. Üzerindekiler: ${items().join(', ')}`;
        const m = money();
        const next = {};
        for (const [k, v] of Object.entries(a.para_toplam ?? {})) {
            if (Number(v) < 0) return 'Para eksi olamaz. Kaydedilmedi.';
            next[k] = ['set', Math.round(Number(v))];
        }
        for (const [k, v] of Object.entries(a.para_degisim ?? {})) {
            if (next[k]) continue;
            const d = Math.round(Number(v) || 0);
            if (m[k] != null && m[k] + d < 0) return `Para yetmiyor (${moneyText()}). Kaydedilmedi.`;
            next[k] = ['add', d];
        }
        for (const [k, [op, v]] of Object.entries(next)) {
            if (op === 'set') { st().para[k] = v; delete st().para_net[k]; }
            else if (st().para[k] != null) st().para[k] += v;
            else st().para_net[k] = (st().para_net[k] ?? 0) + v;
        }
        for (const x of a.cikar ?? []) {
            if (st().eklenen.some((y) => same(x, y))) st().eklenen = st().eklenen.filter((y) => !same(x, y));
            else st().çıkan.push(cut(x, 100));
        }
        for (const x of a.ekle ?? []) {
            st().eklenen.push(cut(x, 80));
            st().çıkan = st().çıkan.filter((y) => !same(x, y));
        }
        record('envanter_guncelle', a);
        return `Kaydedildi. Para: ${moneyText()}.`;
    },
    iliski_guncelle(a) {
        if (!a.ad || !a.durum) return 'Ad ve durum gerekli.';
        const ad = person(a.ad)?.ad ?? cut(a.ad, 60);
        st().ilişki[ad] = cut(a.durum, 400);
        record('iliski_guncelle', a);
        return `${ad} ile ilişki kaydedildi.`;
    },
    olay_kaydet(a) {
        if (!a.baslik) return 'Başlık gerekli.';
        st().olaylar.push({ tarih: scene().tarih ?? null, başlık: cut(a.baslik, 120), açıklama: cut(a.aciklama, 600) });
        st().olaylar = st().olaylar.slice(-200);
        record('olay_kaydet', a);
        return 'Olay zaman çizelgesine eklendi.';
    },
    mektup_yaz(a) {
        if (!a.metin) return 'Metin gerekli.';
        const başlık = cut(a.baslik || 'Not', 100);
        st().mektuplar.push({ başlık, kimden: cut(a.kimden, 60), kime: cut(a.kime, 60), metin: cut(a.metin, 4000), tarih: scene().tarih ?? null });
        st().çıkan = st().çıkan.filter((y) => !same(başlık, y));
        record('mektup_yaz', a);
        return 'Mektup kaydedildi ve oyuncunun panelinde gösteriliyor.';
    },
    plan_guncelle(a) {
        if (!a.baslik) return 'Başlık gerekli.';
        st().planlar = st().planlar.filter((p) => !same(p.başlık, a.baslik));
        if (a.bitti) st().biten.push(cut(a.baslik, 120));
        else st().planlar.push({ başlık: cut(a.baslik, 120), sonraki: cut(a.sonraki, 300) });
        record('plan_guncelle', a);
        return 'Plan kaydedildi.';
    },
    zar_at(a) {
        const c = camp();
        const parts = [];
        if (a.stat) {
            const k = Object.keys(c.statlar ?? {}).find((x) => x !== 'scale' && same(x, a.stat));
            if (!k) return `'${a.stat}' diye bir stat yok. Statlar: ${Object.keys(c.statlar ?? {}).filter((x) => x !== 'scale').join(', ') || 'yok'}. Zar atılmadı.`;
            parts.push({ kaynak: k, değer: Math.floor((Number(c.statlar[k]) - 10) / 2) });
        }
        const names = [...(c.kartlar ?? []).map((x) => x.ad), ...(c.güçler ?? []).map((x) => x.ad), ...Object.keys(c.eğitim ?? {})];
        for (const b of a.bonuslar ?? []) {
            const n = names.find((x) => fold(x).includes(fold(b.kaynak)) || fold(b.kaynak).includes(fold(x)));
            if (!n) return `'${b.kaynak}' oyuncunun yeteneklerinde yok. Yetenekler: ${names.join(', ')}. Zar atılmadı.`;
            const v = Math.round(Number(b.deger) || 0);
            if (Math.abs(v) > 5) return 'Bir yetenek bonusu en fazla +5 olabilir. Zar atılmadı.';
            parts.push({ kaynak: n, değer: v });
        }
        const zor = a.zorluk == null ? null : Math.round(Number(a.zorluk));
        if (zor != null && !(zor >= 1 && zor <= 30)) return 'Zorluk 1-30 arası olmalı. Zar atılmadı.';
        const zar = d20();
        const toplam = zar + parts.reduce((x, y) => x + y.değer, 0);
        const sonuç = zar === 20 ? 'Kritik başarı' : zar === 1 ? 'Kritik başarısızlık' : zor == null ? null : toplam >= zor ? 'Başarılı' : 'Başarısız';
        const r = { neden: cut(a.neden, 120), zar, bonuslar: parts, toplam, zorluk: zor, sonuç };
        pending.push(r);
        if (busy) busy.dice = true;
        return `D20 = ${zar}, toplam ${toplam}${zor != null ? `, zorluk ${zor}` : ''}${sonuç ? `: ${sonuç}` : ''}. Sonucu buna göre anlat; sayıları metne yazma, kart gösteriliyor. Sonuç değiştirilemez, aynı girişim için tekrar zar atma.`;
    },
    hatirla(a) {
        if (!a.metin) return 'Metin gerekli.';
        meta().bellek.push(cut(a.metin, 300));
        save();
        return 'Belleğe kaydedildi.';
    },
};

const str = { type: 'string' };
const list = { type: 'array', items: { type: 'string' } };
const nums = { type: 'object', additionalProperties: { type: 'integer' } };
const obj = (properties, required = []) => ({ type: 'object', properties, required });

const TOOLS = [
    ['gecmis_ara', 'Kampanya kaydında ve sohbet geçmişinde eski olayları, konuşmaları ve kişileri arar. Geçmişte ne olduğundan emin değilsen önce bunu kullan.',
        obj({ sorgu: { type: 'string', description: 'Aranacak isim, yer veya olay' } }, ['sorgu'])],
    ['kisi_bilgisi', 'Kayıtlı bir kişi hakkında bilinenleri ve oyuncuyla ilişkisini getirir.', obj({ ad: str }, ['ad'])],
    ['sahne_guncelle', 'Tarih, saat, yer veya sahnedeki kişiler değiştiğinde sahneyi kaydeder.',
        obj({ tarih: { type: 'string', description: 'Örn. 26 Ekim 850, 14.00' }, yer: str, sahnedekiler: list, durum: { type: 'string', description: 'Sahnenin kısa özeti' } })],
    ['oyuncu_guncelle', 'Oyuncunun ölçerlerinden (sağlık, enerji vb.) biri değiştiğinde yeni değeri kaydeder. Bağlamda verilen ölçer adlarını kullan.',
        obj({ degerler: { ...nums, description: 'Ölçer adı → yeni değer, örn. {"Sağlık": 7}' } }, ['degerler'])],
    ['envanter_guncelle', 'Oyuncu eşya aldığında, kaybettiğinde, verdiğinde veya para harcadığında/kazandığında kaydeder. Para değişimini para_degisim ile artı/eksi ver; toplam sahnede netleştiyse para_toplam ver.',
        obj({ ekle: list, cikar: list, para_degisim: { ...nums, description: 'Birim → değişim, örn. {"gümüş": -3}' }, para_toplam: { ...nums, description: 'Birim → yeni toplam' } })],
    ['iliski_guncelle', 'Oyuncunun bir kişiyle ilişkisi belirgin biçimde değiştiğinde yeni durumu kaydeder.', obj({ ad: str, durum: str }, ['ad', 'durum'])],
    ['olay_kaydet', 'Hikâyede önemli bir olay olduğunda zaman çizelgesine kısa bir kayıt ekler.', obj({ baslik: str, aciklama: str }, ['baslik'])],
    ['mektup_yaz', 'Hikâyede bir mektup, not, emir, rapor veya belge yazıldığında ya da oyuncuya verildiğinde tam metnini kaydeder; oyuncu panelde kâğıt olarak görür. Oyuncu mektubu verirse, gönderirse veya kaybederse aynı başlıkla envanter_guncelle ile çıkar.',
        obj({ baslik: str, kimden: str, kime: str, metin: str }, ['baslik', 'metin'])],
    ['plan_guncelle', 'Oyuncu bir plan yaptığında, plan değiştiğinde veya tamamlandığında kaydeder. Tamamlandıysa bitti=true ver.',
        obj({ baslik: str, sonraki: { type: 'string', description: 'Sıradaki adım' }, bitti: { type: 'boolean' } }, ['baslik'])],
    ['zar_at', 'Sonucu belirsiz ve önemli bir girişimde gerçek D20 atar. stat: girişime uyan stat (örn. DEX çeviklik, STR güç). bonuslar: yalnız gerçekten işe yarayan yetenek kartı/güç/eğitim ve bonusu (en fazla +5). Zorluk 5 kolay, 10 orta, 15 zor, 20 çok zor, 25 neredeyse imkânsız.',
        obj({ neden: { type: 'string', description: 'Ne deneniyor' }, stat: str, bonuslar: { type: 'array', items: obj({ kaynak: str, deger: { type: 'integer' } }, ['kaynak', 'deger']) }, zorluk: { type: 'integer' } }, ['neden'])],
    ['hatirla', 'Oyuncu kalıcı bir kural veya tercih belirttiğinde (oyun dışı, parantez içinde) kaydeder.', obj({ metin: str }, ['metin'])],
].map(([name, description, parameters]) => ({ type: 'function', function: { name, description, parameters } }));

function run(name, args) {
    try {
        return T[name] ? T[name](args ?? {}) : `'${name}' diye bir araç yok.`;
    } catch (e) {
        return `Hata: ${e.message}`;
    }
}

let loreKeys = null;

function keyRe(k) {
    const e = fold(k).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return e ? new RegExp(`(?<![\\p{L}\\p{N}_])${e}(?![\\p{L}\\p{N}_])`, 'u') : null;
}

function scanLore() {
    const all = (S.lore?.kayıtlar ?? []).filter((e) => !e.disable && e.content);
    loreKeys ??= all.map((e) => (e.key ?? []).map(keyRe).filter(Boolean));
    const depth = S.lore?.derinlik ?? 2;
    const base = S.msgs.filter((m) => !m.is_system).slice(-depth).map((m) => fold(m.mes)).join('\n');
    const on = new Set(all.map((e, i) => e.constant ? i : -1).filter((i) => i >= 0));
    let text = base;
    for (let round = 0; round < 5; round++) {
        const add = [];
        all.forEach((e, i) => {
            if (on.has(i)) return;
            if (round > 0 && e.excludeRecursion) return;
            if (loreKeys[i].some((r) => r.test(round ? text : base))) add.push(i);
        });
        if (!add.length) break;
        add.forEach((i) => on.add(i));
        text = add.filter((i) => !all[i].preventRecursion).map((i) => fold(all[i].content)).join('\n');
        if (!text) break;
    }
    const limit = Math.floor(S.cfg.ctx * (S.lore?.bütçe ?? 25) / 100);
    const picked = [];
    let used = 0;
    for (const i of [...on].sort((a, b) => (all[b].constant - all[a].constant) || ((all[b].order ?? 100) - (all[a].order ?? 100)))) {
        const t = tok(all[i].content);
        if (used + t > limit) continue;
        used += t;
        picked.push(i);
    }
    return picked.sort((a, b) => (all[a].order ?? 100) - (all[b].order ?? 100)).map((i) => all[i].content).join('\n');
}

function buildMessages(quietText) {
    const head = [{ role: 'system', content: (S.main || '').replaceAll('{{char}}', S.char.ad).replaceAll('{{user}}', S.user) }];
    const lore = scanLore();
    if (lore) head.push({ role: 'system', content: lore });
    if (S.char.açıklama) head.push({ role: 'system', content: S.char.açıklama.replaceAll('{{char}}', S.char.ad).replaceAll('{{user}}', S.user) });
    head.push({ role: 'system', content: '[Start a new Chat]' });
    const inj = { role: 'system', content: contextText() };
    const tail = quietText ? [{ role: 'user', content: quietText }] : [];
    let used = [...head, inj, ...tail].reduce((n, m) => n + tok(m.content) + 4, 0);
    const budget = S.cfg.ctx - S.cfg.out - 300;
    const hist = [];
    for (let i = S.msgs.length - 1; i >= 0; i--) {
        const m = S.msgs[i];
        if (m.is_system || !m.mes) continue;
        const t = tok(m.mes) + 4;
        if (used + t > budget) break;
        used += t;
        hist.unshift({ role: m.is_user ? 'user' : 'assistant', content: m.mes });
    }
    hist.splice(Math.max(0, hist.length - 2), 0, inj);
    return [...head, ...hist, ...tail];
}

const calls = {};
let seq = 0;

window.net = (id, type, payload) => {
    const c = calls[id];
    if (!c) return;
    if (type === 'data') c.onData?.(payload);
    else if (type === 'body') c.body = payload;
    else if (type === 'error') c.error = payload;
    else if (type === 'end') {
        delete calls[id];
        c.done();
    }
};

function api(body, onData) {
    const id = 'r' + (++seq);
    const p = new Promise((resolve, reject) => {
        calls[id] = {
            onData,
            done() {
                if (this.error) reject(new Error(errText(this.error)));
                else resolve(this.body);
            },
        };
    });
    p.id = id;
    A.request(id, S.cfg.url.replace(/\/+$/, '') + '/chat/completions', S.cfg.key, S.cfg.url.includes('opencode.ai') ? S.cfg.session : '', JSON.stringify(body), !!body.stream);
    return p;
}

function errText(e) {
    const code = Number(String(e).split(' ')[0]);
    if (code === 401 || code === 403) return 'Anahtar geçersiz veya yetkisiz. Ayarlardan kontrol et.';
    if (code === 429) return 'Kota veya hız sınırı doldu, biraz sonra tekrar dene.';
    if (code === 0) return 'İnternet bağlantısı yok veya sunucuya ulaşılamadı.';
    let msg = String(e).slice(String(code).length + 1);
    try { msg = JSON.parse(msg).error?.message ?? msg; } catch {}
    return `Sunucu hatası ${code}: ${cut(msg, 200)}`;
}

function base(extra) {
    const b = { model: S.cfg.model, messages: [], max_tokens: S.cfg.out, temperature: Number(S.cfg.temp) };
    if (S.cfg.effort) b.reasoning_effort = S.cfg.effort;
    return Object.assign(b, extra);
}

async function quiet(text, len) {
    const body = await api(base({ messages: buildMessages(text), max_tokens: len, stream: false }));
    const j = JSON.parse(body);
    return j.choices?.[0]?.message?.content ?? '';
}

async function stream(messages, show) {
    let content = '';
    let reasoning = '';
    const tc = [];
    const p = api(base({ messages, stream: true, tools: TOOLS, tool_choice: 'auto' }), (line) => {
        if (line === '[DONE]') return;
        let j;
        try { j = JSON.parse(line); } catch { return; }
        const d = j.choices?.[0]?.delta;
        if (!d) return;
        if (d.reasoning_content) reasoning += d.reasoning_content;
        if (d.content) { content += d.content; show(content); }
        for (const t of d.tool_calls ?? []) {
            const x = tc[t.index ?? 0] ??= { id: '', type: 'function', function: { name: '', arguments: '' } };
            if (t.id) x.id = t.id;
            if (t.function?.name) x.function.name += t.function.name;
            if (t.function?.arguments) x.function.arguments += t.function.arguments;
        }
    });
    busy.req = p.id;
    await p;
    return { content, reasoning, tools: tc.filter(Boolean) };
}

async function generate(swipe) {
    if (busy || !needKey()) return;
    pending.length = 0;
    busy = { text: '', stopped: false };
    const target = swipe ? S.msgs.length - 1 : -1;
    if (swipe) rewind(target - 1);
    setBusy(true);
    renderLive('');
    const messages = buildMessages();
    const parts = [];
    let error = null;
    try {
        for (let round = 0, empty = 0; round < 6 && !busy.stopped; round++) {
            const r = await stream(messages, (t) => renderLive([...parts, t].join('\n\n')));
            if (r.content.trim()) parts.push(r.content.trim());
            if (!r.tools.length && !parts.length && !empty++) continue;
            if (!r.tools.length) break;
            messages.push({ role: 'assistant', content: r.content || '', reasoning_content: r.reasoning || undefined, tool_calls: r.tools });
            for (const t of r.tools) {
                let args = {};
                try { args = JSON.parse(t.function.arguments || '{}'); } catch {}
                messages.push({ role: 'tool', tool_call_id: t.id, content: String(run(t.function.name, args)) });
            }
            renderLive(parts.join('\n\n'));
        }
    } catch (e) {
        error = e.message;
    }
    const text = parts.join('\n\n').replace(/^\s*\*?\(\s*OOC[^)]*\)\*?\s*/i, '').trim();
    const rolls = pending.splice(0);
    busy = null;
    setBusy(false);
    if (text) {
        const extra = rolls.length ? { daevrim_zar: rolls } : {};
        const date = now();
        if (swipe && S.msgs[target] && !S.msgs[target].is_user) {
            const m = S.msgs[target];
            m.swipes ??= [m.mes];
            m.swipe_info ??= m.swipes.map(() => ({ send_date: m.send_date, extra: {} }));
            m.swipes.push(text);
            m.swipe_info.push({ send_date: date, extra });
            m.swipe_id = m.swipes.length - 1;
            m.mes = text;
            m.extra = clone(extra);
        } else {
            S.msgs.push({ name: S.char.ad, is_user: false, send_date: date, mes: text, extra, swipes: [text], swipe_id: 0, swipe_info: [{ send_date: date, extra: clone(extra) }] });
        }
        snap(S.msgs.length - 1);
        save();
    }
    render();
    refreshTop();
    if (error) {
        toast(error);
        showError(error);
    }
}

function stop() {
    if (!busy) return;
    busy.stopped = true;
    if (busy.req) A.abort(busy.req);
}

function needKey() {
    if (S.cfg.key) return true;
    openSettings();
    toast('Önce OpenCode Go anahtarını gir.');
    return false;
}

function send() {
    if (busy) return stop();
    const text = $('#input').value.trim();
    if (!text) {
        if (S.msgs.at(-1)?.is_user) generate(false);
        return;
    }
    if (!needKey()) return;
    $('#input').value = '';
    grow();
    S.msgs.push({ name: S.user, is_user: true, send_date: now(), mes: text, extra: {} });
    snap(S.msgs.length - 1);
    save();
    render();
    generate(false);
}

const EVERY = 4;
const PLAN_EVERY = 8;
let count = 0;
let planCount = 0;
let syncing = false;
let planning = false;

const SYNC_PROMPT = (done, names) => `[OOC: Bu bir kayıt görevidir, hikâyeye devam etme.]
Son ${EVERY * 2} mesajı oku ve Daevrim kaydında eksik kalan değişiklikleri çıkar. Yalnızca JSON döndür, başka hiçbir şey yazma:
{"sahne": {"tarih": "", "yer": "", "sahnedekiler": [], "durum": ""} veya null,
 "oyuncu": {"degerler": {${names}}} veya null,
 "envanter": {"ekle": [], "cikar": [], "para_degisim": {}} veya null,
 "iliskiler": [{"ad": "", "durum": ""}],
 "olaylar": [{"baslik": "", "aciklama": ""}]}
Sadece sohbette gerçekten olan değişiklikleri yaz. Değişmeyen alanı null veya boş bırak. Uydurma.
Bu değişiklikler zaten kaydedildi, tekrar yazma:
${done || 'yok'}`;

const PLAN_PROMPT = (g, cur) => `[OOC: Bu gizli bir GM planlama ve dünya simülasyonu görevidir. Oyuncu bunu görmez. Hikâyeye devam etme.]
Son sahnelere bak ve dünyayı bir adım ilerlet. Yalnızca JSON döndür:
{"sapma": ["oyuncunun bir seçimiyle kanondan veya beklenen akıştan ne değişti; aksi hâlde ne olacaktı; bunun yankısı kimi nasıl etkileyecek"], "ekran_dışı": ["oyuncu yokken bir NPC'nin veya grubun yaptığı, sonuçları sonra ortaya çıkacak somut hamle (tarih/yer ile)"], "bilgi": [{"bilgi": "yayılan bir bilgi veya söylenti", "bilenler": ["onu artık bilen kişi"]}], "yeni_plan": ["ileride olacak olay veya plot twist, ne zaman/nasıl ortaya çıkacağıyla"], "biten": ["gerçekleşen veya oyuncunun seçimiyle imkânsız olan plan maddesi, aynen"], "kişiler": {"NPC adı": "güncel gizli hedefi, sırrı veya oyuncudan sakladığı plan"}}
Kurallar: Her listede en fazla 3 madde. Sapma yalnız sahnede gerçekten olan bir seçime dayanır. Ekran dışı hamleler kişinin karakterine, bildiklerine ve imkânlarına uyar; kimseyi öldürme, olayı çözme. Kanondaki olayları oyuncunun dokunmadığı yerlerde koru, dokunduğu yerlerde mantıklı şekilde değiştir. Twistler önceden ipucu verilebilecek türden olsun. Reşit olmayan karakterlerle cinsel içerik yok. Değişiklik yoksa boş listeler döndür.
Kampanya başındaki sapmalar:
${cut(g.kanon, 3000) || 'yok'}
Gruplar:
${cut(g.gruplar, 3000) || 'yok'}
Dünya durumu:
${cut(JSON.stringify(g.durum), 2500)}
Şimdiye kadarki kelebek etkileri:
${g.sapmalar.map((x) => '- ' + x).join('\n') || 'yok'}
Ekran dışı son olaylar:
${g.dünya.slice(-10).map((x) => '- ' + x).join('\n') || 'yok'}
Mevcut plan:
${cur || 'boş'}`;

const json = (raw) => {
    const m = String(raw).match(/\{[\s\S]*\}/);
    return m ? JSON.parse(m[0]) : null;
};

async function planAhead() {
    if (planning || syncing || !S.cfg.key) return false;
    planning = true;
    try {
        const g = secret();
        const cur = [...g.plan.map((x) => '- ' + x), ...Object.entries(g.kişiler).map(([a, v]) => `- ${a}: ${v}`)].join('\n');
        const a = json(await quiet(PLAN_PROMPT(g, cur), 5000));
        if (!a) return false;
        const o = overlay();
        const lst = (v) => (Array.isArray(v) ? v : []).filter((x) => typeof x === 'string' && x.trim()).slice(0, 3).map((x) => cut(x.trim(), 400));
        const date = scene().tarih ? `[${cut(scene().tarih, 40)}] ` : '';
        for (const x of lst(a.biten)) if (g.plan.some((y) => same(x, y))) o.biten.push(x);
        for (const x of lst(a.yeni_plan)) if (!g.plan.some((y) => same(x, y))) o.plan.push(x);
        for (const x of lst(a.sapma)) if (!o.sapmalar.some((y) => same(x, y))) o.sapmalar.push(date + x);
        for (const x of lst(a.ekran_dışı)) o.dünya.push(date + x);
        for (const b of (Array.isArray(a.bilgi) ? a.bilgi : []).slice(0, 3)) if (b?.bilgi && Array.isArray(b.bilenler)) o.bilgi.push({ bilgi: cut(b.bilgi, 300), bilenler: b.bilenler.slice(0, 8).map((x) => person(x)?.ad ?? cut(x, 60)) });
        for (const [ad, v] of Object.entries(a.kişiler ?? {}).slice(0, 6)) if (ad && typeof v === 'string' && v) o.kişiler[person(ad)?.ad ?? cut(ad, 60)] = cut(v, 400);
        o.sapmalar = o.sapmalar.slice(-40);
        o.dünya = o.dünya.slice(-30);
        o.bilgi = o.bilgi.slice(-40);
        planCount = 0;
        save();
        return true;
    } catch (e) {
        console.warn('plan', e.message);
        return false;
    } finally {
        planning = false;
    }
}

function recent() {
    const log = st().log;
    const mark = log.map((e) => e.tool).lastIndexOf('sync');
    return log.slice(mark + 1).map((e) => `${e.tool}: ${JSON.stringify(e.args)}`).join('\n');
}

async function sync() {
    if (syncing || !S.cfg.key) return;
    syncing = true;
    try {
        const names = gauges().map((g) => `"${g.ad}": 0-${g.max}`).join(', ');
        const a = json(await quiet(SYNC_PROMPT(recent(), names), 3000));
        if (!a) return;
        const out = [];
        if (a.sahne && typeof a.sahne === 'object') out.push(run('sahne_guncelle', a.sahne));
        if (a.oyuncu && typeof a.oyuncu === 'object') out.push(run('oyuncu_guncelle', a.oyuncu));
        if (a.envanter && typeof a.envanter === 'object') out.push(run('envanter_guncelle', a.envanter));
        for (const r of a.iliskiler ?? []) if (r?.ad) out.push(run('iliski_guncelle', r));
        for (const e of a.olaylar ?? []) if (e?.baslik) out.push(run('olay_kaydet', e));
        record('sync', { sonuç: out });
        count = 0;
        refreshTop();
    } catch (e) {
        console.warn('sync', e.message);
    } finally {
        syncing = false;
    }
}

const keyOf = (m, id) => `${m.send_date}-${id}-${m.swipe_id || 0}`;

function snap(id) {
    const m = S.msgs[id];
    if (!m || m.is_system || !m.mes) return;
    const snaps = meta().snaps;
    const key = keyOf(m, id);
    if (key in snaps) return;
    snaps[key] = clone(st());
    for (const k of Object.keys(snaps).slice(0, -150)) delete snaps[k];
    save();
    if (m.is_user) return;
    planCount++;
    if (++count >= EVERY) setTimeout(sync, 1500);
    else if (planCount >= PLAN_EVERY || (planCount >= 1 && !secret().plan.length)) setTimeout(planAhead, 1500);
}

function rewind(upto) {
    const snaps = meta().snaps;
    let hit = null;
    for (let i = Math.min(upto, S.msgs.length - 1); i >= 0 && !hit; i--) hit = snaps[keyOf(S.msgs[i], i)] ?? null;
    meta().s = hit ? clone(hit) : blank();
    count = 0;
    planCount = 0;
    save();
    refreshTop();
}

const SAFE = new Set(['b', 'i', 'em', 'strong', 'u', 's', 'br', 'p', 'div', 'span', 'hr', 'small', 'ul', 'ol', 'li', 'h1', 'h2', 'h3', 'h4', 'blockquote', 'code', 'pre', 'table', 'tr', 'td', 'th', 'tbody', 'thead', 'sup', 'sub']);
const MAP = { box: 'div.w_box', card: 'div.w_box', row: 'div.w_row', col: 'div.w_col', grid: 'div.w_grid', caption: 'small.w_cap', 'w-cap': 'small.w_cap', title: 'b.w_title', text: 'span', spacer: 'div.w_sp', divider: 'hr' };
const DROP = new Set(['script', 'style', 'iframe', 'object', 'embed', 'icon', 'img', 'image', 'link', 'meta', 'form', 'input', 'button', 'textarea', 'select', 'video', 'audio']);

const SVG_TAGS = new Set(['svg', 'g', 'path', 'circle', 'ellipse', 'rect', 'line', 'polyline', 'polygon', 'text', 'tspan']);
const SVG_ATTR = new Set(['viewBox', 'd', 'cx', 'cy', 'r', 'rx', 'ry', 'x', 'y', 'x1', 'y1', 'x2', 'y2', 'dx', 'dy', 'width', 'height', 'points', 'fill', 'stroke', 'stroke-width', 'opacity', 'fill-opacity', 'stroke-opacity', 'stroke-linecap', 'stroke-linejoin', 'stroke-dasharray', 'transform', 'font-size', 'font-weight', 'text-anchor']);
const SVG_CAMEL = { strokewidth: 'stroke-width', strokelinecap: 'stroke-linecap', strokelinejoin: 'stroke-linejoin', strokedasharray: 'stroke-dasharray', strokeopacity: 'stroke-opacity', fillopacity: 'fill-opacity', fontsize: 'font-size', fontweight: 'font-weight', textanchor: 'text-anchor', viewbox: 'viewBox' };

function cleanSvg(el, root) {
    for (const c of [...el.children]) {
        if (!SVG_TAGS.has(c.localName) || c.localName === 'svg') c.remove();
        else cleanSvg(c, false);
    }
    for (const a of [...el.attributes]) {
        const name = SVG_CAMEL[a.name.toLowerCase()] ?? a.name;
        const v = a.value;
        el.removeAttribute(a.name);
        if (!SVG_ATTR.has(name) || /url\(|javascript:|expression|[<>]/i.test(v)) continue;
        if (root && (name === 'width' || name === 'height')) continue;
        el.setAttribute(name, v);
    }
    if (root) {
        el.setAttribute('class', 'w_svg');
        if (!el.getAttribute('viewBox')) el.setAttribute('viewBox', '0 0 340 230');
    }
}

function clean(node) {
    for (const el of [...node.children]) {
        const name = el.localName;
        if (name === 'svg') { cleanSvg(el, true); continue; }
        if (SVG_TAGS.has(name) && el.namespaceURI === 'http://www.w3.org/2000/svg') { el.remove(); continue; }
        if (DROP.has(name)) { el.remove(); continue; }
        clean(el);
        let out = el;
        if (MAP[name] || !SAFE.has(name)) {
            const [tag, cls] = (MAP[name] ?? 'span').split('.');
            out = document.createElement(tag);
            if (cls) out.className = cls;
            if (name === 'text') {
                const w = el.getAttribute('weight');
                if (w === 'bold' || w === 'semibold') out.style.fontWeight = '600';
                if (el.getAttribute('color') === 'secondary') out.className = 'w_dim';
                if (/xs|sm/.test(el.getAttribute('size') ?? '')) out.style.fontSize = '0.85em';
                const col = el.getAttribute('color') ?? '';
                if (/^#[0-9a-f]{3,8}$/i.test(col)) out.style.color = col;
            }
            out.append(...el.childNodes);
            el.replaceWith(out);
        } else {
            const style = el.getAttribute('style');
            for (const a of [...el.attributes]) el.removeAttribute(a.name);
            if (style && !/url\(|expression/i.test(style)) el.setAttribute('style', style);
        }
    }
}

function inline(node) {
    const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT, { acceptNode: (t) => t.parentElement?.closest('svg') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT });
    const texts = [];
    while (walker.nextNode()) texts.push(walker.currentNode);
    for (const t of texts) {
        const s = t.nodeValue;
        if (!/[*"“”«]/.test(s)) continue;
        const frag = document.createElement('span');
        frag.innerHTML = esc(s)
            .replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')
            .replace(/\*(?!\s)(.+?)\*/g, '<i>$1</i>')
            .replace(/(&quot;[^&]{1,600}?&quot;|“[^”]{1,600}?”|«[^»]{1,600}?»)/g, '<span class="dq">$1</span>');
        t.replaceWith(...frag.childNodes);
    }
}

function format(mes) {
    const raw = String(mes ?? '').replace(/\r/g, '').replace(/<svg[\s\S]*?<\/svg>/gi, (m) => m.replace(/\s+/g, ' ')).replace(/<(\/?)caption\b/gi, '<$1w-cap').replace(/<([a-z]+)([^<>]*?)\/>/gi, '<$1$2></$1>').replace(/>[ \t]*\n\s*</g, '><').replace(/^#{1,4} (.+)$/gm, '<b class="h">$1</b>').replace(/^(-{3,}|\*{3,})$/gm, '<hr>');
    const html = raw.split(/\n{2,}/).map((p) => `<p>${p.replace(/\n/g, '<br>')}</p>`).join('');
    const doc = new DOMParser().parseFromString(`<div>${html}</div>`, 'text/html');
    const root = doc.body.firstChild;
    clean(root);
    inline(root);
    return root.innerHTML;
}

function diceCard(r) {
    const tone = /başarılı/i.test(r.sonuç ?? '') ? 'ok' : /başarısız/i.test(r.sonuç ?? '') ? 'bad' : '';
    const bon = (r.bonuslar ?? []).map((b) => `<span class="d_dchip">${esc(b.kaynak)} ${b.değer >= 0 ? '+' : ''}${b.değer}</span>`).join('');
    return `<div class="d_dice ${tone}"><div class="d_drow"><span class="d_die">20</span><b>D20: ${r.zar}</b>${r.bonuslar?.length ? `<span class="d_dsum">= ${r.toplam}</span>` : ''}${r.zorluk != null ? `<span class="d_dsep">·</span><span>Zorluk: ${r.zorluk}</span>` : ''}${r.sonuç ? `<span class="d_dsep">·</span><span class="d_dres">${esc(r.sonuç)}</span>` : ''}</div>${r.neden || bon ? `<div class="d_dsub">${esc(r.neden || '')}${bon}</div>` : ''}</div>`;
}

function msgHtml(m, i) {
    const last = i === S.msgs.length - 1;
    const rolls = m.extra?.daevrim_zar;
    const dice = rolls?.length ? `<div class="d_dicebox">${rolls.map(diceCard).join('')}</div>` : '';
    const n = m.swipes?.length ?? 1;
    const sw = !m.is_user && last && !busy ? `<div class="swipes"><button data-sw="-1"${(m.swipe_id ?? 0) === 0 ? ' disabled' : ''}>‹</button><span>${(m.swipe_id ?? 0) + 1}/${n}</span><button data-sw="1">›</button></div>` : '';
    return `<div class="m ${m.is_user ? 'me' : 'gm'}" data-i="${i}">${dice}<div class="tx">${format(m.mes)}</div><button class="dots" data-menu="${i}">⋯</button>${sw}</div>`;
}

function render() {
    const box = $('#chat');
    const visible = S.msgs.map((m, i) => [m, i]).filter(([m]) => !m.is_system);
    const start = Math.max(0, visible.length - shown);
    box.innerHTML = (start > 0 ? `<button class="more">Daha eski mesajlar (${start})</button>` : '') + visible.slice(start).map(([m, i]) => msgHtml(m, i)).join('');
    box.scrollTop = box.scrollHeight;
    updateChips();
}

function renderLive(text) {
    let el = $('#live');
    if (!el) {
        el = document.createElement('div');
        el.id = 'live';
        el.className = 'm gm';
        $('#chat').append(el);
    }
    const dice = pending.length ? `<div class="d_dicebox">${pending.map(diceCard).join('')}</div>` : '';
    el.innerHTML = dice + (text ? `<div class="tx">${format(text)}</div>` : '<div class="thinking">Yazıyor</div>');
    const box = $('#chat');
    if (box.scrollHeight - box.scrollTop - box.clientHeight < 300) box.scrollTop = box.scrollHeight;
}

function showError(text) {
    const el = document.createElement('div');
    el.className = 'm err';
    el.innerHTML = `${esc(text)} <button data-retry>Tekrar dene</button>`;
    $('#chat').append(el);
    $('#chat').scrollTop = $('#chat').scrollHeight;
}

function setBusy(on) {
    $('#send').classList.toggle('stop', on);
    $('#send').innerHTML = on ? ICON_STOP : ICON_SEND;
    $('#send').setAttribute('aria-label', on ? 'Durdur' : 'Gönder');
    updateChips();
}

function updateChips() {
    const last = S.msgs.at(-1);
    const chips = [];
    if (!busy && last) chips.push(last.is_user ? ['gen', 'Cevap üret'] : ['regen', 'Yeniden üret']);
    $('#chips').innerHTML = chips.map(([k, v]) => `<button data-chip="${k}">${v}</button>`).join('');
}

function refreshTop() {
    const sc = scene();
    $('#title').textContent = sc.yer || camp().ad || S.char.ad;
    $('#where').textContent = [sc.tarih, gauges().map((g) => `${g.ad} ${g.değer ?? '?'}/${g.max}`).join(' · ')].filter(Boolean).join(' — ');
    if ($('#panel').classList.contains('on') || docked.matches) panelBody();
}

function swipeTo(i, dir) {
    const m = S.msgs[i];
    if (!m || m.is_user || busy) return;
    const n = m.swipes?.length ?? 1;
    const next = (m.swipe_id ?? 0) + dir;
    if (next < 0) return;
    if (next >= n) return generate(true);
    m.swipe_id = next;
    m.mes = m.swipes[next];
    m.extra = clone(m.swipe_info?.[next]?.extra ?? {});
    rewind(i);
    save();
    render();
}

function toast(t) {
    const el = $('#toast');
    el.textContent = t;
    el.classList.add('on');
    clearTimeout(el._t);
    el._t = setTimeout(() => el.classList.remove('on'), 3500);
}

function openSheet(id) {
    document.querySelectorAll(docked.matches ? '.sheet.on:not(#panel)' : '.sheet.on').forEach((x) => x.classList.remove('on'));
    $(id).classList.add('on');
    $('#shade').classList.add('on');
}

function closeSheets() {
    const any = document.querySelector(docked.matches ? '.sheet.on:not(#panel)' : '.sheet.on');
    document.querySelectorAll(docked.matches ? '.sheet.on:not(#panel)' : '.sheet.on').forEach((x) => x.classList.remove('on'));
    $('#shade').classList.remove('on');
    return !!any;
}

window.goBack = () => closeSheets();

function menu(i) {
    const m = S.msgs[i];
    const last = i === S.msgs.length - 1;
    const acts = [['copy', 'Kopyala'], ['edit', 'Düzenle']];
    if (!last) acts.push(['here', 'Buraya geri dön']);
    if (last && !m.is_user) acts.push(['regen', 'Yeniden üret']);
    if (last) acts.push(['del', 'Sil']);
    $('#sheet').innerHTML = acts.map(([k, v]) => `<button class="act${k === 'del' || k === 'here' ? ' danger' : ''}" data-act="${k}" data-i="${i}">${v}</button>`).join('');
    openSheet('#sheet');
}

function confirmSheet(text, ok) {
    $('#sheet').innerHTML = `<p>${esc(text)}</p><div class="btns"><button class="primary" data-yes>Evet</button><button data-no>Vazgeç</button></div>`;
    $('#sheet').querySelector('[data-yes]').onclick = () => { closeSheets(); ok(); };
    $('#sheet').querySelector('[data-no]').onclick = closeSheets;
    openSheet('#sheet');
}

function msgAct(k, i) {
    const m = S.msgs[i];
    if (k === 'copy') {
        navigator.clipboard?.writeText(m.mes).then(() => toast('Kopyalandı'), () => toast('Kopyalanamadı'));
        return closeSheets();
    }
    if (k === 'edit') {
        $('#sheet').innerHTML = `<textarea id="editText"></textarea><div class="btns"><button class="primary" data-save>Kaydet</button><button data-no>Vazgeç</button></div>`;
        $('#editText').value = m.mes;
        $('#sheet').querySelector('[data-save]').onclick = () => {
            m.mes = $('#editText').value;
            if (m.swipes) m.swipes[m.swipe_id ?? 0] = m.mes;
            save();
            closeSheets();
            render();
        };
        $('#sheet').querySelector('[data-no]').onclick = closeSheets;
        return openSheet('#sheet');
    }
    if (k === 'regen') {
        closeSheets();
        return generate(true);
    }
    if (k === 'here') return confirmSheet('Bu mesajdan sonraki her şey silinecek ve kayıt bu ana dönecek.', () => {
        S.msgs.splice(i + 1);
        rewind(i);
        save();
        render();
    });
    if (k === 'del') return confirmSheet('Son mesaj silinsin mi?', () => {
        S.msgs.splice(i, 1);
        rewind(i - 1);
        save();
        render();
    });
}

const bar = (v, max = 100) => `<div class="d_bar"><span style="width:${Math.max(0, Math.min(100, (Number(v) || 0) / max * 100))}%"></span></div>`;
const rows = (o) => Object.entries(o ?? {}).map(([x, v]) => `<div class="d_row">${esc(x)} %${esc(v)} ${bar(v)}</div>`).join('');

function views() {
    const sc = scene();
    const c = camp();
    const p = c.oyuncu ?? {};
    const g = gauges();
    const stats = Object.entries(c.statlar ?? {}).filter(([x]) => x !== 'scale');
    const sec = secret();
    return {
        durum: `
<div class="d_sec"><b>${esc(sc.tarih)}</b><br>${esc(sc.yer)}<br><small>${esc((sc.sahnedekiler ?? []).join(', '))}</small></div>
<div class="d_sec"><b>${esc(p.ad)}</b>${p.rütbe ? ` — ${esc(p.rütbe)}` : ''}
${g.map((x) => `<div class="d_row">${esc(x.ad)} ${esc(x.değer)}/${esc(x.max)} ${bar(x.değer, x.max)}</div>`).join('')}</div>
<div class="d_sec"><b>Para</b> ${esc(moneyText())}<br><b>Eşyalar</b> ${esc(items().join(', ') || '—')}</div>
<div class="d_sec"><b>İlişkiler</b>${relations().map((r) => `<div><i>${esc(r.ad)}</i>: ${esc(r.durum)}</div>`).join('') || '<div>—</div>'}</div>
<div class="d_sec"><b>Son olaylar</b>${st().olaylar.slice(-8).reverse().map((e) => `<div><i>${esc(e.tarih)}</i> ${esc(e.başlık)}</div>`).join('') || '<div>—</div>'}</div>
${meta().bellek.length ? `<div class="d_sec"><b>Bellek</b>${meta().bellek.map((b) => `<div>${esc(b)}</div>`).join('')}</div>` : ''}`,
        yetenek: `
${stats.length ? `<div class="d_stats">${stats.map(([x, v]) => `<div class="d_stat"><small>${esc(x)}</small><b>${esc(v)}</b>${bar(v, c.statlar.scale || 20)}</div>`).join('')}</div>` : ''}
<div class="d_cards">${(c.kartlar ?? []).map((k) => `<div class="d_card d_t_${esc(fold(k.nadirlik))}"><div class="d_tier">${esc(k.nadirlik)}</div><b>${esc(k.ad)}</b>${k.seviye != null ? `<small>Seviye ${esc(k.seviye)}</small>` : ''}${k.açıklama ? `<small>${esc(k.açıklama)}</small>` : ''}</div>`).join('')}</div>
${(c.güçler ?? []).map((x, i) => `<div class="d_card ${i === 0 ? 'd_titan' : ''}"><b>${esc(x.ad)}</b>${(x.satırlar ?? []).map((l) => `<small>${esc(l)}</small>`).join('')}
${x.ölçer ? (() => { const m = g.find((y) => same(y.ad, x.ölçer)); return m ? `<div class="d_row">${esc(m.ad)} ${esc(m.değer)}/${esc(m.max)} ${bar(m.değer, m.max)}</div>` : ''; })() : ''}${rows(x.çubuklar)}</div>`).join('')}
${Object.keys(c.eğitim ?? {}).length ? `<div class="d_sec"><b>Eğitim</b>${Object.entries(c.eğitim).map(([x, v]) => `<div><i>${esc(x)}</i>: ${esc(v)}</div>`).join('')}</div>` : ''}`,
        plan: plans().map((x) => `<div class="d_plan d_${esc(x.durum)}"><div class="d_pst">${esc(x.durum)}</div><b>${esc(x.başlık)}</b>
${x.sonraki ? `<div>→ ${esc(x.sonraki)}</div>` : ''}${x.kimler?.length ? `<small>${esc(x.kimler.join(', '))}</small>` : ''}</div>`).join('') || '<div class="d_sec">Açık plan yok.</div>',
        mektup: letters().slice().reverse().map((m) => `<div class="d_paper"><div class="d_ptitle">${esc(m.başlık)}</div>
${m.kimden || m.kime ? `<small>${m.kimden ? 'Kimden: ' + esc(m.kimden) : ''} ${m.kime ? 'Kime: ' + esc(m.kime) : ''}</small>` : ''}
${m.tarih ? `<small>${esc(m.tarih)}</small>` : ''}<div class="d_ptext">${esc(m.metin || '—')}</div></div>`).join('') || '<div class="d_sec">Mektup yok.</div>',
        kampanya: `
<div class="d_sec"><b>${esc(c.ad ?? 'Kampanya yok')}</b><br><small>${(c.kişiler ?? []).length} kişi · ${(c.geçmiş ?? []).length} geçmiş olay · ${items().length} eşya · ${S.msgs.length} mesaj</small><br><small>Gizli GM katmanı: ${sec.plan.length} plan, ${sec.sapmalar.length} kelebek etkisi, ${sec.dünya.length} ekran dışı olay, ${Object.keys(sec.kişiler).length} NPC sırrı (içeriği gösterilmez)</small></div>
<div class="d_btns"><button data-camp="plan">Dünyayı ilerlet</button><button data-camp="export">Dışa aktar</button><button data-camp="import">İçe aktar</button><button data-camp="reset">Kaydı sıfırla</button></div>`,
    };
}

const TABS = [['durum', 'Durum'], ['yetenek', 'Yetenekler'], ['plan', 'Planlar'], ['mektup', 'Mektuplar'], ['kampanya', 'Kampanya']];

function panelBody() {
    $('#tabs').innerHTML = TABS.map(([k, v]) => `<span data-tab="${k}" class="${k === tab ? 'on' : ''}">${v}</span>`).join('');
    $('#panelBody').innerHTML = views()[tab];
}

function exportAll() {
    const stamp = now().slice(0, 16).replace(/[:T]/g, '-');
    const head = { user_name: S.head.user_name ?? S.user, character_name: S.head.character_name ?? S.char.ad, create_date: S.head.create_date, chat_metadata: S.meta };
    const jsonl = [JSON.stringify(head), ...S.msgs.map((m) => JSON.stringify(m))].join('\n');
    const a = A.export(`daevrim-sohbet-${stamp}.jsonl`, jsonl, 'application/jsonl');
    A.export(`daevrim-kampanya-${stamp}.json`, JSON.stringify(camp(), null, 1), 'application/json');
    toast(a ? `Kaydedildi: ${a}` : 'Kaydedilemedi');
}

async function importFile(f) {
    const text = await f.text();
    try {
        if (/\.jsonl$/i.test(f.name) || text.trimStart().startsWith('{') && text.includes('\n{')) {
            const lines = text.split('\n').filter((x) => x.trim()).map((x) => JSON.parse(x));
            const head = lines[0].chat_metadata ? lines.shift() : {};
            confirmSheet(`Sohbet değiştirilsin mi? ${lines.length} mesaj yüklenecek.`, () => {
                S.msgs = lines;
                S.meta = head.chat_metadata ?? {};
                S.meta.daevrim ??= { s: blank(), snaps: {}, bellek: [] };
                shown = 30;
                save();
                render();
                refreshTop();
                toast('Sohbet yüklendi.');
            });
        } else {
            const j = JSON.parse(text);
            if (j.cfg && j.msgs) {
                const key = S.cfg.key;
                S = j;
                S.cfg.key ||= key;
                loreKeys = null;
            } else S.camp = j;
            save();
            render();
            refreshTop();
            toast('Yüklendi.');
        }
    } catch (e) {
        toast('Dosya okunamadı: ' + e.message);
    }
}

async function campAct(k) {
    if (k === 'export') return exportAll();
    if (k === 'import') return $('#file').click();
    if (k === 'reset') return confirmSheet('Bu sohbetteki Daevrim kaydı kampanyanın başlangıç durumuna dönecek.', () => {
        meta().s = blank();
        meta().snaps = {};
        save();
        refreshTop();
    });
    if (k === 'plan') {
        if (!needKey()) return;
        toast('Dünya arka planda ilerletiliyor, yaklaşık bir dakika.');
        const ok = await planAhead();
        refreshTop();
        toast(ok ? 'GM planı ve dünya güncellendi.' : 'Model geçerli plan döndürmedi, sonra tekrar dene.');
    }
}

function applySize() {
    document.documentElement.style.setProperty('--size', (S.cfg.size || 17) + 'px');
}

const PROV = { opencode: ['https://opencode.ai/zen/go/v1', 'deepseek-v4.1-flash'], openrouter: ['https://openrouter.ai/api/v1', 'deepseek/deepseek-v4.1-flash'] };
const provOf = (url) => Object.keys(PROV).find((k) => url.startsWith(PROV[k][0])) || 'custom';

function openSettings() {
    const c = S.cfg;
    $('#s_prov').value = provOf(c.url);
    $('#s_key').value = c.key;
    $('#s_model').value = c.model;
    $('#s_url').value = c.url;
    $('#s_ctx').value = c.ctx;
    $('#s_out').value = c.out;
    $('#s_temp').value = c.temp;
    $('#s_effort').value = c.effort || 'low';
    $('#s_size').value = c.size || 17;
    $('#s_sizev').textContent = c.size || 17;
    openSheet('#settings');
}

function readSettings() {
    const c = S.cfg;
    c.key = $('#s_key').value.trim();
    c.model = $('#s_model').value.trim() || 'deepseek-v4.1-flash';
    c.url = $('#s_url').value.trim() || 'https://opencode.ai/zen/go/v1';
    c.ctx = Math.max(8000, Number($('#s_ctx').value) || 120000);
    c.out = Math.max(500, Number($('#s_out').value) || 8000);
    c.temp = Number($('#s_temp').value);
    if (!(c.temp >= 0 && c.temp <= 2)) c.temp = 1;
    c.effort = $('#s_effort').value;
    c.size = Number($('#s_size').value) || 17;
    applySize();
    flush();
}

function grow() {
    const t = $('#input');
    t.style.height = 'auto';
    t.style.height = Math.min(t.scrollHeight, innerHeight * 0.4) + 'px';
}

document.addEventListener('click', (e) => {
    const t = e.target.closest('button, [data-tab]');
    if (!t) return;
    if (t.classList.contains('more')) {
        const box = $('#chat');
        const h = box.scrollHeight;
        shown += 30;
        render();
        box.scrollTop = box.scrollHeight - h;
        return;
    }
    if (t.dataset.menu) return menu(Number(t.dataset.menu));
    if (t.dataset.sw) return swipeTo(Number(t.closest('.m').dataset.i), Number(t.dataset.sw));
    if (t.dataset.act) return msgAct(t.dataset.act, Number(t.dataset.i));
    if (t.dataset.chip === 'gen') return generate(false);
    if (t.dataset.chip === 'regen') return generate(true);
    if (t.dataset.tab) { tab = t.dataset.tab; return panelBody(); }
    if (t.dataset.camp) return campAct(t.dataset.camp);
    if (t.hasAttribute('data-retry')) { t.parentElement.remove(); return S.msgs.at(-1)?.is_user ? generate(false) : generate(true); }
});

$('#send').onclick = send;
$('#send').innerHTML = ICON_SEND;
new ResizeObserver(() => document.documentElement.style.setProperty('--barh', $('#bar').offsetHeight + 'px')).observe($('#bar'));
$('#input').addEventListener('input', grow);
$('#openPanel').onclick = () => { panelBody(); openSheet('#panel'); };
$('#openSettings').onclick = openSettings;
$('#shade').onclick = closeSheets;
$('#s_size').oninput = () => { $('#s_sizev').textContent = $('#s_size').value; document.documentElement.style.setProperty('--size', $('#s_size').value + 'px'); };
$('#s_save').onclick = () => { readSettings(); closeSheets(); toast('Kaydedildi'); };
$('#s_prov').onchange = () => {
    const p = PROV[$('#s_prov').value];
    if (p) { $('#s_url').value = p[0]; $('#s_model').value = p[1]; } else { $('#s_url').value = ''; $('#s_model').value = ''; $('#s_url').focus(); }
};
$('#s_test').onclick = async () => {
    readSettings();
    if (!S.cfg.key) return toast('Anahtar boş.');
    toast('Deneniyor…');
    try {
        await api(base({ messages: [{ role: 'user', content: 'Sadece "tamam" yaz.' }], max_tokens: 200, stream: false }));
        toast('Bağlantı çalışıyor.');
    } catch (e) {
        toast(e.message);
    }
};
$('#file').onchange = (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) importFile(f); };

try {
    boot();
} catch (e) {
    document.body.innerHTML = `<p style="padding:20px">Başlatılamadı: ${esc(e.message)}</p>`;
}
