# Grayfox · Copione

Progetto sperimentale di Francesco Saccullo (Miura) per Codex. Branch di lavoro `codex/copione-essay-lab`, derivato dal plugin Premiere. Il prototipo vive in questa cartella e si prova separatamente. Il disegno del flusso utente di Francesco guiderà la schermata definitiva.

## Obiettivo

Trasformare una cartella di registrazioni di gameplay e un copione italiano in un primo montaggio di un video essay, modificabile in Premiere. Il testo stabilisce l’ordine degli argomenti. Si usano soltanto le scene necessarie. Il primo caso di prova è un playthrough di Phantom Blade Zero. I preset esistenti, il plugin in uso e il ramo principale sono fuori dall’ambito delle modifiche.

## Prova disponibile

Con Python 3.9+ e FFmpeg nel PATH, dalla radice del repository su Windows:

```powershell
py -3 labs/copione/demo.py "$env:TEMP/Grayfox-Copione-Prova"
```

Scegli una cartella nuova a ogni esecuzione. In Premiere crea un progetto vuoto, importa **Copione.xml** con **File → Importa**, apri la sequenza e salva il progetto come .prproj. Per il pacchetto demo già generato, se Premiere chiede di ricollegare i file seleziona i media nella stessa cartella dell’XML. Lo script genera percorsi validi sul computer che lo esegue.

La prova dura 10 secondi. V1 contiene un’immagine animata di test. A1 simula il parlato da 0–4 e 6–10 secondi. A2 simula il mix originale del gameplay da 4–6 secondi. A3 suona dall’inizio alla fine. I tre toni distinti permettono di sentire l’alternanza. L’XML di interscambio è nel formato Final Cut Pro 7. La prova verifica la struttura della sequenza. La ricerca delle scene e la schermata Copione sono lavoro da implementare.

## Incarico per Codex

1. Aggiungi al laboratorio una sezione **Copione** con selezione di una cartella video, editor per scrivere o incollare il parlato, import di una narrazione registrata facoltativa e selezione della colonna sonora. Conserva il progetto di lavoro localmente, inclusi abbinamenti e correzioni manuali.
2. Dividi il testo in passaggi modificabili. Permetti all’autore di contrassegnare un intervallo come **Lascia sentire il gioco**, impostarne la durata e specificare che cosa cercare. Esempio: dopo «Guardate qua quante botte ho preso», mostra la serie di colpi fino alla reazione. Una pausa del narratore può essere intenzionale: evita di assegnare automaticamente audio originale a ogni silenzio.
3. Indicizza gli export della cartella. Riusa il rilevamento di scene e silenzi in `electron/media-signals.cjs` e la valutazione visiva locale in `electron/local-ai.cjs`. Aggiungi trascrizione locale con timecode del commento misto al gioco. Le parole del copione possono essere diverse da quelle pronunciate durante il gameplay. Mostra miniature, file e punti di ingresso/uscita delle scene candidate. Se immagini e trascrizione sono insufficienti lascia un segnaposto. Consenti sostituzione, rifinitura e blocco delle scelte.
4. Con voce finale registrata, allinea le frasi ai tempi reali e preserva le pause. Con solo testo genera durate stimate e marcatori per la voce da registrare. Un passaggio originale può prolungare la timeline senza troncare il discorso. Mantieni il video selezionato su V1, il parlato su A1, il mix microfono+gioco su A2 nei passaggi indicati e la musica continua su A3. Se la musica è troppo corta proponi un loop o un altro brano prima di esportare. Mantieni i volumi regolabili.
5. Esporta una sequenza con media collegati ai file originali, timecode e tracce editabili. Parti dalla prova XML e verifica in Premiere su Windows con un progetto salvato e riaperto. Registra eventuali media mancanti e consenti il ricollegamento. Le registrazioni personali restano sul PC di Francesco.
6. Verifica su una cartella con almeno due sessioni, anche con nomi simili. Prova copione senza voce, copione con voce, scena mancante, audio misto poco comprensibile e media a frame rate differenti. Controlla sincronismo, pause di narrazione e continuità musicale. Aggiorna qui lo stato verificato per la sessione Codex successiva.

**Primo traguardo dopo la demo:** una schermata locale con tre passaggi e scelta manuale delle clip, salvataggio e riapertura delle decisioni, esportazione dei file reali. Poi aggiungi i suggerimenti automatici. Confronta ogni iterazione con il flusso disegnato da Francesco quando disponibile.
