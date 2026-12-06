/* Mini-Spark — backend adapter + shared constants.
 *
 * The UI talks to ONE interface. Two implementations:
 *   MS.LiveBackend  → the real Master backend over HTTP (see API contract below / README)
 *   MS.DemoBackend  → in-browser simulator (simulator.js) for rehearsal without a cluster
 *
 * ---------------------------------------------------------------------------
 * API CONTRACT (all JSON, served by the Master laptop, e.g. http://192.168.x.x:8000)
 *   GET    /api/health                    → { ok: true }
 *   GET    /api/state                     → State snapshot (shape below), polled every 500 ms
 *   POST   /api/job                       { targetHash, length, chunkSize, targetLabel }
 *   POST   /api/job/target-file           multipart field "file" → { hash }
 *   POST   /api/job/start | /stop | /reset
 *   POST   /api/nodes                     { name, host, role, mode, device, cpuThreads, antiChoke }
 *   PATCH  /api/nodes/:id                 any subset of the fields above
 *   DELETE /api/nodes/:id
 *   POST   /api/fault/kill-node           { nodeId }
 *   POST   /api/fault/kill-master
 *   POST   /api/fault/revive              { nodeId }
 *   GET    /api/benchmarks                (optional) → same shape as MS.BENCHMARKS
 * Errors: non-2xx with { error: "human readable message" }.
 *
 * State snapshot:
 * {
 *   job: { status: idle|ready|running|paused|found|exhausted|halted, targetHash, targetLabel,
 *          length, chunkSize, keyspace, totalChunks, elapsedMs, scanned,
 *          result: null | { password, index, nodeId, nodeName, chunkId, elapsedMs, hashesComputed } },
 *   activeMasterId,
 *   nodes:  [{ id, name, host, role: master|shadow|worker, mode: gpu|cpu, device, cpuThreads,
 *              antiChoke, threadsAllowed, status: online|joining|offline, latencyMs,
 *              heartbeatAgeMs, hbSeq, chunkId, chunkProgress (0..1), checkpoint, mhs, cpuLoad,
 *              chunksDone, hashesDone }],
 *   chunks: [{ id, start, end, checkpoint, cursor, nodeId, status }]   // status = ChunkStatus
 *   metrics:{ throughputMhs, history: [MH/s every 500 ms], scannedPct,
 *             pending, inFlight, completed, recovering, efficiencyPct },
 *   recoveries: [{ t, chunkId, fromNodeId, toNodeId, checkpoint, start, end, lostHashes, savedPct }],
 *   events: [{ t, level: info|ok|warn|error, kind, msg }]
 * }
 * ------------------------------------------------------------------------- */
window.MS = window.MS || {};

(function () {
  /* Same codes as ChunkStatus in src_w6_w7/include/framework_types.h */
  MS.ChunkStatus = { PENDING: 0, IN_FLIGHT: 1, COMPLETED: 2, RECOVERING: 3 };

  MS.roleLabel = (r) => ({ master: "Master", shadow: "Shadow Master", worker: "Worker" }[r] || r);

  /* GPU catalog. Iris Xe is measured (W10 report); others are rough estimates
   * used only by the demo simulator — replace with real numbers in W12. */
  MS.DEVICES = {
    "intel-iris-xe": { label: "Intel Iris Xe (80 CU)", mhs: 197.48, measured: true },
    "apple-m2": { label: "Apple M2 GPU", mhs: 320, measured: false },
    "amd-radeon-680m": { label: "AMD Radeon 680M", mhs: 410, measured: false },
    "nvidia-rtx-3050": { label: "NVIDIA RTX 3050 Laptop", mhs: 880, measured: false },
  };

  /* src_w10/results_w10_scaling.csv + GPU row from PROGRESS_REPORT_W10.md */
  MS.BENCHMARKS = {
    machine: "Intel Core i5-1135G7 + Intel Iris Xe (80 CU)",
    backends: [
      { label: "Serial", detail: "1 thread", mhs: 2.38, speedup: 1.0, cpuLoad: 12.5 },
      { label: "OpenMP", detail: "2 threads", mhs: 4.56, speedup: 1.91, cpuLoad: 25 },
      { label: "OpenMP", detail: "4 threads", mhs: 7.69, speedup: 3.22, cpuLoad: 50 },
      { label: "Anti-Choke", detail: "6 threads", mhs: 9.38, speedup: 3.94, cpuLoad: 75 },
      { label: "OpenMP", detail: "8 threads", mhs: 10.62, speedup: 4.46, cpuLoad: 100 },
      { label: "OpenCL GPU", detail: "80 CU", mhs: 197.48, speedup: 85.1, cpuLoad: 2 },
    ],
    strong: [
      { n: 1, time: 0.8389, mhs: 2.38, speedup: 1.0, eff: 100.0 },
      { n: 2, time: 0.439, mhs: 4.56, speedup: 1.91, eff: 95.54 },
      { n: 4, time: 0.2602, mhs: 7.69, speedup: 3.22, eff: 80.6 },
      { n: 6, time: 0.2131, mhs: 9.38, speedup: 3.94, eff: 65.61 },
      { n: 8, time: 0.1883, mhs: 10.62, speedup: 4.46, eff: 55.69 },
    ],
    weak: [
      { n: 1, hashes: 1e6, time: 0.0861, mhs: 11.61, eff: 100.0 },
      { n: 2, hashes: 2e6, time: 0.0877, mhs: 22.82, eff: 98.23 },
      { n: 3, hashes: 3e6, time: 0.0892, mhs: 33.63, eff: 96.53 },
      { n: 4, hashes: 4e6, time: 0.0908, mhs: 44.07, eff: 94.88 },
    ],
    heterogeneousLoadBalancePct: 96.06,

    /* Measured 5-laptop datasets from benchmark/paper1-fault-tolerance */
    paper1: {
      nodes: [1, 2, 4, 5],
      fig8: {
        pure: [94.61, 72.31, 51.92, 40.54],
        full: [49.46, 48.78, 48.12, 47.48],
        hybrid: [97.85, 93.46, 89.45, 85.76],
      },
      fig9: [
        { label: "Pure Checkpointing", useful: 40.54, rollback: 32.23, restore: 17.63, ckpt: 9.12, log: 0.49 },
        { label: "Full Replication (2x)", useful: 94.97, rollback: 1.42, restore: 2.56, ckpt: 0.0, log: 1.04 },
        { label: "Mini-Spark Hybrid", useful: 85.76, rollback: 8.23, restore: 4.12, ckpt: 1.2, log: 0.69 },
      ],
      youngDaly: [
        { laptop: "Atabek", c1: 5.91, tau1: 212.5, c5: 9.57, tau5: 120.9 },
        { laptop: "Imangali", c1: 7.00, tau1: 231.3, c5: 7.08, tau5: 104.0 },
        { laptop: "Karzhaubay", c1: 4.16, tau1: 178.2, c5: 4.33, tau5: 81.3 },
        { laptop: "Madiyar", c1: 5.29, tau1: 200.9, c5: 10.04, tau5: 123.9 },
        { laptop: "Yerkebulan", c1: 5.14, tau1: 198.2, c5: 5.01, tau5: 87.5 },
      ],
    },

    /* Measured 5-laptop datasets from benchmark/paper4-adaptive-runtime */
    paper4: {
      lb: { pes: [4, 8, 16], noLb: [549.7, 557.8, 574.1], rateAware: [90.4, 26.2, 26.6] },
      modes: [
        { label: "Mode A · Disk", ckpt: 1.63, restore: 0.80, lb: 12.45, restart: 67.01, total: 81.89 },
        { label: "Mode B · RAM Only", ckpt: 0.44, restore: 0.22, lb: 9.24, restart: 26.89, total: 36.79 },
        { label: "Mode C · RAM + LB", ckpt: 0.42, restore: 0.19, lb: 4.75, restart: 12.21, total: 17.57 },
      ],
      interruptions: { counts: [0, 1, 2, 4], withoutReb: [375.6, 430.0, 484.4, 593.3], withReb: [375.6, 398.0, 420.3, 465.1] },
      odf: [
        { laptop: "Atabek", odf1: 634.1, odf4: 533.9, odf16: 472.2, odf64: 438.0 },
        { laptop: "Imangali", odf1: 146.2, odf4: 113.2, odf16: 91.6, odf64: 78.9 },
        { laptop: "Karzhaubay", odf1: 95.0, odf4: 71.6, odf16: 56.5, odf64: 47.0 },
        { laptop: "Madiyar", odf1: 166.3, odf4: 142.6, odf16: 237.2, odf64: 268.6 },
        { laptop: "Yerkebulan", odf1: 116.7, odf4: 89.1, odf16: 69.8, odf64: 64.7 },
      ],
      fleet: [
        { laptop: "Karzhaubay", type: "OpenCL GPU", device: "Apple M4 GPU (10 CU)", mhs: 281.22, cpuMhs: 28.89 },
        { laptop: "Atabek", type: "OpenCL GPU", device: "Apple M3 GPU (10 CU)", mhs: 261.24, cpuMhs: 2.90 },
        { laptop: "Yerkebulan", type: "OpenCL GPU", device: "Apple M3 GPU (10 CU)", mhs: 252.68, cpuMhs: 21.42 },
        { laptop: "Madiyar", type: "OpenCL GPU", device: "Intel Iris Xe (80 CU)", mhs: 197.48, cpuMhs: 11.99 },
        { laptop: "Imangali", type: "OpenCL GPU", device: "Apple M2 GPU (8 CU)", mhs: 143.86, cpuMhs: 15.67 },
      ],
    },

    /* Measured 5-laptop datasets from paper5_melnikov_proof & benchmark/local-cpu */
    paper5: {
      divisions5M: { naive: 25000000, macroPeriod: 385, reductionPct: 99.9985, period: 65536 },
      laptops: [
        { laptop: "Madiyar (x86_64)", naiveMops: 146.8, paper5Mops: 421.6, speedup: 2.87 },
        { laptop: "Yerkebulan (ARM64)", naiveMops: 264.5, paper5Mops: 610.2, speedup: 2.31 },
        { laptop: "Imangali (ARM64)", naiveMops: 223.1, paper5Mops: 501.2, speedup: 2.25 },
        { laptop: "Bakdaulet (ARM64)", naiveMops: 316.1, paper5Mops: 627.7, speedup: 1.99 },
        { laptop: "Atabek (ARM64)", naiveMops: 298.4, paper5Mops: 510.9, speedup: 1.71 },
      ],
    },
  };

  /* Extract 64-hex SHA-256 digest (plus optional subject & L hint) from forensic .hash / SQL / user:hash dumps */
  MS.parseForensicDump = function (rawText) {
    const text = String(rawText || "");
    const lines = text.split(/\r?\n/);
    let lengthHint = null;
    const lenMatch = text.match(/\bL\s*=\s*(10|[1-9])\b/i);
    if (lenMatch) lengthHint = parseInt(lenMatch[1], 10);

    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line || line.startsWith("#") || line.startsWith("--") || line.startsWith("//")) continue;
      const m = line.match(/\b([0-9a-fA-F]{64})\b/);
      if (m) {
        const hash = m[1].toLowerCase();
        let subject = "";
        const colonIdx = line.indexOf(":");
        if (colonIdx > 0 && colonIdx < line.indexOf(m[1]) + 1) {
          subject = line.slice(0, colonIdx).trim();
        } else {
          const sqlUser = line.match(/VALUES\s*\([^)]*?'([a-zA-Z0-9_.-]+)'\s*,\s*'[0-9a-fA-F]{64}'/i);
          if (sqlUser) subject = sqlUser[1];
        }
        return { hash, subject, lengthHint };
      }
    }
    return null;
  };

  class LiveBackend {
    constructor(baseUrl) {
      this.mode = "live";
      this.base = (baseUrl || "").replace(/\/+$/, "");
    }

    async _req(method, path, body, isForm) {
      const opts = { method, headers: {} };
      if (body !== undefined) {
        if (isForm) opts.body = body;
        else { opts.headers["Content-Type"] = "application/json"; opts.body = JSON.stringify(body); }
      }
      let res;
      try {
        res = await fetch(this.base + path, opts);
      } catch (e) {
        throw new Error("Master backend unreachable at " + (this.base || location.origin));
      }
      const text = await res.text();
      let data = null;
      try { data = text ? JSON.parse(text) : null; } catch (_) { /* non-JSON */ }
      if (!res.ok) throw new Error((data && data.error) || `${method} ${path} failed (${res.status})`);
      return data;
    }

    async connect() {
      const h = await this._req("GET", "/api/health");
      return { ok: !!(h && h.ok !== false), mode: "live" };
    }
    disconnect() {}

    getState() { return this._req("GET", "/api/state"); }

    async parseDumpFile(file) {
      const text = await file.text();
      const parsed = MS.parseForensicDump(text);
      if (!parsed) {
        throw new Error("No 64-character SHA-256 digest found in dump file.");
      }
      return parsed;
    }

    async makeTestTarget(password) {
      return { hash: MS.sha256Hex(password), password };
    }

    createJob(cfg) { return this._req("POST", "/api/job", cfg); }
    start() { return this._req("POST", "/api/job/start", {}); }
    stop() { return this._req("POST", "/api/job/stop", {}); }
    reset() { return this._req("POST", "/api/job/reset", {}); }

    addNode(cfg) { return this._req("POST", "/api/nodes", cfg); }
    updateNode(id, patch) { return this._req("PATCH", "/api/nodes/" + encodeURIComponent(id), patch); }
    removeNode(id) { return this._req("DELETE", "/api/nodes/" + encodeURIComponent(id)); }

    killNode(id) { return this._req("POST", "/api/fault/kill-node", { nodeId: id }); }
    killMaster() { return this._req("POST", "/api/fault/kill-master", {}); }
    reviveNode(id) { return this._req("POST", "/api/fault/revive", { nodeId: id }); }

    async getBenchmarks() {
      try { return (await this._req("GET", "/api/benchmarks")) || MS.BENCHMARKS; }
      catch (_) { return MS.BENCHMARKS; }
    }
  }
  MS.LiveBackend = LiveBackend;

  /* ---- settings + auto-detection ---- */
  function storeGet(k) { try { return localStorage.getItem(k); } catch (_) { return null; } }
  function storeSet(k, v) { try { localStorage.setItem(k, v); } catch (_) { /* private mode */ } }

  MS.settings = {
    get mode() { return new URLSearchParams(location.search).get("mode") || storeGet("ms.mode") || "auto"; },
    set mode(v) { storeSet("ms.mode", v); },
    get backendUrl() {
      const saved = storeGet("ms.backendUrl");
      if (saved) return saved;
      return location.protocol.startsWith("http") ? location.origin : "http://localhost:8000";
    },
    set backendUrl(v) { storeSet("ms.backendUrl", v); },
  };

  /* auto: try the live Master for 1.5 s, otherwise fall back to the demo simulator */
  MS.createBackend = async function () {
    const mode = MS.settings.mode;
    if (mode !== "demo") {
      const live = new LiveBackend(MS.settings.backendUrl);
      try {
        await Promise.race([
          live.connect(),
          new Promise((_, rej) => setTimeout(() => rej(new Error("timeout")), 1500)),
        ]);
        return live;
      } catch (e) {
        if (mode === "live") {
          const err = new Error("Live backend not reachable: " + e.message);
          err.fallback = new MS.DemoBackend();
          throw err;
        }
      }
    }
    return new MS.DemoBackend();
  };
})();
