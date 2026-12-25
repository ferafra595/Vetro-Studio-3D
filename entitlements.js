import {TRIAL_PLAN,trialInfo} from './access-lifecycle.js';
// Versioned offers: legacy IDs retain their existing contract, prices and permissions.
export const commercialPlans=Object.freeze([
 {id:'essential',name:'Essential',monthly:49,yearly:490,level:1},
 {id:'professional-v2',name:'Professional',monthly:99,yearly:990,level:2},
 {id:'enterprise-v2',name:'Enterprise',monthly:149,yearly:1490,level:3}
]);
export const isCommercialPlan=id=>commercialPlans.some(p=>p.id===id);
export function planPolicy(planId,features={}){
 const plan=commercialPlans.find(p=>p.id===(planId===TRIAL_PLAN?'enterprise-v2':planId));
 if(plan){
  const advanced=plan.level>=2,enterprise=plan.level===3;
  return {version:2,level:plan.level,enterprise,management:true,designer:advanced,cad:advanced,production:advanced,finance:true,staff:true,analytics:true,advancedAnalytics:advanced,advancedStock:advanced,technical:enterprise,technicalExport:enterprise,optimization:enterprise,simulation:enterprise};
 }
 const enterprise=planId==='enterprise'||features.enterprise===true;
 return {version:1,enterprise,management:enterprise,designer:true,cad:enterprise,production:enterprise,finance:enterprise,staff:enterprise,analytics:enterprise,advancedAnalytics:enterprise,advancedStock:enterprise,technical:enterprise,technicalExport:enterprise,optimization:enterprise,simulation:enterprise};
}
export function planAllows(policy,path,method){
 if(policy.enterprise)return true;
 if(policy.version===2){
  if(/^\/api\/(export-dwg|technical-accessories)(\/|$)/.test(path))return policy.technical;
  if(/^\/api\/backup\/files(\/|$)/.test(path))return policy.technical;
  if(/^\/api\/business\/production\/[^/]+\/(package|archive-backup)(\/|$)/.test(path))return policy.technicalExport;
  if(/^\/api\/(production-profiles|business\/(production|operations))(\/|$)/.test(path))return policy.production;
  if(/^\/api\/business\/stock\/(cut-candidates|remnants)(\/|$)/.test(path))return policy.optimization;
  if(/^\/api\/business\/(stock\/(materials|reservations|statistics|reorder|sheet-search)|purchases\/requests)(\/|$)/.test(path))return policy.advancedStock;
  return true;
 }
 // Original policy for pre-existing subscriptions.
 if(/^\/api\/business\/offers(?:\/|$)/.test(path)&&method==='POST')return true;
 if(path==='/api/business/jobs'&&method==='POST')return true;
 if(/^\/api\/business\/jobs\/[\w-]+$/.test(path)&&method==='PATCH')return true;
 const read=method==='GET'||method==='HEAD';
 if(read)return true;
 if(/^\/api\/(export-dwg|technical-accessories|production-profiles)(\/|$)/.test(path))return false;
 if(/^\/api\/business\/(offers|jobs|operations|production|agenda|costs|stock|suppliers|purchases|documents|receipts|job-payments|supplier-bills|supplier-payments|fiscal-profile|client-tax|staff)(\/|$)/.test(path))return false;
 return true;
}
export function projectAllowed(policy,model){
 if(policy?.version!==2||policy.designer)return true;
 try{return (typeof model==='string'?JSON.parse(model):model)?.type==='glass_quote'}catch{return false}
}
export function subscriptionReadOnly(status,endsAt,today,planId,now=Date.now()){
 if(status!=='active')return true;
 if(planId===TRIAL_PLAN||typeof endsAt==='string'&&/^\d{4}-\d{2}-\d{2}T/.test(endsAt))return trialInfo(endsAt,now).expired;
 // Preserve existing inclusive calendar-day semantics for ordinary contracts.
 return !!(endsAt&&String(endsAt).slice(0,10)<today);
}
