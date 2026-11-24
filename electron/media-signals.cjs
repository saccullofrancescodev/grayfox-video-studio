// SPDX-FileCopyrightText: 2026 Francesco Saccullo
// SPDX-License-Identifier: Apache-2.0
"use strict";

const { spawn } = require("node:child_process");
const { createInterface } = require("node:readline");

// Consume individual FFmpeg events so long recordings retain their earliest cuts.
function measureSignals(ffmpegPath, sourcePath, duration) {
  return new Promise((resolve, reject) => {
    const child = spawn(ffmpegPath, [
      "-nostdin", "-nostats", "-hide_banner", "-i", sourcePath,
      "-map", "0:v:0", "-vf", "setpts=PTS-STARTPTS,select=gt(scene\\,0.22),showinfo",
      "-map", "0:a:0?", "-af", "asetpts=PTS-STARTPTS,silencedetect=noise=-35dB:d=0.35",
      "-f", "null", "-",
    ], { windowsHide: true, stdio: ["ignore", "ignore", "pipe"] });
    const sceneTimes = [];
    const silences = [];
    let silenceStart = null;
    let hasAudio = false;
    let tail = "";
    const lines = createInterface({ input: child.stderr });
    lines.on("line", (line) => {
      tail = (tail + "\n" + line).slice(-1500);
      if (/Stream #0:\d+.*Audio:/.test(line)) hasAudio = true;
      const scene = /Parsed_showinfo.*pts_time:\s*([\d.e+-]+)/.exec(line);
      if (scene && Number.isFinite(Number(scene[1]))) sceneTimes.push(Number(scene[1]));
      const start = /silence_start:\s*([\d.e+-]+)/.exec(line);
      if (start) silenceStart = Math.max(0, Number(start[1]));
      const end = /silence_end:\s*([\d.e+-]+)/.exec(line);
      if (end && silenceStart !== null) {
        silences.push({ start: silenceStart, end: Math.min(duration, Number(end[1])) });
        silenceStart = null;
      }
    });
    child.on("error", reject);
    child.on("close", (code) => {
      if (code !== 0) return reject(new Error(tail.trim() || "FFmpeg analysis failed."));
      if (silenceStart !== null) silences.push({ start: silenceStart, end: duration });
      resolve({ sceneTimes, silences, hasAudio });
    });
  });
}

module.exports = { measureSignals };
