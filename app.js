/* Dashboard Permohonan Tahun 1 2027 — baca data terus dari Google Sheet */
(() => {
const CFG = window.IDME_CONFIG;
const $ = id => document.getElementById(id);
const fmt = n => n.toLocaleString("en-US");
const pct = v => v.toFixed(1) + "%";

/* ---------- 0. Tema ---------- */
const THEMES = [["ceria","Ceria"],["asal","Asal"],["gelap","Gelap"]];
function getTheme() { try { return localStorage.getItem("idme-theme") || CFG.DEFAULT_THEME || "asal"; } catch (e) { return CFG.DEFAULT_THEME || "asal"; } }
function setTheme(t) {
  if (!THEMES.some(x => x[0] === t)) t = "asal";
  document.body.className = "th-" + t;
  try { localStorage.setItem("idme-theme", t); } catch (e) {}
  return t;
}
$("theme").innerHTML = THEMES.map(([v, n]) => `<option value="${v}">${n}</option>`).join("");
$("theme").value = setTheme(getTheme());
$("theme").onchange = e => setTheme(e.target.value);

/* ---------- 1. Ambil data ---------- */
function sources() {
  if (CFG.LOCAL_CSV) return [CFG.LOCAL_CSV];
  const base = `https://docs.google.com/spreadsheets/d/${CFG.SHEET_ID}`;
  return [
    `${base}/export?format=csv&gid=${CFG.GID}`,
    `${base}/gviz/tq?tqx=out:csv&gid=${CFG.GID}&headers=0`
  ];
}

async function fetchRows() {
  let lastErr;
  for (const url of sources()) {
    try {
      const sep = url.includes("?") ? "&" : "?";
      const res = await fetch(url + sep + "_=" + Date.now(), { cache: "no-store" });
      if (!res.ok) throw new Error(res.status === 429 ? "Google hadkan permintaan (terlalu kerap). Akan cuba lagi." : `HTTP ${res.status}`);
      const text = await res.text();
      if (text.trimStart().startsWith("<")) throw new Error("Sheet tidak boleh diakses (pastikan 'Anyone with the link: Viewer').");
      return text;
    } catch (e) { lastErr = e; }
  }
  throw lastErr;
}

/* ---------- 2. Tukar baris CSV kepada rekod sekolah ---------- */
const norm = s => String(s ?? "").replace(/ /g, " ").replace(/\s+/g, " ").trim().toLowerCase();
const num = s => { const v = parseFloat(String(s ?? "").replace(/[,%\s]/g, "")); return isNaN(v) ? 0 : v; };

// Cara kenal setiap lajur ikut tajuk (tak kisah susunan lajur)
const COLS = {
  nama:  h => h.includes("nama sekolah"),
  m5:    h => h.includes("mohon 5+"),
  m6:    h => h.includes("mohon 6+"),
  kap:   h => h === "kapasiti" || (h.endsWith("kapasiti") && !h.includes("peratusan")),
  kelas: h => h.startsWith("bilangan bilik darjah") && !h.includes("sistem"),
  A:     h => /\(a\)$/.test(h),
  B:     h => /\(b\)$/.test(h),
  keLain:h => h.includes("ke sek lain"),
  C:     h => /\(c\)$/.test(h),
  D:     h => /\(d\)$/.test(h),
  E:     h => /\(e\)$/.test(h),
  F:     h => /\(f\)$/.test(h),
  G:     h => /\(g\)$/.test(h),
  H:     h => /\(h\)$/.test(h),
  // "Jumlah Lulus (A+B+C+...)" – tak kisah berapa huruf (G, H, I...) asalkan ada A+B+C
  lulus: h => /^jumlahlulus\(a\+b\+c(\+[a-z])*\)$/.test(h.replace(/\s/g, ""))
};
const REQUIRED = { nama: "Nama Sekolah", kap: "Kapasiti", kelas: "Bilangan Bilik Darjah", lulus: "Jumlah Lulus (A+B+C+...)" };

function shortName(s) {
  const t = s.toLowerCase().replace(/\b\w/g, c => c.toUpperCase());
  return t.replace(/^Sekolah Jenis Kebangsaan \(Cina\)/, "SJKC")
          .replace(/^Sekolah Jenis Kebangsaan \(Tamil\)/, "SJKT")
          .replace(/^Sekolah Kebangsaan/, "SK");
}

function toRecords(rows) {
  const hi = rows.findIndex(r => r.some(c => norm(c).includes("nama sekolah")));
  if (hi < 0) throw new Error("Tak jumpa baris tajuk 'Nama Sekolah' dalam sheet.");
  const H = rows[hi].map(norm);
  const idx = {};
  for (const [k, test] of Object.entries(COLS)) idx[k] = H.findIndex(test);
  const missing = Object.entries(REQUIRED).filter(([k]) => idx[k] < 0).map(([, v]) => v);
  if (missing.length) throw new Error("Lajur tidak dijumpai: " + missing.join(", ") + ". Semak tajuk lajur dalam sheet.");

  const g = (r, k) => idx[k] >= 0 ? num(r[idx[k]]) : 0;
  const out = [];
  for (const r of rows.slice(hi + 1)) {
    const raw = String(r[idx.nama] ?? "").replace(/ /g, " ").trim();
    const m = raw.match(/^(JB[A-Z]\d{4})\s+(.+)$/i);
    if (!m) continue;                         // skip baris kosong / JUMLAH
    const k = g(r, "kap");
    if (!(k > 0)) continue;                   // skip sekolah tanpa kapasiti (cth. Pendidikan Khas)
    const parts = { A: g(r,"A"), B: g(r,"B"), C: g(r,"C"), D: g(r,"D"), E: g(r,"E"), F: g(r,"F"), G: g(r,"G"), H: g(r,"H") };
    let l = g(r, "lulus");
    if (!l) l = Object.values(parts).reduce((a, b) => a + b, 0);
    const c = g(r, "kelas") || 1;
    out.push({
      cd: m[1].toUpperCase(), n: shortName(m[2]), j: m[1].slice(0, 3).toUpperCase(),
      k, l, p: l / k, d: l - k, c, m: l / c,
      m5: g(r, "m5"), m6: g(r, "m6"), keLain: g(r, "keLain"), parts, bw: parts.F
    });
  }
  if (!out.length) throw new Error("Tiada data sekolah dijumpai.");
  return out;
}

/* ---------- 3. Paparan ---------- */
const JN = [["ALL","Semua","ti-layout-grid"],["JBA","SK (JBA)","ti-school"],["JBB","SK (JBB)","ti-building"],["JBC","SJKC","ti-books"],["JBD","SJKT","ti-book"]];
const C = {
  over: { s:"var(--red)", bg:"var(--red-bg)", tx:"var(--red-tx)", t:"Melebihi", f:"var(--red)" },
  near: { s:"var(--amb)", bg:"var(--amb-bg)", tx:"var(--amb-tx)", t:"Hampir penuh", f:"var(--amb)" },
  ok:   { s:"var(--grn)", bg:"var(--grn-bg)", tx:"var(--grn-tx)", t:"Ada ruang", f:"var(--grn)" }
};
const STRIPE = "repeating-linear-gradient(120deg,rgba(255,255,255,.16) 0 2px,transparent 2px 6px)";
const S = { j:"ALL", s:"ALL", q:"", n:20, o:null, bw:false };
let R = [];
const st = p => p > 1 ? "over" : p >= 0.9 ? "near" : "ok";
const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;" }[c]));

function meter(r) {
  const s = C[st(r.p)];
  const bar = r.d > 0
    ? `<div class="bl" style="flex:1;background:${STRIPE},${s.f}"></div><div class="dv" style="background:var(--ink)"></div><div class="bl" style="width:${Math.max(Math.min(r.d / r.k, 0.4), 0.18) * 100}%;flex-shrink:0;background:${STRIPE},var(--red-tx)"></div>`
    : `<div class="bl" style="width:calc(${Math.min(r.p * 100, 100)}% - 3px);flex-shrink:0;background:${STRIPE},${s.f}"></div><div class="dv"></div><div class="gr"></div>`;
  return `<span style="display:flex;align-items:center;justify-content:center;gap:6px"><span class="mt">${bar}</span><span class="pc" style="color:${s.tx}">${pct(r.p * 100)}</span></span>`;
}
function lab(r) {
  if (r.d > 0) return `<span class="tg" style="background:var(--red-bg);color:var(--red-tx)">Lebih ${r.d}</span>`;
  if (r.d === 0) return `<span class="tg" style="background:var(--amb-bg);color:var(--amb-tx)">Penuh</span>`;
  const s = C[st(r.p)];
  return `<span class="tg" style="background:${s.bg};color:${s.tx}">${-r.d} tempat</span>`;
}
function detail(r) {
  const s = C[st(r.p)], x = r.parts;
  const msg = r.d > 0
    ? `Sekolah ini <b style="color:var(--red-tx)">melebihi kapasiti sebanyak ${r.d} murid</b> (${pct(r.p*100)}): ${r.l} lulus berbanding kapasiti ${r.k}.`
    : r.d === 0
    ? `Sekolah ini <b style="color:var(--amb-tx)">penuh tepat</b> (100.0%): ${r.l} lulus, kapasiti ${r.k}.`
    : `Sekolah ini <b style="color:${s.tx}">boleh muat lagi ${-r.d} murid</b> (${pct(r.p*100)} terisi): ${r.l} lulus daripada kapasiti ${r.k}.`;
  const ln = (a, b, cl) => `<div class="ln"><span class="sec">${a}</span><span class="v" style="${b === 0 && !cl ? "color:var(--muted);" : ""}${cl ? `color:${cl}` : ""}">${b}</span></div>`;
  const ap = [["A · Diluluskan sistem",x.A],["B · Lulus dari sekolah lain",x.B],["C · Kelulusan 5+ manual",x.C],["D · Kelulusan 6+ manual",x.D],["E · Rayuan online",x.E],["F · Bukan warganegara",x.F],["G · Lewat / ASBS",x.G],["H · Murid tanpa dokumen",x.H]];
  return `<div class="dt"><div style="margin-bottom:10px"><i class="ti ti-info-circle" style="color:var(--acc)"></i> ${msg}</div><div class="dg">
    <div class="db"><div class="t" style="color:var(--acc)"><i class="ti ti-file-text"></i> Permohonan</div>${ln("Mohon 5+",r.m5)}${ln("Mohon 6+",r.m6)}${ln("Jumlah mohon",r.m5+r.m6)}${ln("Ke sekolah lain",r.keLain)}</div>
    <div class="db"><div class="t" style="color:var(--grn-tx)"><i class="ti ti-user-check"></i> Kelulusan</div>${ap.map(a => ln(a[0], a[1])).join("")}
      <div style="border-top:2px solid var(--ink);margin-top:6px;padding-top:4px">${ln("Jumlah lulus (A–G)",r.l,"var(--ink)")}${ln("Warganegara",r.l-r.bw,"var(--wn-tx)")}${ln("Kapasiti",r.k,"var(--ink)")}${ln(r.d>0?"Lebih":"Muat lagi",Math.abs(r.d),r.d>0?"var(--red-tx)":"var(--grn-tx)")}</div></div>
  </div></div>`;
}

function draw() {
  const q = S.q.toLowerCase();
  const sq = R.filter(r => r.n.toLowerCase().includes(q) || r.cd.toLowerCase().includes(q));

  $("jn").innerHTML = JN.map(([v, t, ic]) => {
    const n = v === "ALL" ? sq.length : sq.filter(r => r.j === v).length;
    return `<div class="tbi${S.j === v ? " on" : ""}" data-v="${v}" role="button"><i class="ti ${ic}"></i>${t}<span class="n">${n}</span></div>`;
  }).join("");
  document.querySelectorAll("#jn .tbi").forEach(e => e.onclick = () => { S.j = e.dataset.v; draw(); });

  $("nn").innerHTML = [20, 50, 100].map(v => `<span data-v="${v}" role="button" class="${S.n === v ? "on" : ""}">${v}</span>`).join("");
  document.querySelectorAll("#nn span").forEach(e => e.onclick = () => { S.n = +e.dataset.v; draw(); });

  const base = sq.filter(r => S.j === "ALL" || r.j === S.j);

  // Kewarganegaraan
  const tl = base.reduce((a, r) => a + r.l, 0), tb = base.reduce((a, r) => a + r.bw, 0), tw = tl - tb;
  const nb = base.filter(r => r.bw > 0).length, pw = tl ? tw / tl * 100 : 0, pb = tl ? tb / tl * 100 : 0;
  $("wg").innerHTML = `<div class="wg3">
    <div class="wgc" style="background:var(--wn-bg);color:var(--wn-tx)"><div class="t"><i class="ti ti-flag"></i>Warganegara</div><div class="v">${fmt(tw)}</div><div class="s">${pct(pw)} daripada lulus</div></div>
    <div class="wgc" style="background:var(--bwn-bg);color:var(--bwn-tx)"><div class="t"><i class="ti ti-world"></i>Bukan warganegara</div><div class="v">${fmt(tb)}</div><div class="s">${pct(pb)} · di ${nb} sekolah</div></div>
    <div class="wgc" style="background:var(--soft);color:var(--ink)"><div class="t"><i class="ti ti-users"></i>Jumlah murid lulus</div><div class="v">${fmt(tl)}</div><div class="s sec">warganegara + bukan warganegara</div></div></div>
    <div class="split"><div style="width:${pw}%;background:var(--wn)"></div>${tb ? `<div style="width:max(${pb}%,6px);background:var(--bwn)"></div>` : ""}</div>`;
  $("bwb").innerHTML = `<span role="button" id="bwt" class="tg" style="cursor:pointer;padding:5px 10px;background:${S.bw ? "var(--bwn)" : "var(--bwn-bg)"};color:${S.bw ? "#fff" : "var(--bwn-tx)"}"><i class="ti ti-filter"></i> ${S.bw ? "Papar semua sekolah" : "Tapis sekolah ada bukan warganegara"}</span>`;
  $("bwt").onclick = () => { S.bw = !S.bw; draw(); };

  // KPI
  const c = { over: 0, near: 0, ok: 0 }; base.forEach(r => c[st(r.p)]++);
  const K = [["ALL","Jumlah sekolah",base.length,"var(--acc)","ti-school","var(--acc-bg)","var(--acc-tx)","Semua"],
             ["over","Melebihi kapasiti",c.over,"var(--red)","ti-alert-circle",C.over.bg,C.over.tx,"> 100%"],
             ["near","Hampir penuh",c.near,"var(--amb)","ti-alert-triangle",C.near.bg,C.near.tx,"90 – 100%"],
             ["ok","Ada ruang",c.ok,"var(--grn)","ti-circle-check",C.ok.bg,C.ok.tx,"< 90%"]];
  $("kp").innerHTML = K.map(([v, t, n, cl, ic, bg, tx, sub]) => `<div class="k" data-v="${v}" style="${S.s === v ? `border:2px solid ${cl};padding:12px` : ""}">
    <div class="top2"><div class="ic" style="background:${cl}"><i class="ti ${ic}"></i></div><span class="tg" style="background:${bg};color:${tx}">${sub}</span></div>
    <div class="num">${n}</div><div class="sec">${t}</div></div>`).join("");
  document.querySelectorAll("#kp .k").forEach(e => e.onclick = () => { S.s = e.dataset.v; draw(); });

  // Donut
  const tn = base.length || 1; let off = 25, svg = `<circle cx="21" cy="21" r="15.9" fill="none" style="stroke:var(--soft)" stroke-width="6"/>`;
  ["over","near","ok"].forEach(s => { const v = c[s] / tn * 100; if (v) { svg += `<circle cx="21" cy="21" r="15.9" fill="none" style="stroke:${C[s].s}" stroke-width="6" stroke-dasharray="${v} ${100 - v}" stroke-dashoffset="${off}"/>`; off -= v; } });
  svg += `<text x="21" y="22" text-anchor="middle" font-size="7" font-weight="600" style="fill:var(--ink)">${base.length}</text><text x="21" y="28" text-anchor="middle" font-size="3.6" style="fill:var(--muted)">sekolah</text>`;
  $("dn").innerHTML = svg;
  $("lg").innerHTML = ["over","near","ok"].map(s => `<div style="display:flex;justify-content:space-between;align-items:center;margin:6px 0"><span style="display:flex;align-items:center;gap:6px;color:var(--ink)"><span style="width:10px;height:10px;border-radius:3px;background:${C[s].s}"></span>${C[s].t}</span><span style="font-weight:500">${c[s]} <span class="sec" style="font-weight:400">(${pct(c[s] / tn * 100)})</span></span></div>`).join("");

  // Status ikut jenis
  $("sj").innerHTML = JN.slice(1).map(([v, t]) => {
    const g = sq.filter(r => r.j === v), cc = { over: 0, near: 0, ok: 0 }; g.forEach(r => cc[st(r.p)]++);
    return `<div style="margin:8px 0"><div style="font-size:12.5px;display:flex;justify-content:space-between;color:var(--ink)"><span>${t}</span><span class="sec">${g.length}</span></div>
      <div style="display:flex;height:16px;border-radius:8px;overflow:hidden;margin-top:3px;gap:2px;background:var(--soft)">${["over","near","ok"].map(s => cc[s] ? `<div title="${C[s].t}: ${cc[s]}" style="width:${cc[s] / (g.length || 1) * 100}%;background:${C[s].s};font-size:10.5px;color:#fff;text-align:center;line-height:16px">${cc[s]}</div>` : "").join("")}</div></div>`;
  }).join("");

  // Senarai sekolah
  let L = base.filter(r => (S.s === "ALL" || st(r.p) === S.s) && (!S.bw || r.bw > 0)).sort((a, b) => b.p - a.p);
  const tot = L.length; L = L.slice(0, S.n);
  $("ct").textContent = `Memaparkan ${L.length} daripada ${tot} sekolah${S.bw ? " (ada bukan warganegara)" : ""}`;
  $("br").innerHTML = L.length ? L.map(r => {
    const op = S.o === r.cd;
    return `<div class="row gd${op ? " open" : ""}" data-c="${r.cd}">
      <span class="tg code">${r.cd}</span>
      <span class="nm">${esc(r.n)}${S.bw ? ` <span class="tg" style="background:var(--bwn-bg);color:var(--bwn-tx)">${r.bw} BW</span>` : ""}</span>
      <span class="c">${r.c}</span>
      <span class="c" style="color:${r.m > CFG.MAX_PER_CLASS ? "var(--red-tx)" : "var(--ink)"}">${r.m.toFixed(1)}</span>
      <span class="c" style="font-weight:600">${r.l}</span>
      <span class="c sec">${r.k}</span>
      ${meter(r)}
      <span class="c">${lab(r)}</span>
      <i class="ti ${op ? "ti-chevron-up" : "ti-chevron-down"}" style="color:var(--muted)"></i></div>${op ? detail(r) : ""}`;
  }).join("") : `<div class="empty">Tiada sekolah untuk penapis ini.</div>`;
  document.querySelectorAll("#br .row").forEach(e => e.onclick = () => { S.o = S.o === e.dataset.c ? null : e.dataset.c; draw(); });
}

/* ---------- 4. Muat & kemaskini automatik ---------- */
let busy = false, lastText = "", lastChange = "";
const now = () => new Date().toLocaleString("ms-MY", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", second: "2-digit" });
async function load(manual) {
  if (busy) return;
  if (!manual && document.hidden) return;            // tab tak dibuka: jangan ambil data
  busy = true;
  const btn = $("reload"); if (manual) btn.classList.add("spin");
  try {
    const text = await fetchRows();
    if (text !== lastText) {                          // lukis semula hanya bila data berubah
      R = toRecords(Papa.parse(text, { skipEmptyLines: false }).data);
      lastText = text;
      draw();
      lastChange = now();
    }
    $("err").hidden = true;
    $("upd").innerHTML = `<i class="ti ti-clock"></i> Disemak: <b>${now()}</b> · Data berubah: <b>${lastChange}</b>`;
  } catch (e) {
    $("err").hidden = false;
    $("err").innerHTML = `<b>Gagal ambil data.</b> ${esc(e.message)}${R.length ? " Data sebelum ini masih dipaparkan." : ""}`;
    if (!R.length) $("upd").textContent = "Tiada data";
  } finally { busy = false; btn.classList.remove("spin"); }
}

$("q").oninput = e => { S.q = e.target.value; draw(); };
$("reload").onclick = () => load(true);
load(true);
setInterval(load, Math.max(1, CFG.REFRESH_SECONDS || 5) * 1000);
document.addEventListener("visibilitychange", () => { if (!document.hidden) load(); });
})();