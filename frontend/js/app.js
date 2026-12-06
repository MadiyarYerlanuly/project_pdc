/* Mini-Spark — Senior UI Controller.
 * Enforces accessible form validation (validate on blur/submit, clear on input),
 * restrained semantic status badges, and clean 2x2 node cards. */
(function () {
  const $ = (id) => document.getElementById(id);
  const MAX_CHUNKS = 4096;

  const VIEW_TITLES = {
    overview: "Distributed Cluster",
    analytics: "Scaling Benchmarks",
    activity: "Event & Recovery Log",
  };

  const app = {
    backend: null,
    snap: null,
    target: { mode: "test", hash: "", label: "", fileHash: "", fileName: "" },
    hashDirty: false,
    chartMode: "thr",
    hbSeen: {},
    fleetKey: "",
    recKey: "",
    logKey: "",
    resultShown: "",
    pollTimer: null,
    scrambleTimer: null,
    busy: false,
  };

  /* ================================================================ HELPERS */
  function toast(msg, kind) {
    const el = document.createElement("div");
    el.className = "toast " + (kind || "");
    el.textContent = msg;
    $("toasts").appendChild(el);
    setTimeout(() => el.remove(), 3800);
  }

  async function act(fn) {
    if (app.busy) return;
    app.busy = true;
    try {
      const r = await fn();
      if (r && r.job) app.snap = r;
      await refresh();
    } catch (e) {
      toast(e.message || String(e), "err");
    } finally {
      app.busy = false;
    }
  }

  const isLive = () => app.backend && app.backend.mode === "live";
  const nodeById = (id) => (app.snap ? app.snap.nodes.find((n) => n.id === id) : null);

  function estimateNodeMhs(n) {
    if (n.role === "master") return 0;
    if (isLive()) return n.estMhs || n.mhs || 0;
    if (n.mode === "gpu") return (MS.DEVICES[n.device] || { mhs: 180 }).mhs;
    return Math.max(2.38, n.threadsAllowed * 1.65);
  }

  /* ================================================================ COLOR SCHEME SYNC */
  const metaScheme = document.querySelector('meta[name="color-scheme"]');
  function setColorScheme(scheme) {
    const val = ["light", "dark", "light dark"].includes(scheme) ? scheme : "light";
    if (metaScheme) metaScheme.content = val;
    try {
      if (val === "light dark") localStorage.removeItem("color-scheme");
      else localStorage.setItem("color-scheme", val);
    } catch (_) {}
  }

  window.addEventListener("storage", (e) => {
    if (e.key === "color-scheme" && metaScheme) {
      metaScheme.content = e.newValue || "light dark";
    }
  });

  /* ================================================================ PRIMARY NAVIGATION */
  const navLinks = Array.from(document.querySelectorAll(".side-nav .nav-link"));
  function switchView(viewName) {
    navLinks.forEach((b) => {
      if (b.dataset.view === viewName) b.setAttribute("aria-current", "page");
      else b.removeAttribute("aria-current");
    });
    ["overview", "analytics", "activity"].forEach((v) => {
      const sec = $("view-" + v);
      if (sec) sec.hidden = v !== viewName;
    });
    $("pageTitle").textContent = VIEW_TITLES[viewName] || "Distributed Cluster";
    if (viewName === "analytics") renderBenchmarks();
  }
  navLinks.forEach((b) => b.addEventListener("click", () => switchView(b.dataset.view)));

  /* ================================================================ ACCESSIBLE TABS */
  function wireTabs(tablistSelector, onSelect) {
    const list = document.querySelector(tablistSelector);
    if (!list) return;
    const tabs = Array.from(list.querySelectorAll('[role="tab"]'));
    const panels = tabs.map((t) => document.querySelector(`[role="tabpanel"][aria-labelledby="${t.id}"]`));

    function activate(tab, focusIt) {
      tabs.forEach((t, i) => {
        const active = t === tab;
        t.setAttribute("aria-selected", String(active));
        t.tabIndex = active ? 0 : -1;
        if (panels[i]) {
          if (active) panels[i].removeAttribute("hidden");
          else panels[i].setAttribute("hidden", "until-found");
        }
      });
      if (focusIt) tab.focus();
      if (onSelect) onSelect(tab);
    }

    tabs.forEach((t, idx) => {
      t.tabIndex = t.getAttribute("aria-selected") === "true" ? 0 : -1;
      t.addEventListener("click", () => activate(t, false));
      t.addEventListener("keydown", (e) => {
        if (!["ArrowRight", "ArrowLeft", "Home", "End"].includes(e.key)) return;
        e.preventDefault();
        const next =
          e.key === "Home" ? 0 :
          e.key === "End" ? tabs.length - 1 :
          (idx + (e.key === "ArrowRight" ? 1 : -1) + tabs.length) % tabs.length;
        activate(tabs[next], true);
      });
      if (panels[idx]) {
        panels[idx].addEventListener("beforematch", () => activate(t, false));
      }
    });
    return activate;
  }

  const activateTargetTab = wireTabs('[aria-label="Target input type"]', (tab) => {
    app.target.mode = tab.dataset.tmode;
    clearHashError();
    updateTarget();
  });

  wireTabs('[aria-label="Telemetry visualization"]', (tab) => {
    app.chartMode = tab.dataset.cmode;
    if (app.snap) renderCharts(app.snap);
  });

  wireTabs('[aria-label="Benchmark research suite"]');

  /* ================================================================ NATIVE DIALOGS */
  const resultDialog = $("resultDialog");
  const settingsDialog = $("settingsDialog");

  if (!("closedBy" in HTMLDialogElement.prototype)) {
    const outside = (e, dlg) => {
      const r = dlg.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    [resultDialog, settingsDialog].forEach((dlg) => {
      let pressedOut = false;
      dlg.addEventListener("pointerdown", (e) => { pressedOut = e.target === dlg && outside(e, dlg); });
      dlg.addEventListener("pointerup", (e) => { if (pressedOut && outside(e, dlg)) dlg.close(); });
    });
  }

  resultDialog.addEventListener("close", () => {
    const action = resultDialog.returnValue;
    resultDialog.returnValue = "";
    if (action === "reset") act(() => app.backend.reset());
  });

  settingsDialog.addEventListener("close", () => {
    const action = settingsDialog.returnValue;
    settingsDialog.returnValue = "";
    if (action === "save") {
      const pickedMode = document.querySelector('input[name="backendMode"]:checked');
      if (pickedMode) MS.settings.mode = pickedMode.value;
      const urlVal = $("urlInput").value.trim();
      if (urlVal) MS.settings.backendUrl = urlVal;

      const pickedScheme = document.querySelector('input[name="colorScheme"]:checked');
      if (pickedScheme) setColorScheme(pickedScheme.value);
      boot();
    }
  });

  $("openSettingsBtn").addEventListener("click", () => {
    const curMode = MS.settings.mode;
    document.querySelectorAll('input[name="backendMode"]').forEach((r) => {
      r.checked = r.value === curMode;
    });
    $("urlInput").value = MS.settings.backendUrl;
    $("urlInput").disabled = curMode === "demo";

    const curScheme = metaScheme ? metaScheme.content : "light";
    document.querySelectorAll('input[name="colorScheme"]').forEach((r) => {
      r.checked = r.value === curScheme;
    });
    settingsDialog.showModal();
  });

  document.querySelectorAll('input[name="backendMode"]').forEach((r) => {
    r.addEventListener("change", () => {
      $("urlInput").disabled = r.value === "demo";
    });
  });

  $("copyCmdBtn").addEventListener("click", async () => {
    const cmd = $("workerCmdText").textContent.replace(/\s+/g, " ").trim();
    try {
      await navigator.clipboard.writeText(cmd);
      toast("Worker command copied to clipboard");
    } catch (_) {
      toast(cmd);
    }
  });

  /* ================================================================ FORM & NON-INTRUSIVE VALIDATION */
  const jobForm = $("jobForm");
  const lenInput = $("lenInput");
  const chunkInput = $("chunkInput");
  const testPw = $("testPw");
  const hashInput = $("hashInput");
  const hashError = $("hashError");
  const dropZone = $("dropZone");
  const fileInput = $("fileInput");

  function syncRangeProgress() {
    const pct = ((+lenInput.value - +lenInput.min) / (+lenInput.max - +lenInput.min)) * 100;
    lenInput.style.setProperty("--progress", pct + "%");
  }

  function enforceValidChunkSize(L) {
    const ks = MS.keyspaceSize(L);
    const opts = Array.from(chunkInput.options);
    let firstValid = null;
    opts.forEach((opt) => {
      const valid = Math.ceil(ks / +opt.value) <= MAX_CHUNKS;
      opt.disabled = !valid;
      if (valid && !firstValid) firstValid = opt.value;
    });
    if (Math.ceil(ks / +chunkInput.value) > MAX_CHUNKS && firstValid) {
      chunkInput.value = firstValid;
    }
  }

  function showHashError(msg) {
    hashInput.setAttribute("aria-invalid", "true");
    hashError.textContent = msg;
    hashError.hidden = false;
  }

  function clearHashError() {
    hashInput.removeAttribute("aria-invalid");
    hashError.textContent = "";
    hashError.hidden = true;
  }

  testPw.addEventListener("input", () => {
    testPw.value = testPw.value.toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, MS.MAX_LEN);
    if (testPw.value.length >= 1) {
      lenInput.value = testPw.value.length;
      enforceValidChunkSize(+lenInput.value);
      syncRangeProgress();
    }
    updateTarget();
  });

  $("randPwBtn").addEventListener("click", () => {
    const L = +lenInput.value;
    let s = "";
    for (let i = 0; i < L; i++) s += MS.CHARSET[Math.floor(Math.random() * 36)];
    testPw.value = s;
    updateTarget();
  });

  /* Validate on blur (if edited), clear on input once resolved.
   * Supports raw 64-hex SHA-256 OR pasted user:hash / SQL snippet! */
  function extractInputHash() {
    const raw = hashInput.value.trim();
    if (!raw) return null;
    if (MS.isHash(raw.toLowerCase())) return { hash: raw.toLowerCase(), subject: "" };
    return MS.parseForensicDump(raw);
  }

  hashInput.addEventListener("input", () => {
    app.hashDirty = true;
    app.target.fileHash = "";
    app.target.fileName = "";
    app.target.subject = "";
    const parsed = extractInputHash();
    if (!hashInput.value.trim() || parsed) clearHashError();
    updateTarget();
  });

  hashInput.addEventListener("blur", () => {
    if (!app.hashDirty) return;
    const raw = hashInput.value.trim();
    if (raw && !extractInputHash()) {
      showHashError("Paste a valid 64-character SHA-256 digest (or user:hash dump line).");
    }
  });

  ["dragenter", "dragover"].forEach((ev) =>
    dropZone.addEventListener(ev, (e) => { e.preventDefault(); })
  );
  dropZone.addEventListener("drop", (e) => {
    e.preventDefault();
    const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
    if (f) handleDumpFile(f);
  });
  fileInput.addEventListener("change", () => {
    if (fileInput.files && fileInput.files[0]) handleDumpFile(fileInput.files[0]);
    fileInput.value = "";
  });

  async function handleDumpFile(file) {
    try {
      const parsed = await app.backend.parseDumpFile(file);
      app.target.fileHash = parsed.hash;
      app.target.fileName = file.name;
      app.target.subject = parsed.subject || "";
      hashInput.value = parsed.subject ? `${parsed.subject}:${parsed.hash}` : parsed.hash;
      if (parsed.lengthHint) {
        lenInput.value = parsed.lengthHint;
        enforceValidChunkSize(parsed.lengthHint);
        syncRangeProgress();
      }
      clearHashError();
      toast(`Loaded SHA-256 target from ${file.name}`);
      updateTarget();
    } catch (e) {
      showHashError(e.message);
    }
  }

  lenInput.addEventListener("input", () => {
    const L = +lenInput.value;
    enforceValidChunkSize(L);
    syncRangeProgress();
    if (app.target.mode === "test" && testPw.value && testPw.value.length !== L) {
      if (testPw.value.length > L) testPw.value = testPw.value.slice(0, L);
      else {
        while (testPw.value.length < L) {
          testPw.value += MS.CHARSET[Math.floor(Math.random() * 36)];
        }
      }
      updateTarget();
      return;
    }
    updateKeyspacePreview();
  });

  chunkInput.addEventListener("change", updateKeyspacePreview);

  async function updateTarget() {
    const t = app.target;
    let hash = "", label = "";

    if (t.mode === "test") {
      if (testPw.value && app.backend) {
        const r = await app.backend.makeTestTarget(testPw.value);
        hash = r.hash;
        label = `Test (${testPw.value.length} chars)`;
      } else if (testPw.value) {
        hash = MS.sha256Hex(testPw.value);
        label = `Test (${testPw.value.length} chars)`;
      }
    } else {
      const parsed = extractInputHash();
      if (parsed) {
        hash = parsed.hash;
        const subj = t.subject || parsed.subject;
        label = t.fileName
          ? `Dump · ${t.fileName}${subj ? " (" + subj + ")" : ""}`
          : subj
          ? `Dump · ${subj}`
          : "SHA-256 digest";
      }
    }

    t.hash = hash;
    t.label = label;
    const hint = $("digestHelp");
    if (hash) {
      const subj = t.subject || (t.mode === "hash" && extractInputHash() && extractInputHash().subject) || "";
      hint.textContent = subj ? `Target (${subj}): ${hash}` : `SHA-256: ${hash}`;
      hint.classList.add("ready");
    } else {
      hint.textContent = "Target SHA-256 digest will appear here";
      hint.classList.remove("ready");
    }
    updateKeyspacePreview();
  }

  function updateKeyspacePreview() {
    const L = +lenInput.value;
    const cs = +chunkInput.value;
    const ks = MS.keyspaceSize(L);
    const chunks = Math.ceil(ks / cs);

    $("lenVal").textContent = L;
    $("ksL").textContent = L;
    $("ksSize").textContent = MS.fmtCompact(ks);
    $("ksChunksLabel").textContent = `${MS.fmtInt(chunks)} ${chunks === 1 ? "chunk" : "chunks"}`;

    const liveMhs = app.snap && app.snap.job.status === "running" ? app.snap.metrics.throughputMhs : 0;
    const estMhs = app.snap
      ? app.snap.nodes.reduce((acc, n) => acc + (n.status !== "offline" ? estimateNodeMhs(n) : 0), 0)
      : 0;
    const mhs = liveMhs || estMhs;
    $("ksEta").textContent = mhs > 0 ? "Est. time: ~" + MS.fmtDuration((ks / (mhs * 1e6)) * 1000) : "Est. time: —";
  }

  /* ================================================================ FORM SUBMIT & CLUSTER ACTIONS */
  jobForm.addEventListener("submit", (e) => {
    e.preventDefault();
    if (app.target.mode === "hash") {
      if (!extractInputHash()) {
        showHashError("Provide a valid 64-character SHA-256 digest or .hash dump before starting.");
        hashInput.focus();
        return;
      }
    } else if (!testPw.value.trim()) {
      testPw.focus();
      toast("Enter a test password (a–z, 0–9) first.", "err");
      return;
    }

    act(async () => {
      const b = app.backend;
      const j = app.snap && app.snap.job;
      const L = +lenInput.value;
      enforceValidChunkSize(L);
      const cfg = {
        targetHash: app.target.hash,
        length: L,
        chunkSize: +chunkInput.value,
        targetLabel: app.target.label,
      };
      const canResume =
        j &&
        ["ready", "paused", "halted"].includes(j.status) &&
        j.targetHash === cfg.targetHash &&
        j.length === cfg.length &&
        j.chunkSize === cfg.chunkSize;

      if (!canResume) {
        await b.createJob(cfg);
      }
      return b.start();
    });
  });

  $("pauseBtn").addEventListener("click", () => act(() => app.backend.stop()));
  $("resetBtn").addEventListener("click", () => act(() => app.backend.reset()));
  $("killMasterBtn").addEventListener("click", () => act(() => app.backend.killMaster()));

  $("fleetGrid").addEventListener("click", handleNodeAction);
  $("coordStrip").addEventListener("click", handleNodeAction);

  function handleNodeAction(e) {
    const btn = e.target.closest("[data-node-act]");
    if (!btn) return;
    const id = btn.dataset.id;
    const action = btn.dataset.nodeAct;
    app.fleetKey = "";
    if (action === "kill") return act(() => app.backend.killNode(id));
    if (action === "revive") return act(() => app.backend.reviveNode(id));
    if (action === "toggle-mode") {
      const n = nodeById(id);
      if (!n) return;
      return act(() => app.backend.updateNode(id, { mode: n.mode === "gpu" ? "cpu" : "gpu" }));
    }
    if (action === "toggle-ac") {
      const n = nodeById(id);
      if (!n) return;
      return act(() => app.backend.updateNode(id, { antiChoke: !n.antiChoke }));
    }
  }

  /* ================================================================ RENDERERS */
  const STATUS_TEXT = {
    idle: "Standby",
    ready: "Ready",
    running: "Running",
    paused: "Paused",
    found: "Recovered",
    exhausted: "Exhausted",
    halted: "Halted",
  };

  function renderMetrics(s) {
    const j = s.job;
    const m = s.metrics;
    const st = j.status || "idle";

    const onlineWorkers = s.nodes.filter((n) => n.role !== "master" && n.status === "online").length;
    $("heroSubline").textContent = `${onlineWorkers} active compute ${onlineWorkers === 1 ? "node" : "nodes"} · Base-36 SHA-256 partitioning · 500 ms heartbeat checkpoints`;

    const master = s.nodes.find((n) => n.role === "master");
    if (master) {
      $("masterDot").className = "status-dot " + (master.status === "offline" ? "offline" : "online");
      $("masterNameLabel").textContent = master.name + (master.status === "offline" ? " (Offline)" : "");
      $("masterHostLabel").textContent = `${master.host}:${location.port || 8000}`;
      $("workerCmdText").textContent = `python cluster/worker.py\n--master ${master.host}:${location.port || 8000}`;
    }

    const badge = $("jobStatusPill");
    const badgeVariant =
      st === "running" || st === "found" ? "success" :
      st === "paused" ? "warning" :
      st === "halted" || st === "exhausted" ? "error" : "neutral";
    badge.className = `status-badge ${badgeVariant}`;
    badge.textContent = STATUS_TEXT[st] || st;

    $("startBtn").disabled = st === "running";
    $("startBtnText").textContent = st === "paused" || st === "halted" ? "Resume Recovery" : "Start Recovery";
    $("pauseBtn").disabled = st !== "running";
    $("resetBtn").disabled = st === "idle";

    // Focal throughput KPI
    const thr = m.throughputMhs || 0;
    if (thr >= 1000) {
      $("kThr").textContent = (thr / 1000).toFixed(2);
      $("kThrU").textContent = "GH/s";
    } else {
      $("kThr").textContent = thr.toFixed(thr >= 100 ? 0 : 1);
      $("kThrU").textContent = "MH/s";
    }

    const eff = m.efficiencyPct;
    const eb = $("kEffBadge");
    if (eff == null) {
      eb.className = "status-badge neutral";
      eb.textContent = "Load balance: ≥ 90% target";
    } else {
      eb.className = "status-badge " + (eff >= 90 ? "success" : "warning");
      eb.textContent = `Load balance: ${eff.toFixed(1)}%`;
    }

    const rem = j.keyspace ? Math.max(0, j.keyspace - (j.scanned || 0)) : 0;
    const etaStr = st === "running" && thr > 0 ? "ETA " + MS.fmtDuration((rem / (thr * 1e6)) * 1000) : st === "found" ? "Completed" : "ETA —";
    $("kClockMeta").textContent = `Elapsed ${MS.fmtClock(j.elapsedMs || 0)} · ${etaStr}`;

    // Keyspace breakdown
    $("kScanPct").textContent = (m.scannedPct || 0).toFixed(1) + "%";
    $("kDoneRatio").textContent = `${MS.fmtInt(m.completed || 0)} / ${MS.fmtInt(j.totalChunks || 0)}`;
    $("qFly").textContent = MS.fmtInt(m.inFlight || 0);
    $("qPend").textContent = MS.fmtInt(m.pending || 0);
    $("qRec").textContent = MS.fmtInt(m.recovering || 0);

    $("donutChart").innerHTML = MS.donutChart(
      j.totalChunks
        ? [
            { value: m.completed || 0, color: "var(--chart-done)" },
            { value: m.inFlight || 0, color: "var(--chart-primary)" },
            { value: m.recovering || 0, color: "var(--warn-dot)" },
            { value: m.pending || 0, color: "var(--chart-track)" },
          ]
        : [{ value: 1, color: "var(--chart-track)" }]
    );

    const compute = s.nodes.filter((n) => n.role !== "master" && n.status === "online");
    const gpuCount = compute.filter((n) => n.mode === "gpu").length;
    const cpuCount = compute.filter((n) => n.mode === "cpu").length;
    const recs = (s.recoveries || []).length;
    const fos = (s.events || []).filter((e) => e.kind === "failover").length;

    $("hyp1Text").textContent = compute.length ? `${gpuCount} GPU · ${cpuCount} CPU` : "Standby";
    $("hyp2Text").textContent = recs || fos ? `${recs + fos} restored` : "500 ms Guard";
    $("hyp3Text").textContent = eff == null ? "> 90% Target" : `${eff.toFixed(1)}% Active`;
  }

  function renderFleet(s) {
    const master = s.nodes.find((n) => n.role === "master");
    const coordNode = master || s.nodes.find((n) => n.server) || s.nodes[0];
    $("killMasterBtn").disabled = !master || master.status === "offline" || master.alive === false;

    if (coordNode) {
      const cOff = coordNode.status === "offline" || coordNode.alive === false;
      $("coordStrip").innerHTML = `
        <div class="coord-info">
          <span class="status-dot ${cOff ? "offline" : "online"}" aria-hidden="true"></span>
          <strong>${MS.esc(coordNode.name)}</strong>
          <span class="mono">${MS.esc(coordNode.host)} · ${cOff ? "Offline" : "Coordinator"}</span>
        </div>
        <div class="coord-right">
          ${cOff
            ? `<button type="button" class="micro-btn" data-node-act="revive" data-id="${coordNode.id}">Restore</button>`
            : `<span class="mono" style="font-size:0.8125rem;color:var(--ink-secondary)">${MS.fmtInt(s.job.totalChunks || 0)} chunks</span>`}
        </div>`;
    }

    const workerNodes = s.nodes.filter((n) => n !== coordNode);
    const onlineWorkers = workerNodes.filter((n) => n.status === "online").length;
    $("fleetSummary").textContent = `${onlineWorkers} of ${workerNodes.length} worker nodes online`;

    const latestRec = s.recoveries && s.recoveries.length ? s.recoveries[s.recoveries.length - 1] : null;
    const latestFo = s.events ? [...s.events].reverse().find((e) => e.kind === "failover") : null;
    const banner = $("latestRecoveryBanner");
    if (latestRec && (!latestFo || latestRec.t >= latestFo.t)) {
      const fromN = nodeById(latestRec.fromNodeId);
      const toN = latestRec.toNodeId ? nodeById(latestRec.toNodeId) : null;
      banner.hidden = false;
      banner.textContent = `Checkpoint recovery: Chunk #${latestRec.chunkId} (${latestRec.savedPct.toFixed(0)}% preserved) reassigned from ${fromN ? fromN.name : latestRec.fromNodeId} to ${toN ? toN.name : "queue"}`;
    } else if (latestFo) {
      banner.hidden = false;
      banner.textContent = latestFo.msg;
    } else {
      banner.hidden = true;
    }

    const structKey = JSON.stringify(
      workerNodes.map((n) => [
        n.id, n.name, n.role, n.mode, n.antiChoke, n.status, n.alive,
        n.gpuAvailable, n.threadsAllowed, n.cpuThreads, n.chunkId,
        Math.round((n.chunkProgress || 0) * 50), Math.round((n.mhs || 0) * 10), n.chunksDone,
      ])
    );

    const grid = $("fleetGrid");
    if (structKey !== app.fleetKey) {
      app.fleetKey = structKey;
      grid.innerHTML = workerNodes.length
        ? workerNodes
            .map((n) => {
              const off = n.status === "offline" || n.alive === false;
              const speedTxt = off
                ? "Offline"
                : n.mhs > 0
                ? MS.fmtMhs(n.mhs)
                : estimateNodeMhs(n)
                ? "~" + MS.fmtMhs(estimateNodeMhs(n))
                : "Standby";

              const chunkMeta = off
                ? `Silent ${(n.heartbeatAgeMs / 1000).toFixed(1)}s`
                : n.chunkId != null
                ? `#${n.chunkId} · ${((n.chunkProgress || 0) * 100).toFixed(0)}%`
                : `${MS.fmtInt(n.chunksDone || 0)} done`;

              const hwText = n.mode === "gpu"
                ? `GPU · ~${(n.cpuLoad || 2).toFixed(0)}% CPU`
                : `CPU ${n.threadsAllowed}/${n.cpuThreads}T${n.antiChoke ? " · AC" : ""}`;

              const canSwitchGpu = !isLive() || n.gpuAvailable !== false || n.mode === "gpu";
              const modeBtn = !off
                ? `<button type="button" class="micro-btn" data-node-act="toggle-mode" data-id="${n.id}" ${!canSwitchGpu && n.mode === "cpu" ? 'disabled title="No OpenCL GPU detected"' : 'title="Toggle GPU / CPU execution"'}>${n.mode.toUpperCase()}</button>`
                : "";
              const acBtn = !off && n.mode === "cpu"
                ? `<button type="button" class="micro-btn" data-node-act="toggle-ac" data-id="${n.id}" title="Toggle Anti-Choke OS thread reserve">${n.antiChoke ? "AC On" : "Full"}</button>`
                : "";
              const faultBtn = off
                ? `<button type="button" class="micro-btn" data-node-act="revive" data-id="${n.id}">Restore</button>`
                : `<button type="button" class="micro-btn" data-node-act="kill" data-id="${n.id}" title="Simulate node disconnect (H2)">Stop</button>`;

              const progW = off ? 100 : (n.chunkProgress || 0) * 100;

              return `<article class="node-card ${off ? "is-offline" : ""}" data-tile-id="${n.id}">
                <div class="node-head">
                  <div class="node-title-group">
                    <span class="hb-indicator" data-pip="${n.id}" aria-hidden="true"></span>
                    <span class="node-name">${MS.esc(n.name)}</span>
                  </div>
                  <span class="node-role-tag">${MS.esc(n.role === "shadow" ? "Shadow" : "Worker")}</span>
                </div>

                <div class="node-metric-row">
                  <strong class="node-speed mono">${MS.esc(speedTxt)}</strong>
                  <span class="node-chunk mono">${MS.esc(chunkMeta)}</span>
                </div>

                <div class="node-progress"><i style="width:${Math.min(100, progW)}%"></i></div>

                <div class="node-footer">
                  <span class="node-hw-meta">${MS.esc(hwText)}</span>
                  <div class="node-actions">${modeBtn}${acBtn}${faultBtn}</div>
                </div>
              </article>`;
            })
            .join("")
        : '<p class="empty-state" style="grid-column:1/-1">No worker laptops connected yet. Copy the Worker command from the sidebar to join.</p>';
    }

    s.nodes.forEach((n) => {
      if (app.hbSeen[n.id] !== n.hbSeq && n.status === "online") {
        const pip = grid.querySelector(`[data-pip="${n.id}"]`);
        if (pip) {
          pip.classList.remove("beat");
          void pip.offsetWidth;
          pip.classList.add("beat");
        }
      }
      app.hbSeen[n.id] = n.hbSeq;
    });
  }

  function renderCharts(s) {
    $("liveSplineWrap").innerHTML = MS.telemetrySpline(s.metrics.history || [], {
      elapsedMs: s.job.elapsedMs || 0,
      eff: s.metrics.efficiencyPct,
    });

    const workers = s.nodes.filter((n) => !n.server);
    const totalHashes = Math.max(1, workers.reduce((acc, n) => acc + (n.hashesDone || 0), 0));
    $("nodeShareWrap").innerHTML = workers.length
      ? workers
          .map((n) => {
            const share = n.hashesDone ? (n.hashesDone / totalHashes) * 100 : 0;
            return `<div class="share-card">
              <div class="share-top"><span>${MS.esc(n.name)}</span><span class="mono">${share.toFixed(1)}%</span></div>
              <div class="share-track"><i style="width:${share}%"></i></div>
              <div class="share-meta mono"><span>${MS.fmtCompact(n.hashesDone || 0)} hashes</span><span>${MS.fmtInt(n.chunksDone || 0)} chunks</span></div>
            </div>`;
          })
          .join("")
      : '<p class="empty-state">Start a recovery job to inspect per-node workload distribution.</p>';
  }

  function renderActivity(s) {
    const recs = (s.recoveries || []).map((r) => ({ t: r.t, kind: "rec", r }));
    const fos = (s.events || []).filter((e) => e.kind === "failover").map((e) => ({ t: e.t, kind: "fo", e }));
    const items = recs.concat(fos).sort((a, b) => b.t - a.t);

    const badge = $("recBadge");
    badge.hidden = items.length === 0;
    badge.textContent = items.length;
    $("recCountLabel").textContent = `${items.length} ${items.length === 1 ? "event" : "events"}`;

    const rKey = JSON.stringify(items.map((x) => [x.t, x.r && x.r.toNodeId]));
    if (rKey !== app.recKey) {
      app.recKey = rKey;
      $("recovList").innerHTML = items.length
        ? items
            .map((it) => {
              if (it.kind === "fo") {
                return `<div class="rec-entry">
                  <div class="rec-entry-head"><strong>Shadow Master Promotion</strong><span class="mono">${MS.fmtClock(it.t)}</span></div>
                  <p style="font-size:0.84rem;color:var(--ink-secondary)">${MS.esc(it.e.msg)}</p>
                </div>`;
              }
              const r = it.r;
              const from = nodeById(r.fromNodeId);
              const to = r.toNodeId ? nodeById(r.toNodeId) : null;
              return `<div class="rec-entry">
                <div class="rec-entry-head"><strong>Chunk #${r.chunkId} Rollback</strong><span class="mono">${MS.fmtClock(r.t)}</span></div>
                <div style="font-size:0.84rem;color:var(--ink-secondary)">${MS.esc(from ? from.name : r.fromNodeId)} → <strong style="color:var(--ink-primary)">${MS.esc(to ? to.name : "Queued")}</strong></div>
                <div class="rec-progress"><i style="width:${Math.min(100, r.savedPct || 0)}%"></i></div>
                <span class="mono" style="font-size:0.8125rem;color:var(--ink-secondary)">Checkpoint ${MS.fmtInt(r.checkpoint)} · ${(r.savedPct || 0).toFixed(0)}% work preserved</span>
              </div>`;
            })
            .join("")
        : '<p class="empty-state">No interruptions recorded. Click Stop on an active worker card during a run to observe checkpoint rollback.</p>';
    }

    const ev = s.events || [];
    const lKey = ev.length + ":" + (ev.length ? ev[ev.length - 1].t + ev[ev.length - 1].msg : "");
    if (lKey !== app.logKey) {
      app.logKey = lKey;
      $("eventLog").innerHTML = ev.length
        ? ev
            .slice()
            .reverse()
            .map((e) => `<li class="${e.level}"><time>${MS.fmtClock(e.t)}</time><span>${MS.esc(e.msg)}</span></li>`)
            .join("")
        : '<li class="info"><time>00:00.00</time><span>Cluster ready. Configure a target and click Start Recovery.</span></li>';
    }
  }

  /* ================================================================ BENCHMARKS (W10 + PAPER 1 + PAPER 4 + PAPER 5) */
  function buildTable(headers, rowsHtml) {
    const vars = headers
      .slice(1)
      .map((h, idx) => `--label-${idx + 2}:"${h.replace(/"/g, "")}"`)
      .join(";");
    const ths = headers.map((h) => `<th scope="col">${MS.esc(h)}</th>`).join("");
    return `<table style='${vars}'><thead><tr>${ths}</tr></thead><tbody>${rowsHtml}</tbody></table>`;
  }

  let benchRendered = false;
  async function renderBenchmarks() {
    if (benchRendered || !app.backend) return;
    const rawB = await app.backend.getBenchmarks();
    const B = Object.assign({}, MS.BENCHMARKS, rawB);
    benchRendered = true;

    // 1. W10 Core Scaling
    $("benchMachine").textContent = `${B.machine} · logarithmic scale (MH/s)`;
    const gpu = B.backends.find((b) => /GPU/.test(b.label));
    if (gpu) $("hlGpu").textContent = gpu.speedup.toFixed(1) + "×";
    $("hlWeak").textContent = B.weak[B.weak.length - 1].eff.toFixed(2) + "%";
    $("hlLb").textContent = B.heterogeneousLoadBalancePct.toFixed(2) + "%";

    $("chartBackends").innerHTML = MS.barChartLog(B.backends);
    const xs = B.strong.map((r) => r.n);
    $("chartStrong").innerHTML = MS.lineChart({
      xs,
      yMax: 8.5,
      yTicks: [0, 2, 4, 6, 8],
      yFmt: (v) => v + "×",
      xFmt: (v) => v + "T",
      aria: "Strong scaling speedup",
      series: [
        { values: xs, cls: "ideal", noDots: true },
        { values: B.strong.map((r) => r.speedup), cls: "teal", labels: B.strong.map((r) => r.speedup.toFixed(2) + "×") },
      ],
    });
    const wx = B.weak.map((r) => r.n);
    $("chartWeak").innerHTML = MS.lineChart({
      xs: wx,
      yMin: 80,
      yMax: 102,
      yTicks: [80, 85, 90, 95, 100],
      yFmt: (v) => v + "%",
      xFmt: (v) => v + (v === 1 ? " node" : " nodes"),
      aria: "Weak scaling efficiency",
      ref: { y: 90, label: "90% target" },
      series: [{ values: B.weak.map((r) => r.eff), cls: "indigo", labels: B.weak.map((r) => r.eff.toFixed(1) + "%") }],
    });

    let w10Rows = "";
    B.strong.forEach((r) => {
      w10Rows += `<tr class="${r.n === 6 ? "hi" : ""}"><th scope="row">Strong · CPU${r.n === 6 ? " (Anti-Choke)" : ""}</th><td>${r.n} ${r.n === 1 ? "thread" : "threads"}</td><td>2,000,000</td><td>${r.time.toFixed(4)}</td><td>${r.mhs.toFixed(2)} MH/s</td><td>${r.speedup.toFixed(2)}×</td><td>${r.eff.toFixed(2)}%</td></tr>`;
    });
    B.weak.forEach((r) => {
      w10Rows += `<tr><th scope="row">Weak · Cluster</th><td>${r.n} ${r.n === 1 ? "node" : "nodes"}</td><td>${MS.fmtInt(r.hashes)}</td><td>${r.time.toFixed(4)}</td><td>${r.mhs.toFixed(2)} MH/s</td><td>${r.n.toFixed(2)}×</td><td>${r.eff.toFixed(2)}%</td></tr>`;
    });
    if (gpu) {
      w10Rows += `<tr class="hi"><th scope="row">OpenCL GPU Offload</th><td>80 CU</td><td>10,000,000</td><td>—</td><td>${gpu.mhs.toFixed(2)} MH/s</td><td>${gpu.speedup.toFixed(1)}×</td><td>~2% CPU</td></tr>`;
    }
    $("benchTable").innerHTML = buildTable(
      ["Experiment", "Configuration", "Candidates", "Time (s)", "Throughput", "Speedup", "Efficiency"],
      w10Rows
    );

    // 2. Paper [1] Fault Tolerance
    const P1 = B.paper1;
    if (P1) {
      $("chartP1Fig8").innerHTML = MS.lineChart({
        xs: P1.nodes,
        yMin: 28,
        yMax: 108,
        yTicks: [40, 60, 80, 100],
        yFmt: (v) => v + "%",
        xFmt: (v) => v + (v === 1 ? " node" : " nodes"),
        aria: "Paper 1 Application Efficiency under failures",
        ref: { y: 85, label: "H2 >85%" },
        refAlign: "center",
        series: [
          { values: P1.fig8.full, cls: "ideal", noDots: true },
          { values: P1.fig8.pure, cls: "coral", labelDy: 16, labels: P1.fig8.pure.map((v) => v.toFixed(0) + "%") },
          { values: P1.fig8.hybrid, cls: "teal", labelDy: -10, labels: P1.fig8.hybrid.map((v) => v.toFixed(1) + "%") },
        ],
      });

      $("chartP1Fig9").innerHTML = MS.stackedBarH(
        P1.fig9.map((r) => ({
          label: r.label,
          totalLabel: r.useful.toFixed(1) + "% useful",
          parts: [
            { name: "Useful Work", value: r.useful, color: "var(--chart-done)" },
            { name: "Rollback", value: r.rollback, color: "var(--err-dot)" },
            { name: "Restore/Shrink", value: r.restore, color: "var(--chart-primary)" },
            { name: "Checkpoint", value: r.ckpt, color: "var(--warn-dot)" },
          ],
        })),
        {
          max: 118,
          aria: "Execution time breakdown at 5 nodes",
          legend: [
            { name: "Useful", color: "var(--chart-done)" },
            { name: "Rollback", color: "var(--err-dot)" },
            { name: "Restore", color: "var(--chart-primary)" },
            { name: "Ckpt", color: "var(--warn-dot)" },
          ],
        }
      );

      const p1Rows = P1.youngDaly
        .map(
          (r) =>
            `<tr><th scope="row">${MS.esc(r.laptop)}</th><td>3,819.4 ms</td><td>${r.c1.toFixed(2)} ms</td><td>${r.tau1.toFixed(1)} ms</td><td>763.9 ms</td><td>${r.c5.toFixed(2)} ms</td><td>${r.tau5.toFixed(1)} ms</td></tr>`
        )
        .join("");
      $("tableP1").innerHTML = buildTable(
        ["Teammate Node", "1-Node MTBF", "1-Node Ckpt (C)", "1-Node Optimal Tau", "5-Node MTBF", "5-Node Ckpt (C)", "5-Node Optimal Tau"],
        p1Rows
      );
    }

    // 3. Paper [4] Adaptive Runtime
    const P4 = B.paper4;
    if (P4) {
      $("chartP4Lb").innerHTML = MS.lineChart({
        xs: P4.lb.pes,
        yMin: 0,
        yMax: 640,
        yTicks: [0, 200, 400, 600],
        yFmt: (v) => v + "ms",
        xFmt: (v) => v + " PEs",
        aria: "Rate-aware load balancing vs static split",
        series: [
          { values: P4.lb.noLb, cls: "coral", labels: P4.lb.noLb.map((v) => v.toFixed(0) + "ms") },
          { values: P4.lb.rateAware, cls: "teal", labels: P4.lb.rateAware.map((v) => v.toFixed(1) + "ms") },
        ],
      });

      $("chartP4Modes").innerHTML = MS.stackedBarH(
        P4.modes.map((m) => ({
          label: m.label,
          totalLabel: m.total.toFixed(1) + " ms",
          parts: [
            { name: "Restart", value: m.restart, color: "var(--err-dot)" },
            { name: "Load Balance", value: m.lb, color: "var(--chart-primary)" },
            { name: "Checkpoint", value: m.ckpt, color: "var(--warn-dot)" },
            { name: "Restore", value: m.restore, color: "var(--chart-done)" },
          ],
        })),
        {
          max: 100,
          aria: "Interruption recovery modes overhead",
          legend: [
            { name: "Restart", color: "var(--err-dot)" },
            { name: "Rebalance", color: "var(--chart-primary)" },
            { name: "Ckpt", color: "var(--warn-dot)" },
          ],
        }
      );

      $("chartP4Int").innerHTML = MS.lineChart({
        xs: P4.interruptions.counts,
        yMin: 300,
        yMax: 640,
        yTicks: [300, 400, 500, 600],
        yFmt: (v) => v + "ms",
        xFmt: (v) => v + (v === 1 ? " crash" : " crashes"),
        aria: "Job time across interruptions",
        series: [
          { values: P4.interruptions.withoutReb, cls: "coral", labelDy: -10, labels: P4.interruptions.withoutReb.map((v) => v.toFixed(0) + "ms") },
          { values: P4.interruptions.withReb, cls: "indigo", labelDy: 16, labels: P4.interruptions.withReb.map((v, i) => (i === 0 ? "" : v.toFixed(0) + "ms")) },
        ],
      });

      const odfRows = P4.odf
        .map(
          (r) =>
            `<tr><th scope="row">${MS.esc(r.laptop)}</th><td>${r.odf1.toFixed(1)} ms</td><td>${r.odf4.toFixed(1)} ms</td><td>${r.odf16.toFixed(1)} ms</td><td>${r.odf64.toFixed(1)} ms</td></tr>`
        )
        .join("");
      $("tableP4Odf").innerHTML = buildTable(
        ["Laptop", "ODF = 1", "ODF = 4", "ODF = 16", "ODF = 64"],
        odfRows
      );

      const fleetRows = P4.fleet
        .map(
          (r) =>
            `<tr class="${r.mhs > 250 ? "hi" : ""}"><th scope="row">${MS.esc(r.laptop)}</th><td>${MS.esc(r.device)}</td><td>${r.mhs.toFixed(2)} MH/s</td><td>${r.cpuMhs.toFixed(2)} MH/s</td><td>${(r.mhs / r.cpuMhs).toFixed(1)}×</td></tr>`
        )
        .join("");
      $("tableP4Fleet").innerHTML = buildTable(
        ["Teammate Node", "GPU Accelerator", "OpenCL GPU Speed", "Multi-Core CPU Speed", "GPU vs CPU Gain"],
        fleetRows
      );
    }

    // 4. Paper [5] Macro-Period State Decoder
    const P5 = B.paper5;
    if (P5) {
      $("chartP5Bars").innerHTML = MS.pairedBarH(
        P5.laptops.map((r) => ({
          label: r.laptop,
          a: r.naiveMops,
          b: r.paper5Mops,
          badge: `${r.speedup.toFixed(2)}× speedup`,
        })),
        { unit: "M/s", aria: "Naive division vs Paper 5 state decoder" }
      );

      const p5Rows = P5.laptops
        .map(
          (r) =>
            `<tr class="${r.speedup >= 2.5 ? "hi" : ""}"><th scope="row">${MS.esc(r.laptop)}</th><td>${r.naiveMops.toFixed(1)} M/s</td><td>25,000,000</td><td>${r.paper5Mops.toFixed(1)} M/s</td><td>385</td><td>${r.speedup.toFixed(2)}×</td></tr>`
        )
        .join("");
      $("tableP5").innerHTML = buildTable(
        ["Teammate Node", "Naive (/36 Every Step)", "Naive Divisions (5M)", "Paper [5] Odometer", "Paper [5] Divisions (5M)", "Speedup"],
        p5Rows
      );
    }
  }

  /* ================================================================ RESULT MODAL */
  function showRecoveredModal(job) {
    const r = job.result;
    $("rIdx").textContent = MS.fmtInt(r.index);
    $("rNode").textContent = r.nodeName || r.nodeId;
    $("rTime").textContent = MS.fmtDuration(r.elapsedMs);
    $("rHashes").textContent = r.hashesComputed ? MS.fmtCompact(r.hashesComputed) : "—";
    $("rHash").textContent = `SHA-256("${r.password}") = ${job.targetHash}`;
    if (!resultDialog.open) resultDialog.showModal();

    const el = $("rPw");
    const target = r.password;
    const t0 = performance.now();
    const lockAt = (i) => 380 + i * 85;
    clearInterval(app.scrambleTimer);
    app.scrambleTimer = setInterval(() => {
      const dt = performance.now() - t0;
      let out = "";
      for (let i = 0; i < target.length; i++) {
        out += dt > lockAt(i) ? target[i] : MS.CHARSET[Math.floor(Math.random() * 36)];
      }
      el.textContent = out;
      if (dt > lockAt(target.length - 1)) {
        clearInterval(app.scrambleTimer);
        el.textContent = target;
      }
    }, 40);
  }

  /* ================================================================ MAIN LOOP */
  function render() {
    const s = app.snap;
    if (!s) return;
    renderMetrics(s);
    renderFleet(s);
    renderCharts(s);
    renderActivity(s);
    if (!lenInput.matches(":active")) updateKeyspacePreview();

    if (s.job.status === "found" && s.job.result) {
      const key = `${s.job.targetHash}:${s.job.result.index}:${s.job.result.elapsedMs}`;
      if (app.resultShown !== key) {
        app.resultShown = key;
        showRecoveredModal(s.job);
      }
    }
  }

  function updateConnIndicator(err) {
    const dot = $("connDot");
    const lbl = $("connLabel");
    const sub = $("connSub");
    if (err) {
      dot.className = "status-dot err";
      lbl.textContent = "Master Unreachable";
      sub.textContent = "Click to configure connection";
      return;
    }
    const live = isLive();
    dot.className = "status-dot " + (live ? "live" : "demo");
    lbl.textContent = live ? "Live Cluster" : "Simulator Mode";
    sub.textContent = live ? app.backend.base.replace(/^https?:\/\//, "") : "5-node simulator";
  }

  let errStreak = 0;
  async function refresh() {
    if (!app.backend) return;
    try {
      app.snap = await app.backend.getState();
      errStreak = 0;
      updateConnIndicator(null);
      render();
    } catch (e) {
      errStreak++;
      if (errStreak === 3) toast(e.message, "err");
      updateConnIndicator(e);
    }
  }

  async function boot() {
    clearInterval(app.pollTimer);
    if (app.backend) app.backend.disconnect();
    Object.assign(app, { hbSeen: {}, fleetKey: "", recKey: "", logKey: "", resultShown: "" });
    benchRendered = false;

    try {
      app.backend = await MS.createBackend();
    } catch (e) {
      toast(e.message + " — switched to Simulator.", "err");
      app.backend = e.fallback;
    }
    await app.backend.connect();

    enforceValidChunkSize(+lenInput.value);
    syncRangeProgress();

    if (!testPw.value && !hashInput.value) {
      activateTargetTab($("tab-test"), false);
      $("randPwBtn").click();
    }

    await refresh();
    await updateTarget();
    app.pollTimer = setInterval(refresh, isLive() ? 500 : 200);
    if (!$("view-analytics").hidden) renderBenchmarks();
  }

  if (!MS.sha256SelfTest()) toast("SHA-256 self-test failed!", "err");
  boot();
})();
