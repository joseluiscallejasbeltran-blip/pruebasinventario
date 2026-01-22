/* capture/actions.js
   Refactored: large rendering and many handlers were moved into capture/render.js
   Tombstone: removed large inline renderCapture/updateCounts implementation for maintainability.
   removed function renderCapture() {}
   removed function updateCounts() {}
*/

import loadItems from '../loadItems.js';
import { makeRenderer } from './render.js';

/*
  createActions now acts as a coordinator: it wires state, ui and the renderer,
  keeps small behavior helpers (addToCapture, onCatalogAdd/LeftClick, search, UI wiring),
  and delegates DOM rendering and row-level handlers to capture/render.js via the renderer API.
*/

export function createActions({ state, ui }){
  const { refs, renderCatalog, showCatalog, showHistoryModal, hideHistoryModal } = ui;
  // create renderer instance bound to state and ui
  const renderer = makeRenderer({ state, ui, helpers: { showHistoryModal, hideHistoryModal } });
  const { renderCapture, updateCounts } = renderer;

  function addToCapture(code,name,qty,sysQty){
    if(!code) return;
    const now = state.timeNowISO();
    const existing = state.capture.get(code);
    const prev = existing ?? {code,name,qty:0, registeredAt: now, history: [], qtySystem: 0};
    if(!existing) prev.registeredAt = now;
    if(typeof sysQty === 'number'){
      prev.qtySystem = sysQty;
      prev.history = prev.history || [];
      prev.history.push({ deltaSystem: sysQty, qtyAfter: prev.qty, when: now, note: 'Existencia sistema registrada' });
    }
    const addQty = Number(qty) || 0;
    if(addQty > 0){
      prev.qty = (prev.qty||0) + addQty;
      prev.history = prev.history || [];
      prev.history.push({ delta: addQty, qtyAfter: prev.qty, when: now, note: 'Adición' });
    }
    state.capture.set(code, prev);
    renderCapture();
    updateCounts();
  }

  async function onCatalogLeftClick(it, input){
    const ans = await ui.showSystemModal(`Existencia en Click Balance para ${it.code} — ${it.name}:`, 0);
    if (ans === null) return;
    const sysQty = Math.max(0, Number(ans) || 0);
    addToCapture(it.code, it.name, 0, sysQty);
    refs.qEl.value = '';
    showCatalog(false);
  }

  async function onCatalogAdd(it, input){
    const ans = await ui.showSystemModal(`Existencia en Click Balance para ${it.code} — ${it.name}:`, 0);
    if (ans === null) return;
    const sysQty = Math.max(0, Number(ans) || 0);
    const q = Number(input.value) || 0;
    addToCapture(it.code, it.name, q, sysQty);
  }

  function doSearch(){
    const q = (refs.qEl.value||'').trim().toLowerCase();
    const f = refs.filterEl.value;
    if(!q){
      if(!f){ showCatalog(false); refs.catalogEl.innerHTML=''; return; }
    }
    const res = state.items.filter(it=>{
      if(f && !it.name.toUpperCase().includes(f)) return false;
      if(!q) return true;
      return it.code.toLowerCase().includes(q) || it.name.toLowerCase().includes(q);
    }).slice(0,200);
    if(res.length > 0){
      renderCatalog(res, onCatalogAdd, onCatalogLeftClick);
      showCatalog(true);
    } else {
      showCatalog(false);
      refs.catalogEl.innerHTML = '<div style="padding:8px;color:#888;font-size:13px">Sin coincidencias</div>';
    }
  }

  // wire UI controls (kept concise here)
  if(refs.qEl) refs.qEl.addEventListener('input', doSearch);
  if(refs.filterEl) refs.filterEl.addEventListener('change', doSearch);

  if(refs.scanBtn) refs.scanBtn.addEventListener('click', async ()=>{
    const val = (refs.qEl.value||'').trim();
    if(!val) return;
    const byCode = state.items.find(it=>it.code === val);
    const found = byCode ?? state.items.find(it=> it.code.includes(val) || it.name.toLowerCase().includes(val.toLowerCase()));
    if(found){
      const ans = await ui.showSystemModal(`Existencia en Click Balance para ${found.code} — ${found.name}:`, 0);
      if (ans === null) return;
      const sysQty = Math.max(0, Number(ans) || 0);
      addToCapture(found.code, found.name, 0, sysQty);
      refs.qEl.value='';
      return;
    }
    alert('Artículo no encontrado');
  });

  if(refs.addAllBtn){
    refs.addAllBtn.addEventListener('click', ()=>{
      if(!state.items || state.items.length===0){ alert('No hay artículos cargados'); return; }
      state.items.forEach(it=>{
        if(!state.capture.has(it.code)){
          state.capture.set(it.code, { code: it.code, name: it.name, qty: 0 });
        }
      });
      renderCapture(); updateCounts();
    });
  }

  if(refs.exportBtn){
    refs.exportBtn.addEventListener('click', ()=>{
      if(state.capture.size===0){ alert('No hay captura para exportar'); return; }
      const rows = [['Código','Nombre','Cantidad']];
      for(const v of state.capture.values()) rows.push([v.code, v.name, v.qty]);
      const csv = rows.map(r=> r.map(cell=>`"${String(cell).replace(/"/g,'""')}"`).join(',')).join('\n');
      const blob = new Blob([csv], {type:'text/csv;charset=utf-8;'});
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.download = `captura_${new Date().toISOString().slice(0,19).replace(/[:T]/g,'_')}.csv`;
      document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url);
    });
  }

  if(refs.importBtn && refs.fileInput){
    refs.importBtn.addEventListener('click', ()=> refs.fileInput.click());
    refs.fileInput.addEventListener('change', async (e)=>{
      const f = e.target.files[0];
      if(!f) return;
      const txt = await f.text();
      const lines = txt.split(/\r?\n/).filter(Boolean);
      for(const ln of lines.slice(1)){
        const parts = ln.split(',');
        if(parts.length < 3) continue;
        const code = parts[0].replace(/(^"|"$)/g,'').trim();
        const name = parts[1].replace(/(^"|"$)/g,'').trim();
        const qty = Number(parts[2].replace(/(^"|"$)/g,'').trim()) || 0;
        if(!code) continue;
        state.capture.set(code, {code,name,qty});
      }
      renderCapture(); updateCounts();
      refs.fileInput.value = '';
    });
  }

  if(refs.clearBtn) refs.clearBtn.addEventListener('click', ()=>{
    if(!confirm('Limpiar captura?')) return;
    state.capture.clear(); renderCapture(); updateCounts();
  });

  // navigation buttons
  function navigateToCapture(){
    if(refs.preWindow) refs.preWindow.style.display = 'none';
    if(refs.mainUI) refs.mainUI.style.display = '';
    if(refs.qEl) refs.qEl.focus();
  }
  if(refs.backBtn){
    refs.backBtn.addEventListener('click', ()=>{
      if(!confirm('Regresar a la pantalla de módulos?')) return;
      if(refs.mainUI) refs.mainUI.style.display = 'none';
      if(refs.preWindow) refs.preWindow.style.display = '';
      if(refs.qEl) refs.qEl.blur();
    });
  }
  if(refs.genInvBtn) refs.genInvBtn.addEventListener('click', ()=>{ alert('Generar Inventarios — módulo en construcción. Abriendo Captura de Inventario.'); navigateToCapture(); });
  if(refs.genReportBtn) refs.genReportBtn.addEventListener('click', ()=>{ alert('Generar Reportes — módulo en construcción. Abriendo Captura de Inventario.'); navigateToCapture(); });
  if(refs.preContinue) refs.preContinue.addEventListener('click', ()=> navigateToCapture());

  // loader
  async function loadAndInit(){
    try{
      const loaded = await loadItems();
      state.items.splice(0, state.items.length, ...loaded);
      // show initial catalog slice
      renderCatalog(state.items.slice(0,200), onCatalogAdd, onCatalogLeftClick);
      updateCounts();
    }catch(err){
      console.error('Failed to load items.json', err);
    }
  }

  return {
    addToCapture,
    renderCapture,
    renderCatalog,
    loadAndInit,
    updateCounts
  };
}