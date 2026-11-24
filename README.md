# Grayfox Video Studio

Local-first Windows video editor for direction-aware first cuts, ranked Story Clips, and meme-beat discovery.

## Runtime

- Grayfox persists the user, export folder, profile, and project options locally. Source-video paths are intentionally reconnected on demand.
- FFmpeg and FFprobe perform scene/audio analysis and render H.264/AAC MP4 files.
- Ollama with `qwen3-vl:2b-instruct` evaluates sampled video frames locally. No OpenAI key is required.
- If Ollama is unavailable, Grayfox labels and uses its measured scene/silence fallback instead of inventing an AI result.

## Development

- `npm start` — run the Electron app
- `npm run preview` — open a local HTTP preview server on port 4177 (UI only)
- `npm test` — interaction, security configuration, local-ranking and meme-score tests
- `npm run test:electron` — launch a hidden Electron window and verify onboarding, the desktop bridge, and preference persistence
- `npm run test:ffmpeg` — create three real MP4 cuts and verify duration/codecs
- `npm run test:edit` — concatenate three non-contiguous source sections and verify the rendered MP4
- `npm run test:ai` — generate a video, analyze it with local Qwen3-VL, render the selected range, and verify it with FFprobe
- `npm run test:all` — run all of the above
- `npm run dist` — run the complete suite and build the Windows portable executable
- `npm run deploy:update-local` — atomically deploy a checksum-verified runtime update; restart Grayfox to activate it
- `npm run rollback:update-local` — switch the local runtime pointer back to the previous deployed build

## Installer and local updates

Grayfox 0.2.4 introduces a stable launcher. Install an updater-enabled build once;
subsequent producer-test changes can be deployed as small runtime bundles without
rebuilding the Windows executable. The launcher verifies every bundled file
against its SHA-256 manifest and falls back to the packaged runtime if validation
fails. Local updates never contain a GitHub token. A signed remote feed can be
connected later for end-user distribution.

## Implemented workflows

### Video Ops

1. Import a local video.
2. Choose final use, tone tokens, and editing direction.
3. Grayfox detects scene changes and silence, samples candidate frames, and sends only those frames plus the brief to local Qwen3-VL.
4. Grayfox builds a hook/body/close timeline from multiple ranked ranges, removes measured pauses, and can reorder sections to follow the direction.
5. FFmpeg trims and concatenates the timeline into a new H.264/AAC MP4, which is shown for review with the segment count and removed duration.

### Story Clips

1. Choose target length, platform, and tone.
2. Grayfox returns three real ranges ranked by local vision and measured media signals.
3. Every candidate shows an edit score and a separate meme score with a grounded explanation.
4. “Render clip” creates a real MP4 from the selected range.

The source file is never modified. Model output is treated as a recommendation; the measured timestamps remain reviewable before export.

## Version archive

The repository contains the current source. Historical Windows executables are
stored as GitHub Release assets rather than committed to Git. See
[`VERSIONS.md`](./VERSIONS.md) for the exact archive inventory and limitations.

## Grayfox per Premiere (anteprima Windows)

Il pannello propone Story Clips e primi montaggi. Un profilo per formato apprende la frequenza dei cambi visivi, la durata tipica delle inquadrature e le pause da export video locali. Riconosce cambi d’immagine anche quando dipendono dal gameplay. I profili descrivono i riferimenti scelti: per valutare la retention servono dati di pubblico separati.

1. Installa Node.js 22 o successivo e rendi disponibili FFmpeg e FFprobe nel PATH, oppure indica i binari con `GRAYFOX_FFMPEG_PATH` e `GRAYFOX_FFPROBE_PATH`. Per la valutazione visiva puoi usare Ollama come descritto sopra.
2. Dalla cartella del repository esegui `npm run premiere`. Il terminale fornisce un codice valido per quella sessione. Il motore ascolta sul solo loopback di Windows.
3. In UXP Developer Tool usa **Add Plugin**, seleziona `premiere/manifest.json` e caricalo in Premiere. Apri **Grayfox** e incolla il codice. Premiere 25.6+ supporta analisi e marcatori. **Crea sequenza** usa le subclip di Premiere 26.3+.
4. Importa nel progetto gli export di riferimento che puoi usare per questo scopo. Seleziona uno o più video dello stesso creator, indica un nome per il profilo (es. *Highlight gaming*) e il creator, poi premi **Impara dai video selezionati**. Ripeti con altri creator mantenendo lo stesso nome profilo. La stessa identica copia conta una volta per profilo. I nomi non distinguono maiuscole e minuscole.
5. Seleziona un singolo master locale, indica direzione e durata, poi scegli **Trova Story Clips** o **Proponi un primo montaggio**. Il campo profilo vuoto usa l’analisi standard. Ogni proposta mostra intervalli e durata effettiva. Conferma **Aggiungi marcatori** o **Crea sequenza** per applicarla. Il montaggio crea estratti con audio e video nel bin della sorgente e li dispone in una nuova sequenza.

Il motore salva impronte dei file, nomi di creator e profilo, e misure aggregate in `~/.grayfox/premiere-styles.json`. Calcola la mediana dei video per creator e poi la mediana fra creator. L’affinità di ritmo e silenzio contribuisce per il 40% alla selezione insieme al punteggio editoriale di Grayfox. Per il primo montaggio, la durata tipica delle inquadrature orienta le finestre candidate e la pausa tipica orienta l’accorciamento dei silenzi. L’analisi usa il primo flusso audio del file. Usa master completi a frame rate costante, con interpretazione e velocità originali.

Dopo `npm ci`, esegui `npm run test:premiere` per verificare apprendimento, deduplicazione e selezione su file video generati, oltre al collegamento locale. Per il collaudo in Premiere, prova una registrazione con parlato e controlla il primo e l’ultimo frame e il sincronismo audio della sequenza creata.

### Riferimenti dei tre formati editoriali

In **Montaggio → Formato editoriale** puoi scegliere una direzione e aggiungere le tue indicazioni. Ogni formato funziona anche al primo avvio, con il campo **Profilo di montaggio** vuoto. La direzione guida la proposta del modello visivo, mentre il tono entra anche nella selezione basata su scene e audio. Un profilo addestrato con il pulsante **Impara dai video selezionati** può aggiungere le misure dei tuoi riferimenti locali.

| Formato | Esempi pubblici di riferimento | Direzione editoriale |
| --- | --- | --- |
| Challenge Souls · Iron Pineapple | [Elden Ring senza attaccare, circa 12,6 milioni di visualizzazioni](https://www.youtube.com/watch?v=yKoJQhB1JAk) e [la run a livello 1, circa 9,7 milioni](https://www.youtube.com/watch?v=lTpR6V6wLYc) | Far capire la regola, selezionare l’ostacolo che impone un cambio di strategia e mostrarne l’esito. |
| Essay breve · videogamedunkey | [Game Critics, circa 17,6 milioni](https://www.youtube.com/watch?v=lG2dXobAXLI) e [Difficulty in Videogames, circa 16,3 milioni](https://www.youtube.com/watch?v=A4_auMe1HsY) | Sostenere una tesi con una scena precisa e dare il tempo di vedere la prova prima del commento successivo. |
| Gaming comico · Let’s Game It Out | [Planet Coaster, circa 42 milioni](https://www.youtube.com/watch?v=BvEKky9N1tQ) e [Raft, circa 37,1 milioni](https://www.youtube.com/watch?v=2-uQ70LZEyc) | Rendere comprensibile la meccanica, mostrare come l’esperimento la porta all’assurdo e conservare la reazione. |

La selezione del 24 novembre 2026 usa i conteggi pubblici indicizzati e la pertinenza al formato. Le indicazioni di montaggio sono proposte editoriali. Il tempo di visione e la durata media effettiva richiedono i [rapporti di YouTube Analytics](https://support.google.com/youtube/answer/9313698). I video elencati sono riferimenti per la visione. L’addestramento statistico usa gli export locali scelti per quel fine.
