/************************************************************
 * CustomerPortalServer.gs — robust portal backend (Settings+Log+Version)
 * v2025-09-19.1
 ************************************************************/

const SETTINGS_SHEET_NAME = 'Beruzzo_Settings';
const LOG_SHEET_NAME = 'Beruzzo_Log';
const DEFAULTS = {
  ORDERS_SHEET_NAME: 'Orders',
  POLL_BASE_MS: '10000',
  POLL_MAX_MS: '60000',
  VERSION_SERVER: '2025-09-19.1'
};

// Settings & Log
function _settingsSheet(){
  const ss = SpreadsheetApp.getActive();
  let sh = ss.getSheetByName(SETTINGS_SHEET_NAME);
  if (!sh){
    sh = ss.insertSheet(SETTINGS_SHEET_NAME);
    sh.getRange(1,1,1,2).setValues([["key","value"]]);
    const rows = Object.keys(DEFAULTS).map(k=>[k, DEFAULTS[k]]);
    if (rows.length) sh.getRange(2,1,rows.length,2).setValues(rows);
    sh.setFrozenRows(1);
  }
  return sh;
}
function _getSetting(key, defVal){
  try{
    const sh=_settingsSheet();
    const last=Math.max(2, sh.getLastRow());
    const vals=sh.getRange(2,1,last-1,2).getValues();
    for (let i=0;i<vals.length;i++) if (String(vals[i][0])===String(key)) return String(vals[i][1]);
    return (defVal!==undefined? String(defVal): '');
  }catch(e){ return (defVal!==undefined? String(defVal): ''); }
}
function _setSetting(key,val){
  const sh=_settingsSheet();
  const last=Math.max(2, sh.getLastRow());
  const vals=sh.getRange(2,1,last-1,2).getValues();
  for (let i=0;i<vals.length;i++) if (String(vals[i][0])===String(key)) { sh.getRange(i+2,2).setValue(String(val)); return; }
  sh.appendRow([String(key), String(val)]);
}
function _logSheet(){
  const ss=SpreadsheetApp.getActive();
  let sh=ss.getSheetByName(LOG_SHEET_NAME);
  if(!sh){ sh=ss.insertSheet(LOG_SHEET_NAME); sh.getRange(1,1,1,4).setValues([["timestamp","scope","message","details"]]); sh.setFrozenRows(1); }
  return sh;
}
function _log(scope, message, details){
  try{ _logSheet().appendRow([new Date(), String(scope||''), String(message||''), details? JSON.stringify(details): '' ]); }catch(e){}
}

// Sheet & columns
function _ordersSheet(){
  const name = _getSetting('ORDERS_SHEET_NAME', DEFAULTS.ORDERS_SHEET_NAME);
  const ss = SpreadsheetApp.getActive();
  const sh = ss.getSheetByName(name);
  if (!sh) throw new Error('List "'+name+'" ne obstaja.');
  return sh;
}
function _headers(sh){ return sh.getRange(1,1,1,sh.getLastColumn()).getValues()[0]; }
function _col(headers, name){
  const norm = (s)=>String(s||'').toLowerCase().replace(/[čć]/g,'c').replace(/[š]/g,'s').replace(/[ž]/g,'z').replace(/[\s\-\.]/g,'_');
  const aliases = {
    Telefon:['telefon','phone'], Nacin:['nacin','mode'], Naslov:['naslov','address'], Zeljeni_cas:['zeljeni_cas'],
    Izdelek:['izdelek','item','product'], Kolicina:['kolicina','qty'], Opombe:['opombe','notes'], Status:['status'],
    OrderId:['orderid','order_id'], progress_pct:['progress_pct','progress'], Storitev_datum:['storitev_datum','service_date'],
    Proposed_ready_at:['proposed_ready_at','predlagan_cas'], Confirmed_ready_at:['confirmed_ready_at','potrjen_cas'], Token:['token'], Timestamp:['timestamp']
  };
  const want=norm(name);
  for (let i=0;i<headers.length;i++){
    const h=norm(headers[i]);
    if(h===want) return i+1;
    if ((aliases[name]||[]).includes(h)) return i+1;
  }
  return -1;
}

// misc utils
const TZ = Session.getScriptTimeZone() || 'Europe/Ljubljana';
function _fmt(dt){ return dt instanceof Date ? Utilities.formatDate(dt, TZ, 'yyyy-MM-dd HH:mm') : ''; }
function _token(){ const chars='ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; let t=''; for(let i=0;i<10;i++) t+=chars[Math.floor(Math.random()*chars.length)]; return t; }
function _orderId(){ const d=new Date(); const id=Utilities.formatDate(d,TZ,'yyyyMMdd-HHmmss'); return 'ORD-'+id; }
function _findRowByToken(token){
  const sh=_ordersSheet(), headers=_headers(sh);
  const iTok=_col(headers,'Token'); if(iTok<0) return -1;
  const rng=sh.getRange(2,iTok, Math.max(0, sh.getLastRow()-1), 1);
  const vals=rng.getValues();
  for(let i=0;i<vals.length;i++){ if(String(vals[i][0]||'')===String(token)) return i+2; }
  return -1;
}
function _safeDisplay(range){ try{ const disp=range.getDisplayValue(); if(!disp||disp.startsWith('#')) return ''; return disp; }catch(e){ return ''; } }

/** Web app vstopna točka */
function doGet(e) {
  return HtmlService
    .createHtmlOutputFromFile('CustomerPortal.html')
    .setTitle('Beruzzo – Naročilo')
    .addMetaTag('viewport','width=device-width,initial-scale=1')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

// === API: config & version ===
function portal_getConfig(){
  try{
    return { ok:true,
      poll_base_ms: Number(_getSetting('POLL_BASE_MS', DEFAULTS.POLL_BASE_MS)),
      poll_max_ms: Number(_getSetting('POLL_MAX_MS', DEFAULTS.POLL_MAX_MS))
    };
  }catch(e){ _log('portal_getConfig', e.message); return { ok:false }; }
}
function portal_getVersion(){
  try{
    return { ok:true,
      server: _getSetting('VERSION_SERVER', DEFAULTS.VERSION_SERVER),
      sheets: _getSetting('VERSION_SHEETS', '2025-09-19.1'),
      ui: _getSetting('VERSION_UI', '2025-09-19.1')
    };
  }catch(e){ _log('portal_getVersion', e.message); return { ok:false }; }
}

// === API: create draft ===
function portal_createDraft(payload){
  try{
    const sh=_ordersSheet(), headers=_headers(sh);
    const iTel=_col(headers,'Telefon'), iNac=_col(headers,'Nacin'), iAdr=_col(headers,'Naslov'), iZel=_col(headers,'Zeljeni_cas'), iIz=_col(headers,'Izdelek'), iKol=_col(headers,'Kolicina'), iOp=_col(headers,'Opombe'), iSta=_col(headers,'Status'), iOrd=_col(headers,'OrderId'), iPro=_col(headers,'Proposed_ready_at'), iCon=_col(headers,'Confirmed_ready_at'), iTok=_col(headers,'Token'), iTs=_col(headers,'Timestamp');
    if([iTel,iNac,iZel,iIz,iSta,iOrd,iTok].some(i=>i<0)) throw new Error('Manjkajo stolpci (Telefon/Nacin/Zeljeni_cas/Izdelek/Status/OrderId/Token).');

    const tel=String(payload?.telefon||'').trim(); const nacin=String(payload?.nacin||'Prevzem').trim(); const naslov=String(payload?.naslov||'').trim(); const izdelek=String(payload?.izdelek||'').trim(); const kolicina=String(payload?.kolicina||'1').trim(); const opombe=String(payload?.opombe||'').trim();
    if(!tel) throw new Error('Telefon je obvezen.'); if(!izdelek) throw new Error('Izdelek je obvezen.'); if(nacin==='Dostava' && !naslov) throw new Error('Za dostavo je obvezen naslov.');

    let desired_pretty='';
    if (payload?.desired_kind==='delta'){
      const m=Math.max(5, Math.min(55, parseInt(payload?.desired_minutes||'0',10)||0)); desired_pretty = m ? ('+'+m+' min') : '';
    } else if (payload?.desired_kind==='time'){
      const t=String(payload?.desired_time||'').trim(); desired_pretty = /^\d{2}:\d{2}$/.test(t) ? t : '';
    }

    const orderId=_orderId(); const token=_token();
    const row=[]; if(iTs>0) row[iTs-1]=new Date(); row[iTel-1]=tel; row[iNac-1]=nacin; if(iAdr>0) row[iAdr-1]=naslov; row[iZel-1]=desired_pretty; row[iIz-1]=izdelek; if(iKol>0) row[iKol-1]=kolicina; if(iOp>0) row[iOp-1]=opombe; row[iSta-1]='NEW'; row[iOrd-1]=orderId; if(iPro>0) row[iPro-1]=''; if(iCon>0) row[iCon-1]=''; row[iTok-1]=token;
    sh.appendRow(row);
    return { ok:true, token, orderId, desired_pretty };
  }catch(e){ _log('portal_createDraft', e.message, payload); return { ok:false, message:String(e&&e.message||e) }; }
}

// === API: poll state ===
function portal_getState(token){
  try{
    const sh=_ordersSheet(), headers=_headers(sh); const row=_findRowByToken(token); if(row<0) return { ok:false, message:'Naročilo ni najdeno.' };
    const iSta=_col(headers,'Status'), iZel=_col(headers,'Zeljeni_cas'), iPro=_col(headers,'Proposed_ready_at'), iCon=_col(headers,'Confirmed_ready_at');
    const status=sh.getRange(row, iSta).getDisplayValue(); const wish=_safeDisplay(sh.getRange(row,iZel)); const propV=sh.getRange(row,iPro).getValue(); const confV=sh.getRange(row,iCon).getValue();
    return { ok:true, status: status||'NEW', desired_pretty: wish||'—', proposed_at:_fmt(propV), confirmed_at:_fmt(confV) };
  }catch(e){ _log('portal_getState', e.message, {token}); return { ok:false, message:String(e&&e.message||e) }; }
}

// === API: confirm / reject ===
function portal_confirm(token){
  try{
    const sh=_ordersSheet(), headers=_headers(sh); const row=_findRowByToken(token); if(row<0) return { ok:false, message:'Naročilo ni najdeno.' };
    const iSta=_col(headers,'Status'), iPro=_col(headers,'Proposed_ready_at'), iCon=_col(headers,'Confirmed_ready_at');
    const proposed=sh.getRange(row,iPro).getValue(); sh.getRange(row,iCon).setValue(proposed instanceof Date ? proposed : new Date()); sh.getRange(row,iSta).setValue('POTRJENO');
    return { ok:true };
  }catch(e){ _log('portal_confirm', e.message, {token}); return { ok:false, message:String(e&&e.message||e) }; }
}
function portal_reject(token){
  try{
    const sh=_ordersSheet(), headers=_headers(sh); const row=_findRowByToken(token); if(row<0) return { ok:false, message:'Naročilo ni najdeno.' };
    const iSta=_col(headers,'Status'), iCon=_col(headers,'Confirmed_ready_at'); sh.getRange(row,iSta).setValue('ZAVRNJENO'); sh.getRange(row,iCon).setValue(new Date());
    return { ok:true };
  }catch(e){ _log('portal_reject', e.message, {token}); return { ok:false, message:String(e&&e.message||e) }; }
}
