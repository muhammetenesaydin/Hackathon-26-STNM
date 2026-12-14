// Panel ve herkese açık harita arasında paylaşılan yardımcılar
const API = location.origin;
// Renkler tokens.css ve mobil src/theme/tokens.ts ile aynı (Leaflet SVG özniteliklerinde CSS değişkeni çalışmaz)
const SEV = {
  critical: { tr: "Kritik", color: "#ff6b5f" },
  high: { tr: "Yüksek", color: "#ff8a3d" },
  medium: { tr: "Orta", color: "#f5b83d" },
  low: { tr: "Düşük", color: "#bdc6ca" },
};
const INK = { paper: "#04090c", sevInk: "#0a0d0f", accent: "#bcf053", user: "#8fb8ff" };
const STATUS_TR = { active: "Aktif", verified: "Doğrulandı", dismissed: "Reddedildi", expired: "Arşivlendi" };

async function api(path, opts = {}) {
  const res = await fetch(API + path, {
    headers: { "content-type": "application/json" },
    ...opts,
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).detail || res.statusText);
  return res.json();
}

function timeAgo(iso) {
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return `${Math.round(s)} sn önce`;
  if (s < 3600) return `${Math.round(s / 60)} dk önce`;
  if (s < 86400) return `${Math.round(s / 3600)} sa önce`;
  return new Date(iso).toLocaleString("tr-TR");
}

function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

function riskIcon(r) {
  const c = SEV[r.severity]?.color || "#888";
  const faded = r.status === "dismissed" || r.status === "expired";
  // Doğrulanmış risk: lime halka. Metin koyu, dolgu seviye rengi (en az 7:1).
  const ring = r.status === "verified" ? `box-shadow:0 0 0 3px ${INK.accent};` : "";
  return L.divIcon({
    className: "",
    iconSize: [26, 26],
    html: `<div style="width:26px;height:26px;border-radius:50%;background:${c};opacity:${faded ? 0.35 : 1};
      border:2px solid ${INK.paper};${ring}display:flex;align-items:center;justify-content:center;
      color:${INK.sevInk};font:700 12px system-ui">${r.report_count > 1 ? r.report_count : "!"}</div>`,
  });
}

function connectWS(onEvent, onState) {
  let ws;
  const open = () => {
    ws = new WebSocket(API.replace(/^http/, "ws") + "/ws");
    ws.onopen = () => onState?.(true);
    ws.onclose = () => { onState?.(false); setTimeout(open, 2000); };
    ws.onmessage = (m) => { const e = JSON.parse(m.data); onEvent(e.type, e.data); };
  };
  open();
  setInterval(() => ws?.readyState === 1 && ws.send("ping"), 25000);
}
