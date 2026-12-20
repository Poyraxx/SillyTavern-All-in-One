# SillyTavern All-in-One

SillyTavern with the Daevrim RPG game-master extension built in, plus a standalone Android app.

## What's included

- **SillyTavern** (upstream `release` branch) with every original feature and API connection: OpenRouter, OpenAI, Claude, Gemini, DeepSeek, custom OpenAI-compatible endpoints, local backends, and more
- **Daevrim** built in at `public/scripts/extensions/daevrim`, enabled by default:
  - Campaign record per chat: scene, gauges, money, items, skill cards, powers, plans, letters, people, history
  - Function tools for the model, real crypto-random d20 rolls shown as cards
  - Hidden GM layer (future events, twists, secrets) sent only to the model
  - Butterfly effect and living world, automatic record sync, rewind on every message
  - Characters can draw sketches, maps and tactical plans as inline SVG
- **Android app** (`mobile/`): talks to the API directly, no PC needed. Providers: OpenCode Go, OpenRouter, or any OpenAI-compatible endpoint. Phone and tablet layouts.

## Install

PC: install like normal SillyTavern (`Start.bat` on Windows, `start.sh` on Linux/macOS). Enable function calling in the connection settings.

Android: download `Daevrim.apk` from [Releases](../../releases), open Settings, pick a provider and paste your API key.

---

# SillyTavern

LLM Frontend for Power Users

## Resources

- GitHub: <https://github.com/SillyTavern/SillyTavern>
- Docs: <https://docs.sillytavern.app/>
- Discord: <https://discord.gg/sillytavern>
- Reddit: <https://reddit.com/r/SillyTavernAI>

## License

AGPL-3.0
