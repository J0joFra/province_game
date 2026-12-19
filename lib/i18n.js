/* Campanile — lingue. L'app è scritta in italiano; in inglese, francese e spagnolo ogni testo mostrato
   (pagina, finestre, messaggi, immagini da condividere, notifiche) passa da tr(), che lo cerca in lib/lang.js.
   Lingua: ?lang=it|en|fr|es, poi la scelta salvata, poi la lingua del telefono (italiano, altrimenti inglese se non è fr/es). */
"use strict";
var LANGS = ["it", "en", "fr", "es"], LANG_NAMES = {it:"Italiano", en:"English", fr:"Français", es:"Español"};
var LANG = (function () {
  var q = (location.search.match(/[?&]lang=(it|en|fr|es)\b/) || [])[1];
  if (q) { try { localStorage.setItem("campanile-lang", q); } catch (e) {} return q; }
  try { var s = localStorage.getItem("campanile-lang"); if (LANGS.indexOf(s) >= 0) return s; } catch (e) {}
  var ls = (navigator.languages && navigator.languages.length ? navigator.languages : [navigator.language || "it"]);
  for (var i = 0; i < ls.length; i++) { var l = String(ls[i]).slice(0, 2).toLowerCase(); if (LANGS.indexOf(l) >= 0) return l; }
  return "en";
})();
var LOC = {it:"it-IT", en:"en-GB", fr:"fr-FR", es:"es-ES"}[LANG];
document.documentElement.lang = LANG;
function setLang(l) { try { localStorage.setItem("campanile-lang", l); } catch (e) {} location.reload(); }
var I18N = {dict:{}, pats:[], done:new Set(), missing:new Set(), li:LANGS.indexOf(LANG) - 1, names:null};
function L10N(o) {
  for (var k in o) {
    if (!/\{\d+\}/.test(k)) { I18N.dict[k] = o[k]; continue; }
    var parts = k.split(/\{(\d+)\}/), re = "^", lit = 0, order = [];
    for (var i = 0; i < parts.length; i++) {
      if (i % 2) { re += "([\\s\\S]+?)"; order.push(+parts[i]); }
      else { re += parts[i].replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); lit += parts[i].length; }
    }
    I18N.pats.push({re:new RegExp(re + "$"), order:order, t:o[k], lit:lit});
  }
  I18N.pats.sort(function (a, b) { return b.lit - a.lit; });
}
function trSub(v) { var t = trCore(v.trim()); return t == null ? v : v.replace(v.trim(), t); }
function trCore(s) {
  var D = I18N.dict, li = I18N.li;
  if (Object.prototype.hasOwnProperty.call(D, s)) return D[s][li];
  for (var k = 0; k < I18N.pats.length; k++) {
    var p = I18N.pats[k], m = s.match(p.re); if (!m) continue;
    return p.t[li].replace(/\{(\d+)\}/g, function (x, n) { var j = p.order.indexOf(+n); return j < 0 ? x : trSub(m[j + 1]); });
  }
  if (s.indexOf(" · ") > 0) {
    var ps = s.split(" · ").map(function (q) { return /[A-Za-zÀ-ÿ]{2}/.test(q) ? trCore(q) : q; });
    return ps.indexOf(null) < 0 ? ps.join(" · ") : null;
  }
  return isName(s) ? s : null;
}
// nomi di comuni, province e regioni, sigle e distanze restano come sono
function isName(s) {
  if (!I18N.names && typeof IDX !== "undefined" && typeof PROV !== "undefined") {
    var N = new Set(), k;
    for (k in IDX) N.add(IDX[k].n);
    for (k in PROV) { N.add(PROV[k].n); N.add(PROV[k].reg); }
    I18N.names = N;
  }
  if (/^[A-Z]{2}$/.test(s) || /^[\d.,]* ?km$/.test(s)) return true;
  return !!I18N.names && I18N.names.has(s.replace(/ \([A-Z]{2}\)$/, ""));
}
function tr(s) {
  if (LANG === "it" || s == null) return s;
  s = String(s);
  if (s.indexOf("\n") >= 0) return s.split("\n").map(tr).join("\n");
  var m = s.match(/^(\s*)([\s\S]*?)(\s*)$/), core = m[2].replace(/\s+/g, " ");
  if (!core || !/[A-Za-zÀ-ÿ]{2}/.test(core) || I18N.done.has(core)) return s;
  var t = trCore(core);
  if (t == null) { I18N.missing.add(core); return s; }
  I18N.done.add(t.replace(/\s+/g, " ").trim()); return m[1] + t + m[3];
}
// numeri e date nella lingua scelta
if (LANG !== "it") {
  var _nls = Number.prototype.toLocaleString, _dls = Date.prototype.toLocaleDateString, _dts = Date.prototype.toLocaleString, _tts = Date.prototype.toLocaleTimeString;
  var fixL = function (l) { return l === "it-IT" || l === "it" ? LOC : l; };
  Number.prototype.toLocaleString = function (l, o) { return _nls.call(this, fixL(l), o); };
  var keep = function (r) { I18N.done.add(r); return r; };
  Date.prototype.toLocaleDateString = function (l, o) { return keep(_dls.call(this, fixL(l), o)); };
  Date.prototype.toLocaleString = function (l, o) { return keep(_dts.call(this, fixL(l), o)); };
  Date.prototype.toLocaleTimeString = function (l, o) { return keep(_tts.call(this, fixL(l), o)); };
}
if (LANG !== "it") {
  // scritte disegnate (immagini da condividere)
  var CP2 = CanvasRenderingContext2D.prototype, _ft = CP2.fillText, _st = CP2.strokeText, _mt = CP2.measureText;
  CP2.fillText = function (t, x, y, w) { return w === undefined ? _ft.call(this, tr(t), x, y) : _ft.call(this, tr(t), x, y, w); };
  CP2.strokeText = function (t, x, y, w) { return w === undefined ? _st.call(this, tr(t), x, y) : _st.call(this, tr(t), x, y, w); };
  CP2.measureText = function (t) { return _mt.call(this, tr(t)); };
  // testi che non passano dalla pagina
  ["confirm", "alert"].forEach(function (f) { var o = window[f]; window[f] = function (m) { return o.call(window, tr(m)); }; });
  if (navigator.share) { var _sh = navigator.share.bind(navigator); navigator.share = function (d) { d = Object.assign({}, d); if (d.text) d.text = tr(d.text); if (d.title) d.title = tr(d.title); return _sh(d); }; }
  if (navigator.clipboard && navigator.clipboard.writeText) { var _cw = navigator.clipboard.writeText.bind(navigator.clipboard); navigator.clipboard.writeText = function (t) { return _cw(tr(t)); }; }
}
// la pagina: si traduce appena cambia
function trNode(n) {
  if (n.nodeType === 3) { var v = n.nodeValue, t = tr(v); if (t !== v) n.nodeValue = t; return; }
  if (n.nodeType !== 1 || n.tagName === "SCRIPT" || n.tagName === "STYLE") return;
  ["aria-label", "title", "placeholder", "alt"].forEach(function (a) { var v = n.getAttribute(a); if (v) { var t = tr(v); if (t !== v) n.setAttribute(a, t); } });
  if (n.tagName === "INPUT" && (n.type === "button" || n.type === "submit") && n.value) n.value = tr(n.value);
  for (var c = n.firstChild; c; c = c.nextSibling) trNode(c);
}
if (LANG !== "it") document.addEventListener("DOMContentLoaded", function () {
  document.title = tr(document.title); trNode(document.body);
  new MutationObserver(function (ms) { ms.forEach(function (m) {
    if (m.type === "childList") m.addedNodes.forEach(trNode); else trNode(m.target);
  }); }).observe(document.body, {childList:true, subtree:true, characterData:true, attributes:true, attributeFilter:["aria-label", "title", "placeholder", "alt"]});
});
