# Richieste commerciali – Vetro Studio

Il sito commerciale e il gestionale condividono il registro di richieste
esistente in D1. Il sito continua a inoltrare lato server verso
`POST /api/signup-request`. Nessun pagamento o account viene creato
automaticamente.

## Contratto dell'endpoint

JSON con `company`, `email`, `mode` (trial, demo, paid), `plan_id`
(essential, professional-v2, enterprise-v2), e opzionalmente `phone`,
`vat`, `note`, `source` (web/app), `billing_interval` (month/year).
La sorgente è una classificazione informativa, non un'autenticazione.
Il vecchio proxy web continua a funzionare: la richiesta mode=paid
con prefisso riservato `[SITO WEB] DEMO COMMERCIALE (solo contatto, non attivare)`
è classificata come demo. Anche le richieste storiche vengono lette così.
Non è necessario un nuovo database né una migrazione manuale.

## Gestione Super Admin

- Filtri per tipo e stato; dettagli e presa in carico delle richieste.
- La prova può essere attivata solo da una richiesta di tipo trial
  aperta. Demo e richieste di pagamento restano contatti commerciali.
- Chiudi/Rifiuta conserva la richiesta e registra la modifica nell'audit.
- Una richiesta chiusa, rifiutata o attivata non può essere riaperta
  dalla stessa procedura. Un nuovo contatto può inviare una nuova richiesta.
- Un solo elemento aperto per email normalizzata e tipologia. Un invio
  ripetuto non sovrascrive i dati esistenti, anche se cambia il piano.
  Una prova non viene registrata nuovamente per un'email già associata a
  un account, incluso quello revocato. La risposta pubblica rimane generica
  per non rivelare se un indirizzo esiste.

## Protezioni applicative

JSON massimo 6000 byte, tipi e campi validati, honeypot opzionale,
limiti fissi di 8 richieste/ora per email, 60/10 minuti per IP Cloudflare
quando disponibile, 300/10 minuti complessive. I contatori sono atomici,
gli identificatori email/IP nei contatori sono hash, non valori in chiaro.
I contatori scaduti vengono eliminati al successivo invio. Non si
considera il campo source o l'header Origin una prova di identità.
Prima del lancio è consigliato aggiungere protezioni Cloudflare WAF/Turnstile
e un segreto server-to-server condiviso tra le due applicazioni, coordinando
la modifica del proxy. Non sono stati aggiunti email automatiche né
pagamenti reali in questa fase.

## Collaudo

Inviare dal sito solo dati fittizi distinti per demo, prova e abbonamento.
Verificare il Super Admin, poi inviare nuovamente lo stesso tipo con la stessa
email. Deve apparire una sola richiesta aperta. Verificare che soltanto
la prova renda disponibile "Attiva prova" e che l'operazione non tocchi
altri account, dati o Stripe.
