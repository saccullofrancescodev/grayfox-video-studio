// SPDX-FileCopyrightText: 2026 Francesco Saccullo
// SPDX-License-Identifier: Apache-2.0
"use strict";

const ppro = require("premierepro");
const { entrypoints } = require("uxp");
entrypoints.setup({ panels: { grayfox: { show() {} } } });

const $ = (id) => document.getElementById(id);
const status = (message) => { $("status").textContent = message; };
const seconds = (value) => Number(value.toFixed(2)) + " s";
let busy = false;

async function perform(action) {
  if (busy) return;
  busy = true;
  for (const b of document.querySelectorAll("button")) b.disabled = true;
  try { await action(); } catch (err) { status(err.message || String(err)); }
  finally {
    busy = false;
    for (const b of document.querySelectorAll("button")) b.disabled = false;
  }
}

async function job(kind, data) {
  const token = $("token").value.trim();
  if (!token) throw Error("Avvia npm run premiere e incolla il codice di collegamento.");
  async function request(route, body) {
    let response;
    try {
      response = await fetch("http://127.0.0.1:41789" + route, {
        method: body ? "POST" : "GET",
        headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
    } catch { throw Error("Motore locale irraggiungibile. Verifica che il terminale di Grayfox sia aperto."); }
    const value = await response.json();
    if (!response.ok) throw Error(value.error || "Richiesta non riuscita.");
    return value;
  }
  const started = await request("/" + kind, data);
  for (;;) {
    const state = await request("/jobs/" + started.id);
    if (state.state === "done") return state.result;
    if (state.state === "failed") throw Error(state.error);
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
}

async function selection() {
  const project = await ppro.Project.getActiveProject();
  if (!project) throw Error("Apri un progetto Premiere.");
  const selected = await ppro.ProjectUtils.getSelection(project);
  const items = await selected.getItems();
  if (!items.length) throw Error("Seleziona i file nel pannello Progetto di Premiere.");
  const sources = [];
  for (const item of items) {
    const clip = ppro.ClipProjectItem.cast(item);
    if (!clip || await clip.isSequence() || await clip.isOffline() || await clip.isMulticamClip() || await clip.isMergedClip()) {
      throw Error("Seleziona clip sorgente online nel pannello Progetto.");
    }
    const file = await clip.getMediaFilePath();
    if (!file) throw Error("Il media selezionato non ha un file sorgente.");
    sources.push({ file, project, clip, item });
  }
  return sources;
}

function description(style) {
  const audio = style.quietRatio === null ? "" : " · silenzio " + Math.round(style.quietRatio * 100) + "% · pausa tipica " + seconds(style.pauseSeconds);
  const sample = style.measuredStories ? style.videos + " Stories selezionate su " + style.measuredStories + " con visualizzazioni" : style.videos + " video";
  return sample + " · " + (style.creators.length === 1 ? "1 fonte" : style.creators.length + " fonti") + " · " + style.cutRate.toFixed(1)
    + " cambi visivi/min · inquadratura tipica " + seconds(style.shotSeconds) + audio;
}

async function train() {
  const clips = await selection();
  const creator = $("creator").value.trim();
  const profile = $("profile").value.trim();
  if (!creator || !profile) throw Error("Indica il nome del profilo e un alias per la fonte.");
  const story = formats[$("format").value]?.story === true;
  const count = story ? $("story-views").value.trim() : "";
  if (count && (!/^\d+$/.test(count) || !Number.isSafeInteger(Number(count)) || clips.length !== 1)) {
    throw Error("Inserisci le visualizzazioni come numero intero e seleziona una sola Story.");
  }
  $("results").textContent = "";
  status("Misuro i riferimenti selezionati…");
  const result = await job("train", { profile, creator, story, storyViews: count === "" ? null : Number(count), files: clips.map((s) => s.file) });
  if (story) $("story-views").value = "";
  status((result.updated ? "Visualizzazioni aggiornate. " : "Nuovi riferimenti: " + result.added + ". ") + description(result.style));
}

function transaction(project, title, build) {
  let success = false;
  project.lockedAccess(() => {
    success = project.executeTransaction((actions) => build((action) => actions.addAction(action)), title);
  });
  if (!success) throw Error("Premiere non ha completato l’operazione: " + title);
}

async function checkedRanges(source, ranges, fps) {
  const active = await ppro.Project.getActiveProject();
  if (!active || active.guid.toString() !== source.project.guid.toString()
    || await source.clip.isOffline() || await source.clip.getMediaFilePath() !== source.file) {
    throw Error("Il progetto o il media è cambiato. Ripeti l’analisi.");
  }
  const interpreted = (await source.clip.getFootageInterpretation()).getFrameRate();
  if (!(fps > 0) || !(interpreted > 0) || Math.abs(interpreted - fps) / fps > 0.001) {
    throw Error("Per applicare i tagli, usa il master a frame rate costante e alla velocità originale.");
  }
  const rate = ppro.FrameRate.createWithValue(interpreted);
  return ranges.map((r) => {
    const start = ppro.TickTime.createWithSeconds(r.start).alignToNearestFrame(rate);
    const end = ppro.TickTime.createWithSeconds(r.end).alignToNearestFrame(rate);
    if (end.seconds <= start.seconds) throw Error("Intervallo più breve di un fotogramma.");
    return { start, end };
  });
}

async function addMarkers(source, ranges, fps, title, note) {
  const times = await checkedRanges(source, ranges, fps);
  const markers = await ppro.Markers.getMarkers(source.clip);
  const existing = await markers.getMarkers();
  const pending = times.filter(({ start, end }) => !existing.some((m) =>
    m.getName() === title && m.getStart().ticks === start.ticks && m.getDuration().ticks === end.subtract(start).ticks));
  if (pending.length) transaction(source.project, "Grayfox · marcatori", (add) => {
    for (const { start, end } of pending) add(markers.createAddMarkerAction(title, ppro.Marker.MARKER_TYPE_COMMENT, start, end.subtract(start), note));
  });
  status("Marcatori disponibili sul clip sorgente.");
}

async function setStoryFrame(project, sequence) {
  const settings = await sequence.getSettings();
  const rect = await settings.getVideoFrameRect();
  rect.width = 1080;
  rect.height = 1920;
  const square = ppro.Constants.PixelAspectRatio.SQUARE.toString();
  if (!await settings.setVideoFrameRect(rect) || !await settings.setVideoPixelAspectRatio(square)) {
    throw Error("Premiere non ha accettato il formato verticale.");
  }
  transaction(project, "Grayfox · Story verticale", (add) => add(sequence.createSetSettingsAction(settings)));
  const actual = await sequence.getFrameSize();
  if (actual.width !== 1080 || actual.height !== 1920) throw Error("Le dimensioni della Story non corrispondono a 1080 × 1920.");
}

async function createSequence(source, ranges, fps, title, story = false) {
  const times = await checkedRanges(source, ranges, fps);
  const { project, clip, item } = source;
  const parent = await item.getParentBin();
  const suffix = Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 7);
  const names = times.map((_, i) => "GF " + suffix + " · " + (i + 1));
  transaction(project, "Grayfox · estratti", (add) => {
    times.forEach(({ start, end }, i) => add(clip.createSubClipAction(names[i], start, end, false, { takeAudio: true, takeVideo: true })));
  });
  let sequence;
  try {
    const inBin = await parent.getItems();
    const clips = names.map((name) => inBin.find((sub) => sub.name === name));
    if (clips.some((sub) => !sub)) throw Error("Premiere non ha restituito tutti gli estratti.");
    sequence = await project.createSequenceFromMedia(title, clips, parent);
    if (!sequence) throw Error("Premiere non ha creato la sequenza.");
    if (story) await setStoryFrame(project, sequence);
    const expected = times.reduce((sum, r) => sum + r.end.seconds - r.start.seconds, 0);
    if (Math.abs((await sequence.getEndTime()).seconds - expected) > 1.01 / fps) throw Error("La durata della sequenza non corrisponde ai tagli proposti.");
  } catch (err) {
    if (sequence) await project.deleteSequence(sequence);
    const owned = (await parent.getItems()).filter((sub) => names.includes(sub.name));
    if (owned.length) transaction(project, "Grayfox · ripristino", (add) => owned.forEach((sub) => add(parent.createRemoveItemAction(sub))));
    throw err;
  }
  await project.openSequence(sequence);
  status("Creata la sequenza " + title + ".");
}

function line(parent, tag, content) {
  const el = document.createElement(tag);
  el.textContent = content;
  parent.appendChild(el);
  return el;
}

function showProposal(source, ranges, fps, title, note, story = false) {
  const card = document.createElement("div");
  card.className = "result";
  $("results").appendChild(card);
  line(card, "strong", title);
  line(card, "p", ranges.map((r) => seconds(r.start) + " – " + seconds(r.end)).join(" · "));
  line(card, "p", note);
  const button = line(card, "button", "Aggiungi marcatori");
  button.onclick = () => perform(() => addMarkers(source, ranges, fps, title, note));
  if (typeof source.clip.createSubClipAction === "function") {
    line(card, "button", story ? "Crea Story 9:16" : "Crea sequenza").onclick = () => perform(() => createSequence(source, ranges, fps, title, story));
  } else {
    line(card, "p", "La creazione della sequenza dagli estratti richiede Premiere 26.3 o successivo.");
  }
}

const formats = {
  challenge: {
    tone: "action, suspense",
    brief: "Apri con la regola della run e il primo ostacolo che la mette alla prova. Privilegia il tentativo in cui cambia la strategia e mostra l’esito.",
  },
  essay: {
    tone: "thoughtful, clear",
    brief: "Costruisci il pezzo attorno a una tesi. Accosta a ogni affermazione una scena che permetta di verificarla e conserva il tempo necessario per leggere l’esempio.",
  },
  comedy: {
    tone: "funny, reveal",
    brief: "Mostra come funziona normalmente la meccanica, poi il primo esperimento assurdo. Conserva la conseguenza più sorprendente e lascia spazio alla reazione.",
  },
  storyChallenge: {
    story: true, tone: "action, clear",
    brief: "Racconta un solo tentativo. Apri sul vincolo della sfida e mantieni visibili boss, schivata decisiva ed esito. Conserva la continuità dell’azione.",
  },
  storyEssay: {
    story: true, tone: "thoughtful, clear",
    brief: "Parti da un dettaglio che si vede sullo schermo. Accosta la tesi al momento che la dimostra e chiudi con la conseguenza per chi gioca.",
  },
  storyComedy: {
    story: true, tone: "funny, reveal",
    brief: "Scegli una gag comprensibile anche a chi arriva ora. Mantieni insieme l’aspettativa, il gesto che la ribalta e la prima reazione. Chiudi sulla battuta.",
  },
};

function editorialBrief() {
  const format = formats[$("format").value];
  const custom = $("direction").value.trim();
  return {
    direction: [format?.brief, custom].filter(Boolean).join("\n"),
    tone: format?.tone || "",
    story: format?.story === true,
  };
}

async function analyze(mode) {
  const clips = await selection();
  if (clips.length !== 1) throw Error("Seleziona un solo video da montare.");
  const targetLength = Number($("duration").value);
  if (!Number.isFinite(targetLength) || targetLength < 3) throw Error("Indica una durata di almeno tre secondi.");
  const brief = editorialBrief();
  if (brief.story && targetLength > 60) throw Error("Per una singola Story scegli una durata fino a 60 secondi.");
  const [source] = clips;
  $("results").textContent = "";
  status("Analisi di " + source.item.name + "…");
  const res = await job("analyze", { mode, targetLength, file: source.file, ...brief, profile: $("profile").value.trim() });
  const provider = res.provider === "ollama-vision" ? res.model : "segnali video e audio";
  status(source.item.name + " · " + provider + (res.style ? " · " + description(res.style) : ""));
  if (mode === "edit") {
    if (!res.editPlan.segments.length) throw Error("Nessun segmento montabile trovato per la durata richiesta.");
    showProposal(source, res.editPlan.segments, res.fps, "Grayfox · primo montaggio", "Durata proposta " + seconds(res.editPlan.outputDuration)
      + " su " + seconds(targetLength) + " richiesti." + (res.style ? " Ritmo di riferimento: " + seconds(res.style.shotSeconds) + " per inquadratura." : ""), brief.story);
  } else {
    for (const c of res.candidates) {
      const fit = res.style ? " · Affinità " + c.styleFit + "/100 · " + c.metrics.cutRate.toFixed(1) + " cambi/min nel segmento, "
        + res.style.cutRate.toFixed(1) + " nel profilo" : "";
      showProposal(source, [c], res.fps, "Grayfox · " + c.title, c.note + " · Punteggio " + c.score + "/100" + fit, brief.story);
    }
  }
}

function bind() {
  $("format").onchange = () => {
    const format = formats[$("format").value];
    $("format-brief").textContent = format?.brief || "";
    $("story-metrics").hidden = !format?.story;
  };
  $("format").onchange();
  $("train").onclick = () => perform(train);
  $("clips").onclick = () => perform(() => analyze("clips"));
  $("edit").onclick = () => perform(() => analyze("edit"));
}
if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", bind);
else bind();
