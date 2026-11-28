/* Atelier Tooltip — 事件委托,无依赖,动态渲染的元素也自动生效。
   用法:给任意元素加 data-tip="说明文字"
   可选:data-tip-title="加粗标题" data-tip-placement="top|bottom|side" data-tip-delay="300" */
(()=>{
  const DELAY=300,GAP=10,EDGE=8;
  let el,timer,cur;
  const hasHover=matchMedia("(hover:hover)");
  const ensure=()=>{if(el)return;el=document.createElement("div");el.className="at-tip";el.id="at-tip";el.setAttribute("role","tooltip")};
  function show(t){
    if(!t.isConnected||t.closest("dialog:not([open])"))return;
    ensure();el.textContent="";el.dataset.kind=t.dataset.tipKind||"";
    const parent=t.closest("dialog[open]")||document.body;
    if(el.parentNode!==parent)parent.appendChild(el);
    if(t.dataset.tipTitle){const b=document.createElement("b");b.textContent=t.dataset.tipTitle;el.appendChild(b)}
    const s=document.createElement("span");s.textContent=t.dataset.tip;el.appendChild(s);
    el.classList.remove("show");el.style.visibility="hidden";
    const r=t.getBoundingClientRect(),w=el.offsetWidth,h=el.offsetHeight;
    const cx=r.left+r.width/2,cy=r.top+r.height/2;
    const clamp=(value,min,max)=>Math.max(min,Math.min(value,max));
    let p=t.dataset.tipPlacement||"top", left, top;
    if(p==="side"){
      const canPlaceRight=r.right+GAP+w+EDGE<=innerWidth, canPlaceLeft=r.left-GAP-w>=EDGE;
      p=canPlaceRight?"right":canPlaceLeft?"left":"top";
    }
    if(p==="left"||p==="right"){
      left=p==="left"?r.left-GAP-w:r.right+GAP;
      top=clamp(cy-h/2,EDGE,innerHeight-h-EDGE);
      el.style.setProperty("--ax",clamp(cy-top,14,h-14)+"px");
    }else{
      if(p==="top"&&r.top-h-GAP<EDGE)p="bottom";
      else if(p==="bottom"&&r.bottom+h+GAP>innerHeight-EDGE)p="top";
      left=clamp(cx-w/2,EDGE,innerWidth-w-EDGE);
      top=clamp(p==="top"?r.top-h-GAP:r.bottom+GAP,EDGE,innerHeight-h-EDGE);
      el.style.setProperty("--ax",clamp(cx-left,14,w-14)+"px");
    }
    el.style.left=left+"px";el.style.top=top+"px";
    el.dataset.p=p;el.style.visibility="";
    t.setAttribute("aria-describedby","at-tip");requestAnimationFrame(()=>{if(cur===t)el.classList.add("show")});
  }
  function hide(){clearTimeout(timer);if(el)el.classList.remove("show");if(cur)cur.removeAttribute("aria-describedby");cur=null}
  function schedule(t){if(t===cur)return;hide();cur=t;timer=setTimeout(()=>show(t),+t.dataset.tipDelay||DELAY)}
  const find=e=>e.target.closest&&e.target.closest("[data-tip]");
  document.addEventListener("mouseover",e=>{const t=find(e);if(t&&hasHover.matches)schedule(t)});
  document.addEventListener("mouseout",e=>{const t=find(e);if(t&&!t.contains(e.relatedTarget))hide()});
  document.addEventListener("focusin",e=>{const t=find(e);if(t?.matches(":focus-visible"))schedule(t)});
  document.addEventListener("focusout",hide);
  document.addEventListener("keydown",e=>e.key==="Escape"&&hide());
  document.addEventListener("mousedown",hide);
  addEventListener("scroll",hide,true);addEventListener("resize",hide);
})();
