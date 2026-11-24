// SPDX-FileCopyrightText: 2026 Francesco Saccullo
// SPDX-License-Identifier: Apache-2.0
"use strict";

const assert = require("node:assert/strict");
const { test } = require("node:test");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const { execFile } = require("node:child_process");
const { promisify } = require("node:util");
const { once } = require("node:events");
const { measureSignals } = require("../electron/media-signals.cjs");
const { fitStyle, fitStoryStyle, styleFit, pausesToShorten } = require("../electron/edit-style.cjs");
const { runJob, startCompanion } = require("./premiere.cjs");
const exec = promisify(execFile);

test("each creator has equal weight, absent sound is excluded, and rhythm changes the score", () => {
  const group = (creator, cutRate, quietRatio) => ({ creator, cutRate, quietRatio, shotSeconds: 60 / cutRate });
  const slow = group("slow", 6, null);
  const fast = group("fast", 30, 0.1);
  const mean = fitStyle([slow, fast, fast, fast]);
  assert.equal(mean.cutRate, 18);
  assert.equal(mean.quietRatio, 0.1);
  assert.equal(fitStyle([]), null);
  const pauses = [{ start: 2, end: 3 }, { start: 6, end: 10 }];
  assert.deepEqual(pausesToShorten(pauses, { pauseSeconds: 2 }), [{ start: 6.92, end: 9.08 }]);
  assert.deepEqual(pausesToShorten(pauses, { pauseSeconds: 0 }), pauses);
  assert.ok(styleFit(slow, slow) > styleFit(slow, fast));
  assert.ok(styleFit(fast, fast) > styleFit(fast, slow));
});

test("Stories prefer the three most viewed per source, keep ties and distinguish zero from missing", () => {
  const ref = (creator, cutRate, storyViews) => ({ creator, cutRate, shotSeconds: 2, quietRatio: null, pauseSeconds: null, storyViews });
  const a = [ref("a", 10, 100), ref("a", 20, 90), ref("a", 30, 80), ref("a", 40, 80), ref("a", 900, 1)];
  const all = [...a, ref("b", 5, 0), ref("c", 1000, null)];
  const style = fitStoryStyle(all);
  assert.equal(style.videos, 5);
  assert.equal(style.measuredStories, 6);
  assert.deepEqual(style.creators, ["a", "b"]);
  assert.equal(style.cutRate, 15);
  assert.deepEqual(fitStoryStyle([all.at(-1)]), fitStyle([all.at(-1)]));
  assert.equal(fitStoryStyle([]), null);
});

async function makeVideo(file, mode, sound) {
  // The held-out source switches from a long take to one visual change per second.
  const light = mode === "fast" ? "mod(floor(T),2)" : mode === "slow" ? "gte(T,6)" : "if(lt(T,6),0,mod(floor(T),2))";
  const args = ["-v","error","-y","-f","lavfi","-i", "nullsrc=s=96x64:r=10:d=12,geq=lum='16+219*(" + light + ")':cb=128:cr=128"];
  if (sound) args.push("-f","lavfi","-i","aevalsrc=if(lt(t\\,6)\\,sin(440*2*PI*t)*0.1\\,0):d=12:s=16000","-c:a","aac");
  args.push("-c:v","mpeg4",file);
  await exec(process.env.GRAYFOX_FFMPEG_PATH || "ffmpeg", args);
}

test("learns profiles from local video, survives a restart and changes which source range is recommended", async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "grayfox-style-test-"));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const db = path.join(root, "profile.json");
  const files = ["fast","slow","mixed"].map((s) => path.join(root, s + ".mp4"));
  for (const [i, mode] of ["fast","slow","mixed"].entries()) await makeVideo(files[i], mode, i === 0);
  const sig = await measureSignals(process.env.GRAYFOX_FFMPEG_PATH || "ffmpeg", files[0], 12);
  assert.equal(sig.sceneTimes.length, 11);
  assert.ok(sig.silences[0].start > 5.8 && sig.silences[0].end > 11.9);
  const train = (profile, creator, file) => runJob("train", { profile, creator, files: [file] }, db);
  const quick = await train("rapid", "A", files[0]);
  const relaxed = await train("slow", "B", files[1]);
  assert.equal(quick.style.shotSeconds, 1);
  assert.equal(relaxed.style.shotSeconds, 6);
  assert.equal(relaxed.style.quietRatio, null);
  assert.equal((await train("rapid", "A", files[0])).added, 0);
  await train("blend", "A", files[0]);
  assert.equal((await train("blend", "B", files[1])).style.creators.length, 2);
  await assert.rejects(train("slow", "B", path.join(root, "missing.mp4")));
  const story = { profile: "rapid", creator: "A", story: true, files: [files[0]] };
  const first = await runJob("train", { ...story, storyViews: 100 }, db);
  assert.equal(first.added, 1);
  assert.equal(first.style.measuredStories, 1);
  assert.equal((await runJob("train", { ...story, storyViews: 0 }, db)).updated, 1);
  assert.equal((await runJob("train", story, db)).added, 0);
  await assert.rejects(runJob("train", { ...story, files: files.slice(0, 2), storyViews: 3 }, db), /una sola Story/);
  await assert.rejects(runJob("train", { ...story, storyViews: -1 }, db), /intero/);
  await assert.rejects(runJob("train", { ...story, creator: "B", storyViews: 10 }, db), /altra fonte/);
  await assert.rejects(runJob("analyze", { story: true, targetLength: 61 }, db), /60 secondi/);
  const saved = await fs.readFile(db, "utf8");
  const scoped = JSON.parse(saved).filter((entry) => entry.profile === "rapid");
  assert.equal(scoped.length, 2);
  assert.equal(scoped.find((entry) => entry.story).storyViews, 0);
  assert.ok(!saved.includes(root));
  // Keep inference offline and deterministic even on a developer machine with Ollama running.
  const fetchOriginal = global.fetch;
  global.fetch = async () => { throw Error("Offline test"); };
  t.after(() => { global.fetch = fetchOriginal; });
  const analyze = (profile, mode) => runJob("analyze", { profile, file: files[2], targetLength: 4, mode }, db);
  const slower = await analyze("slow", "clips");
  const faster = await analyze("rapid", "clips");
  assert.equal(slower.provider, "local-signals");
  assert.ok(faster.candidates[0].metrics.cutRate > slower.candidates[0].metrics.cutRate);
  assert.ok(faster.candidates[0].start > slower.candidates[0].start);
  assert.equal((await analyze("", "clips")).style, null);
  const portrait = await runJob("analyze", { profile: "rapid", file: files[2], mode: "clips", targetLength: 4, story: true }, db);
  assert.equal(portrait.style.measuredStories, 1);
  assert.equal(faster.style.measuredStories, undefined);
  const cut = await analyze("rapid", "edit");
  assert.ok(cut.editPlan.segments.length > 0);
  assert.ok(cut.editPlan.segments.every((s) => s.start >= 0 && s.start < s.end && s.end <= 12));
  await assert.rejects(analyze("unknown", "clips"), /Profilo sconosciuto/);
});

test("companion accepts only paired jobs and reports asynchronous failures", async (t) => {
  const token = "test-pairing";
  const server = startCompanion({ token, dbPath: path.join(os.tmpdir(), "grayfox-unused-test.json") });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const base = "http://127.0.0.1:" + server.address().port;
  assert.equal((await fetch(base + "/jobs/no")).status, 403);
  assert.equal((await fetch(base + "/train", { method: "OPTIONS" })).status, 204);
  const headers = { authorization: "Bearer " + token, "content-type": "application/json" };
  const submit = await fetch(base + "/train", { method: "POST", headers, body: "{}" });
  assert.equal(submit.status, 202);
  const { id } = await submit.json();
  let state;
  do { state = await (await fetch(base + "/jobs/" + id, { headers })).json(); } while (state.state === "running");
  assert.equal(state.state, "failed");
  assert.match(state.error, /nome/);
});

test("panel previews first, rounds marker and sequence times and cleans up a refused assembly", async () => {
  const vm = require("node:vm");
  const { JSDOM } = require("jsdom");
  const dir = path.join(__dirname, "..", "premiere");
  const dom = new JSDOM(await fs.readFile(path.join(dir, "index.html"), "utf8"));
  const { document } = dom.window;
  const mediaPath = "C:/vod.mp4";
  const binItems = [], markerItems = [];
  let sequenceDuration, ordered = [], activeId = "project", ignoreResize = false, latestFrame;
  const time = (n) => ({ seconds: n, ticks: String(Math.round(n * 10000)),
    subtract: (other) => time(n - other.seconds), alignToNearestFrame: (rate) => time(Math.round(n * rate) / rate) });
  const parent = { getItems: () => binItems, createRemoveItemAction: (item) => () => binItems.splice(binItems.indexOf(item), 1) };
  const project = { guid: "project", lockedAccess: (callback) => callback(),
    executeTransaction: (callback) => { callback({ addAction: (action) => action() }); return true; },
    createSequenceFromMedia: (title, clips) => {
      ordered = clips.map((c) => c.start.seconds);
      latestFrame = { width: 1920, height: 1080 };
      const settings = {
        getVideoFrameRect: () => ({ ...latestFrame }),
        setVideoFrameRect: (frame) => { settings.frame = frame; return true; },
        setVideoPixelAspectRatio: (ratio) => ratio === "square",
      };
      return {
        getSettings: () => settings, getFrameSize: () => latestFrame,
        createSetSettingsAction: (proposed) => () => { if (!ignoreResize) latestFrame = { ...proposed.frame }; },
        getEndTime: () => time(sequenceDuration ?? clips.reduce((sum, c) => sum + c.end.seconds - c.start.seconds, 0)),
      };
    }, openSequence: () => true, deleteSequence: () => true };
  const clip = { isOffline: () => false, getMediaFilePath: () => mediaPath, getFootageInterpretation: () => ({ getFrameRate: () => 25 }),
    createSubClipAction: (name, start, end) => () => binItems.push({ name, start, end }) };
  const source = { project, clip, file: mediaPath, item: { getParentBin: () => parent } };
  const ranges = [{ start: 5.013, end: 6.09 }, { start: 1.01, end: 2.01 }];
  const markerOwner = { getMarkers: () => markerItems, createAddMarkerAction: (title, type, start, duration) => () =>
    markerItems.push({ getName: () => title, getStart: () => start, getDuration: () => duration }) };
  const host = { Constants: { PixelAspectRatio: { SQUARE: "square" } }, Project: { getActiveProject: () => ({ guid: activeId }) }, FrameRate: { createWithValue: (v) => v },
    TickTime: { createWithSeconds: time }, Markers: { getMarkers: () => markerOwner }, Marker: { MARKER_TYPE_COMMENT: "Comment" } };
  const context = vm.createContext({ document, require: (name) => name === "premierepro" ? host : { entrypoints: { setup() {} } } });
  vm.runInContext(await fs.readFile(path.join(dir, "panel.js"), "utf8"), context);
  const format = document.getElementById("format");
  const direction = document.getElementById("direction");
  direction.value = "Conserva la mia reazione.";
  context.bind();
  assert.equal(JSON.parse(await fs.readFile(path.join(dir, "package.json"), "utf8")).author.name, "Francesco Saccullo");
  assert.match(document.querySelector("header").textContent, /Francesco Saccullo/);
  assert.doesNotMatch(context.description({ creators: ["private-alias"], videos: 2, cutRate: 10, shotSeconds: 6, quietRatio: null }), /private-alias/);
  for (const key of ["challenge", "essay", "comedy", "storyChallenge", "storyEssay", "storyComedy", "custom"]) {
    format.value = key;
    format.dispatchEvent(new dom.window.Event("change"));
    const brief = context.editorialBrief();
    assert.equal(brief.story, key.startsWith("story"));
    assert.equal(document.getElementById("story-metrics").hidden, !brief.story);
    assert.ok(brief.direction.endsWith(direction.value));
    assert.equal(Boolean(brief.tone), key !== "custom");
    assert.ok(brief.direction.startsWith(document.getElementById("format-brief").textContent));
  }
  assert.equal(context.editorialBrief().direction, direction.value);
  context.showProposal(source, ranges, 25, "Review", "Measured");
  assert.equal(document.querySelectorAll("#results button").length, 2);
  assert.equal(markerItems.length + binItems.length, 0);
  await context.addMarkers(source, ranges, 25, "Review", "");
  await context.addMarkers(source, ranges, 25, "Review", "");
  assert.deepEqual(markerItems.map((m) => m.getStart().seconds), [5, 1]);
  await context.createSequence(source, ranges, 25, "Cut");
  assert.deepEqual(Array.from(ordered), [5, 1]);
  sequenceDuration = 110;
  await assert.rejects(context.createSequence(source, ranges, 25, "Invalid"), /durata/);
  assert.equal(binItems.length, 2);
  sequenceDuration = undefined;
  context.showProposal(source, ranges, 25, "Story", "Measured", true);
  const createStory = [...document.querySelectorAll("#results button")].at(-1);
  assert.equal(createStory.textContent, "Crea Story 9:16");
  await createStory.onclick();
  assert.deepEqual(latestFrame, { width: 1080, height: 1920 });
  assert.equal(binItems.length, 4);
  ignoreResize = true;
  await assert.rejects(context.createSequence(source, ranges, 25, "Story", true), /dimensioni/);
  assert.equal(binItems.length, 4);
  activeId = "another project";
  await assert.rejects(context.addMarkers(source, ranges, 25, "Invalid", ""), /cambiato/);
  dom.window.close();
});
