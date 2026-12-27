# Elderly Bot

Rustige spraakassistent voor ouderen. De demo start met een verplichte vragenlijst. Pas als alle toepasselijke vragen zijn beantwoord, openen de schermen Oudere, Familie en Profiel.

> **Demo / Simulatie (geen echte AI-tokens).** Gegevens blijven alleen in deze browser. Gebruik bij voorkeur fictieve gegevens.

**Geen erkend personenalarm.** De rode knop **Noodgeval · Bel 112** staat volledig buiten de AI.

## Vragenlijst en profiel

De intake vraagt onder meer naar aanspreking, stem, gehoor, zicht, medicatie, geheugen, huisarts, familie, kapper, dagritme, dieet, budget en wat familie mag zien. Voorwaardelijke vragen slaan details over. “Niet van toepassing” telt als antwoord. Voortgang wordt automatisch bewaard. Na afronden blijft het profiel bewaard en is het later aan te passen.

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
