CREATE TABLE IF NOT EXISTS vs_jobs (
 id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL, client_id TEXT NOT NULL, quote_id TEXT NOT NULL, project_id TEXT, title TEXT NOT NULL, quote_revision INTEGER NOT NULL, quote_snapshot TEXT NOT NULL, net_cents INTEGER NOT NULL CHECK(net_cents>=0), gross_cents INTEGER NOT NULL CHECK(gross_cents>=0), status TEXT NOT NULL DEFAULT 'confermata' CHECK(status IN ('confermata','progettazione','produzione','pronta','montaggio','completata','annullata')), due_date TEXT, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, UNIQUE(tenant_id,quote_id));
CREATE INDEX IF NOT EXISTS vs_jobs_tenant ON vs_jobs(tenant_id,status);
CREATE TABLE IF NOT EXISTS vs_job_operations (
 id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL, job_id TEXT NOT NULL, panel_id TEXT NOT NULL, panel_label TEXT NOT NULL, revision INTEGER NOT NULL, operation TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'da_fare' CHECK(status IN ('da_fare','in_corso','completata','bloccata')), notes TEXT NOT NULL DEFAULT '', updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, UNIQUE(tenant_id,job_id,panel_id,revision,operation));
CREATE INDEX IF NOT EXISTS vs_ops_job ON vs_job_operations(tenant_id,job_id);
CREATE TABLE IF NOT EXISTS vs_agenda (
 id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL, job_id TEXT, title TEXT NOT NULL, kind TEXT NOT NULL CHECK(kind IN ('sopralluogo','appuntamento','produzione','consegna','montaggio')), starts_at TEXT NOT NULL, ends_at TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'programmato' CHECK(status IN ('programmato','completato','annullato')), notes TEXT NOT NULL DEFAULT '');
CREATE INDEX IF NOT EXISTS vs_agenda_tenant ON vs_agenda(tenant_id,starts_at);
CREATE TABLE IF NOT EXISTS vs_job_costs (
 id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL, job_id TEXT NOT NULL, kind TEXT NOT NULL, description TEXT NOT NULL, amount_cents INTEGER NOT NULL CHECK(amount_cents>0), incurred_on TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE INDEX IF NOT EXISTS vs_costs_job ON vs_job_costs(tenant_id,job_id);
