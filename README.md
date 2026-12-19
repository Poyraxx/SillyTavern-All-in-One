# Daevrim for SillyTavern

Standalone RPG game-master layer for SillyTavern. No server or bridge needed.

- Campaign record per character: scene, gauges, money, items, skill cards, powers, plans, letters, people, history
- Function tools for the model: search history, person info, update scene / player / inventory / relationship / plan, log events, write letters, remember player rules
- Real d20 dice: crypto random, stat modifier from statlar, skill bonuses checked against the campaign (max +5 each), shown as a card above the GM message
- Automatic record sync every 4 GM messages
- Per-chat state with rewind: every message gets a rewind button, swipes and deletions roll the record back
- Side panel: Durum, Yetenekler, Planlar, Mektuplar, Kampanya (import / export / edit JSON)

## Install

Extensions → Install extension → `https://github.com/Poyraxx/SillyTavern-Daevrim`

Enable function calling in the connection settings.

## Campaign format

```json
{
  "ad": "Campaign",
  "oyuncu": {"ad": "Name", "rütbe": "Rank"},
  "sahne": {"tarih": "", "yer": "", "sahnedekiler": [], "durum": ""},
  "ölçerler": [{"ad": "Sağlık", "max": 10, "değer": 10}],
  "para": {"gümüş": 0},
  "statlar": {"STR": 10, "scale": 20},
  "kartlar": [{"ad": "Skill", "nadirlik": "Epic", "seviye": 1}],
  "güçler": [{"ad": "Power", "satırlar": [], "çubuklar": {"Ability": 50}}],
  "eğitim": {},
  "eşyalar": [],
  "mektuplar": [{"başlık": "", "metin": ""}],
  "planlar": [{"başlık": "", "durum": "ACTIVE", "sonraki": "", "kimler": []}],
  "kişiler": [{"ad": "", "takma": [], "bilgi": {}, "ilişki": {}}],
  "geçmiş": [{"tarih": "", "başlık": "", "açıklama": ""}]
}
```

Rarity colors: common, rare, epic, legendary, signature, mythic.
