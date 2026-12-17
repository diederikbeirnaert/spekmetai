# Bouwt database.rules.json. De regels per weekend staan in tools/weekend-rules.json (zoals vroeger op de root);
# dit script hangt ze onder weekends/$w en vervangt de rolchecks door die van het weekend.
# Uitvoeren: python3 tools/build-rules.py
import json, re, pathlib

root = pathlib.Path(__file__).resolve().parent.parent
weekend = json.loads((root / 'tools/weekend-rules.json').read_text())

HEAD = "root.child('admins').child(auth.uid).val() === true"
W = "root.child('weekends').child($w)"
OWNER = f"{W}.child('owners').child(auth.uid).val() === true"
ADMIN = f"({HEAD} || {OWNER})"
STAFF = f"(auth != null && ({HEAD} || {OWNER} || {W}.child('moderators').child(auth.uid).val() === true))"
MEMBER = f"{W}.child('members').child(auth.uid).exists()"

def scope(s):
    s = s.replace("@ADMIN", f"(auth != null && {ADMIN})").replace("@STAFF", STAFF).replace("@MEMBER", f"(auth != null && {MEMBER})")
    s = s.replace(HEAD, ADMIN).replace("@HEADONLY", f"auth != null && {HEAD}")
    # alle verwijzingen naar weekenddata krijgen het weekend als prefix
    s = re.sub(r"root\.child\('(?!admins'|weekends')", f"{W}.child('", s)
    return s

def walk(node):
    if isinstance(node, dict):
        out = {}
        for k, v in node.items():
            v = walk(v)
            # De hoofdadmin mag altijd schrijven, ook als de validatie dat niet toelaat (nodig om weekends over te zetten).
            if k == '.validate' and isinstance(v, str): v = f"(auth != null && {HEAD}) || ({v})"
            out[k] = v
        return out
    if isinstance(node, str): return scope(node)
    return node

head = f"auth != null && {HEAD}"
# De vissenspellen: de bokaal (spekmetai.tech/bokaal, kantoor) en de vissenkom (spekmetai.tech/vis, vrienden).
# Open voor iedereen met een anonieme login, elk met zijn eigen data en leaderboard. Zie bokaal/net.js.
def fishgame(name):
  return {
      ".read": True,
      # Wie de CPU-vissen doorrekent. Overnemen mag als de vorige host 3 seconden stil is.
      "host": {
        ".write": "auth != null && (!data.exists() || data.child('u').val() === auth.uid || data.child('a').val() < now - 3000)",
        ".validate": "newData.child('u').val() === auth.uid && newData.child('a').isNumber()"},
      # Je eigen vis. Anderen mogen hem alleen opruimen als hij 10 seconden stil ligt, "d" (opgegeten door) zetten en in h/ melden welk stuk ze opaten.
      "p": {"$uid": {
        ".write": "auth != null && (auth.uid === $uid || (!newData.exists() && data.child('a').val() < now - 10000))",
        ".validate": "newData.hasChildren(['n', 'x', 'y', 'm', 'a', 's']) && newData.child('n').isString() && newData.child('n').val().length >= 1 && newData.child('n').val().length <= 16 && newData.child('x').isNumber() && newData.child('y').isNumber() && newData.child('m').isNumber() && newData.child('m').val() > 0 && newData.child('m').val() < 100000 && newData.child('a').isNumber() && newData.child('s').isNumber()",
        "d": {".write": "auth != null", ".validate": "newData.isString() && newData.val().length <= 40"},
        # de stukken van je vis ("id,x,y,m;…"), en meldingen van anderen: "dit stuk van jou heb ik opgegeten"
        "k": {".validate": "newData.isString() && newData.val().length <= 1200"},
        "h": {"$hit": {".write": "auth != null", ".validate": "newData.isString() && newData.val().length <= 60"}}}},
      "cpu": {
        ".write": "auth != null && root.child('" + name + "').child('host').child('u').val() === auth.uid",
        ".validate": "newData.isString() && newData.val().length < 20000"},
      "ce": {"$id": {".write": "auth != null", ".validate": "newData.isString() && newData.val().length <= 40 && $id.length <= 12"}},
      "food": {"$i": {".write": "auth != null", ".validate": "newData.isNumber() && $i.matches(/^[0-9]{1,3}$/)"}},
      # power-ups (alleen in de vissenkom): generatie per plek, net als het visvoer
      "pu": {"$i": {".write": "auth != null", ".validate": "newData.isNumber() && $i.matches(/^[0-9]{1,2}$/)"}},
      "drop": {"$id": {".write": "auth != null",
        ".validate": "newData.hasChildren(['x', 'y', 'm', 'a']) && newData.child('x').isNumber() && newData.child('y').isNumber() && newData.child('m').isNumber() && newData.child('m').val() > 0 && newData.child('m').val() <= 2000"}},
      # Eeuwig leaderboard: per naam alleen beter worden, nooit verwijderen (behalve door de hoofdadmin).
      "lb": {"$list": {".indexOn": ["v"], "$key": {
        ".write": "auth != null && ($list === 't' || $list === 's') && newData.exists() && (!data.exists() || newData.child('v').val() > data.child('v').val())",
        ".validate": "$key.length <= 40 && newData.hasChildren(['n', 'v']) && newData.child('n').isString() && newData.child('n').val().length >= 1 && newData.child('n').val().length <= 16 && newData.child('v').isNumber() && newData.child('v').val() > 0 && newData.child('v').val() < 10000000"}}},
    }

rules = {
  "rules": {
    # De hoofdadmin mag alles lezen en schrijven (o.a. om het eerste weekend over te zetten naar weekends/…).
    ".read": head, ".write": head,
    "admins": {"$uid": {".read": "auth != null && auth.uid === $uid"}},
    # Profiel van een weekendverantwoordelijke (naam, gebruikersnaam), beheerd door de hoofdadmin.
    "staff": {".read": head, ".write": head, "$uid": {".read": "auth != null && auth.uid === $uid"}},
    # Lijst van weekends op de homepage (publiek): naam, emoji, data.
    "weekendList": {".read": True, ".write": head, "$w": {
        ".write": f"auth != null && root.child('weekends').child($w).child('owners').child(auth.uid).val() === true && newData.exists() && data.exists()",
        ".validate": "newData.hasChildren(['name']) && newData.child('name').isString() && newData.child('name').val().length <= 60"}},
    # In welk weekend zit een account? (om na het inloggen naar het juiste weekend te gaan)
    "userWeekends": {".read": head, ".write": head, "$uid": {
        ".read": "auth != null && auth.uid === $uid",
        "$w": {".write": "auth != null && auth.uid === $uid && newData.val() === 'member' && root.child('weekends').child($w).child('members').child($uid).exists()"}}},
    # Spelcodes: welke code hoort bij welk weekend (quiz of Hitster).
    "gameCodes": {".read": True, "$code": {
        ".write": "auth != null && (" + HEAD
          + " || (newData.exists() && (root.child('weekends').child(newData.child('w').val()).child('owners').child(auth.uid).val() === true || root.child('weekends').child(newData.child('w').val()).child('moderators').child(auth.uid).val() === true))"
          + " || (!newData.exists() && (root.child('weekends').child(data.child('w').val()).child('owners').child(auth.uid).val() === true || root.child('weekends').child(data.child('w').val()).child('moderators').child(auth.uid).val() === true)))"
          + " && (!data.exists() || !newData.exists() || data.child('w').val() === newData.child('w').val())",
        ".validate": "newData.hasChildren(['w', 'kind']) && newData.child('w').isString() && (newData.child('kind').val() === 'quiz' || newData.child('kind').val() === 'hitster')"}},
    "bokaal": fishgame("bokaal"),
    "vis": fishgame("vis"),
    "weekends": {".read": head, ".write": head, "$w": walk(weekend)},
  }
}
(root / 'database.rules.json').write_text(json.dumps(rules, indent=2, ensure_ascii=False) + '\n')
left = [m for m in re.findall(r"root\.child\('([^']+)'\)", json.dumps(rules)) if m not in ('admins', 'weekends', 'bokaal', 'vis')]
print('regels geschreven', 'ONBEKEND:' if left else '', left)
