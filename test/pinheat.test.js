"use strict";
// Runs the node in a real Node-RED runtime against a stand-in PinHeat API. Offline, except the LIVE=1 test.
const { test, before, after, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const helper = require("node-red-node-test-helper");
const pinheat = require("../nodes/pinheat.js");

helper.init(require.resolve("node-red"));
pinheat.timing.pollMs = 1;

const PLACE = { cid: "111", title: "Franklin Barbecue", address: "900 E 11th St, Austin", category: "BBQ" };
const OTHER = { cid: "222", title: "Franklin Barbecue Truck", address: "Austin", category: "BBQ" };
const SCAN = (status) => ({
  id: "0c9127aaaa7c5dc9", status, keyword: "bbq", n: 3, km: 1,
  place: { title: "Franklin Barbecue", address: "Austin", category: "BBQ", rating: 4.7, votes: 7426 },
  points: [1, 2, null, 4, 1, 3, 2, 1, 5].map((rank) => ({ state: "done", rank })),
  metrics: { total: 9, done: 9, found: 8, top3: 6, solv: 66.666, arp: 2.375, rivals: [{ title: "Terry Black's", n: 7, avg: 2.2857 }] },
});

let calls;
let places;
let realFetch;
const live = !!process.env.LIVE;

before(() => {
  realFetch = globalThis.fetch;
  if (live) return;
  globalThis.fetch = async (url, init) => {
    const path = new URL(url).pathname;
    calls.push({ method: init.method, path, auth: init.headers.authorization, body: init.body && JSON.parse(init.body) });
    if (init.headers.authorization === "Bearer bad") return Response.json({ error: "That API key is not valid." }, { status: 401 });
    if (path === "/api/v1/places") return Response.json({ places });
    if (path === "/api/v1/scans") return Response.json({ id: "0c9127aaaa7c5dc9", cost: 9 }, { status: 201 });
    return Response.json(SCAN(calls.filter((c) => c.path.startsWith("/api/v1/scans/")).length > 1 ? "done" : "running"));
  };
});
after(() => (globalThis.fetch = realFetch));
afterEach(async () => {
  await helper.unload();
  calls = [];
  places = [PLACE];
});
calls = [];
places = [PLACE];

function flow(scan, key = "ph_live_test") {
  return {
    nodes: [
      { id: "acc", type: "pinheat-account" },
      { id: "n1", type: "pinheat-scan", account: "acc", country: "US", grid: "3", spacing: "0.5", ...scan, wires: [["out"]] },
      { id: "out", type: "helper" },
    ],
    creds: { acc: { apiKey: key } },
  };
}

function run(f, msg) {
  return new Promise((resolve, reject) => {
    helper.load(pinheat, f.nodes, f.creds, () => {
      const n1 = helper.getNode("n1");
      helper.getNode("out").on("input", (m) => resolve({ ok: m }));
      n1.on("call:error", (c) => resolve({ error: c.args[0], msg: c.args[1] }));
      n1.receive(msg);
    });
  });
}

test("run: finds the business, starts the scan, waits, outputs the summary", { skip: live }, async () => {
  const { ok } = await run(flow({ business: "Franklin Barbecue Austin", keyword: "bbq" }), {});
  assert.equal(ok.payload.inTop3, 6);
  assert.equal(ok.payload.pointsSpent, 9);
  assert.deepEqual(ok.payload.ranks[0], [1, 2, null]);
  assert.equal(ok.payload.competitors[0].averageRank, 2.3);
  assert.equal(ok.payload.report, "https://pinheat.com/s/0c9127aaaa7c5dc9");
  assert.deepEqual(calls[0], { method: "POST", path: "/api/v1/places", auth: "Bearer ph_live_test", body: { query: "Franklin Barbecue Austin", country: "US" } });
  assert.deepEqual(calls[1].body, { place: PLACE, keyword: "bbq", grid: 3, spacing_km: 0.5 });
  assert.equal(calls.length, 4); // places, scans, running, done
});

test("run: msg overrides the node and msg.cid picks one of several", { skip: live }, async () => {
  places = [PLACE, OTHER];
  await run(flow({ business: "x", keyword: "y" }), { business: "Franklin Barbecue", keyword: "brisket", country: "us", cid: "222" });
  assert.deepEqual(calls[0].body, { query: "Franklin Barbecue", country: "US" });
  assert.equal(calls[1].body.place.cid, "222");
  assert.equal(calls[1].body.keyword, "brisket");
});

test("run: several matches spend nothing and come back in msg.matches", { skip: live }, async () => {
  places = [PLACE, OTHER];
  const { error, msg } = await run(flow({ business: "Franklin Barbecue", keyword: "bbq" }), {});
  assert.match(String(error), /nothing was spent/);
  assert.deepEqual(msg.matches.map((m) => m.cid), ["111", "222"]);
  assert.deepEqual(calls.map((c) => c.path), ["/api/v1/places"]);
});

test("run: PinHeat's own error sentence reaches the flow", { skip: live }, async () => {
  const { error } = await run(flow({ business: "Franklin Barbecue Austin", keyword: "bbq" }, "bad"), {});
  assert.match(String(error), /That API key is not valid\./);
});

test("run: missing key, keyword or bad country stop before any call", { skip: live }, async () => {
  let r = await run(flow({ business: "a", keyword: "b" }, ""), {});
  assert.match(String(r.error), /API key/);
  await helper.unload();
  r = await run(flow({ business: "a", keyword: "" }), {});
  assert.match(String(r.error), /keyword/);
  await helper.unload();
  r = await run(flow({ business: "a", keyword: "b" }), { country: "USA" });
  assert.match(String(r.error), /two-letter/);
  assert.equal(calls.length, 0);
});

test("get: reads a scan from an id or a report link, no account needed", async () => {
  const f = flow({ operation: "get" });
  f.nodes[1].account = "";
  const { ok } = await run(f, { scanId: "https://pinheat.com/s/0C9127AAAA7C5DC9/" });
  assert.equal(ok.payload.id, "0c9127aaaa7c5dc9");
  assert.equal(ok.payload.grid, "3x3");
  if (live) assert.equal(ok.payload.status, "done");
  if (live) console.log(JSON.stringify(ok.payload).slice(0, 400));
});
