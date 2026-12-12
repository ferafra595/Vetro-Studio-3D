// Capability policy. Existing records remain readable after downgrade; premium mutations require Enterprise.
export function planPolicy(planId,features={}){
 const enterprise=planId==='enterprise'||features.enterprise===true;
 return {enterprise,management:enterprise,cad:enterprise,staff:enterprise,analytics:enterprise};
}
export function planAllows(policy,path,method){
 if(policy.enterprise)return true;
 if(path==='/api/business/offers/duplicate'&&method==='POST')return true;
 const read=method==='GET'||method==='HEAD';
 if(read)return true;
 if(/^\/api\/(export-dwg|technical-accessories)(\/|$)/.test(path))return false;
 if(/^\/api\/business\/(offers|jobs|operations|agenda|costs|stock|suppliers|purchases|documents|receipts|supplier-bills|supplier-payments|fiscal-profile|client-tax|staff)(\/|$)/.test(path))return false;
 return true;
}
export function subscriptionReadOnly(status,endsAt,today){return status!=='active'||!!(endsAt&&String(endsAt).slice(0,10)<today)}
