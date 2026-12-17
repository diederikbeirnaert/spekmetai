# 🍳 SpekmetAI

Alles voor het sappigste weekend, in het thema van spek met ei: een quiz in de stijl van Kahoot, Twister, geheime opdrachten,
de raadkaart, een weekendplaylist, Hitster, een weekendbrief en een scorebord met wedrennende poppetjes.
Elk weekend heeft zijn eigen keuken: eigen weekendgangers, poppetjes, scores en functies.
Het is gewone HTML, CSS en JavaScript: er is geen build-stap en geen framework. Het draait gratis op **GitHub Pages** en **Firebase** (Spark-plan).

| Pagina | Wat |
|---|---|
| `index.html` | Home: kies je weekend (of `spekmetai.tech/weekend`), daarna de homepage van dat weekend |
| `doemee.html` | Meedoen via de uitnodigingslink: account maken en je poppetje bouwen |
| `avatar.html` | Avatarbouwer: je eigen poppetje en signature move |
| `play.html` | Spelers: code, naam en avatar invullen en dan antwoorden op de gsm |
| `host.html` | Groot scherm (beamer of tv): code, QR-code, vragen, media, tussenstand en podium |
| `admin.html` | Login voor de admin: quizzen maken, weekendbrieven schrijven, back-up |
| `brief.html` | Weekendbrieven lezen |
| `login.html` / `account.html` | Eén login voor iedereen (gebruikersnaam of e-mail), account en wachtwoord wijzigen |
| `jury.html` | Jury-gsm voor de Twister-quiz |
| `raadkaart.html` | Raad de locatie van het weekend (weekendgangers) |
| `playlist.html` | De weekendplaylist: liedjes toevoegen en stemmen |
| `portaal.html` | Weekendgangers: flip het ei in de pan en onthul je geheime opdracht 🤫 |
| `bokaal/` | 🐟 De Bokaal: verstopt vissenspel voor op kantoor (`spekmetai.tech/bokaal`, niet in het menu) |
| `vis/` | 🐠 De Vissenkom: hetzelfde spel voor met de vrienden (`spekmetai.tech/vis`), met eigen leaderboard en extra's |

---

## 1. Firebase instellen (eenmalig, ongeveer 10 minuten)

1. Ga naar <https://console.firebase.google.com> → **Add project**. Kies een naam, bijvoorbeeld `spekmetai`. Google Analytics mag uit.
2. **Build → Realtime Database → Create database**. Kies de locatie **Belgium (europe-west1)** en start in **locked mode**.
3. Open het tabblad **Rules**. Plak de volledige inhoud van [`database.rules.json`](database.rules.json) en klik op **Publish**.
4. **Build → Authentication → Get started**. Zet onder *Sign-in method* deze twee aan:
   - **Email/Password**
   - **Anonymous** (dat is voor de spelers)
5. Klik in Authentication op **Users → Add user**. Vul je e-mailadres in, met als wachtwoord `spekmetei`.
6. Ga naar ⚙️ **Project settings → Your apps → Web (`</>`)** en registreer een app (Hosting hoeft niet). Kopieer de `firebaseConfig`-waarden naar [`js/firebase-config.js`](js/firebase-config.js).
   Kijk goed na dat `databaseURL` erbij staat. Die vind je ook bovenaan de Realtime Database-pagina.
7. Start de site (zie hieronder) en log in via `admin.html`. Je ziet dan je **UID**. Voeg in **Realtime Database → Data** het volgende toe:
   `admins` → `<jouw UID>` : `true`
   Herlaad de pagina: je bent nu admin. 🎉
8. Klik op **Voorbeeldquiz laden** en probeer het uit.

> De waarden in `firebase-config.js` zijn niet geheim. De echte beveiliging zit in de database-regels:
> - alleen de admin kan quizzen lezen en schrijven, dus spelers zien de antwoorden niet;
> - spelers kunnen alleen zichzelf toevoegen en één keer per vraag antwoorden, terwijl de vraag open staat.

## 2. Lokaal testen

```bash
node server.js
```

- Surf naar <http://localhost:8080>.
- Wil je meerdere spelers testen? Open `play.html` in meerdere **tabbladen**. Elk tabblad is een aparte speler.
- Wil je met je gsm testen? De server toont een netwerkadres, bijvoorbeeld `http://192.168.1.20:8080`. Open op je computer dan ook de **host** via dat adres, zodat de QR-code naar het juiste adres wijst.
  Werkt inloggen op dat adres niet? Voeg het IP-adres toe onder *Authentication → Settings → Authorized domains*.

Heb je geen Node? Dan werkt `python3 -m http.server 8080` ook.

## 3. Online zetten op GitHub Pages

```bash
git add . && git commit -m "SpekmetAI 🍳"
git remote add origin https://github.com/<gebruiker>/<repo>.git
git push -u origin main
```

Ga daarna op GitHub naar **Settings → Pages → Source: Deploy from a branch → `main` / root**.
Na ongeveer 1 minuut staat alles op `https://<gebruiker>.github.io/<repo>/`.

Voeg `<gebruiker>.github.io` toe aan *Firebase → Authentication → Settings → Authorized domains*.

## Zo werkt een quiz

1. Ga naar **Admin**, maak een quiz en klik op **▶ Host**. Het grote scherm toont een code en een QR-code.
2. Spelers surfen naar de site, of scannen de QR-code, en vullen de code en hun naam in.
3. Klik op **Start** (of druk op de spatiebalk). Het verloop per vraag is:
   intro → antwoorden → onthulling → tussenstand → … → podium 🏆
4. Punten: tot 1000 per vraag (of 2000 bij dubbele punten). Hoe sneller je antwoordt, hoe meer punten. Een reeks juiste antwoorden geeft een bonus.

**Vraagtypes**

| Type | Uitleg |
|---|---|
| Meerkeuze | 2 tot 4 antwoorden, één of meer kunnen juist zijn |
| Waar / niet waar | |
| Open antwoord | Hoofdletters en accenten tellen niet mee |
| Infoslide | Tekst of video zonder vraag |

**Media** (alleen te zien op het grote scherm)

- **Afbeelding**: een URL, of een upload. Uploads worden automatisch verkleind en opgeslagen in Firebase.
- **YouTube**: plak de link. `?t=43` werkt ook om op een bepaald moment te starten.
- **Google Drive**: plak de deellink en zet delen op "Iedereen met de link".

Bij een vraag met een video start de timer pas als je op **Antwoorden openen** klikt.

## Weekends en rollen

| Rol | Wie | Mag |
|---|---|---|
| 👑 Hoofdchef | `admins/{uid}` | weekends aanmaken en verwijderen, weekendverantwoordelijken aanmaken en toewijzen, alles in elk weekend |
| 👩‍🍳 Weekendverantwoordelijke | `weekends/{id}/owners/{uid}` | zijn weekend instellen (naam, data, functies), uitnodigen, alles binnen dat weekend |
| 🛡️ Admin light | `weekends/{id}/moderators/{uid}` | zie hieronder |
| 🤫 Weekendganger | `weekends/{id}/members/{uid}` | meedoen, eigen poppetje, opdracht, raden, playlist |

1. De hoofdchef maakt in **Admin → 🗓️ Weekends** een weekend aan met een korte link (bv. `ardennen26` → `spekmetai.tech/ardennen26`) en voegt een weekendverantwoordelijke toe (nieuw account of een bestaand).
2. De verantwoordelijke logt in ("Ik organiseer"), kiest in **⚙️ Weekend** welke functies erin zitten en kopieert de **💌 uitnodigingslink**.
3. Weekendgangers openen de link, maken zelf een account (per weekend) en bouwen hun eigen poppetje: hoofd, huidskleur, kapsel, ogen, mond, wenkbrauwen, baard, bril, oorbellen, kleren, lengte, en een **signature move**.
4. Met **🔒 Sluiten** kan niemand nog meedoen, met **🔄 Nieuwe link** werkt de oude link niet meer.

Wachtwoord vergeten? Verwijder de weekendganger in de admin; die kan daarna opnieuw meedoen via de link.

**Het eerste weekend overzetten:** de gegevens van vóór de weekends stonden op de root van de database. De hoofdchef zet ze in **Admin → 🗓️ Weekends → 📦 Overzetten** over naar een eigen weekend (weekendgangers loggen daarna in met hun oude gebruikersnaam en wachtwoord, na het kiezen van dat weekend). Werkt alles, dan wis je de oude kopie met **🧹 Oude kopie wissen**.

## Geheime opdrachten voor het weekend

1. Ga naar **Admin → 👥 Weekendgangers**. Iedereen die via de uitnodigingslink meedeed, staat hier.
2. Typ per persoon de geheime opdracht en klik op **Opslaan**.
3. De weekendganger logt in, tikt op het ei in de pan en ziet de opdracht verschijnen. In de admin zie je wie zijn ei al geflipt heeft.

Wat je typt, is eerst een **📝 concept**, en de weekendganger ziet het nog niet. Met **📤 Nu delen** deel je één opdracht, met **📤 Deel alle opdrachten** alle concepten tegelijk. Met **🙈 Verbergen** haal je een gedeelde opdracht weer weg; de tekst blijft dan als concept bewaard.

Wijzig je een opdracht die al gedeeld was? Dan moet die persoon het ei opnieuw flippen.

**Poppetjes:** elke weekendganger bouwt zijn eigen poppetje in `avatar.html` (een admin kan het via **🎨 Poppetje aanpassen** ook doen). De tekencode staat in [`js/avatarkit.js`](js/avatarkit.js) en wordt ook gebruikt voor de getekende avatars van het eerste weekend ([`avatars/generate.mjs`](avatars/generate.mjs)). Een ingelogde weekendganger die meedoet aan een quiz, vult alleen de code in. Naam en avatar worden dan automatisch gebruikt.

## 🌀 Twister-quiz (met echte mat)

Zet in de quiz-editor **🌀 Twister-quiz** aan. Kies daarna het aantal plekken op de mat (standaard 4), en of je **📸 SpekVAR** wil gebruiken.

**Kleuren = antwoorden:** A = rood, B = blauw, C = geel en D = groen. Bij waar/niet waar is rood waar en blauw niet waar.

**Per vraag:**
1. De spinner draait en kiest een ledemaat. Je kan per vraag ook zelf een vast ledemaat instellen.
2. De vraag en de antwoorden verschijnen op het scherm, met 6 seconden leestijd.
3. **Matspelers** zetten hun ledemaat op de kleur van hun antwoord. De andere spelers antwoorden op hun gsm en kunnen gokken **wie er aanbrandt** (+300).
4. De jury tikt per matspeler de kleur aan, **in de volgorde waarin ze neerzetten**. Die volgorde bepaalt de snelheidspunten. 🔥 staat voor aangebrand.
5. Na de tijd volgt **FREEZE! 🥶** met een fluitsignaal, en SpekVAR maakt een foto van de mat.
6. De onthulling toont de punten en wie er van en op de mat gaat.

**Punten op de mat:**

| Situatie | Punten |
|---|---|
| Juist | Tot 1000 punten (volgens de volgorde) |
| Blijven staan | +150 |
| Fout | 0 punten, en je blijft staan |
| Aangebrand | −500 |

**Rotatie:**
- Wie aanbrandt, gaat sowieso van de mat.
- Is niemand aangebrand, dan gaat de traagste met een fout antwoord eraf, maar alleen als er iemand kan invallen.
- Vrije plekken gaan naar de beste gsm-speler van die vraag: wie juist antwoordde, het snelst.

**Jury:** jij kunt dat als host op het grote scherm doen. Iemand anders kan ook jureren met een gsm via `jury.html`, met de code en de pin die in de lobby staan. Beide jury's synchroniseren live met elkaar.

**SpekVAR:** kies in de lobby je (externe) webcam. De foto's blijven lokaal en verschijnen op het einde als bloopers. Zonder webcam zet je SpekVAR uit in de quiz-instellingen.

## 🛡️ Admin light

In **Admin → 👥 Weekendgangers** geef je een weekendganger met een vinkje **admin light**. Die ziet dan via zijn account een knop **"Naar de keuken"**.

Admin light mag:
- quizzen maken en aanpassen (niet verwijderen);
- quizzen hosten en jureren;
- geheime opdrachten geven;
- op de raadkaart ieders gokken bekijken (niet de geheime locatie of de afstanden) en zelf gewoon meeraden.

Accounts, wachtwoorden, avatars, de weekendbrief, de instellingen en het beheer van de raadkaart blijven alleen voor de admin.

## 🗺️ Raadkaart: "Waar bakken we?"

Weekendgangers raden waar het weekend doorgaat.

**Zo werkt het:**
- Je moet ingelogd zijn en mag **1× per dag** een speldje op de kaart prikken.
- Het **temperatuur-ei** toont hoe dicht je zit. Er zijn 40 stappen over 300 km: binnen 70 km is het ei al lauw, en hoe dichterbij, hoe fijner de stappen (tot < 50 m). Het ei gaat van een bevroren ei in een ijsblok tot een gloeiend ei met vlammen en een gouden kroontje.
- De echte locatie is niet uit de website te lezen. De database controleert zelf welke temperatuur klopt.

**Admin → 🗺️ Raadkaart:**
- Prik de geheime locatie, geef ze een naam en zet de kaart open. Klik altijd op **Opslaan**: dat stuurt ook de tabel met de 40 temperatuurgrenzen mee.
- Met **🧪 Testmodus** mag je onbeperkt raden, ook als admin. Achteraf wis je de testgokken met één knop.
- **🏁 Afsluiten en volgorde tonen**: jij beslist wanneer de locatie geraden is. De knop sluit de raadkaart voor iedereen en toont de volgorde (wie het dichtst zat eerst), zonder afstanden en zonder de locatie, op de raadkaart én op de homepage (als wedren onder het weekendscorebord, maar zonder punten). Er gaan geen punten naar het scorebord. De eerste krijgt de quizbonus (zie hieronder), ook al vóór de onthulling; dat staat nergens bij. **↩️ Heropenen** draait het terug.
- **🥚 Onthul** toont de locatie aan iedereen. Alle avatars verschijnen op hun beste gok, met de afstand erbij. Wie het dichtst zat, wint.

**Quizbonus:** zet in een quiz **🗺️ Raadkaart-bonus** aan. Dan krijgt de winnaar ×1,2 op al haar punten in die quiz.

## 🏆 Weekendscorebord

Bovenaan de homepage staat het totaalklassement van het weekend: een wedren waarin elke avatar naar zijn puntentotaal rent. Het ververst om de 30 seconden.

- **Quiz**: aan het einde van een quiz klik je op het hostscherm op **🏆 Punten naar het weekendscorebord**. Alleen ingelogde weekendgangers tellen mee: met 4 spelers krijgt de winnaar 4 punten en de laatste 1, en bij een gelijke stand krijgen beiden evenveel. Elke quiz telt maar één keer.
- **Spelletjes**: in **Admin → 🏆 Scorebord** tik je de spelers aan in de volgorde waarin ze eindigden, of vul je vrije punten in (ook min, als straf).
- **Aanpassen en verwijderen** kan alleen de hoofdadmin. Admin light kan punten toevoegen.
- **🧪 Testmodus**: nieuwe punten worden testpunten. Ze tellen alleen mee zolang de testmodus aan staat en zijn met één knop te wissen.

## 🎵 Hitster

In **Admin → 🎵 Hitster** laad je de standaarddecks (hits door de decennia, Belgische hits, feestklassiekers) of maak je een deck uit de weekendplaylist. Daarna klik je op **▶ Speel op groot scherm**.

- Spelers doen mee met de code via `hitster.html`. De gewone "Doe mee"-knop stuurt een Hitster-code ook door.
- Iedereen start met 1 kaartje. Om de beurt speelt er een fragment op het grote scherm, en de speler die aan de beurt is, legt het op zijn gsm in zijn tijdlijn (ouder of nieuwer).
- Wie eerst het ingestelde aantal kaartjes heeft (standaard 10), wint. Daarna kun je de punten naar het weekendscorebord sturen.
- **Jaartallen** zijn aanpasbaar per deck. Bij het deck uit de playlist komen ze uit de catalogus, en dat kan een remaster-jaar zijn (⚠️), dus kijk ze na.

## 🎵 Weekendplaylist

Op **Playlist** bouwen de weekendgangers samen de playlist van het weekend.

- **Zoeken en toevoegen**: maximaal 15 liedjes per persoon. Dubbels worden geweigerd.
- **🥓 Spekjes** geven aan liedjes van anderen, en maximaal 5 liedjes laten **🔥 aanbranden**. De ranking is spekjes min aangebrand.
- Iedereen ziet wie een spekje gaf. Er is ook een **DJ-klassement**.
- Tik op een hoes voor een fragment van 30 seconden.

Het zoeken gebruikt de gratis iTunes-catalogus. Daarom is er voor de weekendgangers geen Spotify-login nodig.

### Spotify koppelen (eenmalig, alleen de admin)

Voor de koppeling heb je **Spotify Premium** nodig. Dat is een eis van Spotify voor zulke apps.

1. Ga naar <https://developer.spotify.com/dashboard> en maak een app aan. Kies bij de API's **Web API**.
2. Vul bij **Redirect URIs** deze twee adressen in:
   - `https://spekmetai.tech/admin.html`
   - `http://127.0.0.1:8080/admin.html` (om lokaal te testen; `localhost` aanvaardt Spotify niet)
3. Maak in Spotify een lege playlist en kopieer de link (Delen → Link kopiëren).
4. Ga naar **Admin → 🎵 Playlist**. Plak de **Client ID** van je app en de **link van de playlist**, klik op **Opslaan** en dan op **Koppel met Spotify**.
5. Klik op **🎵 Sync naar Spotify**. De site zoekt elk liedje op in Spotify en zet de playlist in de volgorde van de ranking. De bestaande inhoud van die playlist wordt vervangen.

Vindt de site een verkeerd nummer, of niets? Klik bij dat liedje op **🔗 Kies nummer** en plak de juiste Spotify-link.

De sync loopt alleen wanneer jij klikt, of om de 5 minuten zolang het admin-tabblad open staat en je dat aanvinkt.

### Quiz "Wie voegde dit toe?"

In hetzelfde tabblad maak je met één klik een quiz met fragmenten uit de playlist. Vink eventueel **Verberg wie welk liedje toevoegde** aan, zodat niemand vooraf kan spieken op de playlistpagina.

## Twister 🌀

In **Admin → 🌀 Twister** vind je een draaischijf in spiegelei-stijl. Klik op het ei of op **Draai!**.

## 🏁 Arcade: games op de tv met je gsm als controller

Een aparte spelhoek, los van de weekends: er staat bewust **geen link in het menu**. Je surft er zelf naartoe.

1. Sluit de Mac aan op de tv (HDMI of AirPlay) en start de lokale server: `node server.js`.
2. Surf op de Mac naar `http://localhost:8080/arcade` en druk op **F** voor volledig scherm.
3. Iedereen scant de QR-code op de tv met zijn gsm (zelfde wifi) en kiest een naam en een icoontje.
4. Kies een spel en de opties, op de gsm of met de muis op de Mac, en druk op **Start**.

Zolang de arcade op de tv open staat, gaan de Mac en het scherm **niet in slaapstand** (de server gebruikt
macOS' eigen `caffeinate`; 2 minuten na het sluiten van de arcade mag de Mac weer slapen). Tip: met de laptop
dichtgeklapt op de tv werkt dit enkel met de lader aangesloten.

### De games

| Game | Spelers | Wat |
|---|---|---|
| 🏎️ **Pannenrace 3D** | 1–4 (split-screen) + CPU's tot 8 karts | Kartracen in 3D: 20 circuits in 5 bekers (water, actie, ruimte), je eigen kart en personage, driften, schansen, nitropads, obstakels en afgronden. 11 items |
| 🏁 **Pannenrace Classic** | 1–8 | Kartracen van bovenaf, het hele circuit op één scherm. 3 circuits |
| 🍳 **Pan-Sumo** | 1–8 | Duw iedereen uit de pan; de pan wordt steeds kleiner |
| 🥓 **Spekslierten** | 1–8 | Laat een spekspoor achter en raak niets |
| 🥚 **Eiervangers** | 1–8 | Vang eieren en spek met je pan, ontwijk aangebrand brood en vuurwerk |

### Pannenrace 3D

- **Circuits en bekers**
  - 🥚 Eierbeker: Pannenkoekpark, Kippenren, IJskastcircuit, Koffiekust
  - 🥓 Spekbeker: Spekcanyon, Siroopmoeras, Broodroostervulkaan, Grote Keuken
  - 🏆 Gouden Pan-beker: Croissantstad, Slagroomhemel, Kaasberg, Gouden Pan GP
  - 🌊 Golfbeker: Ontbijthaven, Koffierivier, Kokoslagune, Ontbijtzwembad (bruggen over het water, doorwaadplaatsen, sprongen)
  - ⚡ Actiebeker: Ontbijtfabriek (lopende banden, persen), Pannenkoekkermis (draaimolens, botsveld), Hagelslagstorm
    (zijwind, vallende hagel), Melkweg (lage zwaartekracht, lange sprongen door ringen)
- **Actie op elke baan**, telkens in het thema: geisers en fonteinen die je de lucht in schieten (druk DRIFT voor
  een trick-boost), zwaaiende pollepels en kraanhaken, draaiende gardes, puddingbumpers waar je op afketst,
  dingen die uit de lucht vallen (eieren, rotsen, kokosnoten, hagel: de rode schaduw waarschuwt je), boostringen
  (op de weg of hoog boven een gat) en zijwind of stroming die je opzij duwt (pijlen op de weg).
- **Garage** (🏎️ Mijn kart op de gsm; voor toetsenbordspelers: klik op hun naam op de tv): kies uit 12 personages
  (licht, middel, zwaar), 6 karts, 5 soorten banden en een kleur. Samen bepalen ze topsnelheid, acceleratie,
  gewicht, wendbaarheid, grip, offroad en mini-turbo.
- **Driften**: druk DRIFT (de kart maakt een hopje), blijf DRIFT vasthouden en stuur. Gas hoeft dan niet: de kart
  geeft zelf gas, en op de gsm kan je duim gewoon van GAS naar DRIFT schuiven. De vonken worden blauw, oranje en paars;
  laat los voor een mini-turbo. Naar binnen sturen = krappere bocht en sneller opladen.
  Bijna stilstaand is DRIFT remmen en achteruitrijden.
- **Items** (uit de itemdozen; wie achteraan rijdt, krijgt betere):
  🥓 spekturbo (ook 3×), 🥚 ei (ook 3×), 🍅 tomatenraket (zoekt de kart voor je), 🧈 botervlek, 🎁 nep-pakketje,
  🌶️ hete peper (onkwetsbaar), 🍯 honingpot (iedereen voor je plakt), 🧇 wafelschild (houdt één treffer tegen),
  ☕ koffieraket (enkel achteraan: 5 s supersnel, de game stuurt voor je, je vliegt over gaten en blaast iedereen omver).
  **Tik** ITEM (kort) = altijd vooruit gooien. **Houd ITEM vast** (langer dan 0,4 s; de gsm
  trilt en de knop toont ⤺) = het item hangt achter je kart en houdt een treffer van achteren tegen. **Laat los** = achteruit
  gooien. Turbo, peper, honing, schild en koffieraket werken meteen bij het indrukken.
- **CPU's** rijden zich zelf los (achteruit en er omheen); lukt dat niet, dan zet de spatel ze terug op de weg.
- **Achteruit kijken**: houd 👀 ingedrukt op de gsm (toetsenbord: rechtse Shift of X).
- **Schansen**: druk DRIFT in de lucht voor een trick en een boost bij de landing. **Nitropads** geven vanzelf een boost.
- **Pas op voor**: rollende eieren, keien en kaaswielen, broodroosters die de weg platdrukken, stroop en modder,
  en bruggen zonder rand. Wie valt, wordt door de spatel teruggezet.

Alleen spelen kan altijd: **CPU-tegenstanders** vullen aan (aan/uit en niveau in het menu). Zonder gsm speel je
met het toetsenbord, met twee tegelijk: pijltjes (+ spatie, shift, enter) en ZQSD (+ E, R, A), standaard op een
AZERTY-toetsenbord. Met **⌨️ Toetsen** (of **T**) stel je zelf de toetsen in.
**Sturen met de gyroscoop**: kies op de gsm *Sturen: 📱 Kantelen* en houd de gsm vast als een stuur.
Gsm's geven de bewegingssensor enkel vrij via https: scan daarvoor de tweede QR-code op de tv (https, poort 8443)
en aanvaard eenmalig de waarschuwing over het certificaat (iPhone: *Toon details → bezoek website*,
Android: *Geavanceerd → doorgaan*). Het certificaat maakt de server zelf aan, in `.arcade-cert/`.

**Vindt de gsm de Mac niet?** Zelfde wifi (geen gastnetwerk, dat houdt toestellen vaak uit elkaar), en laat in
de macOS-firewall inkomende verbindingen voor `node` toe. Lukt de QR-code niet, probeer dan het `.local`-adres
dat op de tv staat.

**Esc** stopt een spel, **K** opent het klassement, **1–5** kiest een game.

### Bekers, leagues en scoreborden

- **Bekers** (bij de races): Eierbeker, Spekbeker, Gouden Pan-beker, Golfbeker en Actiebeker. Punten per race (15, 12, 10, …), podium en trofeeën.
- **League**: elke speler (per gsm) heeft een rating die stijgt of daalt na elk spel, ook tegen CPU's.
  Leagues: 🥚 Rauw Ei → 🐣 Zachtgekookt → 🍳 Spiegelei → 🧈 Omelet → 🏅 Gouden Pan → 👑 Spekmeester, met promotie en degradatie.
- **Records**: snelste ronde en racetijd per circuit, hoogste scores in de minigames (top 5).
- **Klassement van vanavond**: punten voor elk gespeeld spel.

Alles wordt bewaard in de browser van de Mac (localStorage). In het klassement kan je alles wissen.

### Bestanden

| Bestand | Wat |
|---|---|
| `arcade/index.html` + `host.js` | Het grote scherm: menu, spelers, bekers, uitslag, league en klassement |
| `arcade/pad.html` + `pad.js` | De gsm als controller en als menu |
| `arcade/stats.js` | Ratings, leagues, records en bekers |
| `arcade/garage.js` | Personages, karts, banden en hun stats (garage) |
| `arcade/games/` | De games, elk één bestand. `games/README.md` beschrijft hoe je er een toevoegt |
| `arcade/games/kart3d-*.js` | De 3D-race: circuits (`-tracks`), decor per thema (`-themes`), karts en personages (`-models`) |
| `arcade-server.js` | WebSocket-relay in `server.js` tussen tv en gsm's, zonder dependencies |

De arcade werkt enkel via de lokale server, niet via GitHub Pages: de gsm's praten rechtstreeks over je wifi met de Mac.
Zo is er bijna geen vertraging bij het sturen. De 3D-race laadt three.js van het internet; zonder internet verdwijnt
alleen die game uit het menu.

## Data en back-up

Alles staat in de Firebase Realtime Database. Die is zelf één grote JSON-boom:

```
admins/              wie hoofdchef is
staff/               weekendverantwoordelijken (naam, gebruikersnaam)
weekendList/         de weekends op de homepage (publiek)
userWeekends/{uid}/  in welk(e) weekend(s) een account zit
gameCodes/{code}     bij welk weekend een quiz- of Hitstercode hoort
weekends/{id}/
  meta               naam, emoji, data en functies (publiek)
  owners/ invite/    verantwoordelijken en de uitnodigingscode
  members/ roster/ moderators/ avatars/ missions/ missionDrafts/
  quizzes/ media/ games/ juryPins/ letters/ raadkaart/ playlist/ scoreboard/ hitster/ hgames/
```

**Databaseregels:** de regels per weekend staan in [`tools/weekend-rules.json`](tools/weekend-rules.json). `python3 tools/build-rules.py` maakt daaruit [`database.rules.json`](database.rules.json) (alles onder `weekends/$w`, met de rollen van dat weekend). Plak dat bestand daarna in Firebase → Realtime Database → Rules.

Voor het scorebord maakt dezelfde generator ook **volledige poppetjes** in `avatars/full/`, met 8 gezichtsuitdrukkingen en een lengte per persoon (`height` in `PEOPLE`). De getekende avatars pas je aan in [`avatars/generate.mjs`](avatars/generate.mjs) (kapsel, kleuren, bril…) en maak je opnieuw met `node avatars/generate.mjs`.

In **Admin → Instellingen** kun je alles exporteren naar één `db.json` en weer importeren.
[`data/db.json`](data/db.json) bevat de voorbeeldquiz in hetzelfde formaat.

## 🐟 De Bokaal

Een open vissenkom op `spekmetai.tech/bokaal` (bewust niet in het menu, bedoeld voor een QR-code op kantoor).
Kies een naam en een kleur en je zwemt mee in dezelfde bokaal als iedereen die op dat moment speelt.

- Eet visvoer en vissen die minstens 25% kleiner zijn. Grote vissen zwemmen trager.
- **Splitsen** (✂️ op de gsm, spatie op de computer): elk stuk vanaf 24 g schiet zijn helft naar voren, zoals in
  agar.io. Zo vang je een snellere vis. Maximaal 16 stukken; na 9 tot 30 seconden smelten ze weer samen.
- **Turbo** (🚀 op de gsm, muisknop of Shift op de computer) kost gewicht; dat valt achter je als visvoer.
- **Kwallen en zee-egels**: een stuk vanaf 60 g ontploft erop in kleine visjes, die pas na een tijdje weer
  samensmelten (je bent dan een makkelijke prooi). Kleine visjes kunnen er veilig bij schuilen.
- Je stukken staan als `k` ("id,x,y,m;…") in `bokaal/p/{uid}`; wie een stuk van iemand opeet, meldt dat in
  `bokaal/p/{uid}/h`. Je bent pas dood als je laatste stuk opgegeten is.
- Laptops, schermen, muizen en toetsenborden drijven rond en botsen zacht weg.
- **CPU-vissen** vullen de bokaal aan (minder naarmate er meer mensen spelen). Ze splitsen om te vangen, gebruiken turbo,
  mikken vooruit, schuilen als klein visje bij een kwal, en letten niet altijd op: dan ontploffen ze ook.
- Vergrendel je je gsm, dan blijft je vis 10 seconden liggen (en kan hij opgegeten worden). Ben je op tijd terug, dan speel je verder.
- **Eeuwig leaderboard** met de beste run per naam: langst overleefd en zwaarste vis.

Er is geen server nodig: alles loopt via Firebase onder `bokaal/` (zie [`bokaal/net.js`](bokaal/net.js)). Eén toestel is telkens de "host" die de CPU's doorrekent; valt dat weg, dan neemt een ander het over.
Spelers loggen anoniem in (Anonymous staat al aan). De regels voor `bokaal/` zitten in `tools/build-rules.py`, dus plak na een wijziging opnieuw `database.rules.json` in Firebase.
Lukt de verbinding niet, dan speel je solo tegen de CPU's. Een naam van het leaderboard halen kan de hoofdadmin in Admin → 🐟 Bokaal.

### 🐠 De Vissenkom (`/vis`)

Dezelfde code als de bokaal, voor met de vrienden: [`vis/index.html`](vis/index.html) zet `data-mode="vis"` en laadt de
bestanden uit `bokaal/`. Alle data staat onder `vis/` (eigen spelers, CPU's en leaderboard; admin via Admin → 🐠 Vis).
In plaats van kantoorgerief:

- 🦆 badeendjes, strandballen (licht, die kaatsen ver), slippers, blikjes, zwembanden en pizzapunten drijven rond;
- 🌀 twee draaikolken draaien je rond en trekken je naar binnen;
- 🎁 verrassingsdoosjes (`vis/pu/{i}` = generatie, net als het visvoer): 🌶️ gratis turbo, 👻 spookvis (niet op te eten,
  kan zelf ook niet eten), 🧲 magneet, 🍄 megapaddenstoel, 🥴 dronken en 🐜 krimpen. Ook CPU's pikken ze op.
  Wie een effect heeft, stuurt dat als `e` mee, zodat de anderen het zien.
