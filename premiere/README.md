# Grayfox per Premiere

**Un plugin di Francesco Saccullo (Miura).** Grayfox propone intervalli da un master, li mostra in anteprima e permette di creare marcatori o montare una nuova sequenza in Premiere.

## Avvio su Windows

1. Installa Node.js 22 o successivo e rendi disponibili FFmpeg e FFprobe nel PATH. In alternativa, indica i percorsi con `GRAYFOX_FFMPEG_PATH` e `GRAYFOX_FFPROBE_PATH`. Per la valutazione visiva puoi avviare Ollama con `qwen3-vl:2b-instruct`. In sua assenza Grayfox valuta i segnali video e audio misurati.
2. Dal repository o dalla cartella principale dell’archivio estratto esegui `node scripts/premiere.cjs`. Nel repository puoi anche usare `npm run premiere`. Il terminale mostra il codice della sessione. Il servizio ascolta su 127.0.0.1.
3. In UXP Developer Tool scegli **Add Plugin**, seleziona `premiere/manifest.json` e carica il plugin. In Premiere apri **Grayfox** e incolla il codice. Analisi e marcatori richiedono Premiere 25.6 o successivo. La creazione delle sequenze usa le subclip native di Premiere 26.3 o successivo.

## Formati editoriali

Scegli il **Formato editoriale** e aggiungi le tue indicazioni in **Direzione**. Lascia vuoto il **Profilo di montaggio** per usare subito i preset.

| Formato | Montaggio | Variante Story |
| --- | --- | --- |
| Challenge Souls | Rendi chiara la regola della run e mostra quale ostacolo obbliga a cambiare strategia. | Segui un tentativo dalla schivata decisiva all’esito. |
| Critica breve | Sostieni una tesi con una scena leggibile e dai allo spettatore il tempo di verificarla. | Isola un dettaglio, mostra la prova e spiega cosa cambia per chi gioca. |
| Gaming comico | Mostra la meccanica, l’esperimento che la porta all’assurdo e la reazione. | Conserva la premessa, il gesto inatteso e la prima reazione. |

Per scegliere i riferimenti abbiamo considerato la pertinenza al formato e le visualizzazioni pubbliche dei singoli video. Per i tre preset di montaggio ordinario abbiamo usato questi riferimenti.

- **Challenge Souls** — [run senza attaccare, circa 12,6 milioni di visualizzazioni](https://www.youtube.com/watch?v=yKoJQhB1JAk) e [run a livello 1, circa 9,7 milioni](https://www.youtube.com/watch?v=lTpR6V6wLYc).
- **Critica breve** — [critica videoludica, circa 17,6 milioni](https://www.youtube.com/watch?v=lG2dXobAXLI) e [difficoltà nei giochi, circa 16,3 milioni](https://www.youtube.com/watch?v=A4_auMe1HsY).
- **Gaming comico** — [esperimento in Planet Coaster, circa 42 milioni](https://www.youtube.com/watch?v=BvEKky9N1tQ) e [esperimento in Raft, circa 37,1 milioni](https://www.youtube.com/watch?v=2-uQ70LZEyc).

Per le varianti Story, i riferimenti verticali sono uno [Short su una no-hit, circa 3,49 milioni di visualizzazioni](https://www.youtube.com/shorts/UOJ401OTe0A), uno [sulle hitbox, circa 6,34 milioni](https://www.youtube.com/shorts/X0jy94VP_Ko) e una [gag survival co-op, circa 121,4 milioni](https://www.youtube.com/shorts/bPtZhnG6X00). I conteggi YouTube consultati il 24 novembre 2026 guidano la scelta editoriale. Il tempo di visione e le visualizzazioni delle Stories Instagram sono metriche distinte. Il profilo statistico si costruisce con gli export locali che scegli tu.

## Riferimenti personali e visualizzazioni

1. Importa in Premiere gli export di riferimento che puoi usare per questo scopo. Scegli un formato, indica un nome per il profilo e assegna un alias stabile a ogni fonte, per esempio *Canale A*. Seleziona più video della stessa fonte e premi **Impara dai video selezionati**.
2. Per una Story con dati dagli Instagram Insights, seleziona un singolo export e inserisci le sue visualizzazioni, anche zero. Confronta conteggi raccolti dopo lo stesso intervallo, ad esempio 24 ore. Per aggiornare il valore seleziona di nuovo lo stesso file, profilo e alias. Se lasci il campo vuoto, Grayfox conserva il conteggio precedente.
3. In presenza di conteggi, Grayfox prende le tre Stories più viste di ogni fonte e include le eventuali pari merito al terzo posto. Usa solo i riferimenti con conteggio. Se mancano tutti i conteggi usa tutte le Stories del profilo. Calcola poi le mediane per fonte e fra fonti, dando a ognuna lo stesso peso. I riferimenti per video ordinari e Stories vengono conservati separatamente. Per apprendere ritmi distinti per genere scegli nomi diversi per i profili, per esempio *No-hit* e *Co-op*.

Il motore salva impronte dei file, alias, profili, misure di montaggio e visualizzazioni inserite in `~/.grayfox/premiere-styles.json`. Ogni file conta una volta per profilo e tipo di formato. L’affinità di ritmo e silenzio contribuisce per il 40% alla selezione insieme al punteggio editoriale. Il motore misura i cambi d’immagine, compresi quelli dovuti al gameplay, e analizza il primo flusso audio. Un profilo appreso orienta anche la durata delle finestre candidate e l’accorciamento delle pause.

## Creare una sequenza

Seleziona un master locale a frame rate costante, con interpretazione e velocità originali. Indica direzione e durata, quindi scegli **Trova Story Clips** o **Proponi un primo montaggio**. Controlla gli intervalli e la durata effettiva prima di confermare **Aggiungi marcatori** o **Crea sequenza**.

I preset Story accettano una durata richiesta fra 3 e 60 secondi. **Crea Story 9:16** dispone gli estratti con audio e video in una nuova sequenza verticale da 1080 × 1920 pixel quadrati. Controlla il ritaglio di HUD e facecam nel monitor Programma e regola posizione e scala secondo la scena.

Per eseguire i test nel repository, usa `npm ci` e `npm run test:premiere`. Per il collaudo in Premiere, controlla primo e ultimo fotogramma, sincronismo audio e inquadratura su una registrazione reale.

## Licenza e crediti

Grayfox per Premiere è distribuito con [licenza Apache 2.0](./LICENSE). Il credito originale è **Francesco Saccullo (Miura)**. L’[avviso di attribuzione](./NOTICE) e i [metadati di citazione](./CITATION.cff) accompagnano il pannello e l’archivio sorgente.

La licenza copre il contenuto originale della cartella `premiere/`, il servizio `scripts/premiere.cjs`, il test `scripts/premiere.test.cjs` e i quattro moduli utilizzati dal servizio nella cartella `electron/`, ossia `edit-planner.cjs`, `edit-style.cjs`, `local-ai.cjs` e `media-signals.cjs`. Le dipendenze esterne, i modelli e i media di riferimento conservano le rispettive licenze.
