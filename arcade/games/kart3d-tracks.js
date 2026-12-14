// De 20 circuits van Pannenrace 3D en de 5 bekers. Puur data + geometrie (geen three.js), zodat het ook in Node te testen is.
//
// Een circuit:
//   scale    optioneel: x en z schalen (niet de hoogte)
//   pts      controlepunten [x, z, hoogte] in meter; de weg loopt er als gesloten spline door. Start/finish ligt bij punt 0.
//   Alle posities van onderdelen staan in 'u': het nummer van een controlepunt plus een fractie (5.5 = halfweg tussen punt 5 en 6).
//   fall     [[u0, u1]]  stukken zonder randen (bruggen, richels): naast de weg val je naar beneden
//   gaps     [[u0, u1]]  hier ontbreekt de weg: springen via de schans ervoor
//   tunnels  [[u0, u1]]  tunnelbogen over de weg (decor)
//   fords    [[u0, u1]]  ondiep water over de weg: trager en het spat, tenzij je een boost hebt
//   push     [[u0, u1, kracht]]  wind/stroming/lopende band: duwt je opzij (+ = naar links, - = naar rechts), enkel op stukken met randen
//   gravity  optioneel: zwaartekracht (1 = normaal, 0.5 = maanbaan)
//   boosts   [[u, lat]]  nitropads (lat = zijwaartse positie, 0 = midden)
//   ramps    [[u, lat?, breedte?]]  schansen: je vliegt; druk DRIFT in de lucht voor een trick en een extra boost bij de landing
//   items    [u]         rijen itemdozen
//   slow     [[u, lat, r]]  stroop/modder/zand op de weg: trager, tenzij je een boost hebt
//   hazards  [{ kind: 'roller'|'stomp'|'pillar', u, lat, ... }]
//            roller: rolt heen en weer over de weg · stomp: plet de weg op een ritme · pillar: vast obstakel
//            geyser: borrelt en schiet je de lucht in (trick = boost) · pendulum: zwaaiende slinger over de weg
//            spinner: draaiende garde (r = armlengte) · bumper: pudding, je kaatst ervan af · drop: valt uit de lucht (schaduw = waarschuwing)
//            ring: boostring (h = hoogte boven de weg; hoog = enkel bereikbaar met een sprong)
export const STEP = 2;

export const TRACKS = {
  // ---------- Eierbeker ----------
  pannenkoekpark: {
    name: 'Pannenkoekpark', emoji: '🥞', theme: 'park', grip: 8,
    pts: [[0, -150, 0], [120, -160, 0], [210, -100, 0], [230, 0, 0], [180, 90, 2], [90, 110, 4], [30, 60, 7], [-40, 110, 4],
      [-140, 140, 0], [-220, 80, 0], [-230, -40, 0], [-160, -130, 0]],
    boosts: [[0.55, 0], [3.4, -3], [9.6, 3]],
    ramps: [[10.35]],
    items: [2.5, 6.0, 10.8],
    slow: [],
    hazards: [
      { kind: 'geyser', u: 4.6, lat: -4.5, period: 4, phase: 0 },
      { kind: 'geyser', u: 4.8, lat: 4.5, period: 4, phase: 2 },
      { kind: 'bumper', u: 7.3, lat: -4.5 },
      { kind: 'bumper', u: 7.65, lat: 4.5 },
      { kind: 'bumper', u: 8.0, lat: -4.5 },
      { kind: 'ring', u: 10.5, lat: 0, h: 5.5 },
      { kind: 'ring', u: 1.5, lat: 0, h: 2.6 }],
  },
  kippenren: {
    name: 'Kippenren', emoji: '🐔', theme: 'farm', grip: 8,
    pts: [[0, -200, 0], [150, -210, 2], [260, -150, 6], [280, -40, 10], [220, 40, 6], [260, 130, 2], [180, 220, 0], [40, 200, 4],
      [-40, 120, 8], [-120, 180, 4], [-240, 160, 0], [-290, 40, 3], [-230, -60, 8], [-260, -160, 4], [-140, -220, 0]],
    tunnels: [[6.25, 6.65]],
    boosts: [[1.4, 0], [7.3, 4], [13.5, -3]],
    ramps: [[9.55]],
    items: [2.2, 7.8, 12.0],
    slow: [[4.5, -5, 4.5], [12.5, 4, 4.5]],
    hazards: [{ kind: 'roller', u: 11.4, period: 3.2 }, { kind: 'roller', u: 11.55, period: 2.6, phase: 1.3 },
      { kind: 'drop', u: 3.0, period: 3, phase: 0 },
      { kind: 'drop', u: 8.8, period: 3.3, phase: 1 },
      { kind: 'drop', u: 13.0, period: 2.8, phase: 2 },
      { kind: 'bumper', u: 5.4, lat: -4.5 },
      { kind: 'bumper', u: 5.75, lat: 4.5 },
      { kind: 'ring', u: 9.7, lat: 0, h: 5.5 }],
  },
  ijskast: {
    name: 'IJskastcircuit', emoji: '🧊', theme: 'ice', grip: 3.2,
    pts: [[-200, -160, 0], [200, -160, 0], [250, -100, 2], [250, 60, 10], [200, 120, 10], [60, 120, 10], [0, 60, 0], [-60, 120, 0],
      [-200, 120, 0], [-250, 60, 0], [-250, -100, 0]],
    fall: [[3.0, 5.2]],
    gaps: [[5.14, 5.3]],
    boosts: [[0.3, 0], [2.6, 0], [8.5, 0]],
    ramps: [[5.08]],
    items: [1.5, 4.0, 9.3],
    slow: [],
    hazards: [{ kind: 'roller', u: 0.7, period: 3 }, { kind: 'roller', u: 0.78, period: 3, phase: 1.5 }, { kind: 'pillar', u: 8.2, lat: -4, r: 2 },
      { kind: 'drop', u: 9.8, period: 3, phase: 0 },
      { kind: 'bumper', u: 5.9, lat: 4.5 },
      { kind: 'bumper', u: 6.3, lat: -4.5 },
      { kind: 'ring', u: 5.22, lat: 0, h: 4.5 }],
    push: [[1.0, 2.0, 6], [6.6, 7.4, -6]],
  },
  koffiekust: {
    name: 'Koffiekust', emoji: '☕', theme: 'beach', grip: 8,
    pts: [[0, -200, 0], [180, -180, 0], [260, -60, 0], [200, 60, 2], [260, 170, 6], [120, 230, 6], [-40, 180, 0], [-100, 220, 0],
      [-230, 170, 0], [-260, 30, 0], [-180, -60, 2], [-220, -160, 0], [-120, -210, 0]],
    fall: [[4.3, 5.6]],
    boosts: [[0.4, 0], [3.3, 3], [7.5, -3], [11.6, 0]],
    ramps: [[9.45]],
    items: [1.5, 6.2, 10.6],
    slow: [[8.4, 4, 4], [12.4, -4, 4]],
    hazards: [{ kind: 'roller', u: 10.35, period: 2.8 },
      { kind: 'geyser', u: 2.2, lat: -4, period: 4.2, phase: 0 },
      { kind: 'geyser', u: 2.4, lat: 4, period: 4.2, phase: 2.1 },
      { kind: 'geyser', u: 8.0, lat: 0, period: 5, phase: 1 },
      { kind: 'ring', u: 9.6, lat: 0, h: 5.5 },
      { kind: 'drop', u: 6.8, period: 3.4, phase: 0 }],
  },

  // ---------- Spekbeker ----------
  spekcanyon: {
    scale: 0.92,
    name: 'Spekcanyon', emoji: '🥓', theme: 'canyon', grip: 8,
    pts: [[0, -180, 0], [150, -190, 2], [240, -120, 8], [200, -40, 10], [80, -40, 6], [40, 20, 2], [120, 80, 0], [230, 90, 6],
      [240, 180, 12], [100, 210, 6], [-60, 170, 0], [-120, 80, 0], [-60, 10, 0], [-150, -40, 0], [-240, -20, 0], [-250, -130, 0],
      [-150, -190, 0]],
    fall: [[2.7, 3.9]],
    gaps: [[3.5, 3.6]],
    boosts: [[1.5, 0], [7.3, 0], [13.5, 3]],
    ramps: [[3.42], [8.6]],
    items: [1.0, 6.4, 11.4, 15.2],
    slow: [],
    hazards: [{ kind: 'roller', u: 9.5, period: 3.4, r: 2.4 }, { kind: 'roller', u: 9.62, period: 2.9, phase: 1.6, r: 2.4 }, { kind: 'pillar', u: 14.5, lat: 3.5, r: 2.4 },
      { kind: 'drop', u: 5.5, period: 3, phase: 0 },
      { kind: 'drop', u: 11.0, period: 2.8, phase: 1 },
      { kind: 'drop', u: 16.0, period: 3.2, phase: 2 },
      { kind: 'ring', u: 3.55, lat: 0, h: 4.5 }],
    push: [[6.0, 6.8, -6]],
  },
  siroopmoeras: {
    scale: 0.84,
    name: 'Siroopmoeras', emoji: '🍁', theme: 'swamp', grip: 7,
    pts: [[0, -220, 0], [160, -230, 0], [270, -170, 0], [300, -60, 0], [220, 0, 4], [120, -30, 4], [40, 40, 0], [80, 140, 0],
      [200, 130, 0], [290, 200, 0], [220, 290, 0], [60, 270, 0], [-80, 220, 0], [-150, 120, 5], [-260, 140, 3], [-300, 20, 0],
      [-220, -70, 0], [-280, -170, 0], [-150, -230, 0]],
    fall: [[3.7, 5.4], [12.6, 14.2]],
    gaps: [[13.45, 13.58]],
    tunnels: [[9.3, 9.7]],
    boosts: [[0.5, 0], [8.6, 0], [11.5, -3], [15.5, 3]],
    ramps: [[13.4]],
    items: [2.4, 7.0, 12.0, 16.2],
    slow: [[1.5, 4, 5], [7.5, -4, 5], [10.5, 3, 5], [16.8, -5, 5], [17.6, 4, 4]],
    hazards: [
      { kind: 'geyser', u: 2.6, lat: -4, period: 4.5, phase: 0 },
      { kind: 'geyser', u: 7.0, lat: -4, period: 4, phase: 1.5 },
      { kind: 'geyser', u: 16.2, lat: 0, period: 4.5, phase: 3 }],
    push: [[6.0, 6.8, 5]],
  },
  broodroostervulkaan: {
    scale: 0.76,
    name: 'Broodroostervulkaan', emoji: '🌋', theme: 'volcano', grip: 8,
    pts: [[0, -220, 0], [160, -240, 0], [280, -170, 4], [290, -40, 10], [200, 40, 14], [60, 30, 16], [-20, -40, 16], [-120, -20, 12],
      [-140, 80, 8], [-40, 150, 6], [100, 140, 4], [220, 180, 4], [260, 280, 6], [100, 320, 6], [-80, 300, 3], [-230, 240, 0],
      [-290, 110, 0], [-280, -60, 0], [-200, -180, 0]],
    fall: [[4.6, 7.0], [12.3, 14.4]],
    gaps: [[6.3, 6.44]],
    boosts: [[0.5, 0], [3.4, 0], [9.5, 3], [16.5, 0]],
    ramps: [[6.24], [15.6]],
    items: [2.0, 8.0, 12.0, 17.0],
    slow: [],
    hazards: [{ kind: 'stomp', u: 10.45, lat: -4.5 }, { kind: 'stomp', u: 10.6, lat: 4.5, phase: 1 }, { kind: 'stomp', u: 17.5, lat: 0, phase: 0.5 },
      { kind: 'roller', u: 8.5, period: 3 },
      { kind: 'geyser', u: 2.5, lat: -4, period: 3.8, phase: 0 },
      { kind: 'geyser', u: 2.7, lat: 4, period: 3.8, phase: 1.9 },
      { kind: 'geyser', u: 11.0, lat: 0, period: 4.2, phase: 1 },
      { kind: 'drop', u: 8.0, period: 2.8, phase: 0 },
      { kind: 'drop', u: 18.2, period: 3, phase: 1.4 }],
  },
  grotekeuken: {
    scale: 0.78,
    name: 'Grote Keuken', emoji: '🍽️', theme: 'kitchen', grip: 8,
    pts: [[0, -220, 0], [170, -230, 0], [280, -150, 0], [280, -20, 4], [220, 60, 10], [100, 80, 12], [0, 40, 12], [-80, 90, 12],
      [-40, 170, 12], [80, 200, 7], [220, 200, 2], [300, 280, 0], [180, 340, 0], [0, 320, 0], [-170, 290, 0], [-280, 190, 0],
      [-300, 40, 0], [-240, -80, 0], [-260, -190, 0], [-120, -240, 0]],
    fall: [[4.4, 8.9]],
    gaps: [[8.62, 8.76]],
    boosts: [[0.5, 0], [3.2, 0], [10.5, 0], [14.3, 3]],
    ramps: [[8.56], [16.5]],
    items: [2.0, 6.0, 11.5, 17.5],
    slow: [],
    hazards: [{ kind: 'pillar', u: 5.5, lat: 4, r: 2.2 }, { kind: 'pillar', u: 6.5, lat: -4, r: 2.2 }, { kind: 'pillar', u: 7.4, lat: 3, r: 2.2 },
      { kind: 'roller', u: 12.5, period: 2.6, r: 2.2 }, { kind: 'roller', u: 18.4, period: 3.1, r: 2.2 },
      { kind: 'spinner', u: 2.6, lat: 0, r: 4.5, speed: 1.1 },
      { kind: 'spinner', u: 13.5, lat: 0, r: 4.5, speed: -1.2 },
      { kind: 'pendulum', u: 10.0, period: 3.4, phase: 0 },
      { kind: 'pendulum', u: 15.5, period: 3.2, phase: 1.6 },
      { kind: 'bumper', u: 17.9, lat: -4.5 },
      { kind: 'bumper', u: 18.3, lat: 4.5 }],
  },

  // ---------- Gouden Pan-beker ----------
  croissantstad: {
    name: 'Croissantstad', emoji: '🥐', theme: 'city', grip: 8.5,
    pts: [[-240, -170, 0], [-140, -150, 0], [-70, -75, 0], [0, 0, 0], [75, 75, 0], [170, 150, 0], [280, 130, 0], [310, 10, 0],
      [280, -120, 0], [170, -170, 2], [75, -85, 7], [0, 0, 10], [-75, 85, 7], [-170, 165, 2], [-280, 140, 0], [-320, 20, 0], [-310, -100, 0]],
    fall: [[10.2, 11.8]],
    tunnels: [[14.25, 14.8], [6.3, 6.7]],
    boosts: [[0.5, 0], [5.5, 0], [8.4, -3], [15.4, 0]],
    ramps: [[13.45]],
    items: [1.8, 6.0, 9.6, 12.6],
    slow: [],
    hazards: [{ kind: 'stomp', u: 7.45, lat: -4.5 }, { kind: 'stomp', u: 7.6, lat: 4.5, phase: 1 }, { kind: 'pillar', u: 15.9, lat: 0, r: 2.2 },
      { kind: 'pendulum', u: 3.0, period: 3.4, phase: 0 },
      { kind: 'pendulum', u: 9.0, period: 3.6, phase: 1.7 },
      { kind: 'bumper', u: 4.4, lat: -4.5 },
      { kind: 'bumper', u: 4.8, lat: 4.5 },
      { kind: 'ring', u: 13.6, lat: 0, h: 5.5 }],
    push: [[16.2, 16.8, 5]],
  },
  slagroomhemel: {
    scale: 0.8,
    name: 'Slagroomhemel', emoji: '☁️', theme: 'sky', grip: 7.5,
    pts: [[0, -240, 40], [180, -250, 42], [300, -160, 48], [300, -20, 55], [200, 60, 58], [80, 20, 52], [-20, 80, 46], [40, 180, 40],
      [190, 200, 36], [300, 280, 34], [200, 370, 38], [20, 340, 44], [-140, 280, 50], [-250, 180, 46], [-300, 40, 40], [-240, -80, 36],
      [-290, -190, 38], [-160, -250, 40]],
    fall: [[0, 18]],
    gaps: [[5.5, 5.62], [8.45, 8.58], [12.55, 12.67]],
    boosts: [[0.4, 0], [2.5, 0], [7.3, 0], [10.5, 0], [14.5, 0], [16.4, 0]],
    ramps: [[5.44], [8.39], [12.49]],
    items: [1.5, 6.3, 11.3, 15.5],
    slow: [],
    hazards: [
      { kind: 'ring', u: 3.5, lat: 0, h: 2.6 },
      { kind: 'ring', u: 10.0, lat: 0, h: 2.6 },
      { kind: 'ring', u: 15.0, lat: 0, h: 2.6 },
      { kind: 'ring', u: 5.56, lat: 0, h: 4 },
      { kind: 'ring', u: 8.51, lat: 0, h: 4 },
      { kind: 'ring', u: 12.61, lat: 0, h: 4 }],
  },
  kaasberg: {
    scale: 0.84,
    name: 'Kaasberg', emoji: '🧀', theme: 'cheese', grip: 8,
    pts: [[0, -250, 0], [180, -260, 0], [290, -190, 4], [300, -60, 10], [200, -20, 16], [100, -70, 22], [20, -20, 28], [90, 60, 32],
      [220, 60, 36], [300, 140, 38], [230, 240, 34], [80, 250, 28], [-40, 190, 22], [-60, 80, 18], [-160, 40, 14], [-280, 100, 10],
      [-300, -40, 6], [-220, -150, 2], [-120, -240, 0]],
    fall: [[7.8, 10.2], [13.2, 13.9]],
    gaps: [[13.5, 13.63]],
    tunnels: [[5.3, 5.8], [12.2, 12.75]],
    boosts: [[0.5, 0], [3.5, 0], [7.4, 0], [15.0, 0]],
    ramps: [[13.44], [16.4]],
    items: [2.0, 6.5, 11.0, 16.0],
    slow: [],
    hazards: [{ kind: 'roller', u: 10.5, period: 3, r: 2.6 }, { kind: 'roller', u: 10.65, period: 3.6, phase: 1.2, r: 2.6 },
      { kind: 'roller', u: 11.5, period: 2.7, phase: 0.6, r: 2.6 },
      { kind: 'drop', u: 3.0, period: 3.2, phase: 0 },
      { kind: 'drop', u: 6.8, period: 3, phase: 1 },
      { kind: 'drop', u: 15.5, period: 3.4, phase: 2 },
      { kind: 'spinner', u: 17.5, lat: 0, r: 4.5, speed: 1.5 },
      { kind: 'ring', u: 16.55, lat: 0, h: 5.5 }],
  },
  goudenpan: {
    scale: 0.8,
    name: 'Gouden Pan GP', emoji: '🏆', theme: 'grandprix', grip: 8.5,
    pts: [[-300, -200, 0], [-160, -210, 0], [-70, -120, 0], [0, 0, 0], [70, 120, 0], [160, 200, 0], [300, 210, 0], [380, 120, 0],
      [400, 0, 4], [360, -120, 8], [250, -200, 10], [150, -180, 10], [75, -105, 10], [0, 0, 10], [-75, 105, 8], [-170, 190, 4],
      [-300, 210, 0], [-390, 120, 0], [-420, -20, 0], [-390, -140, 0]],
    fall: [[10.6, 14.4]],
    gaps: [[10.95, 11.07]],
    tunnels: [[16.3, 16.9]],
    boosts: [[0.4, 0], [4.5, 0], [7.4, 0], [15.3, 0], [17.4, 0]],
    ramps: [[10.89], [2.4]],
    items: [1.8, 6.0, 12.0, 17.0],
    slow: [],
    hazards: [{ kind: 'stomp', u: 6.4, lat: -4.5 }, { kind: 'stomp', u: 6.55, lat: 4.5, phase: 1 }, { kind: 'pillar', u: 8.5, lat: 0, r: 2.4 },
      { kind: 'roller', u: 18.5, period: 3, r: 2.2 },
      { kind: 'spinner', u: 3.3, lat: 0, r: 4.5, speed: 1.6 },
      { kind: 'geyser', u: 15.8, lat: -4, period: 4, phase: 0 },
      { kind: 'geyser', u: 16.0, lat: 4, period: 4, phase: 2 },
      { kind: 'ring', u: 11.01, lat: 0, h: 4.5 },
      { kind: 'ring', u: 2.55, lat: 0, h: 5.5 },
      { kind: 'bumper', u: 9.3, lat: -4.5 },
      { kind: 'bumper', u: 9.7, lat: 4.5 }],
  },

  // ---------- Golfbeker (water) ----------
  melkhaven: {
    scale: 0.85,
    name: 'Ontbijthaven', emoji: '⚓', theme: 'harbor', grip: 8,
    pts: [[0, -200, 0], [150, -210, 0], [260, -150, 0], [280, -40, 3], [280, 80, 5], [200, 150, 5], [80, 130, 3], [20, 60, 0],
      [-60, 20, 0], [-100, 100, 0], [-60, 200, 4], [-160, 250, 6], [-260, 190, 4], [-280, 60, 0], [-250, -80, 0], [-150, -180, 0]],
    fall: [[2.6, 6.4], [10.2, 12.6]],
    gaps: [[11.45, 11.58]],
    fords: [[8.3, 8.75]],
    boosts: [[0.6, 0], [4.5, 0], [9.4, -3], [13.6, 3]],
    ramps: [[11.36]],
    items: [1.6, 7.2, 10.0, 14.4],
    slow: [],
    hazards: [{ kind: 'roller', u: 14.9, period: 3.2, r: 2.4 }, { kind: 'pillar', u: 7.45, lat: -4, r: 2 }, { kind: 'pillar', u: 7.85, lat: 4, r: 2 },
      { kind: 'pendulum', u: 9.0, period: 3.4, phase: 0 },
      { kind: 'pendulum', u: 13.2, period: 3.6, phase: 1.7 },
      { kind: 'drop', u: 0.9, period: 3.2, phase: 0 }],
    push: [[8.9, 9.7, 6]],
  },
  koffierivier: {
    scale: 0.85,
    name: 'Koffierivier', emoji: '🛶', theme: 'river', grip: 8,
    pts: [[0, -220, 0], [170, -230, 0], [290, -170, 0], [300, -60, 4], [230, 10, 6], [120, -10, 4], [20, 40, 0], [-30, 140, 0],
      [60, 220, 0], [200, 200, 4], [300, 260, 8], [220, 340, 10], [60, 330, 6], [-100, 300, 0], [-220, 220, 0], [-300, 100, 0],
      [-260, -40, 0], [-280, -160, 0], [-150, -230, 0]],
    fall: [[3.6, 5.6], [10.6, 12.6]],
    gaps: [[11.93, 12.01]],
    fords: [[7.3, 7.8], [15.4, 15.9]],
    boosts: [[0.6, 0], [9.5, 0], [13.6, -3], [17.5, 3]],
    ramps: [[11.885], [16.6]],
    items: [2.0, 6.6, 10.2, 14.4, 18.0],
    slow: [[8.4, 4, 4], [14.8, -4, 4]],
    hazards: [{ kind: 'roller', u: 2.6, period: 3, r: 2.2 }, { kind: 'pillar', u: 6.3, lat: 0, r: 2.6 },
      { kind: 'geyser', u: 1.3, lat: 4, period: 4.5, phase: 0 },
      { kind: 'geyser', u: 9.0, lat: -4, period: 4, phase: 1.5 },
      { kind: 'geyser', u: 18.5, lat: 0, period: 4.5, phase: 3 },
      { kind: 'drop', u: 13.2, period: 3, phase: 0 }],
    push: [[7.3, 7.8, -7], [15.4, 15.9, 6]],
  },
  kokoslagune: {
    scale: 0.8,
    name: 'Kokoslagune', emoji: '🥥', theme: 'lagoon', grip: 7,
    pts: [[0, -240, 0], [160, -250, 0], [280, -190, 2], [330, -80, 3], [300, 40, 2], [200, 90, 0], [100, 60, 0], [30, 140, 3],
      [80, 240, 3], [200, 280, 0], [300, 350, 2], [200, 430, 3], [40, 400, 0], [-80, 330, 0], [-180, 380, 3], [-300, 320, 3],
      [-320, 180, 0], [-240, 80, 0], [-300, -40, 2], [-260, -170, 2], [-140, -240, 0]],
    fall: [[1.7, 4.6], [6.5, 8.6], [9.6, 11.7], [13.6, 15.6], [17.6, 19.6]],
    gaps: [[7.45, 7.6]],
    boosts: [[0.6, 0], [3.2, 0], [10.6, 0], [15.0, 0], [18.6, 0]],
    ramps: [[7.36], [12.6]],
    items: [1.2, 5.4, 9.2, 13.0, 17.0],
    slow: [[5.6, 4, 5], [12.0, -4, 5], [16.5, 4, 5]],
    hazards: [{ kind: 'roller', u: 16.8, period: 3.2, r: 2.2 }, { kind: 'pillar', u: 0.3, lat: 4, r: 2 }, { kind: 'pillar', u: 20.4, lat: -4, r: 2 },
      { kind: 'drop', u: 5.0, period: 3, phase: 0 },
      { kind: 'drop', u: 12.2, period: 3.2, phase: 1 },
      { kind: 'drop', u: 16.2, period: 3, phase: 2 },
      { kind: 'bumper', u: 5.8, lat: -4 },
      { kind: 'ring', u: 7.52, lat: 0, h: 4.5 },
      { kind: 'ring', u: 12.75, lat: 0, h: 5.5 }],
  },
  ontbijtzwembad: {
    scale: 0.8,
    name: 'Ontbijtzwembad', emoji: '🛟', theme: 'waterpark', grip: 8,
    pts: [[0, -200, 0], [150, -210, 0], [250, -140, 0], [260, -30, 6], [200, 60, 12], [90, 80, 18], [-10, 30, 22], [-60, -60, 20],
      [-160, -70, 14], [-230, 0, 8], [-200, 110, 2], [-100, 170, 0], [20, 180, 0], [140, 230, 0], [250, 300, 0], [180, 380, 0],
      [20, 360, 0], [-130, 330, 0], [-260, 280, 0], [-330, 150, 0], [-320, -30, 0], [-260, -150, 0], [-130, -200, 0]],
    fall: [[4.5, 10.0]],
    tunnels: [[8.2, 8.9]],
    fords: [[11.4, 12.0], [15.3, 15.8], [19.5, 20.0]],
    boosts: [[0.6, 0], [7.5, 0], [8.6, 0], [9.5, 0], [17.0, -3]],
    ramps: [[13.0], [21.0]],
    items: [2.0, 6.6, 12.6, 16.5, 20.6],
    slow: [],
    hazards: [{ kind: 'roller', u: 14.2, period: 2.8, r: 2.4 }, { kind: 'roller', u: 18.2, period: 3.2, phase: 1.5, r: 2.4 },
      { kind: 'geyser', u: 2.8, lat: -4, period: 4, phase: 0 },
      { kind: 'geyser', u: 3.0, lat: 4, period: 4, phase: 2 },
      { kind: 'geyser', u: 16.2, lat: 0, period: 4.5, phase: 1 },
      { kind: 'bumper', u: 18.9, lat: -4.5 },
      { kind: 'bumper', u: 19.3, lat: 4.5 },
      { kind: 'ring', u: 13.15, lat: 0, h: 5.5 },
      { kind: 'ring', u: 21.15, lat: 0, h: 5.5 }],
  },

  // ---------- Actiebeker ----------
  ontbijtfabriek: {
    scale: 1.05,
    name: 'Ontbijtfabriek', emoji: '🏭', theme: 'factory', grip: 8,
    pts: [[0, -200, 0], [140, -200, 0], [220, -150, 0], [230, -60, 0], [170, 0, 0], [160, 80, 4], [220, 150, 8], [150, 220, 8],
      [40, 200, 4], [0, 120, 0], [-60, 60, 0], [-150, 80, 0], [-230, 40, 0], [-240, -60, 0], [-180, -130, 0], [-90, -170, 0]],
    fall: [[5.6, 8.4]],
    gaps: [[6.9, 7.0]],
    push: [[0.8, 1.6, 7], [2.6, 3.4, -7], [11.2, 12.0, 7], [14.2, 15.0, -7]],
    boosts: [[0.3, 0], [5.2, 0], [10.8, -3]],
    ramps: [[6.84]],
    items: [2.0, 9.0, 13.6],
    slow: [],
    hazards: [{ kind: 'stomp', u: 4.4, lat: -4.5 }, { kind: 'stomp', u: 4.55, lat: 4.5, phase: 1 },
      { kind: 'spinner', u: 9.5, lat: 0, r: 4.5, speed: 1.6 }, { kind: 'pendulum', u: 13.0, period: 3.2 }, { kind: 'pendulum', u: 15.6, period: 3.4, phase: 1.7 },
      { kind: 'drop', u: 10.3, period: 3 }, { kind: 'geyser', u: 12.6, lat: -4, period: 4 }, { kind: 'geyser', u: 12.8, lat: 4, period: 4, phase: 2 },
      { kind: 'ring', u: 6.95, lat: 0, h: 4.5 }],
  },
  pannenkoekkermis: {
    scale: 0.98,
    name: 'Pannenkoekkermis', emoji: '🎡', theme: 'kermis', grip: 8,
    pts: [[0, -210, 0], [150, -220, 0], [250, -160, 0], [260, -50, 0], [195, 25, 0], [260, 100, 0], [230, 200, 0], [120, 230, 0],
      [60, 150, 0], [-30, 200, 0], [-140, 230, 0], [-230, 160, 0], [-200, 60, 0], [-270, -30, 0], [-240, -140, 0], [-140, -200, 0]],
    boosts: [[0.5, 0], [4.0, 0], [10.5, 3], [15.5, 0]],
    ramps: [[14.6]],
    items: [1.8, 6.3, 12.2],
    slow: [],
    hazards: [{ kind: 'spinner', u: 2.5, lat: 0, r: 4.5, speed: 1.2 }, { kind: 'spinner', u: 9.0, lat: 0, r: 4.5, speed: -1.4 },
      { kind: 'bumper', u: 4.8, lat: -4.5 }, { kind: 'bumper', u: 5.1, lat: 4.5 }, { kind: 'bumper', u: 5.4, lat: -4.5 },
      { kind: 'pendulum', u: 7.0, period: 3.6 }, { kind: 'pendulum', u: 13.5, period: 3.2, phase: 1.6 },
      { kind: 'geyser', u: 11.0, lat: -4, period: 3.6 }, { kind: 'geyser', u: 11.2, lat: 4, period: 3.6, phase: 1.8 },
      { kind: 'ring', u: 1.0, lat: -4, h: 2.6 }, { kind: 'ring', u: 1.2, lat: 4, h: 2.6 }, { kind: 'ring', u: 14.75, lat: 0, h: 5.5 }],
  },
  hagelslagstorm: {
    scale: 0.98,
    name: 'Hagelslagstorm', emoji: '⛈️', theme: 'storm', grip: 7,
    pts: [[0, -230, 0], [170, -240, 0], [290, -170, 0], [310, -50, 4], [250, 40, 8], [300, 140, 8], [230, 240, 4], [100, 260, 0],
      [-20, 200, 0], [-80, 100, 0], [-180, 140, 0], [-280, 90, 0], [-300, -30, 0], [-240, -150, 0], [-130, -220, 0]],
    fall: [[3.4, 5.6]],
    push: [[0.6, 1.6, 8], [7.2, 8.4, -8], [11.0, 12.0, 8], [13.0, 13.8, -7]],
    boosts: [[0.3, 0], [6.6, 0], [10.4, -3]],
    ramps: [[14.3]],
    items: [2.0, 6.0, 9.8, 13.4],
    slow: [],
    hazards: [{ kind: 'drop', u: 2.2, period: 2.6 }, { kind: 'drop', u: 6.5, period: 2.8, phase: 1 }, { kind: 'drop', u: 9.5, period: 2.6, phase: 2 },
      { kind: 'drop', u: 12.5, period: 3, phase: 0.5 }, { kind: 'roller', u: 10.2, period: 3, r: 2.2 },
      { kind: 'geyser', u: 8.8, lat: -4, period: 4 }, { kind: 'geyser', u: 9.0, lat: 4, period: 4, phase: 2 },
      { kind: 'ring', u: 14.45, lat: 0, h: 5.5 }],
  },
  melkweg: {
    scale: 0.85,
    name: 'Melkweg', emoji: '🪐', theme: 'space', grip: 7, gravity: 0.5,
    pts: [[0, -220, 24], [160, -230, 26], [280, -160, 30], [300, -40, 34], [220, 50, 38], [100, 20, 36], [20, 90, 32], [80, 190, 30],
      [200, 220, 34], [260, 320, 38], [120, 360, 36], [-40, 330, 32], [-160, 260, 28], [-260, 180, 24], [-300, 40, 22], [-250, -80, 22],
      [-160, -190, 22]],
    fall: [[0, 17]],
    gaps: [[1.45, 1.57], [10.45, 10.57], [14.45, 14.57]],
    boosts: [[0.4, 0], [6.0, 0], [11.5, 0], [15.6, 0]],
    ramps: [[1.39], [10.39], [14.39]],
    items: [3.0, 7.5, 12.5],
    slow: [],
    hazards: [{ kind: 'ring', u: 1.51, lat: 0, h: 6 }, { kind: 'ring', u: 10.51, lat: 0, h: 6 }, { kind: 'ring', u: 14.51, lat: 0, h: 6 },
      { kind: 'ring', u: 4.0 }, { kind: 'ring', u: 8.5 }, { kind: 'ring', u: 13.0 },
      { kind: 'drop', u: 5.0, period: 3.4 }, { kind: 'drop', u: 9.2, period: 3.2, phase: 1 }, { kind: 'drop', u: 16.0, period: 3.6, phase: 2 }],
  },
};

export const CUPS = [
  { id: 'eierbeker', name: 'Eierbeker', emoji: '🥚', tracks: ['pannenkoekpark', 'kippenren', 'ijskast', 'koffiekust'] },
  { id: 'spekbeker', name: 'Spekbeker', emoji: '🥓', tracks: ['spekcanyon', 'siroopmoeras', 'broodroostervulkaan', 'grotekeuken'] },
  { id: 'goudenpanbeker', name: 'Gouden Pan-beker', emoji: '🏆', tracks: ['croissantstad', 'slagroomhemel', 'kaasberg', 'goudenpan'] },
  { id: 'golfbeker', name: 'Golfbeker', emoji: '🌊', tracks: ['melkhaven', 'koffierivier', 'kokoslagune', 'ontbijtzwembad'] },
  { id: 'actiebeker', name: 'Actiebeker', emoji: '⚡', tracks: ['ontbijtfabriek', 'pannenkoekkermis', 'hagelslagstorm', 'melkweg'] },
];

// ---------- Geometrie ----------
const inRange = (u, [a, b]) => (a <= b ? u >= a && u <= b : u >= a || u <= b);

export function buildTrack(def) {
  const sc = def.scale || 1;
  const ctrl = def.pts.map(([x, z, y = 0]) => [x * sc, z * sc, y]);
  const n = ctrl.length;
  const width = def.width || 18;
  const dense = [];
  for (let i = 0; i < n; i++) {
    const p0 = ctrl[(i - 1 + n) % n], p1 = ctrl[i], p2 = ctrl[(i + 1) % n], p3 = ctrl[(i + 2) % n];
    for (let j = 0; j < 120; j++) {
      const t = j / 120, t2 = t * t, t3 = t2 * t;
      const f = (k) => 0.5 * (2 * (p1[k] || 0) + (-(p0[k] || 0) + (p2[k] || 0)) * t
        + (2 * (p0[k] || 0) - 5 * (p1[k] || 0) + 4 * (p2[k] || 0) - (p3[k] || 0)) * t2
        + (-(p0[k] || 0) + 3 * (p1[k] || 0) - 3 * (p2[k] || 0) + (p3[k] || 0)) * t3);
      dense.push({ x: f(0), z: f(1), y: Math.max(0, f(2)), u: i + t }); // nooit onder de grond
    }
  }
  // Herbemonsteren op vaste afstand (in het vlak)
  const pts = [dense[0]];
  let prev = dense[0], need = STEP;
  for (let i = 1; i <= dense.length; i++) {
    const cur = i === dense.length ? { ...dense[0], u: n } : dense[i];
    let dx = cur.x - prev.x, dz = cur.z - prev.z, len = Math.hypot(dx, dz);
    while (len >= need) {
      const t = need / len;
      prev = { x: prev.x + dx * t, z: prev.z + dz * t, y: prev.y + (cur.y - prev.y) * t, u: prev.u + (cur.u - prev.u) * t };
      pts.push(prev);
      dx = cur.x - prev.x; dz = cur.z - prev.z; len = Math.hypot(dx, dz);
      need = STEP;
    }
    need -= len;
    prev = cur;
  }
  const last = pts[pts.length - 1];
  if (Math.hypot(last.x - pts[0].x, last.z - pts[0].z) < STEP / 2) pts.pop();
  const N = pts.length;
  const out = pts.map((p, i) => {
    const a = pts[(i - 1 + N) % N], b = pts[(i + 1) % N];
    const ang = Math.atan2(b.z - a.z, b.x - a.x);
    return {
      x: p.x, z: p.z, y: p.y, u: p.u % n, ang, nx: -Math.sin(ang), nz: Math.cos(ang),
      slope: (b.y - a.y) / (2 * STEP),
      fall: (def.fall || []).some((r) => inRange(p.u % n, r)),
      gap: (def.gaps || []).some((r) => inRange(p.u % n, r)),
      tunnel: (def.tunnels || []).some((r) => inRange(p.u % n, r)),
      ford: (def.fords || []).some((r) => inRange(p.u % n, r)),
      push: ((def.push || []).find(([a, b]) => inRange(p.u % n, [a, b])) || [])[2] || 0,
    };
  });
  // Een gat heeft altijd open randen
  out.forEach((p) => { if (p.gap) p.fall = true; });
  const idx = (u) => {
    let bi = 0, bd = Infinity;
    for (let i = 0; i < N; i++) {
      const d = Math.abs(((out[i].u - u) % n + n * 1.5) % n - n / 2);
      if (d < bd) { bd = d; bi = i; }
    }
    return bi;
  };
  const half = width / 2;
  return {
    pts: out, N, L: N * STEP, half, width, wall: half + 14, idx,
    boosts: (def.boosts || []).map(([u, lat = 0]) => ({ i: idx(u), lat })),
    ramps: (def.ramps || []).map(([u, lat = 0, w = width]) => ({ i: idx(u), lat, w })),
    items: (def.items || []).map((u) => idx(u)),
    slow: (def.slow || []).map(([u, lat = 0, r = 4]) => ({ i: idx(u), lat, r })),
    hazards: (def.hazards || []).map((h) => ({ ...h, i: idx(h.u), lat: h.lat || 0 })),
  };
}
