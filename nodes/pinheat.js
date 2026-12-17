"use strict";
// PinHeat geo-grid Google Maps rank scans for Node-RED. REST API: https://pinheat.com/docs/api

const BASE = "https://pinheat.com";
const timing = { pollMs: 5_000, maxWaitMs: 6 * 60_000 }; // tests shorten these

async function call(method, path, { key, body } = {}) {
  let r;
  try {
    r = await fetch(BASE + path, {
      method,
      headers: { ...(key ? { authorization: `Bearer ${key}` } : {}), ...(body ? { "content-type": "application/json" } : {}) },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(90_000),
    });
  } catch (e) {
    throw new Error(`Couldn't reach PinHeat: ${e.message}`);
  }
  const data = await r.json().catch(() => null);
  if (r.ok && data) return data;
  throw new Error(data?.error || `PinHeat answered HTTP ${r.status}.`);
}

const round = (x) => (x == null ? null : Math.round(x * 10) / 10);

// A scan as a flow wants it: the numbers, who wins instead, and the ranks as rows north to south.
function summary(s) {
  const m = s.metrics;
  const cell = (p) => (p.state === "done" ? p.rank : p.state);
  return {
    id: s.id,
    status: s.status,
    keyword: s.keyword,
    business: { title: s.place.title, address: s.place.address, category: s.place.category, rating: s.place.rating, reviews: s.place.votes },
    grid: `${s.n}x${s.n}`,
    spacingKm: s.km,
    points: m.total,
    answered: m.done,
    found: m.found,
    inTop3: m.top3,
    top3SharePct: round(m.solv),
    averageRankWhereFound: round(m.arp),
    competitors: m.rivals.slice(0, 5).map((r) => ({ title: r.title, pointsInTop3: r.n, averageRank: round(r.avg) })),
    ranks: Array.from({ length: s.n }, (_, i) => s.points.slice(i * s.n, (i + 1) * s.n).map(cell)),
    report: `${BASE}/s/${s.id}`,
  };
}

async function waitFor(id, maxWaitMs, pollMs) {
  const end = Date.now() + maxWaitMs;
  for (;;) {
    try {
      const s = await call("GET", `/api/v1/scans/${id}`);
      if (s.status === "done" || Date.now() >= end) return s;
    } catch (e) {
      if (Date.now() >= end) throw new Error(`Scan ${id} started, but its results couldn't be read yet: ${e.message}`);
    }
    await new Promise((r) => setTimeout(r, pollMs));
  }
}

module.exports = function (RED) {
  function PinHeatAccount(config) {
    RED.nodes.createNode(this, config);
  }
  RED.nodes.registerType("pinheat-account", PinHeatAccount, { credentials: { apiKey: { type: "password" } } });

  function PinHeatScan(config) {
    RED.nodes.createNode(this, config);
    const node = this;
    const account = RED.nodes.getNode(config.account);

    node.on("input", async (msg, send, done) => {
      try {
        if (config.operation === "get") {
          const id = String(msg.scanId || msg.payload || "").trim().toLowerCase().replace(/\/+$/, "").split("/").pop();
          if (!/^[a-f0-9]{16}$/.test(id)) throw new Error("Pass a scan id (16 hex characters) or a pinheat.com/s/ link in msg.scanId.");
          msg.payload = summary(await call("GET", `/api/v1/scans/${id}`));
          node.status({});
          send(msg);
          return done();
        }
        const key = account?.credentials?.apiKey;
        if (!key) throw new Error("Pick a PinHeat account with an API key in the node's settings.");
        const business = String(msg.business || config.business || "").trim();
        const keyword = String(msg.keyword || config.keyword || "").trim();
        const country = String(msg.country || config.country || "US").trim().toUpperCase();
        if (!business || !keyword) throw new Error("Set a business and a keyword on the node, or pass msg.business and msg.keyword.");
        if (!/^[A-Z]{2}$/.test(country)) throw new Error("Country must be a two-letter code, for example US.");

        node.status({ fill: "blue", shape: "dot", text: "finding the business" });
        const { places } = await call("POST", "/api/v1/places", { key, body: { query: business, country } });
        if (!places.length) throw new Error("No such business on Google Maps. Check the name, city and country.");
        const picked = msg.cid ? places.filter((p) => p.cid === String(msg.cid)) : places;
        if (picked.length !== 1) {
          msg.matches = places.map(({ cid, title, address, category }) => ({ cid, title, address, category }));
          throw new Error("Several businesses match, so nothing was spent. Pass the cid of the right one in msg.cid (see msg.matches).");
        }
        const started = await call("POST", "/api/v1/scans", {
          key,
          body: { place: picked[0], keyword, grid: Number(config.grid) || 5, spacing_km: Number(config.spacing) || 1 },
        });
        node.status({ fill: "blue", shape: "dot", text: `scanning, ${started.cost} points` });
        const scan = await waitFor(started.id, timing.maxWaitMs, timing.pollMs);
        msg.payload = { ...summary(scan), pointsSpent: started.cost };
        node.status({ fill: "green", shape: "dot", text: `top 3 at ${scan.metrics.top3} of ${scan.metrics.total}` });
        send(msg);
        done();
      } catch (e) {
        node.status({ fill: "red", shape: "ring", text: "error" });
        done(e);
      }
    });
  }
  RED.nodes.registerType("pinheat-scan", PinHeatScan);
};
module.exports.timing = timing;
