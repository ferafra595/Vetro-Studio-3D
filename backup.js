// Read-only backup helpers. Never accept arbitrary R2 keys from clients.
export const backupTables=['clients','projects','project_revisions','catalogue','tickets','ticket_messages','tenant_preferences','vs_production_profiles','technical_accessories','vs_jobs','vs_job_operations','vs_production_plans','vs_production_exports','vs_production_assignments','vs_agenda','vs_job_costs','vs_suppliers','vs_stock','vs_stock_sale_prices','vs_stock_suppliers','vs_technical_stock_links','vs_stock_moves','vs_stock_cuts','vs_purchase_orders','vs_purchase_lines','vs_purchase_receipts','vs_material_requests','vs_documents','vs_receipts','vs_job_payments','vs_payment_allocations','vs_supplier_bills','vs_supplier_payments','vs_client_tax','vs_fiscal_profiles','vs_fiscal_xml','vs_fiscal_events','vs_crm_profiles','vs_crm_contacts','vs_crm_deals','vs_crm_tasks','vs_offers','vs_offer_groups','vs_offer_group_items','vs_document_jobs','audit'];
const validId=s=>typeof s==='string'&&/^[a-zA-Z0-9_-]{1,128}$/.test(s);
export function technicalKey(tenant,id,ext){if(!validId(tenant)||!validId(id)||!['dwg','dxf','step','glb'].includes(ext))throw Error('Identificativo file non valido');return 'technical/'+tenant+'/'+id+'/'+ext}
export async function backupFiles(db,bucket,tenant){
 const exists=await db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='technical_accessories'").first();
 if(!exists)return {items:[],available:!!bucket};
 const rows=(await db.prepare('SELECT id,code,name,model_meta FROM technical_accessories WHERE tenant_id=? ORDER BY id').bind(tenant).all()).results;
 const items=[];for(const row of rows){let meta={};try{meta=JSON.parse(row.model_meta||'{}')||{}}catch{}for(const ext of ['dwg','dxf','step','glb'])if(meta[ext])items.push({id:row.id,code:row.code,name:row.name,ext,size:meta[ext].size||null})}
 return {items,available:!!bucket};
}
export function inspectBackup(data,tenant){
 if(!data||data.format!=='vetrostudio-data'||data.version!==2||data.tenantId!==tenant||!data.data||typeof data.data!=='object'||Array.isArray(data.data))throw Error('Formato o vetreria non corrispondente');
 const counts={},issues=[];
 const missingTables=backupTables.filter(t=>!Object.hasOwn(data.data,t));
 if(!Object.keys(data.data).length)throw Error('Backup privo di tabelle');
 for(const [table,rows] of Object.entries(data.data)){
  if(!backupTables.includes(table)||!Array.isArray(rows))throw Error('Tabella non consentita: '+table);
  if(rows.some(r=>!r||typeof r!=='object'||Array.isArray(r)||r.tenant_id!==tenant))throw Error('Record fuori vetreria: '+table);
  counts[table]=rows.length;
 }
 const keys=table=>new Set((data.data[table]||[]).map(r=>r.id));
 const links=[['vs_stock_suppliers','stock_id','vs_stock'],['vs_stock_suppliers','supplier_id','vs_suppliers'],['vs_technical_stock_links','stock_id','vs_stock'],['vs_technical_stock_links','technical_id','technical_accessories'],['vs_stock_sale_prices','stock_id','vs_stock'],['vs_material_requests','job_id','vs_jobs'],['vs_material_requests','stock_id','vs_stock'],['vs_production_assignments','operation_id','vs_job_operations'],['vs_production_exports','job_id','vs_jobs'],['vs_production_plans','job_id','vs_jobs'],['vs_production_plans','project_id','projects'],['vs_fiscal_events','document_id','vs_documents'],['vs_offer_groups','client_id','clients'],['vs_offer_group_items','group_id','vs_offer_groups'],['vs_offer_group_items','project_id','projects'],['vs_document_jobs','document_id','vs_documents'],['vs_document_jobs','job_id','vs_jobs'],['vs_job_payments','job_id','vs_jobs'],['vs_payment_allocations','payment_id','vs_job_payments'],['vs_payment_allocations','document_id','vs_documents'],['vs_offers','quote_id','projects'],['vs_offers','client_id','clients'],['vs_offers','job_id','vs_jobs'],['vs_crm_profiles','client_id','clients'],['vs_crm_contacts','client_id','clients'],['vs_crm_deals','client_id','clients'],['vs_crm_deals','quote_id','projects'],['vs_crm_tasks','client_id','clients'],['vs_crm_tasks','deal_id','vs_crm_deals'],['projects','client_id','clients'],['vs_jobs','client_id','clients'],['vs_jobs','quote_id','projects'],['vs_jobs','project_id','projects'],['vs_job_operations','job_id','vs_jobs'],['vs_job_costs','job_id','vs_jobs'],['vs_stock_moves','stock_id','vs_stock'],['vs_stock_moves','job_id','vs_jobs'],['vs_stock_cuts','id','vs_stock_moves'],['vs_stock_cuts','stock_id','vs_stock'],['vs_stock_cuts','job_id','vs_jobs'],['vs_purchase_lines','order_id','vs_purchase_orders'],['vs_purchase_lines','stock_id','vs_stock'],['vs_purchase_receipts','order_id','vs_purchase_orders'],['vs_purchase_receipts','line_id','vs_purchase_lines'],['vs_purchase_receipts','id','vs_stock_moves'],['vs_documents','job_id','vs_jobs'],['vs_receipts','document_id','vs_documents'],['vs_supplier_payments','bill_id','vs_supplier_bills']];
 for(const [table,field,target] of links){const ids=keys(target);for(const row of data.data[table]||[])if(row[field]&&!ids.has(row[field]))issues.push({table,id:row.id,field,target})}
 return {counts,issues,valid:issues.length===0,missingTables};
}
