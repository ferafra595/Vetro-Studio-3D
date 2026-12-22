// Capability policy. Existing records remain readable after downgrade; premium mutations require Enterprise.
export function planPolicy(planId,features={}){
 const enterprise=planId==='enterprise'||features.enterprise===true;
 return {enterprise,management:enterprise,cad:enterprise,staff:enterprise,analytics:enterprise};
}
export function planAllows(policy,path,method){
 if(policy.enterprise)return true;
 if(/^\/api\/business\/offers(?:\/|$)/.test(path)&&method==='POST')return true;
 if(path==='/api/business/jobs'&&method==='POST')return true;
 if(/^\/api\/business\/jobs\/[\w-]+$/.test(path)&&method==='PATCH')return true;
 const read=method==='GET'||method==='HEAD';
 if(read)return true;
 if(/^\/api\/(export-dwg|technical-accessories|production-profiles)(\/|$)/.test(path))return false;
 if(/^\/api\/business\/(offers|jobs|operations|production|agenda|costs|stock|suppliers|purchases|documents|receipts|job-payments|supplier-bills|supplier-payments|fiscal-profile|client-tax|staff)(\/|$)/.test(path))return false;
 return true;
}
export function subscriptionReadOnly(status,endsAt,today){return status!=='active'||!!(endsAt&&String(endsAt).slice(0,10)<today)}
