# Arcade-games: het contract

Elke game is één ES-module in deze map met een `default export`. De hub (`arcade/host.js`) laadt ze via
`arcade/games/index.js`, toont ze in het spelmenu, regelt spelers, gsm's, CPU-aanvulling, cups, uitslagen,
leagues en records. Een game doet enkel zijn eigen spel.

```js
export default {
  id: 'sumo',                    // uniek, kort, kleine letters
  title: 'Pan-Sumo',
  emoji: '🍳',
  blurb: 'Duw iedereen uit de pan. Wie het laatst overblijft, wint de ronde.',
  minPlayers: 1, maxPlayers: 8,  // mensen + CPU's samen
  cpuFill: 4,                    // de hub vult met CPU's aan tot dit aantal (als CPU aan staat)
  controls: 'stick',             // 'stick' = 2D-joystick links | 'race' = links/rechts sturen
  buttons: { a: 'DASH', b: null, c: null }, // labels op de gsm; null = knop verbergen
  options: [                     // optioneel, keuzes in het menu (eerste keuze = standaard)
    { key: 'rounds', label: 'Rondes', choices: [{ value: 3, label: '3' }, { value: 5, label: '5' }] },
  ],
  create(ctx) { return instance; },
};
```

## `ctx` (wat de hub meegeeft)

| Veld | Wat |
|---|---|
| `ctx.players` | `[{ id, name, emoji, color, cpu, input, kart }]`. `input` is een **levend** object `{ x, y, a, b }` (x en y van -1 tot 1, y = -1 is omhoog; a en b 0 of 1) dat de hub bijwerkt. Bij CPU's is `input` `null`: de game stuurt ze zelf aan. `kart`: zie hieronder (enkel bij mensen). |
| `ctx.options` | De gekozen opties, bv. `{ rounds: 3 }`. |
| `ctx.difficulty` | `0`, `1` of `2` (makkelijk, normaal, moeilijk) voor de CPU's. |
| `ctx.stage` | Een leeg `<div>` over het hele scherm, voor games die hun eigen canvas of HTML nodig hebben (3D). 2D-games hebben het niet nodig. |
| `ctx.send(id, data)` | Stuur iets naar de gsm van speler `id` (doet niets bij CPU's en toetsenbord). Zie hieronder. |
| `ctx.end(payload)` | Roep **één keer** aan als het spel gedaan is. Zie hieronder. |

### `players[].kart` (de garage)

Elke menselijke speler heeft een eigen kart, gekozen in de garage (`arcade/garage.js`): op de gsm via de knop
"🏎️ Mijn kart" in het menu, voor toetsenbordspelers op de tv (klik op hun naam in de spelerslijst).
`kart` is altijd een opgekuist object (`cleanKart`), nooit `undefined`:

```js
{ char: 'spekkie', body: 'pan', wheels: 'standaard', paint: '#e63946' }
```

Gebruik de helpers uit `garage.js`: `charOf(kart)`, `bodyOf(kart)`, `wheelsOf(kart)` en `statsOf(kart)`
(`{ speed, accel, weight, handling, grip, offroad, mt }`, elk 0 tot 6). CPU's krijgen **geen** `kart` van de
hub; een game die karts nodig heeft, geeft ze er zelf een (`randomKart()`). Pannenrace 3D gebruikt dit;
andere games mogen `kart` negeren.

## `instance` (wat `create` teruggeeft)

| Methode | Wat |
|---|---|
| `update(dt)` | Elke frame, `dt` in seconden (max 0,1). |
| `draw(g, view)` | 2D-games: teken op `g` (CanvasRenderingContext2D). Zet eerst `g.setTransform(view.s, 0, 0, view.s, view.ox, view.oy)`: dan teken je altijd in een wereld van **1920 × 1080**. Vul vooraf zelf de hele canvas (letterbox), bv. met `g.setTransform(1,0,0,1,0,0); g.fillRect(...)`. |
| `render()` | Alleen voor games die zelf in `ctx.stage` tekenen (3D). |
| `press(id, key)` | Een knop werd net ingedrukt: `'a'`, `'b'` of `'c'`. |
| `destroy()` | Opruimen (timers, elementen in `ctx.stage`). |

## Berichten naar de gsm (`ctx.send`)

- `{ t: 'hud', left: '2e', right: 'Ronde 1/3' }`: twee korte teksten bovenaan de controller.
- `{ t: 'item', item: '🥓' }` of `{ item: null }`: emoji op de C-knop (item-knop).
- `{ t: 'buzz', ms: 200 }`: laten trillen (Android).

## Berichten van de gsm naar de hub

Dit regelt de hub zelf; een game krijgt enkel `input` en `press`. Ter info:

- `{ t: 'hello', name, emoji, kart }`: meedoen of naam/emoji/kart bijwerken.
- `{ t: 'kart', kart }`: de speler koos iets anders in de garage. De hub bewaart `cleanKart(kart)` als `kart` van die speler (voor het volgende spel).
- `{ t: 'in', x, y, a, b }` en `{ t: 'press', k: 'a' | 'b' | 'c' }`: besturing.
- `{ t: 'pick', game }`, `{ t: 'opt', key, value }`, `{ t: 'start' }`, `{ t: 'again' }`, `{ t: 'menu' }`: het menu.

## Toetsenbordspelers (`kb1`, `kb2`)

Twee spelers kunnen meedoen op het toetsenbord van de tv-computer. De hub vertaalt hun toetsen naar hetzelfde
`input`-object en dezelfde `press`-oproepen als een gsm; een game hoeft niets speciaals te doen.

- De hub werkt met **fysieke toetsen** (`e.code`), standaard voor een **AZERTY**-toetsenbord:
  - ⌨️ **Pijltjes** (`kb1`): pijltjes, `Space` = A, `ShiftLeft` = B, `Enter` = C.
  - 🕹️ **ZQSD** (`kb2`): `KeyW`/`KeyA`/`KeyS`/`KeyD` (Z, Q, S, D op AZERTY), `KeyE` = A, `KeyR` = B, `KeyQ` (A op AZERTY) = C.
- Instelbaar op de tv met **⌨️ Toetsen** (sneltoets T): klik op een actie en druk op de nieuwe toets (Esc annuleert),
  of zet alles terug met "↺ Standaard (AZERTY)". Bewaard in `localStorage` onder `arcade.keys.v1`
  (`{ kb1: { left, right, up, down, a, b, c }, kb2: {…} }`, waarden zijn `e.code`'s of `null`).
  Eén toets hoort nooit bij twee acties: een toets die je opnieuw toewijst, verdwijnt bij de oude actie.
- Labels komen van `navigator.keyboard.getLayoutMap()` (Chrome), anders van een ingebouwde AZERTY-tabel.
- Betekenis per soort game:
  - `controls: 'race'`: omhoog = gas (`input.a`), omlaag **of** B = rem/drift (`input.b` ingedrukt, plus `press(id, 'b')`),
    A **of** C = item (`press(id, 'c')`). Omhoog geeft ook `press(id, 'a')`. `input.y` blijft 0.
  - `controls: 'stick'`: links/rechts = `input.x`, omhoog/omlaag = `input.y`, knoppen A/B/C = `input.a`/`input.b` en `press`.
- Menutoetsen werken op AZERTY via `e.code`: `Digit1`–`Digit9` kiezen een spel, K klassement, F volledig scherm,
  T toetsen, Enter start, Esc terug.
- Een toetsenbordspeler kiest zijn kart door op zijn naam in de spelerslijst te klikken (garage op de tv).

## `ctx.options` bij een beker

Speel je een beker, dan geeft de hub `options.track` (het circuit van deze race) en `options.cupName`
(bv. `'🥚 Eierbeker'`) mee, zodat de game de naam van de beker kan tonen.

## `ctx.end(payload)`

```js
ctx.end({
  results: [               // ALLE spelers (ook CPU's), beste eerst
    { id, place: 1, value: '12 punten' },   // value = korte tekst voor de uitslag
  ],
  records: [               // optioneel: kandidaten voor de eregalerij (enkel mensen)
    { key: 'sumo:streak', label: 'Pan-Sumo · meeste rondes op rij', id, value: 4, lower: false, display: '4 rondes' },
  ],
});
```

Gelijke plaatsen mogen (twee keer `place: 2`). De hub rekent daarna de league-rating, punten en records zelf uit.

## Stijl

- Lettertypes: `Fredoka` (titels) en `Nunito` (tekst). Emoji: `"Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif`.
- Kleuren: dooier `#ffb703`, diep `#fb8500`, spek `#c8553d`, pan `#2b2d42`, crème `#fff8ec`, ok `#2e9e5b`, fout `#e63946`.
- Thema: ontbijt (spek, eieren, pannen, boter, toast). Speelse Nederlandse (Vlaamse) teksten.
- Teken spelers met hun `color` en `emoji`, en een naamlabel.
