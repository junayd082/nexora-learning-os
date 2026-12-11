# NEXORA under the hood (FDE showcase)

Narrated keynote and live demo for Salesforce's Forward Deployed Engineer role (JR349466): how LLMs work, how NEXORA runs Agentforce headless, and how it keeps students safe. Live at https://nexora-fde.vercel.app

- `src/script.json`: narration (captions + pronunciation)
- `voice/`: Kokoro-82M narration (Heart, Michael), made with `scripts/keynote-voice.py` from the main branch
- `src/template.html` + `build.py` → `index.html` (static, no build step)
