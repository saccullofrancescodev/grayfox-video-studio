// SPDX-FileCopyrightText: 2026 Francesco Saccullo
// SPDX-License-Identifier: Apache-2.0
"use strict";

// Fit robust targets in two stages so prolific creators do not dominate a format.
function median(values) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

function referenceMetrics(duration, sceneTimes, silences, hasAudio) {
  const changes = sceneTimes.filter((time) => time > 0 && time < duration);
  const boundaries = [0, ...changes, duration];
  const shots = boundaries.slice(1).map((end, i) => end - boundaries[i]);
  const quiet = silences.reduce((sum, interval) =>
    sum + Math.max(0, Math.min(duration, interval.end) - Math.max(0, interval.start)), 0);
  return {
    cutRate: changes.length * 60 / duration,
    shotSeconds: median(shots),
    pauseSeconds: hasAudio ? (median(silences.map((s) => Math.max(0, Math.min(duration, s.end) - Math.max(0, s.start)))) || 0) : null,
    quietRatio: hasAudio ? Math.min(1, quiet / duration) : null,
  };
}

function fitStyle(references) {
  if (!references.length) return null;
  const creators = new Map();
  for (const ref of references) {
    if (!creators.has(ref.creator)) creators.set(ref.creator, []);
    creators.get(ref.creator).push(ref);
  }
  const profile = { creators: [...creators.keys()], videos: references.length };
  for (const key of ["cutRate", "shotSeconds", "quietRatio", "pauseSeconds"]) {
    const centers = [...creators.values()].map((group) =>
      median(group.map((ref) => ref[key]).filter(Number.isFinite)));
    profile[key] = median(centers.filter(Number.isFinite));
  }
  return profile;
}

function fitStoryStyle(references) {
  const measured = references.filter((ref) => Number.isSafeInteger(ref.storyViews) && ref.storyViews >= 0);
  if (!measured.length) return fitStyle(references);
  const byCreator = new Map();
  for (const ref of measured) {
    if (!byCreator.has(ref.creator)) byCreator.set(ref.creator, []);
    byCreator.get(ref.creator).push(ref);
  }
  const selected = [];
  for (const group of byCreator.values()) {
    group.sort((a, b) => b.storyViews - a.storyViews);
    const cutoff = group[Math.min(group.length, 3) - 1].storyViews;
    selected.push(...group.filter((ref) => ref.storyViews >= cutoff));
  }
  return { ...fitStyle(selected), measuredStories: measured.length };
}

function styleFit(metrics, style) {
  // Log distance treats deviations above and below the reference pace symmetrically.
  const pace = Math.abs(Math.log((metrics.cutRate + 1) / (style.cutRate + 1)));
  const distances = [pace];
  if (Number.isFinite(metrics.quietRatio) && Number.isFinite(style.quietRatio)) {
    distances.push(4 * Math.abs(metrics.quietRatio - style.quietRatio));
  }
  const distance = distances.reduce((a, b) => a + b, 0) / distances.length;
  return Math.round(100 * Math.exp(-distance));
}

function pausesToShorten(silences, style) {
  if (!Number.isFinite(style?.pauseSeconds)) return silences;
  // The planner already leaves 80 ms at each end of a removed pause.
  const margin = Math.max(0, style.pauseSeconds / 2 - 0.08);
  return silences.map(({ start, end }) => ({ start: start + margin, end: end - margin }))
    .filter(({ start, end }) => end - start >= 0.45);
}

module.exports = { fitStyle, fitStoryStyle, referenceMetrics, styleFit, pausesToShorten };
