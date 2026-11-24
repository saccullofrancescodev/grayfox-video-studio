// SPDX-FileCopyrightText: 2026 Francesco Saccullo
// SPDX-License-Identifier: Apache-2.0
"use strict";

const http = require("node:http");
const path = require("node:path");
const os = require("node:os");
const fs = require("node:fs/promises");
const { createReadStream } = require("node:fs");
const { createHash, randomBytes, randomUUID } = require("node:crypto");
const { execFile } = require("node:child_process");
const { promisify } = require("node:util");
const { createLocalAi } = require("../electron/local-ai.cjs");
const { measureSignals } = require("../electron/media-signals.cjs");
const { referenceMetrics, fitStyle, fitStoryStyle } = require("../electron/edit-style.cjs");

const exec = promisify(execFile);
const port = 41789;
const tool = (name) => process.env[`GRAYFOX_${name.toUpperCase()}_PATH`] || name;
const cleanText = (value, fallback, limit) => typeof value === "string" ? value.trim().slice(0, limit) : fallback;
async function inspect(file) {
  const { stdout } = await exec(tool("ffprobe"), ["-v", "error", "-select_streams", "v:0",
    "-show_entries", "stream=avg_frame_rate:format=duration", "-of", "json", file], { windowsHide: true });
  const info = JSON.parse(stdout);
  const duration = Number(info.format?.duration);
  const rate = info.streams?.[0]?.avg_frame_rate;
  if (!rate || !(duration > 0) || !Number.isFinite(duration)) throw Error("Serve un file video con durata leggibile.");
  const [num, den] = rate.split("/").map(Number);
  return { duration, fps: den > 0 ? num / den : null };
}
const { analyzeVideo } = createLocalAi({ resolveMediaTool: tool, probeDuration: async (file) => (await inspect(file)).duration, cleanText });

async function localFile(file) {
  if (typeof file !== "string" || !path.isAbsolute(file) || !/\.(mp4|mov|m4v|mkv|webm|avi|mxf|mts|m2ts)$/i.test(file)
      || !(await fs.stat(file)).isFile()) throw Error("Seleziona un file video locale leggibile.");
  return file;
}

function label(value, required) {
  if (typeof value !== "string" || value.trim().length > 80 || (!value.trim() && required)) throw Error("Inserisci un nome da 1 a 80 caratteri.");
  return value.trim().toLocaleLowerCase("it");
}

async function digest(file) {
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  return hash.digest("hex");
}

async function runJob(kind, input, dbPath) {
  const profile = label(input.profile || "", kind === "train");
  let records;
  try {
    records = JSON.parse(await fs.readFile(dbPath, "utf8"));
    if (!Array.isArray(records)) throw Error("Archivio dei riferimenti illeggibile.");
  } catch (err) {
    if (err.code !== "ENOENT") throw err;
    records = [];
  }
  const story = input.story === true;
  const fit = story ? fitStoryStyle : fitStyle;
  const refs = records.filter((ref) => ref.profile === profile && (ref.story === true) === story);
  if (kind === "train") {
    const creator = label(input.creator, true);
    if (!Array.isArray(input.files) || !input.files.length) throw Error("Seleziona i video di riferimento.");
    const views = input.storyViews;
    if (views != null && (!story || input.files.length !== 1 || !Number.isSafeInteger(views) || views < 0)) {
      throw Error("Per inserire le visualizzazioni seleziona una sola Story e usa un numero intero positivo o zero.");
    }
    const added = [];
    let updated = 0;
    for (const entry of new Set(input.files)) {
      const file = await localFile(entry);
      const id = await digest(file);
      const existing = refs.concat(added).find((ref) => ref.id === id);
      if (existing) {
        if (views != null && existing.creator !== creator) throw Error("Questa Story è già associata a un’altra fonte nel profilo.");
        if (views != null && existing.storyViews !== views) {
          existing.storyViews = views;
          updated++;
        }
        continue;
      }
      const { duration } = await inspect(file);
      const { sceneTimes, silences, hasAudio } = await measureSignals(tool("ffmpeg"), file, duration);
      added.push({ profile, creator, id, ...(story ? { story: true, storyViews: views ?? null } : {}),
        ...referenceMetrics(duration, sceneTimes, silences, hasAudio) });
    }
    if (added.length || updated) {
      await fs.mkdir(path.dirname(dbPath), { recursive: true });
      const temp = dbPath + "." + randomUUID() + ".tmp";
      try {
        await fs.writeFile(temp, JSON.stringify([...records, ...added]), { mode: 0o600 });
        await fs.rename(temp, dbPath);
      } finally { await fs.rm(temp, { force: true }); }
    }
    return { added: added.length, updated, style: fit([...refs, ...added]) };
  }
  if (story && (!Number.isFinite(input.targetLength) || input.targetLength < 3 || input.targetLength > 60)) {
    throw Error("Per una singola Story scegli una durata fra 3 e 60 secondi.");
  }
  const style = fit(refs);
  if (profile && !style) throw Error("Profilo sconosciuto. Aggiungi riferimenti oppure lascia vuoto il nome del profilo.");
  const file = await localFile(input.file);
  const media = await inspect(file);
  const analysis = await analyzeVideo(null, { sourcePath: file, targetLength: input.targetLength,
    mode: input.mode, direction: input.direction, tone: cleanText(input.tone, "", 100),
    finalUse: story ? "Vertical Instagram Story" : input.mode === "edit" ? "First cut" : "Story clip" }, style);
  return { ...analysis, fps: media.fps, style };
}

function startCompanion({ token, dbPath }) {
  let job = null;
  return http.createServer(async (request, reply) => {
    function send(status, data) {
      reply.writeHead(status, { "content-type": "application/json", "cache-control": "no-store" });
      reply.end(JSON.stringify(data));
    }
    const address = request.socket.localPort;
    if (request.headers.host !== `127.0.0.1:${address}`) return send(403, { error: "Host non valido." });
    // UXP may preflight the authorization header. Every actual request still needs the pairing code.
    reply.setHeader("Access-Control-Allow-Origin", "*");
    if (request.method === "OPTIONS") {
      reply.writeHead(204, { "Access-Control-Allow-Methods": "GET, POST", "Access-Control-Allow-Headers": "Authorization, Content-Type" });
      return reply.end();
    }
    if (request.headers.authorization !== `Bearer ${token}`) {
      return send(403, { error: "Codice di collegamento non valido." });
    }
    if (request.method === "GET" && job && request.url === "/jobs/" + job.id) return send(200, job);
    if (request.method !== "POST" || !["/train", "/analyze"].includes(request.url)) return send(404, { error: "Richiesta sconosciuta." });
    try {
      let size = 0;
      const chunks = [];
      for await (const chunk of request) {
        size += chunk.length;
        if (size > 65536) return send(413, { error: "Richiesta troppo lunga." });
        chunks.push(chunk);
      }
      const input = JSON.parse(Buffer.concat(chunks).toString("utf8"));
      if (!input || typeof input !== "object") throw Error("Richiesta non valida.");
      if (job?.state === "running") return send(409, { error: "È già in corso un’analisi." });
      const current = { id: randomUUID(), state: "running" };
      job = current;
      send(202, { id: current.id });
      runJob(request.url.slice(1), input, dbPath).then((result) => {
        Object.assign(current, { state: "done", result });
      }, (error) => {
        Object.assign(current, { state: "failed", error: error.message });
      });
    } catch (err) { send(400, { error: err.message }); }
  });
}

if (require.main === module) {
  const token = randomBytes(16).toString("hex");
  const server = startCompanion({ token, dbPath: path.join(os.homedir(), ".grayfox", "premiere-styles.json") });
  server.on("error", (err) => { console.error(err.message); process.exitCode = 1; });
  server.listen(port, "127.0.0.1", () => {
    console.log("Grayfox per Premiere · incolla questo codice nel pannello:\n" + token + "\nTieni aperto questo terminale durante l’analisi.");
  });
}
module.exports = { startCompanion, runJob };
