# Stripe Sandbox — Vetro Studio 3D

Questa integrazione è deliberatamente disabilitata per i clienti reali. Funziona
solo per nuove vetrerie marcate Sandbox dal Super Admin. Usa esclusivamente
dati fittizi: non collegare clienti, progetti o carte reali.

## Configurazione

1. Restare nella Sandbox "Vetro Studio" in Stripe. Verificare che i sei prezzi
   ricorrenti siano EUR, 49/490, 99/990, 149/1490 e IVA esclusa. Se Enterprise
   mensile è 150 EUR, correggere il prezzo e aggiornare il relativo price ID
   nel codice: la verifica rifiuta importi errati.
2. In Cloudflare, progetto vetro-studio-3d, aggiungere come segreto server
   `STRIPE_TEST_SECRET_KEY` la chiave privata di TEST (sk_test_..., oppure
   restricted test con i permessi necessari). Non usare chiavi live, non
   scriverla nel repository, nel frontend, in chat o nei log.
3. In Stripe Sandbox, Workbench / Webhooks, aggiungere una destinazione:
   `https://vetro-studio-3d.pages.dev/api/billing/webhook`.
   Selezionare eventi snapshot (non thin), preferibilmente API 2025-04-30.basil:
   - checkout.session.completed
   - checkout.session.expired
   - customer.subscription.created
   - customer.subscription.updated
   - customer.subscription.deleted
   - invoice.created
   - invoice.finalized
   - invoice.paid
   - invoice.payment_failed
4. Copiare il segreto di firma webhook (whsec_...) direttamente nel segreto
   Cloudflare `STRIPE_TEST_WEBHOOK_SECRET`. Ridistribuire se necessario.
5. Il primo accesso al portale crea una configurazione dedicata Sandbox,
   senza modificare quella predefinita. Il titolare può aggiornare la carta,
   consultare fatture, disdire a fine periodo e passare tra i sei prezzi.
   Cambi immediati con conguaglio Stripe; nessun rimborso automatico.
   Una modifica non pagata non attribuisce il nuovo piano.
6. In Vetro Studio, Super Admin > Pagamenti (Sandbox) > Verifica i 6 prezzi.
   Crea una vetreria di collaudo con email fittizia, password unica e prova
   Enterprise. Accedi con il titolare e apri Configurazione > Abbonamento di
   test. Scegli piano e periodicità. Utilizza la carta Stripe di test 4242 4242
   4242 4242, scadenza futura e CVC fittizio. Non inserire una carta reale.
7. Al ritorno, aggiorna lo stato: il solo redirect non attiva alcun piano.
   Servono evento firmato, dati canonici Stripe e fattura pagata. Verificare
   le funzionalità, lo storico e i casi di fallimento/rinnovo/disdetta.
   Una vetreria revocata non può essere riattivata da un webhook.

Il checkout di collaudo imposta esplicitamente managed_payments[enabled]=false
per evitare conflitti con Managed Payments e usa soltanto pagamenti di prova.
Non modifica l'impostazione globale dell'account Stripe.

Gli accessi e gli abbonamenti dei test sono associati a vetrerie dedicate
nello stesso database, con identificatori separati. Pagamenti reali, IVA
effettiva, fatturazione elettronica SDI, promozioni non sono ancora attivi. Il riabbonamento dopo una disdetta
conclusa riusa la stessa vetreria e lo stesso cliente Stripe, conservando lo
storico. Una disdetta programmata mantiene gli accessi fino alla scadenza.
I rinnovi sono elaborati dalle fatture pagate, non dal semplice cambio di data.

## Rinnovo in elaborazione

Una fattura di rinnovo ordinario in bozza o in elaborazione senza un fallimento confermato, sullo stesso
prezzo di un abbonamento già pagato e attivo, conserva l’accesso fino a 24 ore
dopo l’ultimo periodo pagato. La scadenza tecnica di accesso può essere
temporaneamente estesa, ma il registro dei periodi pagati e delle fatture resta
invariato. Eventi ripetuti non prorogano la tolleranza. Un pagamento fallito,
una disdetta effettiva o una fattura non verificata interrompe la tolleranza;
non è applicata agli upgrade, ai nuovi abbonamenti o alle vetrerie reali.
