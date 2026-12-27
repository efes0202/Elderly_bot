# Eldy

Rustige hulp voor ouderen. De repository blijft `Elderly_bot`. De demo start met een verplichte vragenlijst. Pas als alle toepasselijke vragen zijn beantwoord, openen de schermen Oudere, Familie en Profiel.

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

## Supabase, pas na de lokale versie

Eldy werkt zonder Supabase. Gegevens blijven dan in de browser.

1. Open de Supabase SQL Editor.
2. Plak de volledige inhoud van `supabase/eldy_schema.sql` en voer die uit. Het bestand is idempotent en maakt alleen tabellen en functies met het voorvoegsel `eldy_`.
3. Open Eldy, ga naar Profiel, en plak de Project URL en de anon public key. Gebruik nooit de service role key.
4. De koppelcode op dat scherm opent hetzelfde huishouden op een tweede toestel.

## GitHub Pages

Live demo: https://efes0202.github.io/Elderly_bot/
