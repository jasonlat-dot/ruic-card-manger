/* Toast 通用提示组件 · 无依赖，原生 JS
 * Toast.success('已保存')                       Toast.error('失败', {description:'请重试'})
 * Toast.show({title, description, type, duration, position, action:{label,onClick}, closable})
 * const h = Toast.loading('上传中…'); h.update({type:'success', title:'完成', duration:3000}); h.dismiss()
 * Toast.promise(promise, {loading, success, error})
 * Toast.dismiss(id) / Toast.dismissAll() / Toast.config({position, duration, max})
 */
(function (root) {
  var cfg = { position: 'top-center', duration: 3000, errorDuration: 5000, max: 3 };
  var regions = {}, items = {}, uid = 0;
  var I = {
    success: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
    error: '<path d="M12 7v6M12 17h.01"/>',
    warning: '<path d="M12 4l9 16H3z"/><path d="M12 10v4M12 17.5h.01"/>',
    info: '<path d="M12 11v6M12 7.5h.01"/>',
    loading: '<path d="M12 4a8 8 0 1 0 8 8"/>'
  };
  var X = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';

  function region(pos) {
    if (regions[pos]) return regions[pos];
    var r = document.createElement('div');
    r.className = 'tt-region'; r.dataset.pos = pos;
    document.body.appendChild(r);
    return (regions[pos] = r);
  }
  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function normalize(o) {
    o = Object.assign({ type: 'info', closable: true }, o);
    if (o.duration == null)
      o.duration = o.type === 'loading' ? 0 : o.type === 'error' ? cfg.errorDuration : cfg.duration;
    return o;
  }
  function fill(it) {
    var o = it.o, n = it.el;
    n.dataset.type = o.type;
    n.setAttribute('role', o.type === 'error' ? 'alert' : 'status');
    n.textContent = '';
    var ic = el('span', 'tt-icon');
    ic.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true">' + I[o.type] + '</svg>';
    var body = el('div', 'tt-body');
    body.appendChild(el('div', 'tt-title', o.title));
    if (o.description) body.appendChild(el('div', 'tt-desc', o.description));
    if (o.action) {
      var wrap = el('div', 'tt-actions'), b = el('button', 'tt-action', o.action.label);
      b.type = 'button';
      b.onclick = function () { if (o.action.onClick) o.action.onClick(); dismiss(it.id); };
      wrap.appendChild(b); body.appendChild(wrap);
    }
    n.appendChild(ic); n.appendChild(body);
    if (o.closable) {
      var c = el('button', 'tt-close'); c.type = 'button';
      c.setAttribute('aria-label', '关闭提示'); c.innerHTML = X;
      c.onclick = function () { dismiss(it.id); };
      n.appendChild(c);
    }
    if (o.duration > 0) {
      var p = el('span', 'tt-progress');
      n.style.setProperty('--tt-dur', o.duration + 'ms');
      n.appendChild(p);
    }
  }
  function schedule(it) {
    clearTimeout(it.t);
    if (it.o.duration <= 0) return;
    it.rem = it.rem == null ? it.o.duration : it.rem;
    it.s = Date.now();
    it.t = setTimeout(function () { dismiss(it.id); }, it.rem);
  }
  function pause(it) {
    if (!it.t) return;
    clearTimeout(it.t); it.t = null;
    it.rem -= Date.now() - it.s;
    it.el.classList.add('is-paused');
  }
  function resume(it) {
    it.el.classList.remove('is-paused');
    if (it.o.duration > 0 && !it.t) schedule(it);
  }
  function dismiss(id) {
    var it = items[id]; if (!it) return;
    delete items[id]; clearTimeout(it.t);
    it.el.classList.add('is-leaving');
    setTimeout(function () { it.el.remove(); if (it.o.onClose) it.o.onClose(); }, 180);
  }
  function show(opts) {
    var o = normalize(opts), pos = o.position || cfg.position, r = region(pos);
    var id = o.id || 't' + ++uid;
    if (items[id]) { return update(id, opts); }
    var n = el('div', 'tt-toast'), it = { id: id, el: n, o: o };
    items[id] = it; fill(it);
    n.addEventListener('mouseenter', function () { pause(it); });
    n.addEventListener('mouseleave', function () { resume(it); });
    n.addEventListener('focusin', function () { pause(it); });
    n.addEventListener('focusout', function () { resume(it); });
    var top = pos.indexOf('top') === 0;
    top ? r.prepend(n) : r.appendChild(n);
    while (r.children.length > cfg.max) { var old = top ? r.lastChild : r.firstChild; old.remove(); }
    schedule(it);
    return handle(id);
  }
  function update(id, patch) {
    var it = items[id]; if (!it) return handle(id);
    var o = Object.assign({}, it.o, patch);
    if (patch.duration == null && patch.type) delete o.duration;
    it.o = normalize(o); it.rem = null; it.t = null;
    it.el.classList.remove('is-paused');
    fill(it); schedule(it);
    return handle(id);
  }
  function handle(id) {
    return { id: id, update: function (p) { return update(id, p); }, dismiss: function () { dismiss(id); } };
  }
  function dismissAll() { Object.keys(items).forEach(dismiss); }
  function typed(type) {
    return function (title, o) { return show(Object.assign({}, o, { title: title, type: type })); };
  }
  function promise(p, m) {
    var h = show({ title: m.loading || '处理中…', type: 'loading' });
    p.then(function (r) {
      h.update({ type: 'success', title: typeof m.success === 'function' ? m.success(r) : m.success, description: null });
    }, function (e) {
      h.update({ type: 'error', title: typeof m.error === 'function' ? m.error(e) : m.error, description: null });
    });
    return p;
  }
  root.Toast = {
    show: show, update: update, dismiss: dismiss, dismissAll: dismissAll, promise: promise,
    success: typed('success'), error: typed('error'), warning: typed('warning'),
    info: typed('info'), loading: typed('loading'),
    config: function (c) { Object.assign(cfg, c); }
  };
})(window);
