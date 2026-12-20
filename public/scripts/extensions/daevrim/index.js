const ctx = () => SillyTavern.getContext();
const fold = (s) => String(s ?? '').replace(/İ/g, 'i').replace(/I/g, 'ı').toLocaleLowerCase('tr');
const clone = (x) => JSON.parse(JSON.stringify(x));
const cut = (s, n) => String(s ?? '').slice(0, n);
const same = (a, b) => fold(a).trim() === fold(b).trim();

const DEFAULT_GAUGES = [{ ad: 'Sağlık', max: 10, değer: 10 }, { ad: 'Enerji', max: 10, değer: 10 }];

function settings() {
    const e = ctx().extensionSettings;
    e.daevrim ??= { kampanyalar: {} };
    return e.daevrim;
}

function campKey() {
    const c = ctx();
    if (c.groupId) return 'g:' + c.groupId;
    return c.characters[c.characterId]?.avatar ?? null;
}

function camp() {
    return settings().kampanyalar[campKey()] ?? {};
}

const blank = () => ({ sahne: {}, ölçer: {}, para: {}, para_net: {}, eklenen: [], çıkan: [], ilişki: {}, olaylar: [], mektuplar: [], planlar: [], biten: [], log: [], gizli: { plan: [], biten: [], kişiler: {}, sapmalar: [], dünya: [], bilgi: [] } });

function meta() {
    const m = ctx().chatMetadata;
    m.daevrim ??= { s: blank(), snaps: {}, bellek: [] };
    return m.daevrim;
}

const st = () => meta().s;

function overlay() {
    const o = st().gizli ??= { plan: [], biten: [], kişiler: {}, sapmalar: [], dünya: [], bilgi: [] };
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

function save(tool, args) {
    const s = st();
    s.log.push({ tool, args });
    s.log = s.log.slice(-40);
    ctx().saveMetadataDebounced();
    refresh();
}

function scene() {
    return { ...(camp().sahne ?? {}), ...st().sahne };
}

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
    const m = money();
    const parts = Object.entries(m).map(([k, v]) => v == null ? `${k} bilinmiyor${st().para_net[k] ? ` (${st().para_net[k] > 0 ? '+' : ''}${st().para_net[k]})` : ''}` : `${v} ${k}`);
    return parts.join(', ') || '—';
}

const gone = () => st().çıkan.map(fold);

function items() {
    const g = gone();
    return [...(camp().eşyalar ?? []), ...st().eklenen].filter((x) => !g.includes(fold(x)));
}

function letters() {
    const g = gone();
    return [...(camp().mektuplar ?? []), ...st().mektuplar].filter((m) => !g.includes(fold(m.başlık)));
}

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

const T = {
    gecmis_ara(a) {
        const terms = String(a.sorgu ?? '').split(/\s+/).filter((t) => t.length > 2).map(fold);
        if (!terms.length) return 'Sorgu boş.';
        const need = Math.max(1, Math.ceil(terms.length / 2));
        const hit = (txt) => terms.filter((t) => fold(txt).includes(t)).length >= need;
        const out = [];
        for (const e of st().olaylar) if (hit(e.başlık + ' ' + e.açıklama)) out.push(`(bu sohbet) ${e.tarih ?? ''} — ${e.başlık}: ${e.açıklama}`);
        for (const e of camp().geçmiş ?? []) if (hit(e.başlık + ' ' + e.açıklama)) out.push(`${e.tarih} — ${e.başlık}: ${e.açıklama}`);
        const chat = ctx().chat;
        for (let i = chat.length - 1; i >= 0 && out.length < 14; i--) {
            const m = chat[i];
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
        save('sahne_guncelle', a);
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
        save('oyuncu_guncelle', a);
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
            if (op === 'set') {
                st().para[k] = v;
                delete st().para_net[k];
            } else if (st().para[k] != null) st().para[k] += v;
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
        save('envanter_guncelle', a);
        return `Kaydedildi. Para: ${moneyText()}.`;
    },
    iliski_guncelle(a) {
        if (!a.ad || !a.durum) return 'Ad ve durum gerekli.';
        const ad = person(a.ad)?.ad ?? cut(a.ad, 60);
        st().ilişki[ad] = cut(a.durum, 400);
        save('iliski_guncelle', a);
        return `${ad} ile ilişki kaydedildi.`;
    },
    olay_kaydet(a) {
        if (!a.baslik) return 'Başlık gerekli.';
        st().olaylar.push({ tarih: scene().tarih ?? null, başlık: cut(a.baslik, 120), açıklama: cut(a.aciklama, 600) });
        st().olaylar = st().olaylar.slice(-200);
        save('olay_kaydet', a);
        return 'Olay zaman çizelgesine eklendi.';
    },
    mektup_yaz(a) {
        if (!a.metin) return 'Metin gerekli.';
        const başlık = cut(a.baslik || 'Not', 100);
        st().mektuplar.push({ başlık, kimden: cut(a.kimden, 60), kime: cut(a.kime, 60), metin: cut(a.metin, 4000), tarih: scene().tarih ?? null });
        st().çıkan = st().çıkan.filter((y) => !same(başlık, y));
        save('mektup_yaz', a);
        return 'Mektup kaydedildi ve oyuncunun panelinde gösteriliyor.';
    },
    plan_guncelle(a) {
        if (!a.baslik) return 'Başlık gerekli.';
        st().planlar = st().planlar.filter((p) => !same(p.başlık, a.baslik));
        if (a.bitti) st().biten.push(cut(a.baslik, 120));
        else st().planlar.push({ başlık: cut(a.baslik, 120), sonraki: cut(a.sonraki, 300) });
        save('plan_guncelle', a);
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
        return `D20 = ${zar}, toplam ${toplam}${zor != null ? `, zorluk ${zor}` : ''}${sonuç ? `: ${sonuç}` : ''}. Sonucu buna göre anlat; sayıları metne yazma, kart gösteriliyor. Sonuç değiştirilemez, aynı girişim için tekrar zar atma.`;
    },
    hatirla(a) {
        if (!a.metin) return 'Metin gerekli.';
        meta().bellek.push(cut(a.metin, 300));
        ctx().saveMetadataDebounced();
        refresh();
        return 'Belleğe kaydedildi.';
    },
};

const str = { type: 'string' };
const list = { type: 'array', items: { type: 'string' } };
const nums = { type: 'object', additionalProperties: { type: 'integer' } };
const obj = (properties, required = []) => ({ $schema: 'http://json-schema.org/draft-04/schema#', type: 'object', properties, required });

const TOOLS = [
    ['gecmis_ara', 'Geçmişi ara', 'Kampanya kaydında ve sohbet geçmişinde eski olayları, konuşmaları ve kişileri arar. Geçmişte ne olduğundan emin değilsen önce bunu kullan.',
        obj({ sorgu: { type: 'string', description: 'Aranacak isim, yer veya olay' } }, ['sorgu'])],
    ['kisi_bilgisi', 'Kişi bilgisi', 'Kayıtlı bir kişi hakkında bilinenleri ve oyuncuyla ilişkisini getirir.',
        obj({ ad: str }, ['ad'])],
    ['sahne_guncelle', 'Sahne', 'Tarih, saat, yer veya sahnedeki kişiler değiştiğinde sahneyi kaydeder.',
        obj({ tarih: { type: 'string', description: 'Örn. 26 Ekim 850, 14.00' }, yer: str, sahnedekiler: list, durum: { type: 'string', description: 'Sahnenin kısa özeti' } })],
    ['oyuncu_guncelle', 'Oyuncu durumu', 'Oyuncunun ölçerlerinden (sağlık, enerji vb.) biri değiştiğinde yeni değeri kaydeder. Bağlamda verilen ölçer adlarını kullan.',
        obj({ degerler: { ...nums, description: 'Ölçer adı → yeni değer, örn. {"Sağlık": 7}' } }, ['degerler'])],
    ['envanter_guncelle', 'Envanter', 'Oyuncu eşya aldığında, kaybettiğinde, verdiğinde veya para harcadığında/kazandığında kaydeder. Para değişimini para_degisim ile artı/eksi ver; toplam sahnede netleştiyse para_toplam ver.',
        obj({ ekle: list, cikar: list, para_degisim: { ...nums, description: 'Birim → değişim, örn. {"gümüş": -3}' }, para_toplam: { ...nums, description: 'Birim → yeni toplam' } })],
    ['iliski_guncelle', 'İlişki', 'Oyuncunun bir kişiyle ilişkisi belirgin biçimde değiştiğinde yeni durumu kaydeder.',
        obj({ ad: str, durum: str }, ['ad', 'durum'])],
    ['olay_kaydet', 'Olay', 'Hikâyede önemli bir olay olduğunda zaman çizelgesine kısa bir kayıt ekler.',
        obj({ baslik: str, aciklama: str }, ['baslik'])],
    ['mektup_yaz', 'Mektup', 'Hikâyede bir mektup, not, emir, rapor veya belge yazıldığında ya da oyuncuya verildiğinde tam metnini kaydeder; oyuncu panelde kâğıt olarak görür. Oyuncu mektubu verirse, gönderirse veya kaybederse aynı başlıkla envanter_guncelle ile çıkar.',
        obj({ baslik: str, kimden: str, kime: str, metin: str }, ['baslik', 'metin'])],
    ['plan_guncelle', 'Plan', 'Oyuncu bir plan yaptığında, plan değiştiğinde veya tamamlandığında kaydeder. Tamamlandıysa bitti=true ver.',
        obj({ baslik: str, sonraki: { type: 'string', description: 'Sıradaki adım' }, bitti: { type: 'boolean' } }, ['baslik'])],
    ['zar_at', 'Zar', 'Sonucu belirsiz ve önemli bir girişimde gerçek D20 atar. stat: girişime uyan stat (örn. DEX çeviklik, STR güç). bonuslar: yalnız gerçekten işe yarayan yetenek kartı/güç/eğitim ve bonusu (en fazla +5). Zorluk 5 kolay, 10 orta, 15 zor, 20 çok zor, 25 neredeyse imkânsız.',
        obj({ neden: { type: 'string', description: 'Ne deneniyor' }, stat: str, bonuslar: { type: 'array', items: obj({ kaynak: str, deger: { type: 'integer' } }, ['kaynak', 'deger']) }, zorluk: { type: 'integer' } }, ['neden'])],
    ['hatirla', 'Bellek', 'Oyuncu kalıcı bir kural veya tercih belirttiğinde (oyun dışı, parantez içinde) kaydeder.',
        obj({ metin: str }, ['metin'])],
];

const pending = [];

function d20() {
    const b = new Uint32Array(1);
    const lim = Math.floor(0x100000000 / 20) * 20;
    do crypto.getRandomValues(b); while (b[0] >= lim);
    return b[0] % 20 + 1;
}

function attach(id) {
    const m = ctx().chat[id];
    if (!pending.length || !m || m.is_user || m.extra?.tool_invocations) return;
    m.extra ??= {};
    m.extra.daevrim_zar = pending.splice(0);
    if (m.swipe_info?.[m.swipe_id ?? 0]) m.swipe_info[m.swipe_id ?? 0].extra = clone(m.extra);
    ctx().saveChat();
}

function diceCard(r) {
    const tone = /başarılı/i.test(r.sonuç ?? '') ? 'ok' : /başarısız/i.test(r.sonuç ?? '') ? 'bad' : '';
    const bon = r.bonuslar.map((b) => `<span class="d_dchip">${esc(b.kaynak)} ${b.değer >= 0 ? '+' : ''}${b.değer}</span>`).join('');
    return `<div class="d_dice ${tone}"><div class="d_drow"><i class="fa-solid fa-dice-d20"></i><b>D20: ${r.zar}</b>${r.bonuslar.length ? `<span class="d_dsum">= ${r.toplam}</span>` : ''}${r.zorluk != null ? `<span class="d_dsep">·</span><span>Zorluk: ${r.zorluk}</span>` : ''}${r.sonuç ? `<span class="d_dsep">·</span><span class="d_dres">${esc(r.sonuç)}</span>` : ''}</div>${r.neden || bon ? `<div class="d_dsub">${esc(r.neden || '')}${bon}</div>` : ''}</div>`;
}

function dice() {
    const chat = ctx().chat;
    document.querySelectorAll('#chat .mes').forEach((el) => {
        const rolls = chat[Number(el.getAttribute('mesid'))]?.extra?.daevrim_zar;
        const old = el.querySelector('.d_dicebox');
        const html = rolls?.length ? rolls.map(diceCard).join('') : '';
        if (old?.dataset.h === html) return;
        old?.remove();
        if (!html) return;
        const box = document.createElement('div');
        box.className = 'd_dicebox';
        box.dataset.h = html;
        box.innerHTML = html;
        el.querySelector('.mes_text')?.before(box);
    });
}

function run(name, args) {
    try {
        return T[name](args ?? {});
    } catch (e) {
        return `Hata: ${e.message}`;
    }
}

function registerTools() {
    for (const [name, displayName, description, parameters] of TOOLS) {
        ctx().registerFunctionTool({
            name, displayName, description, parameters,
            action: (args) => run(name, args),
            formatMessage: () => '',
            shouldRegister: () => true,
            stealth: false,
        });
    }
}

function inject() {
    const c = ctx();
    c.setExtensionPrompt('daevrim', campKey() ? contextText() : '', c.extensionPromptTypes?.IN_CHAT ?? 1, 2, false, 0);
}

const EVERY = 4;
let count = 0;
let syncing = false;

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

const PLAN_EVERY = 8;
let planCount = 0;
let planning = false;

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

async function planAhead() {
    if (planning || syncing || !campKey()) return false;
    planning = true;
    try {
        const g = secret();
        const cur = [...g.plan.map((x) => '- ' + x), ...Object.entries(g.kişiler).map(([a, v]) => `- ${a}: ${v}`)].join('\n');
        const raw = await ctx().generateQuietPrompt({ quietPrompt: PLAN_PROMPT(g, cur), responseLength: 5000 });
        const m = String(raw).match(/\{[\s\S]*\}/);
        if (!m) return false;
        const a = JSON.parse(m[0]);
        const o = overlay();
        const list = (v) => (Array.isArray(v) ? v : []).filter((x) => typeof x === 'string' && x.trim()).slice(0, 3).map((x) => cut(x.trim(), 400));
        const date = scene().tarih ? `[${cut(scene().tarih, 40)}] ` : '';
        for (const x of list(a.biten)) if (g.plan.some((y) => same(x, y))) o.biten.push(x);
        for (const x of list(a.yeni_plan)) if (!g.plan.some((y) => same(x, y))) o.plan.push(x);
        for (const x of list(a.sapma)) if (!o.sapmalar.some((y) => same(x, y))) o.sapmalar.push(date + x);
        for (const x of list(a.ekran_dışı)) o.dünya.push(date + x);
        for (const b of (Array.isArray(a.bilgi) ? a.bilgi : []).slice(0, 3)) if (b?.bilgi && Array.isArray(b.bilenler)) o.bilgi.push({ bilgi: cut(b.bilgi, 300), bilenler: b.bilenler.slice(0, 8).map((x) => person(x)?.ad ?? cut(x, 60)) });
        for (const [ad, v] of Object.entries(a.kişiler ?? {}).slice(0, 6)) if (ad && typeof v === 'string' && v) o.kişiler[person(ad)?.ad ?? cut(ad, 60)] = cut(v, 400);
        o.sapmalar = o.sapmalar.slice(-40);
        o.dünya = o.dünya.slice(-30);
        o.bilgi = o.bilgi.slice(-40);
        planCount = 0;
        ctx().saveMetadataDebounced();
        return true;
    } catch (e) {
        console.warn('[Daevrim] GM planı güncellenemedi', e);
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
    if (syncing || !campKey()) return;
    syncing = true;
    try {
        const names = gauges().map((g) => `"${g.ad}": 0-${g.max}`).join(', ');
        const raw = await ctx().generateQuietPrompt({ quietPrompt: SYNC_PROMPT(recent(), names), responseLength: 3000 });
        const m = String(raw).match(/\{[\s\S]*\}/);
        if (!m) return;
        const a = JSON.parse(m[0]);
        const out = [];
        if (a.sahne && typeof a.sahne === 'object') out.push(run('sahne_guncelle', a.sahne));
        if (a.oyuncu && typeof a.oyuncu === 'object') out.push(run('oyuncu_guncelle', a.oyuncu));
        if (a.envanter && typeof a.envanter === 'object') out.push(run('envanter_guncelle', a.envanter));
        for (const r of a.iliskiler ?? []) if (r?.ad) out.push(run('iliski_guncelle', r));
        for (const e of a.olaylar ?? []) if (e?.baslik) out.push(run('olay_kaydet', e));
        save('sync', { sonuç: out });
        count = 0;
    } catch (e) {
        console.warn('[Daevrim] otomatik kayıt başarısız', e);
    } finally {
        syncing = false;
    }
}

const keyOf = (m, id) => `${m.send_date}-${id}-${m.swipe_id || 0}`;

function snap(id) {
    const m = ctx().chat[id];
    if (!m || m.is_system || m.extra?.tool_invocations || !m.mes) return;
    const snaps = meta().snaps;
    const key = keyOf(m, id);
    if (key in snaps) return;
    snaps[key] = clone(st());
    for (const k of Object.keys(snaps).slice(0, -150)) delete snaps[k];
    ctx().saveMetadataDebounced();
    if (m.is_user) return;
    planCount++;
    if (++count >= EVERY) setTimeout(sync, 1500);
    else if (planCount >= PLAN_EVERY || (planCount >= 1 && !secret().plan.length)) setTimeout(planAhead, 1500);
}

function rewind(upto) {
    const chat = ctx().chat;
    const snaps = meta().snaps;
    let hit = null;
    for (let i = Math.min(upto, chat.length - 1); i >= 0 && !hit; i--) hit = snaps[keyOf(chat[i], i)] ?? null;
    meta().s = hit ? clone(hit) : blank();
    count = 0;
    planCount = 0;
    ctx().saveMetadataDebounced();
    refresh();
}

async function rewindHere(id) {
    const c = ctx();
    const ok = await c.callGenericPopup('Bu mesajdan sonraki her şey silinecek ve Daevrim kaydı bu ana dönecek.', c.POPUP_TYPE.CONFIRM);
    if (!ok) return;
    if (id < c.chat.length - 1) await c.executeSlashCommandsWithOptions(`/cut ${id + 1}-${c.chat.length - 1}`);
    rewind(id);
}

function buttons() {
    dice();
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

const esc = (s) => String(s ?? '—').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const bar = (v, max = 100) => `<div class="d_bar"><span style="width:${Math.max(0, Math.min(100, (Number(v) || 0) / max * 100))}%"></span></div>`;
const rows = (o) => Object.entries(o ?? {}).map(([x, v]) => `<div class="d_row">${esc(x)} %${esc(v)} ${bar(v)}</div>`).join('');

let tab = 'durum';

function views() {
    const sc = scene();
    const c = camp();
    const p = c.oyuncu ?? {};
    const g = gauges();
    const stats = Object.entries(c.statlar ?? {}).filter(([x]) => x !== 'scale');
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
<div class="d_sec"><b>${esc(c.ad ?? 'Kampanya yok')}</b><br><small>${(c.kişiler ?? []).length} kişi · ${(c.geçmiş ?? []).length} geçmiş olay · ${items().length} eşya</small><br><small>Gizli GM katmanı: ${secret().plan.length} plan, ${secret().sapmalar.length} kelebek etkisi, ${secret().dünya.length} ekran dışı olay, ${Object.keys(secret().kişiler).length} NPC sırrı (içeriği gösterilmez)</small></div>
<div class="d_btns"><span class="menu_button" data-act="import">İçe aktar</span><span class="menu_button" data-act="export">Dışa aktar</span><span class="menu_button" data-act="edit">Düzenle</span><span class="menu_button" data-act="reset">Kaydı sıfırla</span><span class="menu_button" data-act="plan">Dünyayı ilerlet</span></div>
<input type="file" accept=".json" id="daevrim_file" hidden>`,
    };
}

function setCamp(data) {
    const key = campKey();
    if (!key) return;
    settings().kampanyalar[key] = data;
    ctx().saveSettingsDebounced();
    refresh();
}

async function act(name) {
    const c = ctx();
    if (!campKey()) return toastr.warning('Önce bir karakter sohbeti aç.');
    if (name === 'import') return document.getElementById('daevrim_file').click();
    if (name === 'export') {
        const a = document.createElement('a');
        a.href = URL.createObjectURL(new Blob([JSON.stringify(camp(), null, 1)], { type: 'application/json' }));
        a.download = 'daevrim-kampanya.json';
        a.click();
        return;
    }
    if (name === 'edit') {
        const { gizli, ...open } = camp();
        const text = await c.callGenericPopup('Kampanya JSON (gizli GM planı spoiler olmasın diye burada yok, korunur)', c.POPUP_TYPE.INPUT, JSON.stringify(open, null, 1), { rows: 20, wide: true, large: true });
        if (text == null || text === false) return;
        try { setCamp({ ...JSON.parse(text), ...(gizli ? { gizli } : {}) }); } catch (e) { toastr.error('JSON hatalı: ' + e.message); }
        return;
    }
    if (name === 'plan') {
        toastr.info('Dünya arka planda ilerletiliyor, yaklaşık bir dakika.');
        const ok = await planAhead();
        refresh();
        return ok ? toastr.success('GM planı ve dünya güncellendi.') : toastr.warning('Model geçerli plan döndürmedi, sonra tekrar dene.');
    }
    if (name === 'reset') {
        if (!await c.callGenericPopup('Bu sohbetteki Daevrim kaydı kampanyanın başlangıç durumuna dönecek.', c.POPUP_TYPE.CONFIRM)) return;
        meta().s = blank();
        meta().snaps = {};
        c.saveMetadataDebounced();
        refresh();
    }
}

function refresh() {
    const el = document.getElementById('daevrim_body');
    if (!el) return;
    if (!ctx().chatId && !campKey()) {
        el.innerHTML = '<div class="d_sec">Sohbet açık değil.</div>';
        return;
    }
    el.innerHTML = views()[tab];
    el.querySelectorAll('[data-act]').forEach((b) => b.addEventListener('click', () => act(b.dataset.act)));
    el.querySelector('#daevrim_file')?.addEventListener('change', async (e) => {
        const f = e.target.files[0];
        if (!f) return;
        try { setCamp(JSON.parse(await f.text())); toastr.success('Kampanya yüklendi.'); } catch (err) { toastr.error('JSON hatalı: ' + err.message); }
    });
}

function panel() {
    const box = document.createElement('div');
    box.id = 'daevrim_panel';
    box.innerHTML = `<div id="daevrim_head">Daevrim</div><div id="daevrim_tabs">${[['durum', 'Durum'], ['yetenek', 'Yetenekler'], ['plan', 'Planlar'], ['mektup', 'Mektuplar'], ['kampanya', 'Kampanya']].map(([k, v]) => `<span data-tab="${k}" class="${k === tab ? 'on' : ''}">${v}</span>`).join('')}</div><div id="daevrim_body"></div>`;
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
        refresh();
    });
}

jQuery(() => {
    const { eventSource, eventTypes } = ctx();
    registerTools();
    panel();
    eventSource.on(eventTypes.GENERATION_AFTER_COMMANDS, inject);
    eventSource.on(eventTypes.MESSAGE_SENT, snap);
    eventSource.on(eventTypes.MESSAGE_RECEIVED, (id) => { attach(id); snap(id); });
    eventSource.on(eventTypes.CHAT_CHANGED, () => { count = 0; planCount = 0; refresh(); setTimeout(buttons, 500); });
    eventSource.on(eventTypes.USER_MESSAGE_RENDERED, buttons);
    eventSource.on(eventTypes.CHARACTER_MESSAGE_RENDERED, buttons);
    eventSource.on(eventTypes.MORE_MESSAGES_LOADED, buttons);
    eventSource.on(eventTypes.MESSAGE_DELETED, (n) => rewind(n - 1));
    eventSource.on(eventTypes.MESSAGE_SWIPED, (id) => { rewind(id); setTimeout(dice, 50); });
    eventSource.on(eventTypes.MESSAGE_UPDATED, () => setTimeout(dice, 50));
    eventSource.on(eventTypes.GENERATION_STARTED, (type, _o, dry) => {
        if (dry) return;
        pending.length = 0;
        if (type !== 'regenerate') return;
        const chat = ctx().chat;
        rewind(chat.length - 1 - (chat.at(-1)?.is_user ? 0 : 1));
    });
    refresh();
});
