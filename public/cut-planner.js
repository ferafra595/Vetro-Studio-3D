/* Deterministic rectangular guillotine packing; simulation only. */
(function(root){
function plan(pieces,stock,{gap=0,edge=0,rotate=true}={}){
 const remaining=stock.map(s=>({...s,qty:Math.min(300,Math.max(0,Math.floor(s.qty)))})).filter(s=>s.qty&&s.w>2*edge&&s.h>2*edge);
 const sheets=[],unplaced=[];
 const sorted=pieces.map((p,i)=>({...p,index:i})).sort((a,b)=>b.w*b.h-a.w*a.h||Math.max(b.w,b.h)-Math.max(a.w,a.h)||a.index-b.index);
 function fit(p,free){let best=null;for(const [w,h,rotated] of [[p.w,p.h,false],...(rotate&&p.w!==p.h?[[p.h,p.w,true]]:[])]){if(w>free.w||h>free.h)continue;const score=free.w*free.h-w*h;if(!best||score<best.score)best={w,h,rotated,score}}return best}
 function place(sheet,p,f,index){const r=sheet.free[index];sheet.free.splice(index,1);sheet.pieces.push({...p,w:f.w,h:f.h,rotated:f.rotated,x:r.x,y:r.y});const rw=r.w-f.w-gap,rh=r.h-f.h-gap;
 if(rw>0)sheet.free.push({x:r.x+f.w+gap,y:r.y,w:rw,h:r.h});if(rh>0)sheet.free.push({x:r.x,y:r.y+f.h+gap,w:f.w,h:rh});}
 for(const p of sorted){let best=null;for(const s of sheets)for(let i=0;i<s.free.length;i++){const f=fit(p,s.free[i]);if(f&&(!best||f.score<best.f.score))best={s,i,f}}if(best){place(best.s,p,best.f,best.i);continue}
 const options=remaining.filter(s=>s.qty>0).map(s=>({s,f:fit(p,{w:s.w-2*edge,h:s.h-2*edge})})).filter(v=>v.f).sort((a,b)=>Number(b.s.kind==='rimanenza')-Number(a.s.kind==='rimanenza')||a.f.score-b.f.score||a.s.cost-b.s.cost);
 if(!options.length){unplaced.push(p);continue}const {s,f}=options[0];s.qty--;const sheet={stock:{...s},free:[{x:edge,y:edge,w:s.w-2*edge,h:s.h-2*edge}],pieces:[]};sheets.push(sheet);place(sheet,p,f,0)}
 return {sheets,unplaced};
}
root.VSCutPlanner={plan};if(typeof module!=='undefined')module.exports={plan};
})(globalThis);
