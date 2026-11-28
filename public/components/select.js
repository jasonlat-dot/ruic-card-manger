/* Atelier Select — 无依赖。把 <select data-at-select> 增强为自定义下拉,原生 select 仍保留并同步(表单/change 事件照常)。
   选项可加 data-desc="1 积分";select 可加 data-search(可搜索) data-size="sm" data-placeholder="选择模型" data-clearable */
(()=>{
const CH='<svg viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M5 7.5l5 5 5-5"/></svg>';
const CK='<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4.5 10.5l3.5 3.5 7.5-8"/></svg>';
let cur=null,uid=0;
function enhance(sel){
  if(sel._at)return;sel._at=1;const id="at-sel-"+(++uid);
  const w=document.createElement("span");w.className="at-sel"+(sel.dataset.size==="sm"?" sm":"")+(sel.getAttribute("aria-invalid")==="true"?" invalid":"");
  const btn=document.createElement("button");btn.type="button";btn.className="at-sel-btn";
  btn.setAttribute("role","combobox");btn.setAttribute("aria-haspopup","listbox");btn.setAttribute("aria-expanded","false");btn.setAttribute("aria-controls",id);
  const lab=sel.getAttribute("aria-label")||(sel.labels&&sel.labels[0]&&sel.labels[0].textContent);if(lab)btn.setAttribute("aria-label",lab.trim());
  btn.innerHTML='<span class="at-sel-v"></span>'+CH;const val=btn.firstChild;
  sel.parentNode.insertBefore(w,sel);w.append(btn,sel);sel.classList.add("at-sel-native");sel.tabIndex=-1;sel.setAttribute("aria-hidden","true");
  let menu,list,search,empty,items=[],act=-1,buf="",bt;
  const sync=()=>{const o=sel.selectedOptions[0],ph=!o||o.value==="";
    val.textContent=ph?(o&&o.textContent)||sel.dataset.placeholder||"请选择":o.textContent;val.className="at-sel-v"+(ph?" ph":"");
    btn.disabled=sel.disabled;w.classList.toggle("disabled",sel.disabled)};
  sel._sync=sync;sync();sel.addEventListener("change",sync);
  const vis=()=>items.filter(i=>!i.el.hidden&&!i.o.disabled);
  function next(from,dir){const v=items.map((i,k)=>k).filter(k=>!items[k].el.hidden&&!items[k].o.disabled);
    if(!v.length)return -1;if(dir>0)return v.find(k=>k>from)??v[v.length-1];return [...v].reverse().find(k=>k<from)??v[0]}
  function hl(i){items.forEach(x=>x.el.classList.remove("act"));act=i;if(i<0)return;const e=items[i].el;e.classList.add("act");btn.setAttribute("aria-activedescendant",e.id);e.scrollIntoView({block:"nearest"})}
  function build(){
    menu=document.createElement("div");menu.className="at-sel-menu";menu.id=id;menu.setAttribute("role","listbox");items=[];
    if("search" in sel.dataset){search=document.createElement("input");search.className="at-sel-search";search.placeholder="搜索…";search.setAttribute("aria-label","搜索选项");menu.appendChild(search);search.addEventListener("input",filter);search.addEventListener("keydown",key)}else search=null;
    list=document.createElement("div");list.className="at-sel-list";menu.appendChild(list);
    const add=o=>{if(o.value===""&&!("clearable" in sel.dataset))return;const d=document.createElement("div");d.className="at-opt"+(o.selected?" sel":"")+(o.disabled?" dis":"");
      d.id=id+"-"+items.length;d.setAttribute("role","option");d.setAttribute("aria-selected",o.selected);if(o.disabled)d.setAttribute("aria-disabled","true");
      const t=document.createElement("span");t.className="at-opt-t";t.textContent=o.textContent;d.appendChild(t);
      if(o.dataset.desc){const s=document.createElement("span");s.className="at-opt-d";s.textContent=o.dataset.desc;d.appendChild(s)}
      d.insertAdjacentHTML("beforeend",CK);list.appendChild(d);items.push({el:d,o});const k=items.length-1;
      d.addEventListener("mousemove",()=>!o.disabled&&act!==k&&hl(k));d.addEventListener("mousedown",e=>e.preventDefault());d.addEventListener("click",()=>choose(k))};
    [...sel.children].forEach(c=>{if(c.tagName==="OPTGROUP"){const g=document.createElement("div");g.className="at-grp";g.textContent=c.label;list.appendChild(g);[...c.children].forEach(add)}else add(c)});
    empty=document.createElement("div");empty.className="at-empty";empty.textContent="无匹配项";empty.hidden=true;list.appendChild(empty);
  }
  function filter(){const q=search.value.trim().toLowerCase();items.forEach(i=>i.el.hidden=!(i.o.textContent+(i.o.dataset.desc||"")).toLowerCase().includes(q));empty.hidden=items.some(i=>!i.el.hidden);hl(next(-1,1))}
  function place(){const r=btn.getBoundingClientRect();menu.style.minWidth=r.width+"px";list.style.maxHeight="";
    const sh=search?search.offsetHeight+12:0,below=innerHeight-r.bottom-12,above=r.top-12,want=Math.min(menu.offsetHeight,300);
    const up=below<Math.min(want,220)&&above>below,room=Math.max(120,up?above:below);
    list.style.maxHeight=Math.min(280,room-12-sh)+"px";const h=menu.offsetHeight,wd=menu.offsetWidth;
    menu.style.left=Math.min(Math.max(r.left,8),innerWidth-wd-8)+"px";menu.style.top=(up?r.top-h-6:r.bottom+6)+"px";menu.dataset.p=up?"top":"bottom"}
  function open(){if(sel.disabled)return;if(cur&&cur!==api)cur.close();build();(sel.closest("dialog[open]")||document.body).appendChild(menu);place();
    w.classList.add("open");btn.setAttribute("aria-expanded","true");cur=api;
    let i=items.findIndex(x=>x.o.selected&&!x.o.disabled);if(i<0)i=next(-1,1);hl(i);const opened=menu;requestAnimationFrame(()=>{if(menu!==opened)return;opened.classList.add("show");search&&search.focus()})}
  function close(){if(!menu)return;const m=menu;menu=null;m.classList.remove("show");setTimeout(()=>m.remove(),130);w.classList.remove("open");btn.setAttribute("aria-expanded","false");btn.removeAttribute("aria-activedescendant");if(cur===api)cur=null}
  function choose(i){const it=items[i];if(!it||it.o.disabled)return;if(sel.value!==it.o.value){sel.value=it.o.value;sel.dispatchEvent(new Event("change",{bubbles:true}))}sync();close();btn.focus()}
  function key(e){const k=e.key,isOpen=!!menu;
    if(!isOpen){if(e.target===btn&&["ArrowDown","ArrowUp","Enter"," "].includes(k)){e.preventDefault();open()}return}
    if(k==="Escape"){e.preventDefault();close();btn.focus()}
    else if(k==="ArrowDown"){e.preventDefault();hl(next(act,1))}else if(k==="ArrowUp"){e.preventDefault();hl(next(act,-1))}
    else if(k==="Home"&&e.target===btn){e.preventDefault();hl(next(-1,1))}else if(k==="End"&&e.target===btn){e.preventDefault();hl(next(1e9,-1))}
    else if(k==="Enter"||(k===" "&&e.target===btn)){e.preventDefault();act>=0&&choose(act)}
    else if(k==="Tab")close();
    else if(k.length===1&&e.target===btn&&!e.ctrlKey&&!e.metaKey){buf+=k.toLowerCase();clearTimeout(bt);bt=setTimeout(()=>buf="",600);
      const m=items.findIndex(i=>!i.o.disabled&&i.o.textContent.toLowerCase().startsWith(buf));if(m>=0)hl(m)}}
  btn.addEventListener("click",()=>menu?close():open());btn.addEventListener("keydown",key);
  const api={close,contains:n=>w.contains(n)||(menu&&menu.contains(n))};
}
document.addEventListener("mousedown",e=>{if(cur&&!cur.contains(e.target))cur.close()});
addEventListener("blur",()=>cur&&cur.close());
addEventListener("scroll",e=>{if(cur&&!cur.contains(e.target))cur.close()},true);addEventListener("resize",()=>cur&&cur.close());
const init=(root=document)=>root.querySelectorAll("select[data-at-select]").forEach(enhance);
window.AtSelect={init,refresh:s=>s._sync&&s._sync()};
document.readyState==="loading"?document.addEventListener("DOMContentLoaded",()=>init()):init();
})();
