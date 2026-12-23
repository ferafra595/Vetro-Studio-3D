# VetroStudio — Accessori STEP + DWG (importazione browser)

## Stato
Il sito è pubblicato dal percorso **public/**. La libreria tecnica utilizzata dal browser è **public/technical-accessories.js**, con:
- **public/cad-browser-import.js**: STEP → GLB e DXF ASCII;
- **public/dwg-browser-import.js**: lettura DWG nel browser tramite LibreDWG WebAssembly. Il motore è distribuito sotto `public/vendor/libredwg/{dist,wasm}` (file locali, senza CDN a runtime).

## Flusso
1. Catalogo e listini → Libreria tecnica → crea/seleziona accessorio. Il sito deve mostrare **R5 · DWG + STEP locali**.
2. Importa file STEP dell'accessorio e DWG del *glass cut-out* del produttore.
3. Specifica il layer CAD contenente **solo fori e contorni di taglio** se sono presenti più layer.
4. Se il DWG non dichiara le unità, conferma che il disegno del produttore è in millimetri. Una dichiarazione esplicita non-mm blocca sempre l'importazione.
5. Il browser interpreta solo CIRCLE e LWPOLYLINE chiuse rettilinee sul layer scelto. INSERT, archi, spline, hatch, dimensioni e geometrie miste non vengono convertiti in tagli presunti.
6. Viene visualizzato un riepilogo prima del salvataggio **in bozza**. Se il DWG è convertito con successo, viene generato e archiviato automaticamente anche un DXF ASCII in millimetri con **solo** le lavorazioni riconosciute, relativo all'origine del pattern. Si può scaricare nuovamente dal pulsante *Esporta DXF delle lavorazioni*. Il DXF non replica gli altri elementi del disegno sorgente. Poi la scheda richiede approvazione tecnica e controlli delle misure.
7. Se approvato, scegli l'accessorio sul vetro nel configuratore; i tagli restano collegati alla posizione.

L'importazione STEP senza un disegno di taglio valido **non elimina** le lavorazioni precedenti.

## Costi e licenza
Non è richiesto alcun server CAD esterno. L'interprete DWG opzionale carica `@mlightcad/libredwg-web@0.7.14` tramite CDN e WASM; progetto coperto da **GPL-3.0**. Prima di distribuire VetroStudio come SaaS commerciale a clienti, verificare licenza, attribuzioni e obblighi di fornitura del codice sorgente con consulenza legale appropriata. Zero canone per il convertitore non significa assenza di obblighi di licenza. La disponibilità del CDN e i limiti R2/Workers rimangono esterni alla garanzia del progetto.

## Limitazioni e collaudo
Il codice è controllato mediante `node --test tests/dwg-import.test.cjs` e GitHub Actions. Il workflow include un test nel browser del caricamento WASM STEP e DWG. **Non** è ancora stato effettuato un collaudo dimensionale end-to-end sul DWG GS-304 nel sito pubblicato. Il file GS-304 del produttore è DWG AC1015: questa versione è rilevata dal file originale, ma non è ancora provato che le sue entità si convertano integralmente.

I formati DWG possono contenere curve, blocchi ed entità non supportate. In tal caso il programma **deve bloccare** la generazione dei tagli, richiedendo una lavorazione verificata dall'operatore. Il modello STEP non fornisce di per sé i tagli del vetro.

Le lavorazioni risultanti non costituiscono un disegno esecutivo o un programma CNC certificato. Controllare sempre quote, spessori, riferimenti, gioco e istruzioni del produttore.

## Test automatici
GitHub Actions: `.github/workflows/test-cad.yml`.

## Verifica metrica delle cerniere condivise
Nella libreria tecnica, aprire il GLB originale, impostare datum A/B, asse, scala, orientamento e ruoli delle parti. In **Verifica metrica documentata** calcolare gli ingombri X/Y/Z orientati, distanza A–B e distanza tra i punti dell'asse. Inserire le quote indipendenti in mm, produttore/codice, riferimento del documento o della misura fisica, operatore, data e tolleranza (0,01–5 mm). Il salvataggio della dichiarazione richiede il confronto entro tolleranza per tutte le quote. Il controllo esamina i vertici e gli indici del modello, senza alterare la geometria; modifiche a geometria, trasformazioni o calibrazione invalidano l'impronta di coerenza. Finiture visive non influiscono sulle quote. Per modelli troppo complessi il confronto completo viene rifiutato, non campionato.

La dichiarazione è inserita dall'operatore, non è una firma digitale né una certificazione del produttore. La tolleranza di confronto non modifica quella di montaggio o le regole di lavorazione. Restano necessari verifica dei fori/scassi, prova del montaggio, escursione reale, giochi, serraggi e istruzioni del fabbricante.

## Controllo distanze prima della produzione
Da **Controllo commessa** → **Distanze e limiti di produzione** si vedono le distanze minime in mm per ogni lastra, incluse forature manuali e ferramenta montata su entrambi i lati. Il calcolo usa cerchi e asole come capsule, non come poligoni campionati; gli scassi aperti sono parte del contorno finale, quelli interni sono valutati anche rispetto alle forature. La distanza fra scassi distinti usa i poligoni originari (può sottostimare la distanza utile se sporgono dalla lastra). Gli archi nei contorni restano approssimati: confronto indicativo, da verificare sulle quote esatte.

Con **Configura limiti**, inserire soltanto le quote minime concordate con la vetreria, con riferimento tecnico, per materiale e spessore della lastra. I campi vuoti non hanno un valore predefinito; non indicano conformità. Cambiare materiale/spessore richiede riconferma dei limiti salvati. Lo stesso profilo può essere applicato alle lastre compatibili nel controllo corrente. Il controllo segnala i conflitti e blocca gli export tecnici DWG/DXF e scheda lavorazioni in caso di violazione, anche dalle revisioni di produzione; non modifica le lavorazioni o il preventivo commerciale. Il rapporto HTML è scaricabile anche in presenza di errori e stampabile in PDF. Non sostituisce le verifiche di resistenza, tempra, lavorabilità, tolleranze del produttore e montaggio fisico.

### Archi e diagnostica visiva CAD 2D
Le distanze fra segmenti, archi circolari, fori e asole sono ora valutate analiticamente sul profilo esportato (inclusi archi dei tagli completamente ripristinati). Se uno scasso modifica un arco e il motore booleano non può ripristinarlo, il confronto resta indicativo e occorre verificare la quota esatta; il controllo preliminare di validità del contorno continua a usare la tassellazione. Nel CAD 2D attivare **Livelli e visibilità → Controllo produzione**: le anomalie sono evidenziate in rosso, con il numero delle violazioni e il primo riferimento nel pannello. Il livello ricalcola sulle lavorazioni in modifica, senza salvare dati o alterare quote e non sostituisce il controllo definitivo prima dell'export.

### Libreria dei profili produttivi e scheda di officina (CAD 5.3)

Nel controllo consegna, aprire **Configura limiti** della lastra. Il titolare Enterprise
può salvare un nuovo profilo nominativo, dichiarando materiale, spessore, riferimento
tecnico e almeno un limite. Il tecnico può consultare e applicare i profili compatibili.
La libreria è separata per vetreria. **Salva limiti** copia i valori nella commessa;
l'archiviazione di un profilo non modifica i progetti o le revisioni precedenti.
Per aggiornare un profilo, salvarne uno nuovo e archiviare il precedente.

La scheda di officina HTML contiene disegno indicativo quotato, identificativi F (fori/asole),
S (contorni interni) e P (vertici, se il contorno non supera 20 punti), coordinate in mm
rispetto all'origine locale CAD, tratte con raggi e angoli degli archi conservati nel DXF,
lavorazioni e controllo limiti. Si può stampare o salvare in PDF dal browser.
Il disegno non è una dima in scala: fanno fede le coordinate e il file CAD verificato.
Le maschere di scasso sono indicative; la geometria finale è descritta nei contorni.
I profili sono dichiarazioni della vetreria, non limiti normativi certificati.
Verificare fisicamente i campioni e gli archi approssimati prima di produrre.

### Asole native e controllo integrità assemblaggio

Le asole del CAD sono esportate in DXF/DWG come una polilinea chiusa a quattro
vertici con due tratti rettilinei e due semicirconferenze native (bulge +1).
Diametro, lunghezza complessiva e angolo restano quelli del modello. La scheda
officina usa lo stesso profilo. Le viste di lavoro possono usare una
tassellazione per la visualizzazione, non per il file di lavorazione.
Il controllo in modifica verifica fori e asole mediante distanza geometrica
tra assi e raggi, anche nei confronti di scassi interni e contorni concavi.
Prima di esportare, la commessa viene inoltre controllata per riferimenti
mancanti, identificativi duplicati e cicli nei collegamenti. Un errore
d'integrità blocca anche l'export della singola lastra: occorre correggere il
modello, senza perdere automaticamente le lavorazioni collegate.
I contorni approssimati restano da verificare fisicamente prima di produrre.

### Movimento rigido dei gruppi collegati (CAD 5.3)

Nel progetto libero selezionare una lastra con ferramenta condivisa e aprire
**Sposta gruppo collegato** (anche dalla panoramica CAD). Il gruppo viene
individuato automaticamente attraverso tutte le cerniere condivise, anche
indirette, includendo i relativi elementi dipendenti. Posizione X/Y/Z e
rotazione Y sono riferite al centro della lastra selezionata: tutto il gruppo
si muove rigidamente; i riferimenti locali, le sagome, i fori, gli scassi,
le schede tecniche e la configurazione delle ante restano invariati.
Le rotazioni X/Z sono bloccate per conservare le cerniere verticali. Il
comando Porta i vetri a Y=0 allinea la base della lastra più bassa al piano.
Il movimento è una sola operazione di annullamento/ripristino; gli altri
gruppi e gli elementi non collegati non vengono inclusi. I vincoli esterni,
i collegamenti corrotti o i datum non coerenti impediscono l'applicazione.
La modifica non equivale a una verifica delle interferenze con l'ambiente
né a una certificazione strutturale. I modelli guidati e le lastre curve
o pieghevoli continuano a usare i propri strumenti di configurazione.

### Controllo interferenze in posizionamento libero

Aprire Assembla lastra o Sposta gruppo collegato; impostare le coordinate e
premere **Verifica interferenze**. Il controllo è non distruttivo e viene
ripetuto automaticamente prima di applicare la posizione. Confronta gli
elementi in movimento con gli oggetti esterni al gruppo, senza considerare
come errori i contatti interni di montaggio già esistenti. Usa ingombri
orientati, separazione verticale e, dove disponibili e in posa chiusa, gli
ingombri dei componenti 3D originali. Per ferramenta indicativa, lastre
non rettangolari o oggetti inclinati usa involucri conservativi. Un semplice
contatto (tolleranza numerica 0,01 mm) non è compenetrazione.
Se la posizione è incompatibile, elenca gli elementi interessati e non
salva alcuna modifica; se una geometria complessa non è verificabile,
richiede di rendere disponibile il modello 3D. Non è un controllo del
percorso fisico durante il montaggio: verifica la posizione finale chiusa.
Le modifiche dirette delle proprietà della singola lastra e i modelli guidati
mantengono il comportamento precedente. Non sostituisce il collaudo
dimensionale reale né la verifica strutturale.

### Verifica opzionale del percorso diretto di movimentazione

Nella finestra di posizionamento libero è ora disponibile **Verifica anche il
percorso diretto**, attiva di default per i gruppi collegati e selezionabile
per la lastra singola. In aggiunta al controllo della posizione finale
viene verificato il movimento virtuale dalla posizione salvata a quella
richiesta: traslazione lineare XYZ e rotazione Y simultanee del gruppo
(quantità angolare massima 360° per operazione).
Per la sola traslazione il controllo usa intervalli continui di
sovrapposizione degli involucri orientati; per la rotazione suddivide gli
intervalli e include il massimo spostamento dei punti. Non si limita a
controllare i fotogrammi. Il contatto senza compenetrazione è consentito.
La rotazione usa ingombri conservativi, anche quando il controllo finale
dispone di dettagli concavi: può quindi segnalare interferenze potenziali.
L'esito indica la prima coppia trovata e una percentuale inferiore del
movimento potenzialmente bloccato (non una misura esatta di contatto).
Non modifica il progetto in anteprima e ricontrolla tutto prima di applicare.
Se non è possibile verificare compiutamente il percorso o l'orientamento
non è supportato, suddividere in tappe o usare consapevolmente il controllo
della sola posizione finale. Disattivare l'opzione non disattiva il
controllo finale. Il percorso simulato non è una procedura automatica
di montaggio reale: la verifica tecnica e strutturale resta necessaria.

### Anteprima tridimensionale degli ingombri
Dopo **Verifica interferenze**, la finestra mostra gli involucri usati dal
controllo, non una seconda simulazione indipendente. Sono disponibili
assonometria, pianta XZ e prospetto XY. Con la verifica del percorso attiva,
il cursore 0–100% e i pulsanti Inizio, Limite rilevato e Destinazione
permettono di esplorare il movimento rigido. Il rosso identifica gli
ostacoli segnalati; l'arancio evidenzia gli elementi in movimento coinvolti
dal limite prudenziale. Il limite viene arrotondato per difetto allo 0,1%.
I fotogrammi oltre il limite sono solo illustrativi: non autorizzano
il movimento. Se la posizione finale non è valida, la vista mostra solo
gli ingombri finali, poiché il percorso non è stato verificato.
Nelle scene dense la vista può ridurre gli ingombri esterni rappresentati,
senza ridurre quelli sottoposti al controllo, e conserva gli ostacoli
segnalati. L'anteprima non rappresenta fori/scassi o geometria GLB di
dettaglio, non altera dati, apertura ante o cronologia, e viene rimossa
quando cambiano i parametri. Per applicare la posizione il CAD ripete
i controlli previsti.

### Ricerca di percorso alternativo

Se il controllo diretto rileva un ostacolo e la posizione finale è valida,
**Cerca percorso alternativo** prova sequenze di traslazioni laterali,
sollevamenti virtuali e rotazioni Y separate o combinate. La ricerca
considera gli ingombri dell'ostacolo e della scena, con deviazioni fino
a 10 m rispetto alle coordinate iniziali/finali e limiti di calcolo.
Ogni segmento è verificato in modo continuo/conservativo con tutti
gli ingombri esterni, senza spostare gli oggetti reali del progetto.
La prima soluzione verificata, tra i candidati ordinati per costo di
movimento, mostra le tappe, la lunghezza traslata del riferimento
e una preview interattiva (percentuale di avanzamento per tappe, non tempo).
La ricerca non è esaustiva né garantisce il percorso globalmente più breve.
Un esito senza risultati non dimostra l'impossibilità della movimentazione.
Se l'utente applica la posizione, il CAD verifica nuovamente tutti i
segmenti e la posizione finale sul modello corrente; un cambiamento
ostruente blocca l'operazione. Le tappe restano virtuali: si salva solo
la posizione finale con una singola operazione annullabile. Non vengono
modificati fori, scassi, collegamenti o quote produttive.
Modificare i parametri annulla la selezione del percorso. Non costituisce
una procedura fisica di installazione, sollevamento o verifica strutturale.

### Collisioni con la geometria lavorata
Per le lastre piane verticali, il controllo può scomporre la sagoma
lavorata in sottovolumi rettangolari conservativi. Le sagome concave,
i tagli laterali e i vuoti interni vengono ricavati dalla geometria
CAD e dalle lavorazioni degli accessori collegati (anche condivisi).
Fori circolari e asole sono rappresentati con poligoni inscritti:
il vuoto verificato non è mai più grande di quello nominale. I bordi
obliqui sono coperti da fasce che includono tutto il materiale.
Il controllo continuo della traiettoria, comprese le alternative,
usa questi sottovolumi e quelli già disponibili per la ferramenta
3D (celle/volumi conservativi). L'anteprima continua a disegnare
gli involucri esterni, non le cavità. Gli archi di contorno,
le lastre inclinate e le geometrie troppo complesse non vengono
trattati come vuoti esatti: si mantiene l'ingombro pieno oppure
si segnala l'impossibilità della verifica. Limiti di complessità
possono ridurre il dettaglio senza eliminare materiale; il controllo
non certifica tolleranze di montaggio né resistenza strutturale.

### Distanza minima esterna durante il posizionamento
Nel posizionamento libero è possibile impostare una **Distanza minima
esterna** da 0 a 100 mm per la singola operazione. Zero mantiene il
controllo CAD precedente; un valore positivo aggiunge una verifica
dello spazio tra gli ingombri mobili e gli elementi esterni, senza
modificare la geometria né le quote di produzione.
La posizione finale espone la coppia più vicina e la distanza euclidea
stimata fra gli ingombri conservativi (inclusi i sottovolumi
disponibili). Le compenetrazioni e il margine insufficiente vengono
indicati separatamente. Un contatto ammesso con margine zero può
bloccare una simulazione con margine positivo, anche in partenza:
i contatti interni al gruppo restano esclusi, gli ostacoli esterni no.
Con la verifica del percorso attiva, la distanza è controllata lungo
tutti i segmenti, anche durante la rotazione Y e negli itinerari
alternativi. Il limite viene calcolato con intervalli conservativi;
una distanza molto vicina alla soglia può essere segnalata come
non verificata. La distanza numerica mostrata è riferita alla
posizione finale, non al minimo esatto lungo tutta la traiettoria.
La conferma ripete i controlli; modificare il margine invalida
l'anteprima e l'eventuale alternativa. Il parametro è un criterio
di verifica geometrica virtuale, non una tolleranza normativa,
produttiva o una certificazione di montaggio.

### Rapporto tecnico delle verifiche geometriche CAD 5.3

Dopo **Verifica interferenze**, nella finestra di posizionamento libero
sono disponibili **Report tecnico (HTML / PDF)** e **Esporta controlli
CSV**. Il file HTML è autosufficiente, apribile anche senza connessione
e stampabile in A4 (dal pulsante Stampa / salva PDF oppure dal browser).
Il CSV usa UTF-8 con BOM, separatore punto e virgola, campi quotati e
protezione dei valori testuali che potrebbero essere interpretati come
formule in un foglio elettronico.

Il rapporto è una fotografia dell'ultima verifica: identifica commessa,
revisione o bozza, data ISO, lastra di riferimento, coordinate iniziali,
richieste e sottoposte al controllo, margine, esiti distinti della
posizione finale e del percorso. Include la coppia più vicina in
posizione finale, il numero di confronti, tutti i conflitti della
posizione finale (la finestra ne mostra al massimo dodici), l'eventuale
prima incompatibilità lungo il percorso con tappa e limite prudenziale,
le tappe alternative, lunghezza traslata, tentativi di ricerca e
geometrie controllate tramite sottovolumi / ingombri indicativi.
L'esito non eseguito o non verificabile è esplicito, non equivale a
superamento. Un percorso iniziale scartato viene distinto dall'alternativa
verificata.

Il report non applica posizioni, non salva dati nel progetto e non
altera lavorazioni o cronologia. Modificare le impostazioni del
movimento rimuove il report dalla finestra fino alla nuova verifica.
I documenti già scaricati restano fotografie storiche, non si aggiornano.
Il report non è una certificazione strutturale, produttiva o di montaggio:
la verifica fisica e il ricontrollo del progetto corrente restano necessari.

### Checklist di collaudo CAD 5.3

Regressioni automatiche: validazione sagome/fori/asole e scassi, import ed
export CAD, collegamenti diretti e indiretti, duplicazione e ripristino,
movimenti rigidi e rotazioni, interferenze finali e continue, margini,
percorsi alternativi, report e download da interfaccia desktop/mobile.
I workflow GitHub devono passare entrambi per il rilascio del codice.

Prima dell'uso su commesse reali resta il collaudo operativo in ambiente
di destinazione: aprire una commessa esistente, creare una lastra con
foro/asola, collegare due lastre con ferramenta calibrata, spostare il
gruppo e verificare Annulla/Ripristina; simulare un ostacolo con margine
positivo, esportare il report, salvare e riaprire la commessa, confrontare
gli elaborati DXF/DWG con il disegno approvato. Verificare anche la resa
dei GLB reali, le quote e i requisiti dichiarati dalla vetreria.
Il superamento dei test sintetici non sostituisce questa prova.

### Stabilità degli assemblaggi e riapertura
- Gli spostamenti rifiutano coordinate fuori dal dominio CAD (±10 000 000 mm,
  angoli ±36 000°), valori non numerici e pose non valide nei componenti.
  Il percorso continuo conserva il suo limite di 360° per singolo movimento.
- Prima dello spostamento viene verificato il grafo dei collegamenti: ID
  duplicati, riferimenti mancanti e cicli non devono produrre mutazioni.
  Una lastra dipendente si sposta dal riferimento padre, non isolatamente.
- L'eliminazione di una gerarchia include le cerniere che perdono la seconda
  lastra e i relativi discendenti, senza eliminare la lastra primaria esterna.
  Un comando rifiutato o uno spostamento invariato non consuma la cronologia.
- Il collaudo sintetico serializza e ricarica una commessa con due vetri a 90°,
  spessori diversi e lavorazioni distinte; verifica spostamento, costo,
  geometria locale, DXF invariato e annullamento/ripristino. Non equivale
  a una prova su commesse del cliente o al collaudo del salvataggio remoto.

### Prestazioni delle verifiche CAD 5.3
Il controllo finale usa ingombri assiali conservativi dei sottovolumi
effettivi per evitare misure esatte superflue. Una coppia viene esclusa
dal calcolo dettagliato solo se non può violare il margine richiesto né
migliorare la distanza minima già verificata. I dati dei sottovolumi sono
riutilizzati durante la singola verifica, non tra modelli modificati.
Per il percorso si usa un ingombro dell'intera traslazione o rotazione;
l'analisi continua originale rimane per le coppie potenzialmente vicine.
Non vengono modificati i limiti di complessità, le quote o le lavorazioni.

Il test di regressione su 200 elementi (60 mobili, 140 esterni) confronta
la distanza minima con un calcolo esaustivo su 8400 coppie. Altri test
controllano collisioni, margini, sottovolumi di vetri forati e ferramenta,
nonché ostacoli che si incontrano solo a metà rotazione.
Il beneficio dipende dalla distribuzione degli elementi; non è una
misura delle prestazioni grafiche o un collaudo di commesse reali.

### Rendering 3D e ciclo di vita delle risorse
- La vista WebGL ridisegna la scena su richiesta (modifica, selezione,
  cambio camera, ridimensionamento e caricamento degli asset). Durante
  un'animazione delle ante continua a produrre fotogrammi fino al termine.
  A riposo non mantiene un ciclo di rendering continuo.
- Più eventi di trascinamento nello stesso fotogramma sono accorpati:
  il modello rimane aggiornato e il rilascio del puntatore esegue il
  normale aggiornamento e salvataggio.
- Gli originali GLB sono condivisi fra istanze attive del medesimo
  accessorio; le richieste in corso sono deduplicate. Le risorse
  non necessarie vengono rilasciate dopo la ricostruzione della scena
  o la chiusura del designer, anche se il caricamento termina in ritardo.
  Le texture condivise sono possedute dall'originale, non dalle istanze.
- I test automatici controllano l'accorpamento dei fotogrammi, la
  ripresa/fine delle animazioni, l'annullamento dei callback e la
  proprietà delle risorse, inclusi caricamenti obsoleti.
  FPS, memoria GPU e consumo energetico effettivi dipendono dal dispositivo
  e restano da misurare su progetti rappresentativi in un browser reale.

### Coerenza tra sagoma CAD e file produttivi
- Prima di salvare una sagoma libera o esportare, si confrontano i
  vertici del contorno con la tassellazione del profilo parametrico.
  Sono riconosciuti i campionamenti CAD e dei modelli predefiniti;
  la tolleranza di confronto di 0,002 mm copre l'arrotondamento
  delle coordinate, non costituisce una tolleranza di produzione.
  Se il profilo non coincide, l'export viene bloccato: riaprire,
  verificare le quote e confermare la sagoma nel CAD 2D.
- Uno scasso interamente interno non sostituisce il contorno
  parametrico esterno: gli archi rimangono archi DXF nativi, anche
  con verso dei vertici invertito. DXF/DWG e scheda tecnica usano
  gli stessi profili impiegati dal controllo distanze.
- Gli scassi interni devono essere separati tra loro e dal bordo
  esatto. Contatto, intersezione o posizione esterna sono anomalie
  geometriche anche senza limiti di officina configurati.
- Un taglio aperto sul bordo può richiedere ancora la ricostruzione
  degli archi dopo la sottrazione poligonale; il report mantiene
  l'avviso di approssimazione e la verifica manuale obbligatoria.

### Collaudo quote analitiche e trasformazioni 2D
- Le quote del contorno esportato vengono ricavate dagli estremi
  effettivi delle linee e degli archi (inclusi i punti cardinali
  interni all'arco), non solo dai vertici campionati della vista 3D.
  La scheda e il rapporto distinguono l'ingombro del tracciato dalle
  dimensioni nominali della lastra salvata. Non migrano le commesse.
- Nel DXF di più lastre il posizionamento mantiene almeno 100 mm
  fra gli ingombri orizzontali effettivi; l'export singolo mantiene
  le coordinate locali e l'origine CAD. Le quote delle lavorazioni
  non sono scalate.
- Specchiature e rotazioni trasformano anche l'asse delle asole.
  L'editor non accetta un ridimensionamento per asse che, mantenendo
  archi circolari, non rispetti entrambe le dimensioni previste.
  Il confronto numerico (0,002 mm) non è una tolleranza di officina.
- I test verificano le quote ricostruite dalle entità DXF, la
  conservazione di origine e distanza, le specchiature e i
  ridimensionamenti. Il test DWG nel browser comprende un profilo
  curvo con asola obliqua a coordinate non intere; il motore
  rilegge i file e confronta coordinate, bulge e layer.
- Il risultato non certifica la producibilità: i contorni con
  archi non ricostruiti richiedono ancora verifica manuale.

### Collaudo assemblaggi e ingombri degli archi
- Il controllo della posizione finale, del percorso continuo e della
  simulazione di apertura delle ante considera l'unione conservativa
  delle dimensioni nominali, della sagoma salvata e degli estremi
  analitici del profilo CAD. Gli ingombri sono centrati e orientati
  nella posizione effettiva; una sagoma incoerente viene segnalata
  come non verificabile. Quando l'ingombro supera il nominale
  il controllo usa il volume pieno conservativo: può segnalare
  interferenze anche in zone vuote della sagoma.
- La validazione dei collegamenti condivisi usa tutte le lavorazioni
  presenti nel modello candidato, senza confonderle con quelle
  del progetto corrente durante il controllo di una copia.
- La duplicazione dell'intero gruppo conserva lo spostamento rigido
  con precisione interna di 8 decimali, rimappa i riferimenti e
  verifica nuovamente tutti i collegamenti condivisi prima di
  modificare il progetto. Un errore non crea copie o voci di cronologia.
  La verifica delle collisioni dopo la duplicazione è un'operazione
  distinta: le copie non sono automaticamente certificate montabili.
- I test includono arco sporgente dal nominale, traslazione continua,
  rotazione a 90°, ostacolo con arco nella simulazione di apertura,
  foratura in conflitto nel modello candidato e copia rigida di
  un gruppo ruotato con cerniera a schede eterogenee e undo/redo.

### Prestazioni della scena 3D (CAD 5.3)
- Durante il trascinamento di una lastra, specchio o profilo indipendente
  in progettazione libera, l'anteprima sposta la mesh esistente invece
  di ricostruire la scena. I componenti collegati, vincolati, curvi e
  le altre categorie mantengono il comportamento precedente. Al
  rilascio si esegue il ricalcolo completo, con snap e salvataggio.
  Se la mesh cambia durante il trascinamento si torna al ricalcolo.
- L'annullamento del puntatore (pointercancel) riallinea scena e
  interfaccia allo stato del modello, già modificato e annullabile
  tramite la cronologia; l'anteprima degli accessori tecnici viene
  invece scartata. Non applica lo snap.
- Ogni ricostruzione indicizza temporaneamente i montaggi primari e
  condivisi per lastra. I modelli candidati, i montaggi pendenti e
  le modifiche successive non usano un indice obsoleto.
- Test sintetico: 200 lastre e 400 accessori, confronto identico di
  fori e scassi prima/dopo; misurazione del numero di letture dei
  riferimenti di montaggio (non dei fotogrammi al secondo).
  Un secondo test verifica 120 posizioni di trascinamento e il
  fallback se mesh o vincoli non sono idonei.

### Collaudo operativo CAD 5.3 — trascinamento degli assemblaggi
- Una lastra libera con collegamenti diretti o indiretti viene
  trascinata come gruppo rigido: si aggiornano soltanto le mesh di
  anteprima, senza alterare dati, fori, scassi o cronologia.
- Al rilascio lo snap esclude gli elementi del proprio assemblaggio
  e la posizione viene applicata dalla stessa transazione usata
  dalle proprietà numeriche e dal comando Assembla. Un solo
  annullamento ripristina tutto il gruppo; un trascinamento
  interrotto scarta l'anteprima.
- I collegamenti ciclici, i riferimenti mancanti e gli assemblaggi
  vincolati non possono essere traslati separatamente. Per i gruppi
  con ferramenta condivisa resta il comando dedicato; per modelli
  guidati si usano le impostazioni del modello.
- Il collaudo automatico coinvolge anche gli effettivi gestori degli
  eventi pointerdown/move/up/cancel con camera e mesh simulate.
  Non è una misura FPS e non sostituisce le prove con GPU reale.

### CAD 6.0 — Fase 1: limiti macchina configurabili
- Il profilo produzione ammette quattro limiti massimi opzionali:
  larghezza X e altezza Y del contorno finale esportato, diametro
  foro/larghezza asola e lunghezza totale dell'asola. I precedenti
  sei limiti minimi restano invariati. Non esistono soglie CNC
  predefinite; impostare quelle concordate con l'officina.
- Le dimensioni X/Y sono misurate nel sistema locale del singolo
  elaborato, includendo gli estremi analitici degli archi nativi.
  Non ruotano automaticamente la lastra e non rappresentano l'ingombro
  dell'intero layout multi-lastra. I limiti dei fori e delle asole
  comprendono anche le lavorazioni derivanti da ferramenta tecnica.
- Superare un massimo blocca DXF, DWG e scheda di lavorazione
  attraverso il controllo già condiviso. L'editor rimane utilizzabile:
  il livello di controllo 2D evidenzia contorno e lavorazioni non
  conformi. Rapporti e schede distinguono minimo e massimo.
- Versione del profilo invariata: i campi aggiuntivi assenti valgono
  null. Libreria, documento di commessa e backend applicano la stessa
  validazione; i profili storici non sono riscritti.
- Questo controllo non è un postprocessor e non certifica la
  compatibilità CNC: utensili, fissaggio, corse effettive, tolleranze
  e processo devono essere verificati dall'officina. Se gli archi
  non sono ricostruibili, il report resta indicativo.

### CAD 6.0 — Fase 2: tolleranze dichiarate dall'officina
- Il profilo può contenere quattro scostamenti bilaterali facoltativi
  (in mm): contorno/scassi, posizione radiale del centro foro/asola,
  diametro/larghezza e lunghezza totale dell'asola. Non ci sono
  valori predefiniti. I campi vuoti non partecipano al calcolo;
  non implicano una tolleranza fisicamente nulla. Un profilo può
  contenere soltanto tolleranze.
- Il controllo aggiunge o sottrae margini nella direzione
  sfavorevole: ingombri X/Y + 2 volte lo scostamento del contorno;
  diametri ± scostamento dichiarato; distanze ridotte delle
  incertezze delle due lavorazioni interessate. Per il foro
  circolare l'ingombro cresce di posizione + metà scostamento del
  diametro; per l'asola il controllo conservativo usa posizione +
  scostamento della larghezza + metà scostamento della lunghezza.
  Variazioni angolari, deformazioni, spessore, attrezzaggio e
  processo di lavorazione non sono simulati.
- Un possibile contatto tra lavorazioni o con il contorno, anche
  quando non esiste un limite minimo, blocca l'esportazione tecnica;
  il layer produzione 2D mostra le anomalie. Le schede e il
  controllo riportano quote nominali e misure critiche nel caso
  sfavorevole. Il DXF/DWG contiene sempre la geometria nominale:
  non viene compensato per l'utensile.
- Profili storici privi di tolleranze mantengono lo stesso
  comportamento. Il salvataggio in libreria conserva i valori
  dichiarati e la commessa ne usa una copia. Non si tratta di una
  verifica metrologica o di una certificazione di macchina.

### CAD 6 – Tracciabilità della produzione

- DXF e scheda lavorazioni riportano identificativi di progetto, revisione, commessa approvata e lastra. I file scaricati condividono il riferimento nel nome; la scheda stampabile lo ripete per ciascuna lastra. Il DXF associa l'ID stabile della lastra al layer LASTRA_n tramite commenti 999. La conservazione dei commenti in DWG dipende dal convertitore: verificare il riferimento nel nome file.
- Per la ferramenta condivisa la produzione considera le lavorazioni specifiche di ciascun lato; la scheda identifica la ferramenta e la revisione della scheda tecnica quando disponibile.
- I piani approvati in precedenza con forature/scassi mancanti non vengono modificati automaticamente: salvare una nuova revisione e approvarne le lavorazioni. I piani incoerenti non consentono export tecnico o avanzamento tramite il flusso di consegna.
- La tracciabilità non costituisce archivio immutabile dei file consegnati, firma digitale o certificazione per macchine CNC.

### CAD 6 – Archivio tecnico per commessa

Da Produzione → Scheda produzione → Archivio tecnico si possono recuperare i documenti generati dopo l'introduzione dell'archivio, inclusi quelli di revisioni precedenti.

- Le esportazioni dalla produzione salvano il DXF, il DWG convertito oppure la scheda HTML stampabile prima di consegnare il file. Il PDF ottenuto tramite la stampa del browser non viene archiviato come binario PDF; resta recuperabile l'HTML originale.
- Ogni generazione crea una nuova voce: ID progetto, commessa, revisione, eventuale lastra, formato, nome, dimensione in byte, SHA-256, utente e data. Il file originale in R2 non viene sovrascritto; D1 conserva l'indice. Limite 12 MB per documento.
- Le revisioni superate o annullate sono riconoscibili nello storico e nel nome del download (prefisso SUPERATA-); non utilizzarle per nuove lavorazioni. Se cambia la revisione mentre il file viene salvato, il tentativo viene annullato.
- È necessario il binding R2 TECH_FILES già previsto da wrangler.toml. Se non è disponibile, l'esportazione da Produzione non viene consegnata come archiviata. Le esportazioni di bozza dal CAD non entrano nell'archivio.
- Il backup JSON comprende i metadati, non i binari R2. Il recupero dei binari avviene dall'archivio autorizzato per commessa. Non sono presenti firma digitale, conservazione a norma, backup automatico dei binari o verifica server-side della geometria CAD: SHA-256 verifica l'integrità dei byte salvati, non la correttezza tecnica.

### CAD 6.5 – Pacchetto di produzione e backup

- In Produzione → Scheda produzione → Pacchetto produzione ZIP, scegliere DXF oppure DXF + DWG. Vengono generati e archiviati i documenti dell'intera commessa per la revisione approvata; il server restituisce il ZIP soltanto se la revisione è ancora corrente e i byte archiviati corrispondono alle impronte SHA-256. Se una conversione successiva non riesce, i singoli file già salvati restano disponibili nell'archivio.
- Il ZIP senza compressione contiene DXF, scheda HTML stampabile, DWG se richiesto, manifest JSON, istruzioni e distinte CSV delle lastre e della ferramenta collegata. Le dimensioni del CSV sono nominali: per geometria e sagome valgono gli elaborati CAD. La ferramenta condivisa è conteggiata una volta, con i riferimenti di entrambi i lati.
- La distinta lastre contiene i link delle etichette (accesso autenticato). Scansionando le etichette QR già stampabili si può aprire l'archivio filtrato per lastra e revisione, inclusi i documenti dell'intera commessa. Le etichette superate non danno accesso al filtro operativo.
- Il titolare può selezionare i documenti dall'archivio tecnico e scaricarne una copia ZIP storica, anche per revisioni superate. Il manifest mantiene gli ID univoci e le impronte; questa è una copia manuale, non un backup automatico né un ripristino.
- Limite di 24 MB per ogni ZIP, 50 documenti selezionabili per backup; per archivi più grandi suddividere la selezione. Il pacchetto completo non è salvato come secondo oggetto R2: vengono conservati gli originali.

### Pre-rilascio – controllo di provenienza elaborati

- I nuovi DXF e HTML di produzione devono dichiarare progetto, commessa, revisione e le lastre effettivamente incluse; il server verifica i riferimenti al piano approvato prima dell'archiviazione e del nuovo ZIP. Il solo SHA-256 non garantisce che il documento appartenga alla revisione indicata.
- I vecchi elaborati restano scaricabili come storico e nel backup manuale. Un nuovo pacchetto può richiedere la rigenerazione dei file se non contengono i riferimenti strutturati. Il DWG non conserva necessariamente i commenti del DXF: verifica ancora firma del formato e integrità, non prova delle coordinate o della provenienza. Il controllo non equivale a firma digitale o certificazione CNC.
- Il collaudo browser desktop/mobile include generazione reale DXF e HTML, archivio simulato, scaricamento ZIP, apertura e chiusura del filtro QR e blocco del QR superato.
- Prima della produzione reale: usare una commessa di prova dedicata sull'istanza Cloudflare, verificare R2 e D1 reali, scaricare gli elaborati, aprirli in un CAD indipendente, confrontare quote, sagome e lavorazioni con la scheda del fornitore e verificare la stampa QR. Non effettuare lavorazioni CNC fino alla validazione dell'officina.
