// Restricted domestic ordinary VAT invoices. No automatic transmission.
const tag=(n,v)=>'<'+n+'>'+String(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]))+'</'+n+'>';
const group=(n,v)=>'<'+n+'>'+v+'</'+n+'>';
const clean=v=>String(v??'').trim();
const required=(v,label,max)=>{v=clean(v);if(!v||v.length>max||/[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(v))throw Error(label+' mancante o non valido');return v};
export function validVat(v){if(!/^\d{11}$/.test(v)||/^0+$/.test(v))return false;let s=0;for(let i=0;i<10;i++){let n=+v[i]*(i%2?2:1);s+=n>9?n-9:n}return (10-s%10)%10===+v[10]}
const vatId=(v,label)=>{v=clean(v).replace(/^IT/i,'');if(!validVat(v))throw Error(label+' non valida');return v};
const fiscalCode=v=>{v=clean(v).toUpperCase();if(!/^(?:[A-Z0-9]{16}|\d{11})$/.test(v))throw Error('Codice fiscale cliente non valido');return v};
const date=v=>{if(!/^\d{4}-\d{2}-\d{2}$/.test(v)||!Number.isFinite(Date.parse(v))||new Date(v).toISOString().slice(0,10)!==v)throw Error('Data non valida');return v};
const amount=c=>{if(!Number.isSafeInteger(c)||c<0)throw Error('Importo non valido');return (c/100).toFixed(2)};
function address(p,label){if(clean(p.country||'IT')!=='IT')throw Error('Supportati soltanto indirizzi italiani');const zip=required(p.zip,label+' CAP',5),province=required(p.province,label+' provincia',2).toUpperCase();if(!/^\d{5}$/.test(zip)||!/^[A-Z]{2}$/.test(province))throw Error(label+' CAP o provincia non validi');return group('Sede',tag('Indirizzo',required(p.street,label+' indirizzo',60))+tag('CAP',zip)+tag('Comune',required(p.city,label+' comune',60))+tag('Provincia',province)+tag('Nazione','IT'))}
const ident=v=>group('IdFiscaleIVA',tag('IdPaese','IT')+tag('IdCodice',v));
export function buildInvoice({document:d,seller:s,buyer:b,number,progressive,rate,reference}){
 if(!['fattura','saldo','acconto','nota_credito'].includes(d.kind)||d.status!=='registrato')throw Error('Documento interno registrato richiesto');
 if(s.regime!=='RF01')throw Error('Supportato solo regime ordinario RF01');
 const sv=vatId(s.vat,'Partita IVA emittente'),bv=clean(b.vat)?vatId(b.vat,'Partita IVA cliente'):'',cf=clean(b.fiscal_code)?fiscalCode(b.fiscal_code):'';
 if(!bv&&!cf)throw Error('Partita IVA o codice fiscale cliente obbligatori');
 const code=clean(b.sdi||'0000000').toUpperCase(),pec=clean(b.pec);
 if(!/^[A-Z0-9]{7}$/.test(code)||code==='XXXXXXX')throw Error('Codice destinatario privati italiano non valido');
 if(pec&&(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(pec)||pec.length>256))throw Error('PEC non valida');
 if(!/^[A-Za-z0-9/-]{1,20}$/.test(number)||!/\d/.test(number)||!/^[A-Za-z0-9]{1,5}$/.test(progressive))throw Error('Numerazione non valida');
 if(d.net_cents<=0||d.net_cents+d.vat_cents!==d.gross_cents)throw Error('Importi incompatibili con aliquota IVA unica: verificare imponibile e imposta');
 const net=amount(d.net_cents),vat=amount(d.vat_cents),gross=amount(d.gross_cents),type=d.kind==='acconto'?'TD02':d.kind==='nota_credito'?'TD04':'TD01';
 if(type==='TD04'&&!reference)throw Error('Nota di credito: occorre il riferimento fiscale originale');
 const transmission=group('DatiTrasmissione',group('IdTrasmittente',tag('IdPaese','IT')+tag('IdCodice',sv))+tag('ProgressivoInvio',progressive)+tag('FormatoTrasmissione','FPR12')+tag('CodiceDestinatario',code)+(code==='0000000'&&pec?tag('PECDestinatario',pec):''));
 const seller=group('CedentePrestatore',group('DatiAnagrafici',ident(sv)+group('Anagrafica',tag('Denominazione',required(s.name,'Denominazione emittente',80)))+tag('RegimeFiscale','RF01'))+address(s,'Emittente'));
 const buyer=group('CessionarioCommittente',group('DatiAnagrafici',(bv?ident(bv):'')+(cf?tag('CodiceFiscale',cf):'')+group('Anagrafica',tag('Denominazione',required(b.name,'Denominazione cliente',80))))+address(b,'Cliente'));
 const general=group('DatiGenerali',group('DatiGeneraliDocumento',tag('TipoDocumento',type)+tag('Divisa','EUR')+tag('Data',date(d.issued_on))+tag('Numero',number)+tag('ImportoTotaleDocumento',gross))+(reference?group('DatiFattureCollegate',tag('IdDocumento',required(reference.number,'Numero fattura collegata',20))+tag('Data',date(reference.date))):''));
 const snapshot=JSON.parse(d.snapshot||'{}'),lines=Array.isArray(snapshot.lines)?snapshot.lines:[{description:d.description,net_cents:d.net_cents,vat_cents:d.vat_cents,rate}];if(!lines.length||lines.some(l=>![4,5,10,22].includes(l.rate)||!Number.isSafeInteger(l.net_cents)||l.net_cents<=0||Math.round(l.net_cents*l.rate/100)!==l.vat_cents)||lines.reduce((n,l)=>n+l.net_cents,0)!==d.net_cents||lines.reduce((n,l)=>n+l.vat_cents,0)!==d.vat_cents)throw Error('Righe fattura non coerenti con le aliquote IVA');
 const groups=new Map();for(const l of lines){const g=groups.get(l.rate)||{net:0,vat:0};g.net+=l.net_cents;g.vat+=l.vat_cents;groups.set(l.rate,g)}
 for(const [r,g] of groups)if(Math.round(g.net*r/100)!==g.vat)throw Error('Arrotondamenti IVA incompatibili: verificare il riepilogo');
 const goods=group('DatiBeniServizi',lines.map((l,i)=>group('DettaglioLinee',tag('NumeroLinea',i+1)+tag('Descrizione',required(l.description,'Descrizione prestazione',1000))+tag('Quantita','1.00')+tag('PrezzoUnitario',amount(l.net_cents))+tag('PrezzoTotale',amount(l.net_cents))+tag('AliquotaIVA',l.rate.toFixed(2)))).join('')+Array.from(groups).sort((a,b)=>a[0]-b[0]).map(([r,g])=>group('DatiRiepilogo',tag('AliquotaIVA',r.toFixed(2))+tag('ImponibileImporto',amount(g.net))+tag('Imposta',amount(g.vat))+tag('EsigibilitaIVA','I'))).join(''));
 return '<?xml version="1.0" encoding="UTF-8"?>\n<p:FatturaElettronica xmlns:p="http://ivaservizi.agenziaentrate.gov.it/docs/xsd/fatture/v1.2" versione="FPR12">'+group('FatturaElettronicaHeader',transmission+seller+buyer)+group('FatturaElettronicaBody',general+goods)+'</p:FatturaElettronica>';
}
