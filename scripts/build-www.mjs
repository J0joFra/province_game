// Copia i file del gioco in www/ per l'app Android (Capacitor). Il sito resta servito dalla radice del repo.
import { cpSync, rmSync, mkdirSync } from "node:fs";
const out = "www";
rmSync(out, { recursive: true, force: true });
mkdirSync(out);
for (const f of ["index.html", "privacy.html", "manifest.json", "comuni.json", "italia.json", "icon.svg", "icon-192.png", "icon-512.png", "badge.png", "fonts", "lib", "shapes", "prov"])
  cpSync(f, `${out}/${f}`, { recursive: true });
console.log("www pronto");
