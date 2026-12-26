CREATE TABLE IF NOT EXISTS tenants (id TEXT PRIMARY KEY, name TEXT NOT NULL, vat TEXT DEFAULT '', email TEXT DEFAULT '', phone TEXT DEFAULT '', address TEXT DEFAULT '', status TEXT NOT NULL DEFAULT 'active', plan_id TEXT, ends_at TEXT, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, tenant_id TEXT, email TEXT NOT NULL UNIQUE COLLATE NOCASE, password_salt TEXT NOT NULL, password_hash TEXT NOT NULL, role TEXT NOT NULL CHECK(role IN ('superadmin','tenant')), active INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, FOREIGN KEY(tenant_id) REFERENCES tenants(id));
CREATE TABLE IF NOT EXISTS sessions (token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL, expires_at TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS plans (id TEXT PRIMARY KEY, name TEXT NOT NULL, monthly REAL NOT NULL DEFAULT 0, yearly REAL NOT NULL DEFAULT 0, max_projects INTEGER DEFAULT 0, enabled INTEGER NOT NULL DEFAULT 1, features TEXT NOT NULL DEFAULT '{}', created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS clients (id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL, name TEXT NOT NULL, email TEXT DEFAULT '', phone TEXT DEFAULT '', address TEXT DEFAULT '', notes TEXT DEFAULT '', created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE INDEX IF NOT EXISTS clients_tenant ON clients(tenant_id);
CREATE TABLE IF NOT EXISTS projects (id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL, client_id TEXT, title TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'bozza', model TEXT NOT NULL DEFAULT '{}', quote TEXT NOT NULL DEFAULT '{}', revision INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE INDEX IF NOT EXISTS projects_tenant ON projects(tenant_id);
CREATE TABLE IF NOT EXISTS project_revisions (id TEXT PRIMARY KEY, project_id TEXT NOT NULL, tenant_id TEXT NOT NULL, revision INTEGER NOT NULL, model TEXT NOT NULL, quote TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS catalogue (id TEXT PRIMARY KEY, tenant_id TEXT, kind TEXT NOT NULL, name TEXT NOT NULL, unit TEXT NOT NULL DEFAULT 'pz', cost REAL NOT NULL DEFAULT 0, price REAL NOT NULL DEFAULT 0, metadata TEXT NOT NULL DEFAULT '{}', created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE INDEX IF NOT EXISTS catalogue_tenant ON catalogue(tenant_id);
CREATE TABLE IF NOT EXISTS tickets (id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL, project_id TEXT, subject TEXT NOT NULL, body TEXT NOT NULL, priority TEXT NOT NULL DEFAULT 'normale', status TEXT NOT NULL DEFAULT 'aperto', created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS ticket_messages (id TEXT PRIMARY KEY, ticket_id TEXT NOT NULL, tenant_id TEXT NOT NULL, sender TEXT NOT NULL, message TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS audit (id TEXT PRIMARY KEY, actor_id TEXT NOT NULL, tenant_id TEXT, action TEXT NOT NULL, details TEXT DEFAULT '', created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
INSERT OR IGNORE INTO plans (id,name,monthly,yearly,features) VALUES ('professional','Professional',49,490,'{"designer":true,"quotes":true,"support":true}');
INSERT OR IGNORE INTO catalogue (id,tenant_id,kind,name,unit,cost,price,metadata) VALUES
('glass-6',NULL,'vetro','Vetro temperato 6 mm','m²',60,98,'{"thickness":6}'),
('glass-8',NULL,'vetro','Vetro temperato 8 mm','m²',85,135,'{"thickness":8}'),
('glass-10',NULL,'vetro','Vetro temperato 10 mm','m²',115,180,'{"thickness":10}'),
('glass-12',NULL,'vetro','Vetro temperato 12 mm','m²',160,235,'{"thickness":12}'),
('acc-handle',NULL,'accessorio','Maniglia verticale inox','pz',23,45,'{}'),
('acc-hinge',NULL,'accessorio','Cerniera vetro/parete','pz',35,70,'{}'),
('acc-borchia',NULL,'accessorio','Borchia fissaggio inox','pz',12,24,'{}'),
('work-polish',NULL,'lavorazione','Molatura filo lucido','ml',5,10,'{}'),
('work-hole',NULL,'lavorazione','Foratura standard','pz',7,15,'{}'),
('service-install',NULL,'servizio','Posa in opera','ora',25,45,'{}'),
('service-transport',NULL,'servizio','Trasporto','viaggio',15,35,'{}');
CREATE TABLE IF NOT EXISTS signup_requests (id TEXT PRIMARY KEY, company TEXT NOT NULL, email TEXT NOT NULL, vat TEXT DEFAULT '', phone TEXT DEFAULT '', note TEXT DEFAULT '', status TEXT NOT NULL DEFAULT 'pending', created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE INDEX IF NOT EXISTS signup_status_idx ON signup_requests(status);

INSERT OR IGNORE INTO plans (id,name,monthly,yearly,features) VALUES ('enterprise','Enterprise',149,1788,'{"enterprise":true,"designer":true,"quotes":true,"support":true}');

-- Libreria tecnica: inclusa anche nelle nuove installazioni.
CREATE TABLE IF NOT EXISTS technical_accessories (
 id TEXT PRIMARY KEY,
 tenant_id TEXT NOT NULL,
 code TEXT NOT NULL,
 name TEXT NOT NULL,
 category TEXT NOT NULL DEFAULT 'cerniera',
 manufacturer TEXT NOT NULL DEFAULT '',
 glass_min REAL NOT NULL DEFAULT 4,
 glass_max REAL NOT NULL DEFAULT 25,
 price REAL NOT NULL DEFAULT 0,
 status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','approved')),
 cut_spec TEXT NOT NULL DEFAULT '{"holes":[],"cutouts":[],"origin":[0,0]}',
 model_meta TEXT NOT NULL DEFAULT '{}',
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE CASCADE,
 UNIQUE (tenant_id,code)
);
CREATE INDEX IF NOT EXISTS idx_technical_tenant ON technical_accessories(tenant_id,name);

-- Reusable production limits, isolated by workshop; archived entries are retained.
CREATE TABLE IF NOT EXISTS vs_production_profiles (
 id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL, name TEXT NOT NULL,
 material TEXT NOT NULL, thickness REAL NOT NULL, profile TEXT NOT NULL,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, archived_at TEXT
);
CREATE INDEX IF NOT EXISTS vs_production_profiles_tenant ON vs_production_profiles(tenant_id,archived_at,material,thickness);

-- New offers; legacy contract rows remain unchanged.
INSERT OR IGNORE INTO plans(id,name,monthly,yearly,max_projects,features) VALUES
('essential','Essential',49,490,0,'{"commercialVersion":2,"level":1}'),
('professional-v2','Professional',99,990,0,'{"commercialVersion":2,"level":2}'),
('enterprise-v2','Enterprise',149,1490,0,'{"commercialVersion":2,"level":3}');

-- Trial requests and activation history. Expiration never deletes tenant records.
CREATE TABLE IF NOT EXISTS vs_signup_intents(request_id TEXT PRIMARY KEY,mode TEXT NOT NULL CHECK(mode IN ('trial','paid')),requested_plan TEXT NOT NULL,activated_tenant TEXT);
CREATE TABLE IF NOT EXISTS vs_access_trials(tenant_id TEXT PRIMARY KEY,request_id TEXT UNIQUE,requested_plan TEXT NOT NULL,started_at TEXT NOT NULL,ends_at TEXT NOT NULL,converted_at TEXT,converted_plan TEXT,FOREIGN KEY(tenant_id) REFERENCES tenants(id));

CREATE TRIGGER IF NOT EXISTS vs_trial_request_guard BEFORE INSERT ON vs_access_trials WHEN NEW.request_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM signup_requests r JOIN vs_signup_intents i ON i.request_id=r.id WHERE r.id=NEW.request_id AND r.status IN ('pending','reviewed') AND i.mode='trial' AND i.activated_tenant IS NULL AND i.requested_plan=NEW.requested_plan) BEGIN SELECT RAISE(ABORT,'Richiesta di prova non attivabile'); END;
CREATE TRIGGER IF NOT EXISTS vs_revoked_user_insert BEFORE INSERT ON users WHEN NEW.role='tenant' AND EXISTS(SELECT 1 FROM tenants WHERE id=NEW.tenant_id AND status='revoked') BEGIN SELECT RAISE(ABORT,'Accessi revocati'); END;
CREATE TRIGGER IF NOT EXISTS vs_revoked_user_update BEFORE UPDATE ON users WHEN NEW.role='tenant' AND (NEW.active<>0 OR NEW.password_salt<>'' OR NEW.password_hash<>'') AND EXISTS(SELECT 1 FROM tenants WHERE id=NEW.tenant_id AND status='revoked') BEGIN SELECT RAISE(ABORT,'Accessi revocati'); END;

-- Stripe Sandbox: only explicitly created test tenants.
CREATE TABLE IF NOT EXISTS vs_stripe_sandbox(tenant_id TEXT PRIMARY KEY,checkout_key TEXT UNIQUE,price_id TEXT,session_id TEXT UNIQUE,subscription_id TEXT UNIQUE,customer_id TEXT,checkout_url TEXT,checkout_status TEXT NOT NULL DEFAULT 'none',billing_status TEXT NOT NULL DEFAULT 'none',period_end TEXT,invoice_id TEXT,invoice_paid INTEGER NOT NULL DEFAULT 0,revision INTEGER NOT NULL DEFAULT 0,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,FOREIGN KEY(tenant_id) REFERENCES tenants(id));
CREATE TABLE IF NOT EXISTS vs_stripe_sandbox_events(id TEXT PRIMARY KEY,tenant_id TEXT NOT NULL,event_type TEXT NOT NULL,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS vs_stripe_sandbox_paid(tenant_id TEXT PRIMARY KEY,subscription_id TEXT NOT NULL,price_id TEXT NOT NULL,period_end TEXT NOT NULL,invoice_id TEXT NOT NULL,cancel_at_end INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS vs_stripe_sandbox_invoices(invoice_id TEXT PRIMARY KEY,tenant_id TEXT NOT NULL,subscription_id TEXT NOT NULL,price_id TEXT NOT NULL,period_end TEXT NOT NULL,amount INTEGER NOT NULL,recorded_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS vs_stripe_sandbox_archive(subscription_id TEXT PRIMARY KEY,tenant_id TEXT NOT NULL,price_id TEXT,period_end TEXT,invoice_id TEXT,invoice_paid INTEGER NOT NULL,archived_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS vs_stripe_sandbox_config(name TEXT PRIMARY KEY,value TEXT NOT NULL);

-- Commercial intake, additive migration: legacy trial/paid intents are preserved.
CREATE TABLE IF NOT EXISTS vs_signup_details(request_id TEXT PRIMARY KEY,intent TEXT NOT NULL CHECK(intent IN ('trial','paid','demo')),source TEXT NOT NULL CHECK(source IN ('web','app')),billing_interval TEXT CHECK(billing_interval IN ('month','year')),FOREIGN KEY(request_id) REFERENCES signup_requests(id));
CREATE TABLE IF NOT EXISTS vs_signup_rate(bucket TEXT PRIMARY KEY,attempts INTEGER NOT NULL,expires_at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS vs_signup_rate_expiry ON vs_signup_rate(expires_at);
CREATE INDEX IF NOT EXISTS vs_signup_email_status ON signup_requests(lower(email),status);
