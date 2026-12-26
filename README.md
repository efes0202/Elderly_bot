# Elderly Bot

Rustige spraakassistent voor ouderen, met familieportaal en een uitgebreide setup aan huis. De interface is bewust minimalistisch: één topbalk, grote onderschriften, en een rode noodknop buiten de AI.

> **Demo / Simulatie (geen echte AI-tokens).** Fictieve gegevens uit Berchem/Antwerpen: *mevrouw Maria Peeters*, 81; dochter *Sofie Peeters*; *Salon Lut*; *Dr. De Smet*; *Apotheek Groenplaats*; *Colruyt Collect&Go Berchem*.

**Geen erkend personenalarm.** De rode knop **Noodgeval · Bel 112** staat volledig buiten de AI.

## Drie weergaven

1. **Oudere** — spraakknop, onderschrift, Ja/Nee, pilletjesherinnering, noodknop.
2. **Familie** — medicatie vandaag, 1-klik goedkeuring, dagelijkse tijdlijn, gedeelde agenda.
3. **Setup** — 6 stappen: persoon & zintuigen, pilletjes, geheugen, dagritme, vertrouwde personen, familie & AI-grenzen. Bewaren stuurt de andere schermen meteen.

Toestand blijft in `localStorage`. Reset via het ↺-icoon.

## Lokaal openen

```bash
python3 -m http.server 8765
```

## Tests

```bash
node --test tests/unit/engine.test.mjs
node tests/e2e/app.e2e.mjs
```

## GitHub Pages

Live demo: https://efes0202.github.io/Elderly_bot/
