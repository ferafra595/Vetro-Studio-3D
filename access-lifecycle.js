// Access lifecycle is separate from billing: no payment or automatic renewal.
export const TRIAL_PLAN='trial-enterprise';
export const DAY_MS=86400000;
export const TRIAL_DAYS=14;
export const RETENTION_DAYS=30;
export const TRIAL_REMINDER_DAYS=3;
const ddl=[
 "CREATE TABLE IF NOT EXISTS vs_signup_intents(request_id TEXT PRIMARY KEY,mode TEXT NOT NULL CHECK(mode IN ('trial','paid')),requested_plan TEXT NOT NULL,activated_tenant TEXT)",
 "CREATE TABLE IF NOT EXISTS vs_access_trials(tenant_id TEXT PRIMARY KEY,request_id TEXT UNIQUE,requested_plan TEXT NOT NULL,started_at TEXT NOT NULL,ends_at TEXT NOT NULL,converted_at TEXT,converted_plan TEXT,FOREIGN KEY(tenant_id) REFERENCES tenants(id))",
 "CREATE TRIGGER IF NOT EXISTS vs_trial_request_guard BEFORE INSERT ON vs_access_trials WHEN NEW.request_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM signup_requests r JOIN vs_signup_intents i ON i.request_id=r.id WHERE r.id=NEW.request_id AND r.status IN ('pending','reviewed') AND i.mode='trial' AND i.activated_tenant IS NULL AND i.requested_plan=NEW.requested_plan) BEGIN SELECT RAISE(ABORT,'Richiesta di prova non attivabile'); END",
 "CREATE TRIGGER IF NOT EXISTS vs_revoked_user_insert BEFORE INSERT ON users WHEN NEW.role='tenant' AND EXISTS(SELECT 1 FROM tenants WHERE id=NEW.tenant_id AND status='revoked') BEGIN SELECT RAISE(ABORT,'Accessi revocati'); END",
 "CREATE TRIGGER IF NOT EXISTS vs_revoked_user_update BEFORE UPDATE ON users WHEN NEW.role='tenant' AND (NEW.active<>0 OR NEW.password_salt<>'' OR NEW.password_hash<>'') AND EXISTS(SELECT 1 FROM tenants WHERE id=NEW.tenant_id AND status='revoked') BEGIN SELECT RAISE(ABORT,'Accessi revocati'); END"
];
const ready=new WeakMap();
export async function accessReady(db){
 if(!ready.has(db))ready.set(db,db.batch(ddl.map(s=>db.prepare(s))).catch(e=>{ready.delete(db);throw e}));
 await ready.get(db);
}
export function trialWindow(now=Date.now()){
 return {startedAt:new Date(now).toISOString(),endsAt:new Date(now+TRIAL_DAYS*DAY_MS).toISOString()};
}
export function trialInfo(endsAt,now=Date.now()){
 const valid=typeof endsAt==='string'&&/^\d{4}-\d{2}-\d{2}T/.test(endsAt)&&Number.isFinite(Date.parse(endsAt));
 const expiry=valid?Date.parse(endsAt):0;
 const remaining=expiry-now,expired=!valid||remaining<=0;
 return {endsAt:valid?endsAt:null,startedAt:valid?new Date(expiry-TRIAL_DAYS*DAY_MS).toISOString():null,expired,remainingDays:expired?0:Math.ceil(remaining/DAY_MS),reminder:!expired&&remaining<=TRIAL_REMINDER_DAYS*DAY_MS,retentionUntil:valid?new Date(expiry+RETENTION_DAYS*DAY_MS).toISOString():null};
}
