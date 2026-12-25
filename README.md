# Elderly Bot

Interactieve demo van een **radicaal eenvoudige spraakassistent** voor ouderen, met een familieportaal en een leefprofiel-setup. Visueel verwant aan Thuis Gerust (warme, kalme identiteit), maar bewust zonder dienstencatalogus of ingewikkelde formulieren op het scherm van de oudere.

> **Demo / Simulatie (geen echte AI-tokens).** Alle gegevens zijn fictief en spelen zich af in Antwerpen (Berchem): *mevrouw Maria Peeters*, 81; dochter *Sofie Peeters*; kapper *Salon Lut*; huisarts *Dr. De Smet*; *Apotheek Groenplaats*; *Colruyt Collect&Go Berchem*.

**Geen erkend personenalarm.** De rode knop **Noodgeval — Bel 112** staat volledig buiten de AI.

## Drie weergaven

Bovenaan wisselt u van rol:

1. **Oudere (Spraak-assistent)** — grote spraakknop, live onderschrift, Ja/Nee, voorbeelden, noodknop.
2. **Familieportaal** — dagelijkse check-in, activiteitenfeed, 1-klik goedkeuring boven de drempel (standaard € 40), maandoverzicht, gedeelde agenda.
3. **Setup aan huis (Leefprofiel)** — eenmalige koppeling: aanspreekvorm, vertrouwde personen, noodcontact, AI-grenzen. Bewaren werkt meteen door in de andere schermen.

Antwoorden worden voorgelezen met `speechSynthesis` (Nederlands, rustig tempo) én altijd in grote letters getoond. Microfoon (`SpeechRecognition`) is optioneel; de vier voorbeeldknoppen werken altijd, zonder API.

Toestand blijft in `localStorage`. **Reset demo** zet alles terug.

## Lokaal openen

```bash
python3 -m http.server 8765
# http://localhost:8765/
```

Geen build-stap, geen runtime-afhankelijkheden. Klaar voor GitHub Pages.

## Tests

```bash
node --test tests/unit/engine.test.mjs
node tests/e2e/app.e2e.mjs
```

De e2e-test gebruikt headless Chrome/Chromium (`CHROME` of `/usr/bin/google-chrome`).

## GitHub Pages

Workflow: `.github/workflows/pages.yml` (`configure-pages@v5`, `upload-pages-artifact@v3`, `deploy-pages@v4`).

Als Pages nog uit staat: **Settings → Pages → Source: GitHub Actions**. Daarna: https://efes0202.github.io/Elderly_bot/
