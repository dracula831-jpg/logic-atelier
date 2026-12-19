// ==========================================================================
// 邏輯工坊：思維解密室 - 遊戲主邏輯 (app.js)
// ==========================================================================
(function () {
  "use strict";

  const QUESTION_BANK = window.LOGIC_QUESTION_BANK || {};
  const GUIDE_CARDS = window.LOGIC_GUIDE_CARDS || [];

  // =========================================================================
  // 1. Web Audio API 合成音效模組
  // =========================================================================
  let audioCtx = null;
  let soundEnabled = true;

  function ensureAudio() {
    if (!soundEnabled) return null;
    if (!audioCtx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (Ctx) audioCtx = new Ctx();
    }
    if (audioCtx && audioCtx.state === "suspended") {
      audioCtx.resume().catch(() => {});
    }
    return audioCtx;
  }

  function playTone(freq, duration, type = "sine", gainVal = 0.08, delay = 0) {
    const ctx = ensureAudio();
    if (!ctx) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, ctx.currentTime + delay);
    gain.gain.setValueAtTime(0.001, ctx.currentTime + delay);
    gain.gain.exponentialRampToValueAtTime(gainVal, ctx.currentTime + delay + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + delay + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(ctx.currentTime + delay);
    osc.stop(ctx.currentTime + delay + duration + 0.02);
  }

  const SFX = {
    tap: () => playTone(520, 0.06, "triangle", 0.05),
    flip: () => playTone(680, 0.08, "sine", 0.05),
    correct: () => {
      playTone(523.25, 0.14, "triangle", 0.09, 0);
      playTone(659.25, 0.14, "triangle", 0.09, 0.09);
      playTone(783.99, 0.22, "triangle", 0.1, 0.18);
    },
    wrong: () => {
      playTone(240, 0.16, "sawtooth", 0.05, 0);
      playTone(190, 0.22, "sawtooth", 0.05, 0.12);
    },
    win: () => {
      [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => playTone(f, 0.2, "triangle", 0.09, i * 0.1));
    }
  };

  // =========================================================================
  // 2. 狀態管理與本機儲存
  // =========================================================================
  const STORAGE_KEY = "logic_atelier_state_v2";
  const MODE_LABELS = {
    detective: "🕵️ 真假偵探社",
    conditional: "🃏 若 P 則 Q 實驗室",
    syllogism: "⭕ 文氏圖與三段論法庭",
    fallacy: "🚨 謬誤抓漏大作戰"
  };

  const state = {
    track: "kids",
    xp: 0,
    solvedIds: new Set(),
    view: "lobby",
    currentMode: "detective",
    literacyOnly: false,
    qList: [],
    qIndex: 0,
    sessionScore: 0,
    sessionCorrect: 0,
    combo: 0,
    maxCombo: 0,
    locked: false,
    scratchMarks: {},
    selectedWasonCards: new Set(),
    guideFilter: "all",
    guideSearch: "",
    guideReturnView: "lobby"
  };

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (parsed.track === "kids" || parsed.track === "adult") state.track = parsed.track;
      if (typeof parsed.xp === "number") state.xp = parsed.xp;
      if (Array.isArray(parsed.solvedIds)) state.solvedIds = new Set(parsed.solvedIds);
      if (typeof parsed.soundEnabled === "boolean") soundEnabled = parsed.soundEnabled;
    } catch (e) {
      // ignore storage failure in restricted iframe
    }
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        track: state.track,
        xp: state.xp,
        solvedIds: Array.from(state.solvedIds),
        soundEnabled
      }));
    } catch (e) {
      // ignore storage failure
    }
  }

  function showToast(msg) {
    const el = document.getElementById("toast");
    el.textContent = msg;
    el.classList.remove("hidden");
    el.classList.add("toast-enter");
    clearTimeout(showToast._timer);
    showToast._timer = setTimeout(() => {
      el.classList.add("hidden");
      el.classList.remove("toast-enter");
    }, 2200);
  }

  // =========================================================================
  // 3. 頂部與大廳 UI 更新
  // =========================================================================
  function updateGlobalUI() {
    const btnKids = document.getElementById("btn-track-kids");
    const btnAdult = document.getElementById("btn-track-adult");
    if (state.track === "kids") {
      btnKids.className = "px-3 py-1.5 rounded-lg text-xs sm:text-sm font-bold transition bg-teal-600 text-white shadow-xs";
      btnAdult.className = "px-3 py-1.5 rounded-lg text-xs sm:text-sm font-bold transition text-slate-600 hover:text-slate-900";
      document.getElementById("hero-track-badge").textContent = "🌱 目前模式：國小中高年級（含 108 課綱長文素養題）";
    } else {
      btnAdult.className = "px-3 py-1.5 rounded-lg text-xs sm:text-sm font-bold transition bg-indigo-600 text-white shadow-xs";
      btnKids.className = "px-3 py-1.5 rounded-lg text-xs sm:text-sm font-bold transition text-slate-600 hover:text-slate-900";
      document.getElementById("hero-track-badge").textContent = "🧠 目前模式：大人進階（形式邏輯 × 職場／法規／臨床素養題）";
    }

    const litBtn = document.getElementById("btn-literacy-filter");
    if (litBtn) {
      litBtn.className = state.literacyOnly
        ? "px-3 py-1.5 rounded-xl text-xs font-extrabold bg-amber-500 text-white border border-amber-600 shadow-xs transition"
        : "px-3 py-1.5 rounded-xl text-xs font-bold bg-white text-slate-700 border border-slate-200 hover:bg-amber-50 transition";
      litBtn.textContent = state.literacyOnly ? "📘 僅挑戰長文素養題：開啟" : "📘 只練長文素養題";
    }

    document.getElementById("btn-sound-toggle").textContent = soundEnabled ? "🔊" : "🔇";

    const ranks = [
      "好奇觀察家",
      "線索推理員",
      "命題建築師",
      "謬誤終結者",
      "演繹法審判長",
      "亞里斯多德大師"
    ];
    const level = Math.floor(state.xp / 150) + 1;
    const pct = Math.min(100, Math.round(((state.xp % 150) / 150) * 100));
    const rankName = ranks[Math.min(level - 1, ranks.length - 1)];
    document.getElementById("player-rank").textContent = `Lv.${level} ${rankName}`;
    document.getElementById("xp-bar").style.width = `${pct}%`;
    document.getElementById("total-xp").textContent = state.xp;

    let totalTrackQuestions = 0;
    let totalTrackSolved = 0;
    ["detective", "conditional", "syllogism", "fallacy"].forEach((m) => {
      const fullList = (QUESTION_BANK[m] && QUESTION_BANK[m][state.track]) || [];
      const list = state.literacyOnly ? fullList.filter((q) => q.isLiteracy) : fullList;
      const solved = list.filter((q) => state.solvedIds.has(q.id)).length;
      totalTrackQuestions += list.length;
      totalTrackSolved += solved;
      const badge = document.getElementById(`badge-${m}`);
      if (badge) {
        badge.textContent = `${solved} / ${list.length} 完成`;
        badge.className = solved === list.length && list.length > 0
          ? "mono text-xs font-bold px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-800"
          : "mono text-xs font-bold px-2.5 py-1 rounded-full bg-slate-100 text-slate-600";
      }
    });

    document.getElementById("lobby-solved-count").textContent = `${totalTrackSolved} / ${totalTrackQuestions}`;
    const solvedPct = totalTrackQuestions > 0 ? Math.round((totalTrackSolved / totalTrackQuestions) * 100) : 0;
    document.getElementById("lobby-solved-bar").style.width = `${solvedPct}%`;
  }

  function switchView(viewName) {
    state.view = viewName;
    document.querySelectorAll(".view-section").forEach((el) => el.classList.remove("active"));
    const target = document.getElementById(`view-${viewName}`);
    if (target) target.classList.add("active");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  // =========================================================================
  // 4. SVG 文氏圖產生器
  // =========================================================================
  function buildVennSVG(type, labels, revealed) {
    const { a, b, c } = labels;
    const revOpacity = revealed ? "1" : "0.22";
    const counterStroke = revealed ? "#e11d48" : "#94a3b8";

    if (type === "nested") {
      return `
        <svg viewBox="0 0 360 210" class="w-full max-w-md mx-auto h-auto">
          <ellipse cx="180" cy="105" rx="150" ry="88" fill="#eef2ff" stroke="#4338ca" stroke-width="2.5"/>
          <text x="180" y="38" text-anchor="middle" font-size="13" font-weight="800" fill="#312e81">${c}</text>
          <ellipse cx="180" cy="118" rx="104" ry="60" fill="#ccfbf1" stroke="#0f766e" stroke-width="2.5"/>
          <text x="180" y="78" text-anchor="middle" font-size="13" font-weight="800" fill="#115e59">${b}</text>
          <ellipse cx="180" cy="130" rx="58" ry="32" fill="#fef3c7" stroke="#d97706" stroke-width="2.5"/>
          <text x="180" y="135" text-anchor="middle" font-size="13" font-weight="900" fill="#92400e">${a}</text>
        </svg>`;
    }

    if (type === "outside-sub") {
      return `
        <svg viewBox="0 0 360 210" class="w-full max-w-md mx-auto h-auto">
          <ellipse cx="180" cy="105" rx="148" ry="86" fill="#eef2ff" stroke="#4338ca" stroke-width="2.5"/>
          <text x="180" y="38" text-anchor="middle" font-size="13" font-weight="800" fill="#312e81">${b}</text>
          <ellipse cx="122" cy="118" rx="64" ry="44" fill="#ccfbf1" stroke="#0f766e" stroke-width="2.5"/>
          <text x="122" y="123" text-anchor="middle" font-size="13" font-weight="900" fill="#115e59">${a}</text>
          <g opacity="${revOpacity}">
            <circle cx="252" cy="118" r="16" fill="#ffe4e6" stroke="${counterStroke}" stroke-width="2.5" stroke-dasharray="4 3"/>
            <text x="252" y="152" text-anchor="middle" font-size="12" font-weight="800" fill="${counterStroke}">${c}（可能在圈外）</text>
          </g>
        </svg>`;
    }

    if (type === "disjoint-sub") {
      return `
        <svg viewBox="0 0 360 210" class="w-full max-w-md mx-auto h-auto">
          <ellipse cx="108" cy="108" rx="88" ry="72" fill="#eef2ff" stroke="#4338ca" stroke-width="2.5"/>
          <text x="108" y="58" text-anchor="middle" font-size="13" font-weight="800" fill="#312e81">${b}</text>
          <ellipse cx="108" cy="122" rx="52" ry="34" fill="#ccfbf1" stroke="#0f766e" stroke-width="2.5"/>
          <text x="108" y="127" text-anchor="middle" font-size="13" font-weight="900" fill="#115e59">${a}</text>
          <ellipse cx="282" cy="108" rx="64" ry="56" fill="#fff1f2" stroke="#e11d48" stroke-width="2.5"/>
          <text x="282" y="113" text-anchor="middle" font-size="13" font-weight="900" fill="#9f1239">${c}</text>
          <text x="206" y="113" text-anchor="middle" font-size="14" font-weight="900" fill="#64748b">≠</text>
        </svg>`;
    }

    if (type === "partial-miss") {
      return `
        <svg viewBox="0 0 360 210" class="w-full max-w-md mx-auto h-auto">
          <circle cx="132" cy="108" r="74" fill="#ccfbf1" fill-opacity="0.7" stroke="#0f766e" stroke-width="2.5"/>
          <circle cx="228" cy="108" r="74" fill="#eef2ff" fill-opacity="0.7" stroke="#4338ca" stroke-width="2.5"/>
          <text x="102" y="64" text-anchor="middle" font-size="13" font-weight="900" fill="#115e59">${a}</text>
          <text x="256" y="64" text-anchor="middle" font-size="13" font-weight="900" fill="#312e81">${b}</text>
          <text x="180" y="112" text-anchor="middle" font-size="11" font-weight="700" fill="#334155">有些交集</text>
          <g opacity="${revOpacity}">
            <circle cx="96" cy="126" r="14" fill="#ffe4e6" stroke="${counterStroke}" stroke-width="2.5" stroke-dasharray="4 3"/>
            <text x="96" y="156" text-anchor="middle" font-size="11" font-weight="800" fill="${counterStroke}">${c}</text>
          </g>
        </svg>`;
    }

    if (type === "outside-big") {
      return `
        <svg viewBox="0 0 360 210" class="w-full max-w-md mx-auto h-auto">
          <ellipse cx="142" cy="106" rx="112" ry="74" fill="#eef2ff" stroke="#4338ca" stroke-width="2.5"/>
          <text x="142" y="54" text-anchor="middle" font-size="13" font-weight="800" fill="#312e81">${b}</text>
          <ellipse cx="142" cy="120" rx="60" ry="38" fill="#ccfbf1" stroke="#0f766e" stroke-width="2.5"/>
          <text x="142" y="125" text-anchor="middle" font-size="13" font-weight="900" fill="#115e59">${a}</text>
          <circle cx="304" cy="106" r="24" fill="#fef3c7" stroke="#d97706" stroke-width="2.5"/>
          <text x="304" y="110" text-anchor="middle" font-size="11" font-weight="900" fill="#92400e">${c}</text>
        </svg>`;
    }

    if (type === "disjoint-inside") {
      return `
        <svg viewBox="0 0 360 210" class="w-full max-w-md mx-auto h-auto">
          <ellipse cx="180" cy="105" rx="152" ry="86" fill="#eef2ff" stroke="#4338ca" stroke-width="2.5"/>
          <text x="180" y="38" text-anchor="middle" font-size="13" font-weight="800" fill="#312e81">${b}</text>
          <ellipse cx="110" cy="116" rx="56" ry="38" fill="#ccfbf1" stroke="#0f766e" stroke-width="2.5"/>
          <text x="110" y="121" text-anchor="middle" font-size="12" font-weight="900" fill="#115e59">${a}</text>
          <ellipse cx="268" cy="116" rx="66" ry="42" fill="#ffe4e6" fill-opacity="0.75" stroke="${counterStroke}" stroke-width="2.5" stroke-dasharray="${revealed ? '0' : '5 4'}"/>
          <text x="268" y="121" text-anchor="middle" font-size="12" font-weight="900" fill="#9f1239">${c}</text>
        </svg>`;
    }

    if (type === "ferio") {
      return `
        <svg viewBox="0 0 360 210" class="w-full max-w-md mx-auto h-auto">
          <circle cx="96" cy="108" r="64" fill="#fef3c7" fill-opacity="0.75" stroke="#d97706" stroke-width="2.5"/>
          <circle cx="176" cy="108" r="64" fill="#ffe4e6" fill-opacity="0.75" stroke="#e11d48" stroke-width="2.5"/>
          <circle cx="294" cy="108" r="52" fill="#ccfbf1" stroke="#0f766e" stroke-width="2.5"/>
          <text x="72" y="68" text-anchor="middle" font-size="12" font-weight="900" fill="#92400e">${a}</text>
          <text x="188" y="68" text-anchor="middle" font-size="12" font-weight="900" fill="#9f1239">${b}</text>
          <text x="294" y="112" text-anchor="middle" font-size="12" font-weight="900" fill="#115e59">${c}</text>
          <circle cx="136" cy="112" r="8" fill="#e11d48" opacity="${revOpacity}"/>
        </svg>`;
    }

    return `
      <svg viewBox="0 0 360 210" class="w-full max-w-md mx-auto h-auto">
        <ellipse cx="218" cy="106" rx="120" ry="80" fill="#eef2ff" stroke="#4338ca" stroke-width="2.5"/>
        <text x="236" y="46" text-anchor="middle" font-size="12" font-weight="800" fill="#312e81">${c}</text>
        <ellipse cx="204" cy="116" rx="74" ry="48" fill="#ccfbf1" stroke="#0f766e" stroke-width="2.5"/>
        <text x="218" y="120" text-anchor="middle" font-size="12" font-weight="900" fill="#115e59">${b}</text>
        <circle cx="108" cy="116" r="62" fill="#fef3c7" fill-opacity="0.72" stroke="#d97706" stroke-width="2.5"/>
        <text x="86" y="120" text-anchor="middle" font-size="12" font-weight="900" fill="#92400e">${a}</text>
        <circle cx="150" cy="116" r="7" fill="#0f766e" opacity="${revOpacity}"/>
      </svg>`;
  }

  // =========================================================================
  // 5. 開始與渲染關卡
  // =========================================================================
  function startMode(mode) {
    SFX.tap();
    state.currentMode = mode;
    const fullList = (QUESTION_BANK[mode] && QUESTION_BANK[mode][state.track]) || [];
    state.qList = state.literacyOnly ? fullList.filter((q) => q.isLiteracy) : [...fullList];
    state.qIndex = 0;
    state.sessionScore = 0;
    state.sessionCorrect = 0;
    state.combo = 0;
    state.maxCombo = 0;
    switchView("play");
    renderCurrentQuestion();
  }

  function renderCurrentQuestion() {
    const total = state.qList.length;
    if (state.qIndex >= total) {
      showResult();
      return;
    }

    state.locked = false;
    state.scratchMarks = {};
    state.selectedWasonCards = new Set();

    const q = state.qList[state.qIndex];

    document.getElementById("play-mode-label").textContent = MODE_LABELS[state.currentMode];
    document.getElementById("play-progress-text").textContent = `第 ${state.qIndex + 1} / ${total} 題`;
    document.getElementById("play-progress-bar").style.width = `${(state.qIndex / total) * 100}%`;
    document.getElementById("play-score").textContent = state.sessionScore;

    const comboEl = document.getElementById("play-combo-badge");
    if (state.combo >= 2) {
      comboEl.textContent = `🔥 ${state.combo} 連勝`;
      comboEl.classList.remove("hidden");
    } else {
      comboEl.classList.add("hidden");
    }

    const trackPill = document.getElementById("q-track-pill");
    if (state.track === "kids") {
      trackPill.textContent = "🌱 國小中高年級";
      trackPill.className = "px-2.5 py-1 rounded-full text-xs font-bold bg-teal-50 text-teal-800 border border-teal-200";
    } else {
      trackPill.textContent = "🧠 大人進階";
      trackPill.className = "px-2.5 py-1 rounded-full text-xs font-bold bg-indigo-50 text-indigo-800 border border-indigo-200";
    }

    const litPill = document.getElementById("q-literacy-pill");
    if (litPill) litPill.classList.toggle("hidden", !q.isLiteracy);

    document.getElementById("q-tag-pill").textContent = q.tag;
    const logicPill = document.getElementById("q-logic-pill");
    if (logicPill) {
      logicPill.textContent = "🧭 使用邏輯：作答後揭曉";
      logicPill.disabled = true;
      logicPill.dataset.guideId = "";
      logicPill.className = "px-2.5 py-1 rounded-full text-xs font-bold bg-slate-100 text-slate-500 border border-slate-200 cursor-default transition";
    }
    document.getElementById("q-title").textContent = q.title;

    const scenarioEl = document.getElementById("q-scenario");
    if (q.scenario) {
      scenarioEl.textContent = q.scenario;
      scenarioEl.classList.remove("hidden");
      scenarioEl.className = q.isLiteracy
        ? "literacy-passage rounded-2xl p-4 sm:p-5 text-sm sm:text-base text-slate-800 leading-relaxed mb-5 shadow-xs border border-slate-200/80"
        : "text-sm sm:text-base text-slate-700 leading-relaxed mb-4";
    } else {
      scenarioEl.textContent = "";
      scenarioEl.classList.add("hidden");
    }

    const hintBox = document.getElementById("q-hint-box");
    hintBox.classList.add("hidden");
    document.getElementById("q-hint-text").textContent = q.hint;

    document.getElementById("q-question").textContent = q.question;

    const feedbackEl = document.getElementById("q-feedback");
    feedbackEl.classList.add("hidden");
    feedbackEl.innerHTML = "";

    const stageEl = document.getElementById("q-stage");
    const controlsEl = document.getElementById("q-controls");
    stageEl.innerHTML = "";
    controlsEl.innerHTML = "";

    if (state.currentMode === "detective") {
      renderDetectiveStage(q, stageEl, controlsEl);
    } else if (state.currentMode === "conditional") {
      renderConditionalStage(q, stageEl, controlsEl);
    } else if (state.currentMode === "syllogism") {
      renderSyllogismStage(q, stageEl, controlsEl);
    } else if (state.currentMode === "fallacy") {
      renderFallacyStage(q, stageEl, controlsEl);
    }
  }

  function renderDetectiveStage(q, stageEl, controlsEl) {
    const header = document.createElement("div");
    header.className = "flex flex-wrap items-center justify-between gap-2 mb-3";
    header.innerHTML = `
      <span class="inline-flex items-center px-3 py-1 rounded-lg bg-slate-900 text-amber-300 text-xs font-bold">${q.ruleBadge}</span>
      <span class="text-xs text-slate-500">📝 可點擊角色右側「假設真／假」做草稿推演</span>
    `;
    stageEl.appendChild(header);

    const grid = document.createElement("div");
    grid.className = "grid grid-cols-1 md:grid-cols-2 gap-3";

    q.characters.forEach((ch, idx) => {
      state.scratchMarks[idx] = "none";
      const card = document.createElement("div");
      card.className = "rounded-2xl border border-slate-200 bg-slate-50/80 p-3.5 flex items-start gap-3 transition";
      card.id = `char-card-${idx}`;
      card.innerHTML = `
        <div class="w-11 h-11 rounded-xl flex items-center justify-center text-2xl shrink-0 bg-white border border-slate-200 shadow-xs">${ch.avatar}</div>
        <div class="flex-1 min-w-0">
          <div class="flex items-center justify-between gap-2 mb-1">
            <strong class="text-sm font-black text-slate-900">${ch.name}</strong>
            <button type="button" data-scratch-idx="${idx}" class="scratch-btn px-2 py-0.5 rounded-md text-[11px] font-bold border border-slate-300 bg-white text-slate-500 hover:bg-slate-100 transition">
              草稿：未標記
            </button>
          </div>
          <p class="text-sm font-medium text-slate-800 bg-white rounded-xl px-3 py-2 border border-slate-200/80">「${ch.speech}」</p>
        </div>
      `;
      grid.appendChild(card);
    });
    stageEl.appendChild(grid);

    grid.querySelectorAll(".scratch-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        SFX.tap();
        const idx = btn.dataset.scratchIdx;
        const cur = state.scratchMarks[idx];
        const next = cur === "none" ? "true" : cur === "true" ? "false" : "none";
        state.scratchMarks[idx] = next;
        const cardEl = document.getElementById(`char-card-${idx}`);
        if (next === "true") {
          btn.textContent = "假設：✓ 真話";
          btn.className = "scratch-btn px-2 py-0.5 rounded-md text-[11px] font-bold border border-emerald-400 bg-emerald-50 text-emerald-700";
          cardEl.className = "rounded-2xl border-2 border-emerald-300 bg-emerald-50/40 p-3.5 flex items-start gap-3 transition";
        } else if (next === "false") {
          btn.textContent = "假設：✗ 說謊";
          btn.className = "scratch-btn px-2 py-0.5 rounded-md text-[11px] font-bold border border-rose-400 bg-rose-50 text-rose-700";
          cardEl.className = "rounded-2xl border-2 border-rose-300 bg-rose-50/40 p-3.5 flex items-start gap-3 transition";
        } else {
          btn.textContent = "草稿：未標記";
          btn.className = "scratch-btn px-2 py-0.5 rounded-md text-[11px] font-bold border border-slate-300 bg-white text-slate-500 hover:bg-slate-100";
          cardEl.className = "rounded-2xl border border-slate-200 bg-slate-50/80 p-3.5 flex items-start gap-3 transition";
        }
      });
    });

    renderOptionButtons(q, controlsEl);
  }

  function renderConditionalStage(q, stageEl, controlsEl) {
    const ruleBanner = document.createElement("div");
    ruleBanner.className = "rounded-2xl bg-slate-900 text-white px-4 py-3.5 mb-4 text-center";
    ruleBanner.innerHTML = `
      <div class="text-[11px] uppercase tracking-wider text-amber-300 font-bold mb-0.5">邏輯規則</div>
      <div class="text-base sm:text-lg font-black">${q.ruleDisplay}</div>
    `;
    stageEl.appendChild(ruleBanner);

    if (q.type === "wason") {
      const cardGrid = document.createElement("div");
      cardGrid.className = "grid grid-cols-2 sm:grid-cols-4 gap-3";
      q.cards.forEach((c) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.dataset.cardId = c.id;
        btn.className = `wason-card rounded-2xl border-2 p-4 text-center flex flex-col items-center justify-center min-h-[120px] shadow-xs ${c.tone}`;
        btn.innerHTML = `
          <div class="text-lg sm:text-xl font-black mb-1.5">${c.label}</div>
          <div class="text-xs opacity-75 font-semibold">${c.sub}</div>
          <div class="mt-2 text-[11px] font-bold px-2 py-0.5 rounded-full bg-white/80 text-slate-600 card-status-pill">點擊選擇</div>
        `;
        btn.addEventListener("click", () => {
          if (state.locked) return;
          SFX.flip();
          if (state.selectedWasonCards.has(c.id)) {
            state.selectedWasonCards.delete(c.id);
            btn.classList.remove("selected");
            btn.querySelector(".card-status-pill").textContent = "點擊選擇";
          } else {
            state.selectedWasonCards.add(c.id);
            btn.classList.add("selected");
            btn.querySelector(".card-status-pill").textContent = "✓ 要翻這張";
          }
        });
        cardGrid.appendChild(btn);
      });
      stageEl.appendChild(cardGrid);

      const submitBtn = document.createElement("button");
      submitBtn.type = "button";
      submitBtn.id = "btn-submit-wason";
      submitBtn.className = "w-full sm:w-auto px-6 py-3 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-extrabold text-sm shadow-sm transition";
      submitBtn.textContent = "🔍 翻開選中的卡片並驗證";
      submitBtn.addEventListener("click", () => handleWasonSubmit(q, cardGrid, submitBtn));
      controlsEl.appendChild(submitBtn);
    } else {
      const box = document.createElement("div");
      box.className = "grid grid-cols-1 sm:grid-cols-2 gap-3";
      box.innerHTML = `
        <div class="rounded-2xl bg-teal-50 border border-teal-200 p-4">
          <div class="text-xs font-bold text-teal-700 mb-1">📌 已知事實</div>
          <div class="text-sm sm:text-base font-bold text-slate-900">${q.factDisplay}</div>
        </div>
        <div class="rounded-2xl bg-indigo-50 border border-indigo-200 p-4">
          <div class="text-xs font-bold text-indigo-700 mb-1">❓ 待檢驗推論</div>
          <div class="text-sm sm:text-base font-bold text-slate-900">${q.conclusionDisplay}</div>
        </div>
      `;
      stageEl.appendChild(box);
      renderOptionButtons(q, controlsEl);
    }
  }

  function handleWasonSubmit(q, cardGrid, submitBtn) {
    if (state.locked) return;
    if (state.selectedWasonCards.size === 0) {
      showToast("請至少先選擇 1 張要翻開的卡片！");
      return;
    }
    state.locked = true;
    submitBtn.disabled = true;
    submitBtn.classList.add("opacity-50", "cursor-not-allowed");

    const correctSet = new Set(q.correctCards);
    const isAllCorrect =
      state.selectedWasonCards.size === correctSet.size &&
      [...correctSet].every((id) => state.selectedWasonCards.has(id));

    cardGrid.querySelectorAll(".wason-card").forEach((btn) => {
      btn.classList.add("locked");
      const id = btn.dataset.cardId;
      const picked = state.selectedWasonCards.has(id);
      const shouldPick = correctSet.has(id);
      const pill = btn.querySelector(".card-status-pill");
      btn.classList.remove("selected");

      if (picked && shouldPick) {
        btn.classList.add("result-correct");
        pill.textContent = "✅ 必翻正確";
      } else if (picked && !shouldPick) {
        btn.classList.add("result-wrong");
        pill.textContent = "❌ 不需要翻";
      } else if (!picked && shouldPick) {
        btn.classList.add("result-missed");
        pill.textContent = "⚠️ 漏翻了這張";
      } else {
        pill.textContent = "不用翻";
      }
    });

    finalizeAnswer(isAllCorrect, q);
  }

  function renderSyllogismStage(q, stageEl, controlsEl) {
    const layout = document.createElement("div");
    layout.className = "grid grid-cols-1 md:grid-cols-2 gap-4 items-center";
    layout.innerHTML = `
      <div class="space-y-2.5">
        <div class="rounded-xl bg-slate-50 border border-slate-200 px-4 py-3 text-sm font-bold text-slate-800">${q.premise1}</div>
        <div class="rounded-xl bg-slate-50 border border-slate-200 px-4 py-3 text-sm font-bold text-slate-800">${q.premise2}</div>
        <div class="rounded-xl bg-indigo-50 border-2 border-indigo-300 px-4 py-3 text-sm font-black text-indigo-950">⚖️ ${q.conclusion}</div>
      </div>
      <div id="venn-container" class="rounded-2xl bg-slate-50/70 border border-slate-200 p-3 text-center">
        ${buildVennSVG(q.vennType, q.labels, false)}
        <div id="venn-caption" class="text-[11px] font-bold text-slate-500 mt-1">作答後將顯示完整集合驗證／反例區域</div>
      </div>
    `;
    stageEl.appendChild(layout);
    renderOptionButtons(q, controlsEl);
  }

  function renderFallacyStage(q, stageEl, controlsEl) {
    const box = document.createElement("div");
    box.className = "rounded-2xl bg-slate-50 border border-slate-200 p-4 sm:p-5 space-y-3.5";
    q.dialogue.forEach((line) => {
      const isRight = line.side === "right";
      const row = document.createElement("div");
      row.className = `flex items-start gap-3 ${isRight ? "flex-row-reverse text-right" : ""}`;
      row.innerHTML = `
        <div class="w-11 h-11 rounded-full bg-white border border-slate-200 flex items-center justify-center text-2xl shrink-0 shadow-xs">${line.avatar}</div>
        <div class="max-w-[85%]">
          <div class="text-xs font-extrabold text-slate-500 mb-1">${line.speaker}</div>
          <div class="inline-block text-left rounded-2xl px-4 py-3 text-sm sm:text-base font-bold leading-relaxed shadow-xs ${
            isRight
              ? "bg-rose-50 border border-rose-200 text-rose-950"
              : "bg-white border border-slate-200 text-slate-800"
          }">「${line.text}」</div>
        </div>
      `;
      box.appendChild(row);
    });
    stageEl.appendChild(box);
    renderOptionButtons(q, controlsEl);
  }

  function renderOptionButtons(q, controlsEl) {
    const grid = document.createElement("div");
    grid.className = "grid grid-cols-1 sm:grid-cols-2 gap-3";

    q.options.forEach((optText, idx) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "opt-btn text-left px-4 py-3.5 rounded-2xl border-2 border-slate-200 bg-white hover:border-teal-500 hover:bg-teal-50/40 font-bold text-sm sm:text-base text-slate-800 transition shadow-xs";
      btn.textContent = optText;
      btn.addEventListener("click", () => {
        if (state.locked) return;
        state.locked = true;

        grid.querySelectorAll(".opt-btn").forEach((b, i) => {
          b.disabled = true;
          if (i === q.answerIndex) {
            b.className = "opt-btn text-left px-4 py-3.5 rounded-2xl border-2 border-emerald-500 bg-emerald-50 font-extrabold text-sm sm:text-base text-emerald-900";
          } else if (i === idx) {
            b.className = "opt-btn text-left px-4 py-3.5 rounded-2xl border-2 border-rose-500 bg-rose-50 font-bold text-sm sm:text-base text-rose-900";
          } else {
            b.className = "opt-btn text-left px-4 py-3.5 rounded-2xl border border-slate-200 bg-slate-50 font-medium text-sm sm:text-base text-slate-400";
          }
        });

        if (state.currentMode === "syllogism") {
          const vennWrap = document.getElementById("venn-container");
          if (vennWrap) {
            vennWrap.innerHTML = `
              ${buildVennSVG(q.vennType, q.labels, true)}
              <div class="text-[11px] font-bold text-indigo-700 mt-1">✓ 已顯示集合邏輯與反例圖解</div>
            `;
          }
        }

        finalizeAnswer(idx === q.answerIndex, q);
      });
      grid.appendChild(btn);
    });
    controlsEl.appendChild(grid);
  }

  function finalizeAnswer(isCorrect, q) {
    const feedbackEl = document.getElementById("q-feedback");
    feedbackEl.classList.remove("hidden");

    const conceptName = q.logicConcept || q.tag || "形式邏輯推理";
    const guideId = q.guideId || "";

    const logicPill = document.getElementById("q-logic-pill");
    if (logicPill) {
      logicPill.textContent = `🧭 使用邏輯：${conceptName}`;
      logicPill.disabled = !guideId;
      logicPill.dataset.guideId = guideId;
      logicPill.className = guideId
        ? "px-2.5 py-1 rounded-full text-xs font-extrabold bg-indigo-50 text-indigo-800 border border-indigo-300 hover:bg-indigo-100 cursor-pointer transition"
        : "px-2.5 py-1 rounded-full text-xs font-extrabold bg-indigo-50 text-indigo-800 border border-indigo-200 cursor-default transition";
    }

    const conceptBanner = `
      <div class="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-white/85 border border-slate-200/90 px-3.5 py-2.5 mb-3">
        <div class="flex items-center gap-2 text-xs sm:text-sm font-extrabold text-slate-900">
          <span class="inline-flex items-center px-2 py-0.5 rounded-md bg-indigo-100 text-indigo-800 text-xs font-black">🧭 本題使用邏輯</span>
          <span>${conceptName}</span>
        </div>
        ${guideId ? `<button type="button" id="btn-jump-guide" class="px-3 py-1 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-extrabold shadow-xs transition">📖 查看工具箱詳解 →</button>` : ""}
      </div>
    `;

    if (isCorrect) {
      SFX.correct();
      state.combo += 1;
      if (state.combo > state.maxCombo) state.maxCombo = state.combo;
      state.sessionCorrect += 1;
      const gained = (q.isLiteracy ? 25 : 20) + Math.min((state.combo - 1) * 5, 15);
      state.sessionScore += gained;
      state.xp += gained;
      state.solvedIds.add(q.id);
      saveState();
      updateGlobalUI();

      feedbackEl.className = "mt-6 rounded-2xl p-5 border-2 border-emerald-300 bg-emerald-50/90 text-emerald-950";
      feedbackEl.innerHTML = `
        <div class="flex flex-wrap items-center justify-between gap-3 mb-3">
          <strong class="text-base font-black text-emerald-800">🎉 推理精準！（+${gained} XP）</strong>
          <button id="btn-next-q" class="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-extrabold shadow-xs transition">
            ${state.qIndex + 1 < state.qList.length ? "下一題 →" : "查看本輪成績 →"}
          </button>
        </div>
        ${conceptBanner}
        <p class="text-sm leading-relaxed text-emerald-900"><strong>📖 邏輯解析：</strong>${q.explanation}</p>
      `;
    } else {
      SFX.wrong();
      state.combo = 0;

      feedbackEl.className = "mt-6 rounded-2xl p-5 border-2 border-rose-300 bg-rose-50/90 text-rose-950";
      feedbackEl.innerHTML = `
        <div class="flex flex-wrap items-center justify-between gap-3 mb-3">
          <strong class="text-base font-black text-rose-800">🔍 差一點就抓到了！看看關鍵推理：</strong>
          <button id="btn-next-q" class="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-extrabold shadow-xs transition">
            ${state.qIndex + 1 < state.qList.length ? "下一題 →" : "查看本輪成績 →"}
          </button>
        </div>
        ${conceptBanner}
        <p class="text-sm leading-relaxed text-rose-900"><strong>📖 邏輯解析：</strong>${q.explanation}</p>
      `;
    }

    const jumpBtn = document.getElementById("btn-jump-guide");
    if (jumpBtn && guideId) {
      jumpBtn.addEventListener("click", () => openGuideCard(guideId, "play"));
    }

    document.getElementById("play-score").textContent = state.sessionScore;
    document.getElementById("btn-next-q").addEventListener("click", () => {
      SFX.tap();
      state.qIndex += 1;
      renderCurrentQuestion();
    });
  }

  // =========================================================================
  // 6. 結算畫面
  // =========================================================================
  function showResult() {
    SFX.win();
    switchView("result");
    const total = state.qList.length;
    const ratio = total > 0 ? state.sessionCorrect / total : 0;

    document.getElementById("res-emoji").textContent = ratio === 1 ? "🏆" : ratio >= 0.7 ? "🌟" : "🧭";
    document.getElementById("res-heading").textContent =
      ratio === 1 ? "滿分通關！無懈可擊的邏輯力！" : ratio >= 0.7 ? "表現很棒！思維越來越敏銳了" : "不錯的熱身！再來挑戰一次吧";
    document.getElementById("res-sub").textContent =
      `你完成了【${MODE_LABELS[state.currentMode]} · ${state.track === "kids" ? "國小中高年級" : "大人進階"}${state.literacyOnly ? "・長文素養精選" : ""}】共 ${total} 道關卡。`;

    document.getElementById("res-xp").textContent = `+${state.sessionScore}`;
    document.getElementById("res-acc").textContent = `${state.sessionCorrect} / ${total}`;
    document.getElementById("res-combo").textContent = `${state.maxCombo}`;
  }

  // =========================================================================
  // 7. 邏輯工具箱（3D 翻轉知識卡）
  // =========================================================================
  const GUIDE_CAT_META = {
    deduction: { label: "推理法則", cls: "bg-teal-50 text-teal-700 border border-teal-200/80" },
    conditional: { label: "條件與集合", cls: "bg-indigo-50 text-indigo-700 border border-indigo-200/80" },
    fallacy: { label: "邏輯謬誤", cls: "bg-rose-50 text-rose-700 border border-rose-200/80" }
  };

  function renderGuide(highlightCardId = "") {
    const grid = document.getElementById("guide-grid");
    const qText = (state.guideSearch || "").trim().toLowerCase();
    const list = GUIDE_CARDS.filter((c) => {
      if (state.guideFilter !== "all" && c.category !== state.guideFilter) return false;
      if (!qText) return true;
      return (
        c.title.toLowerCase().includes(qText) ||
        c.en.toLowerCase().includes(qText) ||
        (c.formula || "").toLowerCase().includes(qText) ||
        c.kids.toLowerCase().includes(qText) ||
        c.adult.toLowerCase().includes(qText) ||
        c.example.toLowerCase().includes(qText)
      );
    });

    grid.innerHTML = "";
    if (list.length === 0) {
      grid.innerHTML = `
        <div class="col-span-full bg-white rounded-2xl border border-slate-200 p-8 text-center text-sm text-slate-500 font-semibold">
          找不到符合「${state.guideSearch}」的邏輯卡片，試試看其他關鍵字吧！
        </div>`;
      return;
    }

    list.forEach((card) => {
      const cat = GUIDE_CAT_META[card.category] || GUIDE_CAT_META.deduction;
      const wrap = document.createElement("div");
      wrap.id = `guide-card-${card.id}`;
      wrap.className = "flip-card-wrap h-72 cursor-pointer";
      wrap.innerHTML = `
        <div class="flip-card-inner">
          <div class="flip-face bg-white rounded-2xl border border-slate-200 shadow-sm p-5 flex flex-col justify-between hover:border-teal-400 transition">
            <div class="flex items-center justify-between">
              <span class="text-3xl">${card.icon}</span>
              <span class="text-[11px] font-bold px-2.5 py-1 rounded-full ${cat.cls}">${cat.label}</span>
            </div>
            <div>
              <h3 class="text-base sm:text-lg font-black text-slate-900 leading-snug">${card.title}</h3>
              <p class="mono text-[11px] text-slate-500 mt-0.5">${card.en}</p>
              ${card.formula ? `<div class="mono mt-2 inline-block px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 text-[11px] font-bold border border-slate-200/80">${card.formula}</div>` : ""}
            </div>
            <p class="text-xs text-slate-600 line-clamp-2 bg-slate-50 rounded-xl p-2.5 border border-slate-100">例：${card.example}</p>
            <div class="text-center text-[11px] font-bold text-teal-700">點擊翻面看白話與進階解析 ↻</div>
          </div>

          <div class="flip-face flip-back bg-slate-900 text-white rounded-2xl border border-slate-700 shadow-md p-5 flex flex-col justify-between">
            <div>
              <div class="flex items-center justify-between mb-2">
                <strong class="text-sm font-black text-amber-300">${card.title}</strong>
                <span class="text-[11px] text-slate-400">點此翻回 ↺</span>
              </div>
              <div class="mb-2.5">
                <div class="text-[11px] font-bold text-teal-300 mb-0.5">🌱 國小白話懂</div>
                <p class="text-xs text-slate-200 leading-relaxed">${card.kids}</p>
              </div>
              <div>
                <div class="text-[11px] font-bold text-indigo-300 mb-0.5">🧠 大人精準定義</div>
                <p class="text-xs text-slate-300 leading-relaxed">${card.adult}</p>
              </div>
            </div>
            <div class="text-[11px] text-amber-200/90 border-t border-white/10 pt-2 truncate">📌 ${card.example}</div>
          </div>
        </div>
      `;
      wrap.addEventListener("click", () => {
        SFX.flip();
        wrap.classList.toggle("flipped");
      });
      grid.appendChild(wrap);
    });

    if (highlightCardId) {
      const targetEl = document.getElementById(`guide-card-${highlightCardId}`);
      if (targetEl) {
        setTimeout(() => {
          targetEl.scrollIntoView({ behavior: "smooth", block: "center" });
          targetEl.classList.add("guide-highlight", "flipped");
          setTimeout(() => targetEl.classList.remove("guide-highlight"), 3200);
        }, 120);
      }
    }
  }

  function openGuideCard(cardId, fromView = "lobby") {
    SFX.tap();
    state.guideReturnView = fromView;
    state.guideFilter = "all";
    state.guideSearch = "";
    const searchInput = document.getElementById("guide-search-input");
    if (searchInput) searchInput.value = "";
    document.querySelectorAll(".guide-filter-btn").forEach((b) => {
      b.className = b.dataset.guideFilter === "all"
        ? "guide-filter-btn px-3 py-1.5 rounded-lg text-xs font-bold bg-slate-900 text-white"
        : "guide-filter-btn px-3 py-1.5 rounded-lg text-xs font-bold text-slate-600 hover:bg-slate-100";
    });
    const backBtn = document.getElementById("btn-guide-back");
    if (backBtn) backBtn.textContent = fromView === "play" ? "← 返回題目" : "← 返回大廳";
    renderGuide(cardId);
    switchView("guide");
  }

  // =========================================================================
  // 8. 事件綁定與初始化
  // =========================================================================
  function bindEvents() {
    document.getElementById("btn-home").addEventListener("click", () => {
      SFX.tap();
      updateGlobalUI();
      switchView("lobby");
    });

    document.getElementById("btn-back-lobby").addEventListener("click", () => {
      SFX.tap();
      updateGlobalUI();
      switchView("lobby");
    });

    document.getElementById("btn-guide-back").addEventListener("click", () => {
      SFX.tap();
      const target = state.guideReturnView === "play" ? "play" : "lobby";
      state.guideReturnView = "lobby";
      switchView(target);
    });

    const openGuide = () => openGuideCard("", "lobby");
    document.getElementById("btn-open-guide-hero").addEventListener("click", openGuide);
    document.getElementById("btn-open-guide-footer").addEventListener("click", openGuide);

    const logicPill = document.getElementById("q-logic-pill");
    if (logicPill) {
      logicPill.addEventListener("click", () => {
        const gid = logicPill.dataset.guideId;
        if (gid) openGuideCard(gid, "play");
      });
    }

    const searchInput = document.getElementById("guide-search-input");
    if (searchInput) {
      searchInput.addEventListener("input", (e) => {
        state.guideSearch = e.target.value || "";
        renderGuide();
      });
    }

    const countTrackQuestions = (onlyLit) => {
      return ["detective", "conditional", "syllogism", "fallacy"].reduce((acc, m) => {
        const list = (QUESTION_BANK[m] && QUESTION_BANK[m][state.track]) || [];
        return acc + (onlyLit ? list.filter((q) => q.isLiteracy).length : list.length);
      }, 0);
    };

    document.getElementById("btn-track-kids").addEventListener("click", () => {
      if (state.track === "kids") return;
      SFX.tap();
      state.track = "kids";
      saveState();
      updateGlobalUI();
      showToast(`已切換為 🌱 國小中高年級題庫（${countTrackQuestions(state.literacyOnly)} 題）`);
      if (state.view === "play") startMode(state.currentMode);
    });

    document.getElementById("btn-track-adult").addEventListener("click", () => {
      if (state.track === "adult") return;
      SFX.tap();
      state.track = "adult";
      saveState();
      updateGlobalUI();
      showToast(`已切換為 🧠 大人進階題庫（${countTrackQuestions(state.literacyOnly)} 題）`);
      if (state.view === "play") startMode(state.currentMode);
    });

    const litBtn = document.getElementById("btn-literacy-filter");
    if (litBtn) {
      litBtn.addEventListener("click", () => {
        SFX.tap();
        state.literacyOnly = !state.literacyOnly;
        updateGlobalUI();
        showToast(
          state.literacyOnly
            ? `📘 已切換：只挑戰長文素養題（${countTrackQuestions(true)} 題）`
            : `📚 已切換：挑戰完整題庫（${countTrackQuestions(false)} 題）`
        );
      });
    }

    document.getElementById("btn-sound-toggle").addEventListener("click", () => {
      soundEnabled = !soundEnabled;
      saveState();
      updateGlobalUI();
      if (soundEnabled) SFX.tap();
      showToast(soundEnabled ? "🔊 音效已開啟" : "🔇 音效已靜音");
    });

    document.querySelectorAll(".mode-launch-card").forEach((card) => {
      card.addEventListener("click", () => startMode(card.dataset.mode));
    });

    document.getElementById("btn-hint").addEventListener("click", () => {
      SFX.tap();
      document.getElementById("q-hint-box").classList.toggle("hidden");
    });

    document.getElementById("btn-res-lobby").addEventListener("click", () => {
      SFX.tap();
      updateGlobalUI();
      switchView("lobby");
    });

    document.getElementById("btn-res-retry").addEventListener("click", () => {
      startMode(state.currentMode);
    });

    document.getElementById("btn-res-switch").addEventListener("click", () => {
      state.track = state.track === "kids" ? "adult" : "kids";
      saveState();
      updateGlobalUI();
      showToast(state.track === "kids" ? "已切換為 🌱 國小中高年級題庫" : "已切換為 🧠 大人進階題庫");
      startMode(state.currentMode);
    });

    document.querySelectorAll(".guide-filter-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        SFX.tap();
        state.guideFilter = btn.dataset.guideFilter;
        document.querySelectorAll(".guide-filter-btn").forEach((b) => {
          b.className = "guide-filter-btn px-3 py-1.5 rounded-lg text-xs font-bold text-slate-600 hover:bg-slate-100";
        });
        btn.className = "guide-filter-btn px-3 py-1.5 rounded-lg text-xs font-bold bg-slate-900 text-white";
        renderGuide();
      });
    });

    const modal = document.getElementById("reset-modal");
    document.getElementById("btn-reset-progress").addEventListener("click", () => {
      SFX.tap();
      modal.classList.remove("hidden");
      modal.classList.add("flex");
    });
    document.getElementById("btn-cancel-reset").addEventListener("click", () => {
      modal.classList.add("hidden");
      modal.classList.remove("flex");
    });
    document.getElementById("btn-confirm-reset").addEventListener("click", () => {
      state.xp = 0;
      state.solvedIds = new Set();
      saveState();
      updateGlobalUI();
      modal.classList.add("hidden");
      modal.classList.remove("flex");
      showToast("已重置所有邏輯積分與通關紀錄");
    });
  }

  loadState();
  bindEvents();
  updateGlobalUI();
})();
