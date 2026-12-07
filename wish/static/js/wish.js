// WISH project page: navbar, equations, BibTeX copy, caption explorer, method walkthrough, look-ahead explorer.
(function () {
  'use strict';
  var REDUCED = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // ---- navbar burger (mobile)
  document.querySelectorAll('.navbar-burger').forEach(function (b) {
    b.addEventListener('click', function () {
      var t = document.getElementById(b.dataset.target);
      b.classList.toggle('is-active');
      t.classList.toggle('is-active');
      b.setAttribute('aria-expanded', b.classList.contains('is-active'));
    });
  });
  document.querySelectorAll('.navbar-menu a').forEach(function (a) {
    a.addEventListener('click', function () {
      document.querySelectorAll('.navbar-burger, .navbar-menu').forEach(function (e) { e.classList.remove('is-active'); });
    });
  });

  if (window.renderMathInElement) {
    renderMathInElement(document.body, { delimiters: [{ left: '$$', right: '$$', display: true }], throwOnError: false });
  }

  // ---- BibTeX copy
  var copyBtn = document.getElementById('copyBib');
  if (copyBtn) {
    copyBtn.addEventListener('click', function () {
      var pre = document.getElementById('bibtexText');
      var label = copyBtn.querySelector('span:last-child');
      var done = function () { label.textContent = 'Copied'; setTimeout(function () { label.textContent = 'Copy'; }, 1500); };
      var select = function () { var r = document.createRange(); r.selectNodeContents(pre); var s = getSelection(); s.removeAllRanges(); s.addRange(r); };
      try { navigator.clipboard.writeText(pre.innerText).then(done, select); } catch (e) { select(); }
    });
  }

  // ===================================================================== heatmap drawing (shared)
  // matplotlib "jet" segment data, sampled as a 256-entry colormap
  var JET = (function () {
    var seg = {
      r: [[0, 0], [0.35, 0], [0.66, 1], [0.89, 1], [1, 0.5]],
      g: [[0, 0], [0.125, 0], [0.375, 1], [0.64, 1], [0.91, 0], [1, 0]],
      b: [[0, 0.5], [0.11, 1], [0.34, 1], [0.65, 0], [1, 0]]
    };
    function at(s, x) {
      for (var i = 1; i < s.length; i++) {
        if (x <= s[i][0]) { var a = s[i - 1], c = s[i]; return a[1] + (c[1] - a[1]) * (x - a[0]) / (c[0] - a[0]); }
      }
      return s[s.length - 1][1];
    }
    var lut = new Uint8Array(256 * 3);
    for (var i = 0; i < 256; i++) {
      var x = i / 255;
      lut[3 * i] = Math.round(at(seg.r, x) * 255);
      lut[3 * i + 1] = Math.round(at(seg.g, x) * 255);
      lut[3 * i + 2] = Math.round(at(seg.b, x) * 255);
    }
    return lut;
  })();

  // bicubic weights as OpenCV INTER_CUBIC (A = -0.75), pixel-centre alignment, replicated border
  function cubicTaps(src, dst) {
    var A = -0.75, taps = [], scale = src / dst;
    for (var x = 0; x < dst; x++) {
      var fx = (x + 0.5) * scale - 0.5, ix = Math.floor(fx), t = fx - ix, u = 1 - t;
      var w0 = ((A * (t + 1) - 5 * A) * (t + 1) + 8 * A) * (t + 1) - 4 * A;
      var w1 = ((A + 2) * t - (A + 3)) * t * t + 1;
      var w2 = ((A + 2) * u - (A + 3)) * u * u + 1;
      var idx = [ix - 1, ix, ix + 1, ix + 2].map(function (k) { return Math.min(src - 1, Math.max(0, k)); });
      taps.push([idx, [w0, w1, w2, 1 - w0 - w1 - w2]]);
    }
    return taps;
  }
  function decode(b64) {
    var s = atob(b64), a = new Float32Array(s.length);
    for (var i = 0; i < s.length; i++) a[i] = s.charCodeAt(i) / 255;
    return a;
  }
  function upsample(grid, gh, gw, H, W) {
    var tx = cubicTaps(gw, W), ty = cubicTaps(gh, H), tmp = new Float32Array(gh * W), out = new Float32Array(H * W);
    for (var r = 0; r < gh; r++) for (var x = 0; x < W; x++) {
      var t = tx[x], v = 0;
      for (var k = 0; k < 4; k++) v += t[1][k] * grid[r * gw + t[0][k]];
      tmp[r * W + x] = v;
    }
    for (var y = 0; y < H; y++) {
      var q = ty[y];
      for (var x2 = 0; x2 < W; x2++) {
        var v2 = 0;
        for (var k2 = 0; k2 < 4; k2++) v2 += q[1][k2] * tmp[q[0][k2] * W + x2];
        out[y * W + x2] = v2;
      }
    }
    return out;
  }
  // overlay as in the paper's figures: bicubic upsampling, min-max, jet, 50 % over the image
  function overlay(base, mapB64, gh, gw) {
    var W = base.width, H = base.height, out = new ImageData(W, H), px = out.data, im = base.data;
    var m = upsample(decode(mapB64), gh, gw, H, W), lo = Infinity, hi = -Infinity;
    for (var i = 0; i < m.length; i++) { if (m[i] < lo) lo = m[i]; if (m[i] > hi) hi = m[i]; }
    var rng = Math.max(hi - lo, 1e-12);
    for (var p = 0; p < m.length; p++) {
      var c = Math.min(255, Math.floor((m[p] - lo) / rng * 256));
      for (var ch = 0; ch < 3; ch++) px[4 * p + ch] = Math.min(255, Math.floor(0.5 * im[4 * p + ch] + 0.5 * JET[3 * c + ch]));
      px[4 * p + 3] = 255;
    }
    return out;
  }
  function draw(canvas, imageData) {
    canvas.width = imageData.width; canvas.height = imageData.height;
    canvas.getContext('2d').putImageData(imageData, 0, 0);
  }
  function drawMissing(canvas, base, text) {
    canvas.width = base.width; canvas.height = base.height;
    var ctx = canvas.getContext('2d');
    ctx.putImageData(base, 0, 0);
    ctx.fillStyle = 'rgba(255,255,255,0.72)';
    ctx.fillRect(0, 0, base.width, base.height);
    ctx.fillStyle = '#5f6368'; ctx.textAlign = 'center';
    ctx.font = Math.round(base.width / 18) + 'px "Noto Sans", sans-serif';
    ctx.fillText(text, base.width / 2, base.height / 2);
  }
  var baseCache = {};
  function loadBase(src, cb) {
    if (baseCache[src]) { cb(baseCache[src]); return; }
    var img = new Image();
    img.onload = function () {
      var c = document.createElement('canvas');
      c.width = img.naturalWidth; c.height = img.naturalHeight;
      var ctx = c.getContext('2d'); ctx.drawImage(img, 0, 0);
      baseCache[src] = ctx.getImageData(0, 0, c.width, c.height);
      cb(baseCache[src]);
    };
    img.src = src;
  }
  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  }
  // words come without spaces: one before each word except closing punctuation
  function needsSpace(words, i) {
    return i > 0 && !/^[,.;:!?)\]'’%]/.test(words[i]) && !/[(\[]$/.test(words[i - 1]);
  }

  // ===================================================================== caption explorer
  (function explorer() {
    var EX = window.WISH_EXAMPLES || [];
    var tabs = document.getElementById('exTabs');
    if (!EX.length || !tabs) return;
    var cap = document.getElementById('exCaption');
    var cv = { image: document.getElementById('cvImage'), wish: document.getElementById('cvWish'),
               tam: document.getElementById('cvTam'), dexar: document.getElementById('cvDexar') };
    var state = { ex: null, base: null, pinned: null, cache: {} };

    function showWord(wi) {
      var ex = state.ex, w = ex.words[wi];
      if (!w || !w.maps || !state.base) return;
      cap.querySelectorAll('.w').forEach(function (s) { s.classList.toggle('active', +s.dataset.i === wi); });
      ['wish', 'tam', 'dexar'].forEach(function (k) {
        var key = ex.key + ':' + wi + ':' + k;
        if (!w.maps[k]) { drawMissing(cv[k], state.base, 'no map at the first token'); return; }
        if (!state.cache[key]) state.cache[key] = overlay(state.base, w.maps[k], ex.grid[0], ex.grid[1]);
        draw(cv[k], state.cache[key]);
      });
    }
    function selectExample(i) {
      var ex = EX[i];
      state.ex = ex; state.pinned = ex.first; state.base = null;
      tabs.querySelectorAll('.ex-tab').forEach(function (b, j) { b.setAttribute('aria-selected', j === i ? 'true' : 'false'); });
      document.getElementById('exModel').textContent = ex.model;
      document.getElementById('exData').textContent = ex.dataset;
      document.getElementById('exLabel').textContent = ex.label;
      cap.innerHTML = '';
      var texts = ex.words.map(function (w) { return w.text.trim(); });
      ex.words.forEach(function (w, wi) {
        if (needsSpace(texts, wi)) cap.appendChild(document.createTextNode(' '));
        var s = el('span', w.maps ? 'w' : 'nomap', texts[wi]);
        if (w.maps) {
          s.dataset.i = wi; s.tabIndex = 0; s.setAttribute('role', 'button');
          s.addEventListener('mouseenter', function () { showWord(wi); });
          s.addEventListener('mouseleave', function () { if (state.pinned !== null) showWord(state.pinned); });
          s.addEventListener('click', function () { state.pinned = wi; showWord(wi); });
          s.addEventListener('keydown', function (e) {
            if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); state.pinned = wi; showWord(wi); }
          });
        }
        cap.appendChild(s);
      });
      loadBase('static/explorer/' + ex.image, function (base) {
        if (state.ex !== ex) return;
        state.base = base; draw(cv.image, base);
        showWord(state.pinned !== null ? state.pinned : ex.words.findIndex(function (w) { return w.maps; }));
      });
    }
    EX.forEach(function (ex, i) {
      var b = el('button', 'ex-tab'); b.type = 'button'; b.setAttribute('role', 'tab');
      b.innerHTML = '<img alt="" loading="lazy" src="static/explorer/' + ex.image + '"><span><b>' +
        ex.model.replace('LLaVA-OneVision', 'LLaVA-OV') + '</b><br>' + ex.label + '</span>';
      b.addEventListener('click', function () { selectExample(i); });
      tabs.appendChild(b);
    });
    selectExample(0);
  })();

  // ===================================================================== look-ahead: walkthrough, then the explorer
  // 1 the VLM captions the image, 2 the function words in the caption, 3 the object words on the image, 4 WISH's map for
  // each article already lies on the object its noun names, 5 the comparison with TAM and DEX-AR (interactive).
  (function lookahead() {
    var X = window.WISH_LOOKAHEAD, pick = document.getElementById('laPick');
    if (!X || !pick) return;
    var SVGNS = 'http://www.w3.org/2000/svg';
    var pairs = [];
    X.words.forEach(function (w, i) {     // an article right before a noun: "A woman", "a horse"
      var t = w.text.trim().toLowerCase(), n = X.words[i + 1];
      if ((t === 'a' || t === 'an') && n && /^(woman|horse)$/i.test(n.text.trim())) pairs.push([i, i + 1]);
    });
    var cap = document.getElementById('laCaption'), grid = document.getElementById('laGrid'), base = null, cur = 0;
    var texts = X.words.map(function (w) { return w.text.trim(); });

    // ---------------------------------------------------------------- the comparison (step 4)
    // the grid is built once; switching examples only redraws the canvases, so nothing moves
    grid.appendChild(el('div', 'la-head'));
    ['Image', 'WISH (ours)', 'TAM', 'DEX-AR'].forEach(function (h, j) { grid.appendChild(el('div', 'la-head' + (j === 1 ? ' ours' : ''), h)); });
    var rows = [0, 1].map(function (ri) {
      var r = { label: el('div', 'la-rowlabel'), cv: [el('canvas'), el('canvas'), el('canvas'), el('canvas')] };
      grid.appendChild(r.label); r.cv.forEach(function (c, j) { c.style.setProperty('--d', (ri * 0.55 + j * 0.15) + 's'); grid.appendChild(c); });
      return r;
    });
    // mask outlines as in supp. Fig. S3: solid = the object this article introduces, dashed = the other object
    function outlines(cv, own) {
      var M = X.masks || {}, ctx = cv.getContext('2d'), lw = Math.max(2, cv.width / 170);
      Object.keys(M).forEach(function (name) {
        ctx.save();
        ctx.strokeStyle = '#ffffff'; ctx.lineWidth = lw; ctx.lineJoin = 'round';
        ctx.setLineDash(name === own ? [] : [lw * 3.2, lw * 2.2]);
        ctx.shadowColor = 'rgba(0,0,0,0.45)'; ctx.shadowBlur = lw;
        M[name].forEach(function (poly) {
          ctx.beginPath();
          poly.forEach(function (pt, i) { if (i) ctx.lineTo(pt[0], pt[1]); else ctx.moveTo(pt[0], pt[1]); });
          ctx.closePath(); ctx.stroke();
        });
        ctx.restore();
      });
    }
    function render() {
      var p = pairs[cur];
      pick.querySelectorAll('button').forEach(function (b, j) { b.setAttribute('aria-selected', j === cur ? 'true' : 'false'); });
      cap.innerHTML = '';
      texts.forEach(function (t, i) {
        if (needsSpace(texts, i)) cap.appendChild(document.createTextNode(' '));
        cap.appendChild(el('span', i === p[0] ? 'la-fw' : (i === p[1] ? 'la-noun' : ''), t));
      });
      [[p[0], 'article'], [p[1], 'noun']].forEach(function (row, ri) {
        var w = X.words[row[0]], r = rows[ri];
        r.label.innerHTML = '“' + texts[row[0]] + '”<small>' + row[1] + '</small>';
        if (!base) return;
        r.cv.forEach(function (c) { c.style.aspectRatio = base.width + ' / ' + base.height; });
        var own = texts[p[1]].toLowerCase();
        draw(r.cv[0], base); outlines(r.cv[0], own);
        ['wish', 'tam', 'dexar'].forEach(function (k, j) {
          if (w.maps[k]) draw(r.cv[j + 1], overlay(base, w.maps[k], X.grid[0], X.grid[1]));
          else drawMissing(r.cv[j + 1], base, 'no map at the first token');
          outlines(r.cv[j + 1], own);
        });
      });
    }
    pairs.forEach(function (p, j) {
      var b = el('button', 'la-btn'); b.type = 'button'; b.setAttribute('role', 'tab');
      b.innerHTML = '<span class="la-fw">' + texts[p[0]] + '</span> ' + texts[p[1]];
      b.addEventListener('click', function () { cur = j; render(); });
      pick.appendChild(b);
    });
    render();

    var walk = document.getElementById('laWalk');
    if (!walk) { loadBase('static/explorer/' + X.image, function (b) { base = b; render(); }); return; }

    // ---------------------------------------------------------------- the story (steps 1-4)
    // Paced for reading: one change at a time, a one-line cue that appears with the change it describes, labels next to
    // what they name, a left-to-right / top-to-bottom flow (image and prompt -> VLM -> caption), and each step held for
    // at least 1.5 s + 0.4 s per word of its cue (about 150 words per minute, a comfortable subtitle rate).
    var story = document.getElementById('laStory'), sent = document.getElementById('laSentence');
    var links = document.getElementById('laLinks'), maskSvg = document.getElementById('laMask'), imgBox = document.getElementById('laImgBox');
    var prompt = document.getElementById('laPrompt'), vlm = document.getElementById('laVlm');
    var mapCv = [document.getElementById('laMap0'), document.getElementById('laMap1')], mapTag = document.getElementById('laMapTag');
    var textEl = document.getElementById('laText'), playBtn = document.getElementById('laPlay');
    var LEX = { a: 1, an: 1, the: 1, with: 1, on: 1, in: 1, of: 1, it: 1 };
    var CHIP = { woman: [80, 49], horse: [12, 30] };                 // object name chips on the image (% of the image)
    var W = X.size[0], H = X.size[1], S = { step: 1, token: 0, timers: [], playing: false, autoplayed: false, focus: -1 };
    var fw = {}, obj = {}, words = [];
    texts.forEach(function (t, i) {
      var k = t.toLowerCase();
      if (LEX[k]) fw[i] = 1;
      if (X.masks && X.masks[k]) obj[i] = k;
    });
    // the caption: one span per word; an article and its noun never wrap apart
    (function buildSentence() {
      var holder = sent;
      texts.forEach(function (t, i) {
        var pr = pairs.some(function (p) { return p[0] === i; });
        if (needsSpace(texts, i)) holder.appendChild(document.createTextNode(' '));
        if (pr) { var g = el('span', 'la-pair'); sent.appendChild(g); holder = g; }
        var s = el('span', /^[.,;:!?]$/.test(t) ? 'lw la-punct' : 'lw', t); s.dataset.i = i;
        holder.appendChild(s); words.push(s);
        if (!pr && holder !== sent) holder = sent;
      });
    })();
    // outlines and name chips on the image
    maskSvg.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
    var masks = {}, chips = {};
    Object.keys(X.masks || {}).forEach(function (name) {
      var d = X.masks[name].map(function (poly) { return 'M' + poly.map(function (p) { return p[0] + ' ' + p[1]; }).join(' L') + ' Z'; }).join(' ');
      var g = document.createElementNS(SVGNS, 'g'); g.setAttribute('class', 'la-obj');
      var p = document.createElementNS(SVGNS, 'path'); p.setAttribute('d', d); p.setAttribute('pathLength', '1');
      g.appendChild(p); maskSvg.appendChild(g); masks[name] = g;
      var c = el('span', 'la-chip', name); c.style.left = CHIP[name][0] + '%'; c.style.top = CHIP[name][1] + '%';
      imgBox.appendChild(c); chips[name] = c;
    });
    // arrows in story coordinates: image -> VLM, prompt -> VLM, VLM -> caption, and article -> noun
    var paths = {};
    function arrow(key, cls) {
      var g = document.createElementNS(SVGNS, 'g'); g.setAttribute('class', 'la-arrow ' + cls);
      var p = document.createElementNS(SVGNS, 'path'); p.setAttribute('class', 'line'); p.setAttribute('pathLength', '1');
      var h = document.createElementNS(SVGNS, 'path'); h.setAttribute('class', 'tip');
      g.appendChild(p); g.appendChild(h); links.appendChild(g); paths[key] = { g: g, line: p, tip: h };
    }
    ['img', 'prm', 'out'].forEach(function (k) { arrow(k, 'flow'); });
    pairs.forEach(function (p) { arrow('a' + p[0], 'arc'); });
    function tip(x, y, dx, dy, s) {    // arrow head at (x, y) pointing along (dx, dy)
      var n = Math.hypot(dx, dy) || 1, ux = dx / n, uy = dy / n;
      return 'M' + (x - ux * s - uy * s * 0.6) + ' ' + (y - uy * s + ux * s * 0.6) + ' L' + x + ' ' + y + ' L' + (x - ux * s + uy * s * 0.6) + ' ' + (y - uy * s - ux * s * 0.6) + ' Z';
    }
    function setArrow(key, d, t) { paths[key].line.setAttribute('d', d); paths[key].tip.setAttribute('d', t); }
    function layout() {     // geometry only; what is shown is set by classes
      var sr = story.getBoundingClientRect();
      if (!sr.width) return;
      links.setAttribute('viewBox', '0 0 ' + sr.width + ' ' + sr.height);
      var rel = function (e) { var r = e.getBoundingClientRect(); return { l: r.left - sr.left, t: r.top - sr.top, r: r.right - sr.left, b: r.bottom - sr.top, w: r.width, h: r.height }; };
      var im = rel(imgBox), pr = rel(prompt), vm = rel(vlm), st = rel(sent), cy = vm.t + vm.h / 2, side = im.r < vm.l - 8;
      if (side) setArrow('img', 'M' + (im.r + 6) + ' ' + cy + ' L' + (vm.l - 3) + ' ' + cy, tip(vm.l - 3, cy, 1, 0, 7));
      else { var ex = vm.l - 12; setArrow('img', 'M' + ex + ' ' + (im.b + 6) + ' L' + ex + ' ' + cy + ' L' + (vm.l - 3) + ' ' + cy, tip(vm.l - 3, cy, 1, 0, 7)); }
      var px = vm.l + Math.min(pr.w, vm.w) / 2, ox = vm.l + 28;
      setArrow('prm', 'M' + px + ' ' + (pr.b + 4) + ' L' + px + ' ' + (vm.t - 3), tip(px, vm.t - 3, 0, 1, 7));
      setArrow('out', 'M' + ox + ' ' + (vm.b + 4) + ' L' + ox + ' ' + (st.t - 1), tip(ox, st.t - 1, 0, 1, 7));
      pairs.forEach(function (p) {
        var a = rel(words[p[0]]), b = rel(words[p[1]]);
        var x0 = a.l + a.w / 2, x1 = b.l + Math.min(b.w / 2, 18), y = Math.min(a.t, b.t) + 2, top = y - 24;
        setArrow('a' + p[0], 'M' + x0 + ' ' + y + ' C' + x0 + ' ' + top + ' ' + x1 + ' ' + top + ' ' + x1 + ' ' + (y - 3), tip(x1, y - 1, 0.15, 1, 6));
      });
    }
    window.addEventListener('resize', layout);

    function later(ms, fn) { var tok = S.token; S.timers.push(setTimeout(function () { if (tok === S.token) fn(); }, REDUCED ? 0 : ms)); }
    function stopAll() { S.token++; S.timers.forEach(clearTimeout); S.timers = []; }
    function cls(node, c, on) { node.classList.toggle(c, !!on); }
    function q(t) { return '<b class="la-q">“' + t + '”</b>'; }
    function nwords(html) { return html.replace(/<[^>]+>/g, '').split(/\s+/).filter(Boolean).length; }
    function readMs(html) { return 1500 + 400 * nwords(html); }
    function say(t, animate) {
      if (!animate) { textEl.innerHTML = t; textEl.classList.remove('mw-fade'); return; }
      textEl.classList.add('mw-fade');
      later(300, function () { textEl.innerHTML = t; textEl.classList.remove('mw-fade'); });
    }
    var ART = pairs.map(function (p) { return texts[p[0]]; }), NOUN = pairs.map(function (p) { return texts[p[1]]; });
    var TXT = {
      1: 'The VLM sees the image and a prompt, and writes a caption.',
      2: 'Function words carry no visual content of their own.',
      3: 'Object words name things in the image.',
      4: pairs.map(function (p, k) { return 'While writing ' + q(ART[k]) + ', WISH already highlights the ' + NOUN[k] + '.'; }),
      5: 'TAM’s maps for the articles are nearly empty, DEX-AR’s are spread out. Pick an article.'
    };
    var HINT = ' <span class="la-hint">Click ' + ART.map(function (a) { return q(a); }).join(' or ') + '.</span>';
    // pieces of the story's state
    function flow(on) { ['img', 'prm', 'out'].forEach(function (k) { cls(paths[k].g, 'drawn', on); }); cls(prompt, 'on', on); }
    function wordsOn(on) { words.forEach(function (w) { cls(w, 'on', on); }); }
    function fwState(state) { Object.keys(fw).forEach(function (i) { cls(words[i], 'hl', state); cls(words[i], 'soft', state === 'soft'); }); }
    function objState(name, on) {   // the word, its outline on the image and its name chip appear together
      Object.keys(obj).forEach(function (i) {
        if (name && obj[i] !== name) return;
        cls(words[i], 'obj', on); cls(masks[obj[i]], 'drawn', on); cls(chips[obj[i]], 'on', on);
      });
    }
    function rewind(k) {            // the caption as far as the k-th article; its noun is next, the rest is not written yet
      var p = pairs[k];
      words.forEach(function (w, i) { cls(w, 'ghost', p && i > p[1]); cls(w, 'next', p && i === p[1]); cls(w, 'cur', p && i === p[0]); });
    }
    function showMap(k) {           // WISH's map for the k-th article, its arrow and its object; -1: none
      S.focus = k;
      var p = pairs[k];
      mapCv.forEach(function (c, j) { cls(c, 'on', j === k); });
      pairs.forEach(function (pp, j) { cls(paths['a' + pp[0]].g, 'drawn', j === k); });
      Object.keys(masks).forEach(function (name) {
        cls(masks[name], 'focus', p && NOUN[k].toLowerCase() === name);
        cls(masks[name], 'dim', p && NOUN[k].toLowerCase() !== name);
      });
      if (p) mapTag.innerHTML = 'WISH map for <b>“' + ART[k] + '”</b>';
      cls(mapTag, 'on', !!p);
    }
    function reset() {
      flow(false); cls(story, 'quiet', false); cls(vlm, 'busy', false);
      wordsOn(false); fwState(''); objState(null, false); rewind(-1); showMap(-1); cls(story, 'pick', false);
    }
    function showLayer(name) { walk.querySelectorAll('.la-layer').forEach(function (l) { cls(l, 'show', l.dataset.layer === name); }); }
    var NSTEP = 5;
    function showStep(n, animate, onDone) {
      stopAll(); S.step = n;
      walk.querySelectorAll('.la-step').forEach(function (b) { var k = +b.dataset.step; cls(b, 'active', k === n); cls(b, 'past', k < n); });
      var end = function (visMs, text) { if (onDone) later(Math.max(visMs + 1500, readMs(text)) + 900, onDone); };
      cls(story, 'instant', !animate);
      showLayer(n === 5 ? 'compare' : 'story');
      if (n < 5) reset();
      if (n === 1) {
        say(TXT[1], animate);
        if (!animate) { flow(true); wordsOn(true); }
        else {
          later(800, function () { cls(prompt, 'on', true); });
          later(1500, function () { cls(paths.img.g, 'drawn', true); cls(paths.prm.g, 'drawn', true); });
          later(2200, function () { cls(vlm, 'busy', true); });
          later(2600, function () { cls(paths.out.g, 'drawn', true); });
          words.forEach(function (w, i) { later(3000 + i * 220, function () { cls(w, 'on', true); }); });
          var tEnd = 3000 + words.length * 220;
          later(tEnd, function () { cls(vlm, 'busy', false); });
          end(tEnd, TXT[1]);
        }
      } else if (n === 2) {
        flow(true); wordsOn(true); say(TXT[2], animate);
        if (!animate) { cls(story, 'quiet', true); fwState('hl'); }
        else {
          later(700, function () { cls(story, 'quiet', true); });
          Object.keys(fw).forEach(function (i, j) { later(1100 + j * 200, function () { cls(words[i], 'hl', true); }); });
          end(1100 + Object.keys(fw).length * 200 + 600, TXT[2]);
        }
      } else if (n === 3) {
        flow(true); wordsOn(true); cls(story, 'quiet', true); fwState('soft'); say(TXT[3], animate);
        var names = Object.keys(obj).map(function (i) { return obj[i]; });
        if (!animate) names.forEach(function (nm) { objState(nm, true); });
        else {
          names.forEach(function (nm, j) { later(800 + j * 1900, function () { objState(nm, true); }); });
          end(800 + (names.length - 1) * 1900 + 1600, TXT[3]);
        }
      } else if (n === 4) {
        flow(true); wordsOn(true); cls(story, 'quiet', true); fwState('soft'); objState(null, true);
        if (!animate) { rewind(0); showMap(0); say(TXT[4][0] + HINT, false); cls(story, 'pick', true); }
        else {
          var t = 0;
          pairs.forEach(function (p, k) {
            var t0 = t;
            later(t0, function () { say(TXT[4][k], true); if (k) showMap(-1); });
            later(t0 + 800, function () { rewind(k); });
            later(t0 + 1500, function () { cls(paths['a' + p[0]].g, 'drawn', true); });
            later(t0 + 2300, function () { showMap(k); });
            t = t0 + Math.max(2300 + 1100 + 2600, readMs(TXT[4][k]) + 800);   // the map stays up long enough to look at
          });
          later(t, function () { cls(story, 'pick', true); say(TXT[4][pairs.length - 1] + HINT, false); });
          if (onDone) later(t + 900, onDone);
        }
      } else {
        say(TXT[5], animate);
        cls(grid, 'go', false);
        if (animate) { void grid.offsetWidth; cls(grid, 'go', true); }
        if (onDone) later(0, onDone);
      }
      layout();
      if (!animate) requestAnimationFrame(function () { requestAnimationFrame(function () { story.classList.remove('instant'); }); });
    }
    // in step 4, click an article to see its map
    pairs.forEach(function (p, k) {
      words[p[0]].addEventListener('click', function () {
        if (S.step !== 4 || !story.classList.contains('pick')) return;
        setPlaying(false); stopAll(); rewind(k); showMap(k); say(TXT[4][k] + HINT, false);
      });
    });
    function setPlaying(on) {
      S.playing = on;
      playBtn.querySelector('i').className = on ? 'fas fa-pause' : 'fas fa-play';
      playBtn.querySelector('span:last-child').textContent = on ? 'Pause' : (S.step === NSTEP ? 'Replay' : 'Play');
    }
    function play(from) {
      setPlaying(true);
      (function run(n) { showStep(n, true, function () { if (S.playing && n < NSTEP) run(n + 1); else setPlaying(false); }); })(from);
    }
    walk.querySelectorAll('.la-step').forEach(function (b) {
      b.addEventListener('click', function () { if (base) { setPlaying(false); showStep(+b.dataset.step, !REDUCED); } });
    });
    playBtn.addEventListener('click', function () {
      if (!base) return;
      if (S.playing) { setPlaying(false); stopAll(); showStep(S.step, false); }
      else play(S.step === NSTEP ? 1 : S.step);
    });
    loadBase('static/explorer/' + X.image, function (b) {
      base = b; render();
      draw(document.getElementById('laImg'), base);
      pairs.forEach(function (p, j) { if (mapCv[j]) draw(mapCv[j], overlay(base, X.words[p[0]].maps.wish, X.grid[0], X.grid[1])); });
      showStep(1, false);
      if (!REDUCED && 'IntersectionObserver' in window) {
        var io = new IntersectionObserver(function (es) {
          es.forEach(function (e) { if (e.isIntersecting && !S.autoplayed) { S.autoplayed = true; play(1); io.disconnect(); } });
        }, { threshold: 0.5 });
        io.observe(walk);
      }
    });
  })();

  // ===================================================================== method walkthrough
  (function method() {
    var M = window.WISH_METHOD || [], exBox = document.getElementById('mwExamples');
    if (!M.length || !exBox) return;
    var ACCENT = '#c0392b', SVGNS = 'http://www.w3.org/2000/svg';
    var gridCv = document.getElementById('mwGrid'), sortCv = document.getElementById('mwSort');
    var filt = document.getElementById('mwFilter'), agg = document.getElementById('mwAgg');
    var titleEl = document.getElementById('mwTitle'), textEl = document.getElementById('mwText');
    var playBtn = document.getElementById('mwPlay');
    var S = { ex: null, base: null, step: 1, playing: false, token: 0, timers: [], raf: null, autoplayed: false, cleanup: [] };
    // animation length and the pause after it before the next step (ms)
    var ANIM = { 3: 7000, 4: 3400 }, HOLD = { 1: 2600, 2: 3000, 3: 2600, 4: 3000 };   // (a), (b) run on the T1, T2 timelines

    function fmt(n) { return n.toLocaleString('en-US'); }
    function word() { return S.ex.words[S.ex.target]; }
    function INTRO() { return 'The heads come from the VLM’s LLM decoder: ' + S.ex.layers + ' layers with ' + S.ex.heads + ' attention heads each. Image and text tokens go in at the bottom, and the next word, “' + word() + '”, comes out at the top.'; }
    var STEPS = {
      1: ['Head Ranking', function () { return 'WISH scores all ' + fmt(S.ex.layers * S.ex.heads) + ' heads for “' + word() + '”. Laid out by layer and head, each head is a glass column, and its fill is the head’s score: how much the word’s logit at the head’s layer would drop if the head could no longer see the image tokens that support the word.'; }],
      2: ['Adaptive Head Selection', function () { return 'Sorted from highest to lowest score, the columns trace a curve that falls steeply and then flattens. WISH keeps every head before the knee: ' + S.ex.n_selected + ' of ' + fmt(S.ex.layers * S.ex.heads) + ' for “' + word() + '”, without a fixed head budget.'; }],
      3: ['Per-Head Spatial Filtering', function () { return 'Each kept head’s positive attention gradients form a map over the image. A 3×3 median filter removes isolated spikes. Shown here: the three highest-ranked kept heads, numbered 1 to 3 on the score curve.'; }],
      4: ['Cross-Head Aggregation', function () { return 'A weighted median merges the filtered maps of all ' + S.ex.n_selected + ' kept heads, with higher-ranked heads weighing more. The result is WISH’s explanation of “' + word() + '”.'; }]
    };
    function svg(tag, attrs, parent) {
      var e = document.createElementNS(SVGNS, tag);
      for (var k in attrs) e.setAttribute(k, attrs[k]);
      if (parent) parent.appendChild(e);
      return e;
    }
    function stopAll() {
      S.token++; cancelAnimationFrame(S.raf);
      S.timers.forEach(clearTimeout); S.timers = [];
      S.cleanup.forEach(function (f) { f(); }); S.cleanup = [];
    }
    function later(ms, fn) { var tok = S.token; S.timers.push(setTimeout(function () { if (tok === S.token) fn(); }, REDUCED ? 0 : ms)); }
    function tween(ms, fn, done, linear) {
      var tok = S.token;
      if (REDUCED) { fn(1); if (done) done(); return; }
      var t0 = performance.now();
      (function frame(now) {
        if (tok !== S.token) return;
        var p = Math.min(1, (now - t0) / ms), e = linear ? p : p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;  // ease in-out
        fn(e);
        if (p < 1) S.raf = requestAnimationFrame(frame); else if (done) done();
      })(t0);
    }

    // ---- (a) one glass column per head, standing on a layer x head floor; the fill is the head's score.
    // ---- (b) the same columns sorted by score: their tops trace the knee curve.
    // (a) and (b) draw into canvases of the same size, so (a) hands over to (b) without a jump.
    var CW = 640, CH = 300;
    var RACK = { ox: 36, oy: 200, ux: 12.5, uy: 2.2, vx: 5, vy: -3.2, a: 0.56, hmax: 92 };   // floor: u = one head, v = one layer
    var RACK_MINI = { ux: 6, uy: 1.1, vx: 2.7, vy: -2, a: 0.6, hmax: 60, m: 3 };
    var PLOT = { x0: 74, x1: 616, y0: 30, y1: 244 };
    var LIQ_LO = [118, 158, 192], LIQ_HI = [22, 48, 74], RED = [192, 57, 43], FADE = [236, 241, 245];
    function clamp01(x) { return x < 0 ? 0 : x > 1 ? 1 : x; }
    function ease(x) { x = clamp01(x); return x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2; }
    function mix(c1, c2, f) { return [c1[0] + (c2[0] - c1[0]) * f, c1[1] + (c2[1] - c1[1]) * f, c1[2] + (c2[2] - c1[2]) * f]; }
    function rgb(c, k) { k = k || 1; return 'rgb(' + Math.round(c[0] * k) + ',' + Math.round(c[1] * k) + ',' + Math.round(c[2] * k) + ')'; }
    function lerp(a, b, t) { return a + (b - a) * t; }
    function liquid(v) { return mix(LIQ_LO, LIQ_HI, Math.sqrt(clamp01(v))); }
    // Text on the plots writes itself on, letter by letter: each letter fades in and settles into place.
    // write(): t in 0..1 (null or >= 1: the whole text), keeps ctx.textAlign. rev(): the reveal of a text that starts
    // writing at time t0 (ms), CH_MS per letter, or over a fixed duration if given a number; t null means done.
    var CH_MS = 55;
    function write(ctx, text, x, y, t) {
      if (t == null || t >= 1) { ctx.fillText(text, x, y); return; }
      if (t <= 0) return;
      var al = ctx.textAlign, a0 = ctx.globalAlpha, w = ctx.measureText(text).width, n = text.length, soft = 4;
      var x0 = al === 'center' ? x - w / 2 : (al === 'right' || al === 'end') ? x - w : x, pos = t * (n + soft);
      ctx.textAlign = 'left';
      for (var i = 0; i < n && pos > i; i++) {
        var f = clamp01((pos - i) / soft);
        ctx.globalAlpha = a0 * f;
        ctx.fillText(text.charAt(i), x0 + ctx.measureText(text.slice(0, i)).width, y + (1 - f) * 3);
      }
      ctx.globalAlpha = a0; ctx.textAlign = al;
    }
    function rev(t, t0, s) {
      if (t == null) return 1;
      var d = typeof s === 'number' ? s : s.length * CH_MS + 250;
      return clamp01((t - t0) / d);
    }
    function span(t, t0, t1) { return t == null ? 1 : clamp01((t - t0) / (t1 - t0)); }
    function stag(t, i, n) { return t == null ? 1 : clamp01((t - i / (n + 1)) * (n + 1) / 2); }   // item i of n within t
    function tx(st, k) { return st && st.tx && st.tx[k] != null ? st.tx[k] : 1; }

    function ranking() {          // rank of every head: the kept heads first (in their order), then the rest by score
      if (S.rk && S.rk.ex === S.ex) return S.rk;
      var ex = S.ex, N = ex.layers * ex.heads, sc = S.sc, seen = {}, order = ex.selected.slice(), rest = [];
      order.forEach(function (i) { seen[i] = 1; });
      for (var i = 0; i < N; i++) if (!seen[i]) rest.push(i);
      rest.sort(function (a, b) { return sc[b] - sc[a] || a - b; });
      order = order.concat(rest);
      var rank = new Int32Array(N);
      order.forEach(function (j, r) { rank[j] = r; });
      S.rk = { ex: ex, order: order, rank: rank, N: N };
      return S.rk;
    }
    function rackCol(g, ox, oy, i) {   // front-left base corner and footprint of head i in the rack
      var H = S.ex.heads, l = Math.floor(i / H), h = i % H, off = (1 - g.a) / 2;
      return { x: ox + (h + off) * g.ux + (l + off) * g.vx, y: oy + (h + off) * g.uy + (l + off) * g.vy,
               Ux: g.a * g.ux, Uy: g.a * g.uy, Vx: g.a * g.vx, Vy: g.a * g.vy };
    }
    function rankX(r) { return PLOT.x0 + (PLOT.x1 - PLOT.x0) * Math.log10(r + 1) / Math.log10(S.rk.N); }   // r from 0
    function sortCol(r) {
      var x = rankX(r), w = Math.max(0.7, Math.min(9, rankX(r + 1) - x - 1.2));
      return { x: x, y: PLOT.y1, Ux: w, Uy: 0, Vx: w * 0.45, Vy: -w * 0.32 };
    }
    function curveVal(r) { var c = S.ex.curve; return r < c.length ? c[r] : 0; }
    function quad(ctx, x1, y1, x2, y2, x3, y3, x4, y4) {
      ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.lineTo(x3, y3); ctx.lineTo(x4, y4); ctx.closePath();
    }
    function solid(ctx, c, z, col) {     // the liquid: a prism z high
      var x = c.x, y = c.y, xu = x + c.Ux, yu = y + c.Uy, xv = xu + c.Vx, yv = yu + c.Vy;
      if (z > 0.15) {
        quad(ctx, x, y, xu, yu, xu, yu - z, x, y - z); ctx.fillStyle = rgb(col, 0.86); ctx.fill();
        quad(ctx, xu, yu, xv, yv, xv, yv - z, xu, yu - z); ctx.fillStyle = rgb(col, 0.68); ctx.fill();
      }
      quad(ctx, x, y - z, xu, yu - z, xv, yv - z, x + c.Vx, y + c.Vy - z);
      ctx.fillStyle = rgb(mix(col, [255, 255, 255], 0.2)); ctx.fill();
    }
    function glass(ctx, c, z, a) {       // the empty tube: faint panes, edges and rim
      if (a <= 0.02 || z <= 0.5) return;
      var x = c.x, y = c.y, xu = x + c.Ux, yu = y + c.Uy, xv = xu + c.Vx, yv = yu + c.Vy;
      ctx.globalAlpha = a;
      ctx.strokeStyle = 'rgba(70,100,128,0.2)'; ctx.lineWidth = 0.3;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y - z); ctx.moveTo(xu, yu); ctx.lineTo(xu, yu - z); ctx.moveTo(xv, yv); ctx.lineTo(xv, yv - z); ctx.stroke();
      quad(ctx, x, y - z, xu, yu - z, xv, yv - z, x + c.Vx, y + c.Vy - z);
      ctx.fillStyle = 'rgba(214,228,240,0.14)'; ctx.fill(); ctx.strokeStyle = 'rgba(70,100,128,0.32)'; ctx.stroke();
      ctx.globalAlpha = 1;
    }
    function floor(ctx, g, ox, oy, a) {
      var L = S.ex.layers, H = S.ex.heads;
      if (a <= 0) return;
      ctx.globalAlpha = a;
      quad(ctx, ox, oy, ox + H * g.ux, oy + H * g.uy, ox + H * g.ux + L * g.vx, oy + H * g.uy + L * g.vy, ox + L * g.vx, oy + L * g.vy);
      ctx.fillStyle = '#eef3f7'; ctx.fill(); ctx.strokeStyle = '#b9c8d4'; ctx.lineWidth = 0.6; ctx.stroke();
      ctx.strokeStyle = 'rgba(150,172,190,0.45)'; ctx.lineWidth = 0.25; ctx.beginPath();
      for (var l = 1; l < L; l++) { ctx.moveTo(ox + l * g.vx, oy + l * g.vy); ctx.lineTo(ox + l * g.vx + H * g.ux, oy + l * g.vy + H * g.uy); }
      for (var h = 1; h < H; h++) { ctx.moveTo(ox + h * g.ux, oy + h * g.uy); ctx.lineTo(ox + h * g.ux + L * g.vx, oy + h * g.uy + L * g.vy); }
      ctx.stroke(); ctx.globalAlpha = 1;
    }
    function axisLabel(ctx, x, y, ang, items, t) {   // items: [[offset along the axis, text, bold]], written in order
      ctx.save(); ctx.translate(x, y); ctx.rotate(ang); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      items.forEach(function (it, i) {
        ctx.font = (it[2] ? '600 12px' : '11px') + ' "Noto Sans", sans-serif';
        ctx.fillStyle = it[2] ? '#2f3a45' : '#6b7280'; write(ctx, it[1], it[0], 0, stag(t, i, items.length));
      });
      ctx.restore();
    }
    function rackLabels(ctx, a, st) {
      if (a <= 0) return;
      var R = RACK, L = S.ex.layers, H = S.ex.heads;
      ctx.globalAlpha = a;
      var ua = Math.atan2(R.uy, R.ux), ul = Math.hypot(R.ux, R.uy);
      axisLabel(ctx, R.ox + 2, R.oy + 14, ua, [[H / 2 * ul, 'head', true], [0.5 * ul, '1'], [(H - 1.2) * ul, String(H)]], tx(st, 'head'));
      var va = Math.atan2(R.vy, R.vx), vl = Math.hypot(R.vx, R.vy), ex0 = R.ox + H * R.ux + 14, ey0 = R.oy + H * R.uy + 6;
      axisLabel(ctx, ex0, ey0, va, [[L / 2 * vl, 'layer', true], [1.2 * vl, '1'], [(L - 0.5) * vl, String(L)]], tx(st, 'layer'));
      // key: one tube, part filled
      var k1 = tx(st, 'key'), k2 = tx(st, 'key2');
      if (k1 > 0) {
        var kc = { x: 476, y: 64, Ux: 9, Uy: 1.6, Vx: 4, Vy: -1.7 }, ka = ease(k1 * 2);
        if (k2 > 0) solid(ctx, kc, 26 * ease(k2), liquid(0.55 * ease(k2)));    // the key tube fills as its text is written
        glass(ctx, kc, 46 * ka, a * ka); ctx.globalAlpha = a;
      }
      ctx.fillStyle = '#2f3a45'; ctx.font = '600 12px "Noto Sans", sans-serif'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
      write(ctx, 'one column = one head', 496, 30, k1);
      ctx.fillStyle = '#6b7280'; ctx.font = '11px "Noto Sans", sans-serif';
      write(ctx, 'fill = the head’s score', 496, 46, k2);
      ctx.globalAlpha = 1;
    }
    function plotAxes(ctx, a, st) {
      if (a <= 0) return;
      var P = PLOT, N = S.rk.N, Y = function (v) { return P.y1 - (P.y1 - P.y0) * v; };
      ctx.globalAlpha = a; ctx.lineWidth = 1;
      ctx.strokeStyle = '#e6e8eb'; ctx.beginPath();
      [0.5, 1].forEach(function (v) { ctx.moveTo(P.x0, Y(v)); ctx.lineTo(P.x1, Y(v)); }); ctx.stroke();
      ctx.strokeStyle = '#5f6368'; ctx.lineWidth = 1.1; ctx.beginPath();
      ctx.moveTo(P.x0, P.y0); ctx.lineTo(P.x0, P.y1); ctx.lineTo(P.x1, P.y1);
      [1, 10, 100, 1000].forEach(function (r) { if (r <= N) { ctx.moveTo(rankX(r - 1), P.y1); ctx.lineTo(rankX(r - 1), P.y1 + 5); } });
      [0, 0.5, 1].forEach(function (v) { ctx.moveTo(P.x0 - 5, Y(v)); ctx.lineTo(P.x0, Y(v)); });
      ctx.stroke();
      ctx.fillStyle = '#6b7280'; ctx.font = '11px "Noto Sans", sans-serif'; ctx.textBaseline = 'middle';
      var tk = tx(st, 'ticks'), xr = [1, 10, 100, 1000].filter(function (r) { return r <= N; }), nt = xr.length + 3;
      ctx.textAlign = 'center';
      xr.forEach(function (r, i) { write(ctx, fmt(r), rankX(r - 1), P.y1 + 16, stag(tk, i, nt)); });
      ctx.textAlign = 'right';
      [[0, '0'], [0.5, '0.5'], [1, '1']].forEach(function (t, i) { write(ctx, t[1], P.x0 - 9, Y(t[0]), stag(tk, xr.length + i, nt)); });
      ctx.fillStyle = '#2f3a45'; ctx.font = '600 12px "Noto Sans", sans-serif'; ctx.textAlign = 'center';
      write(ctx, 'Head rank (sorted by score, log scale)', (P.x0 + P.x1) / 2, P.y1 + 38, tx(st, 'xt'));
      ctx.save(); ctx.translate(P.x0 - 42, (P.y0 + P.y1) / 2); ctx.rotate(-Math.PI / 2); write(ctx, 'Normalized score', 0, 0, tx(st, 'yt')); ctx.restore();
      ctx.globalAlpha = 1;
    }
    // ---- prelude of (a): the LLM decoder the heads come from, drawn in 3D. 32 layers stacked bottom-up, each a row of
    // head cubes plus an MLP block, on a residual stream; image and text tokens go in at the bottom, the next word comes
    // out on top. Then the whole decoder turns in 3D as one object (it tips back about the head axis while the camera
    // swings round) until its heads lie on the layer x head floor, seen exactly as the rack is drawn.
    // Object axes: x along the heads, l along the layers, d through the plane of the decoder (towards the back).
    var DEC = { a: 12.5, b: 6.6, yaw: 8, pitch: 14, cx: 340, cy: 141, w: 0.76, l: 0.52, d: 9, mlp: 26, gap: 9, sw: 10, stub: 8 };
    var CUBE = [204, 222, 236], MLPC = [214, 219, 225], SPINE = [206, 226, 241], WHITE = [255, 255, 255], RAD = Math.PI / 180;
    function baseCanvas() {
      if (S.baseCv && S.baseCv._src === S.base) return S.baseCv;
      var c = document.createElement('canvas'); c.width = S.base.width; c.height = S.base.height;
      c.getContext('2d').putImageData(S.base, 0, 0); c._src = S.base; S.baseCv = c; return c;
    }
    function rackCam() {   // the rack's oblique drawing as an orthographic camera: yaw, pitch, head and layer spacing
      var R = RACK, su = R.uy / R.ux, sv = -R.vy / R.vx, sp = Math.sqrt(su * sv), yaw = Math.atan(su / sp);
      return { yaw: yaw, pitch: Math.asin(sp), a: R.ux / Math.cos(yaw), b: R.vx / Math.sin(yaw),
               cx: R.ox + S.ex.heads / 2 * R.ux + S.ex.layers / 2 * R.vx, cy: R.oy + S.ex.heads / 2 * R.uy + S.ex.layers / 2 * R.vy };
    }
    function view(e) {     // e = 0: the decoder upright, e = 1: lying as the rack's floor
      var C = rackCam(), th = e * Math.PI / 2, yaw = lerp(DEC.yaw * RAD, C.yaw, e), pitch = lerp(DEC.pitch * RAD, C.pitch, e);
      return { ct: Math.cos(th), st: Math.sin(th), cw: Math.cos(yaw), sw: Math.sin(yaw), cp: Math.cos(pitch), sp: Math.sin(pitch),
               a: lerp(DEC.a, C.a, e), b: lerp(DEC.b, C.b, e), cx: lerp(DEC.cx, C.cx, e), cy: lerp(DEC.cy, C.cy, e), e: e };
    }
    function P(V, x, l, d) {   // object point -> screen
      var Y = l * V.ct - d * V.st, Z = l * V.st + d * V.ct;
      return [V.cx + x * V.cw + Z * V.sw, V.cy - Y * V.cp + (x * V.sw - Z * V.cw) * V.sp];
    }
    function depthOf(V, x, l, d) { var Y = l * V.ct - d * V.st, Z = l * V.st + d * V.ct; return -Y * V.sp + (-x * V.sw + Z * V.cw) * V.cp; }
    function faceColor(col, n) {   // world normal n: top faces as in the rack's 2D drawing, front 0.86, sides 0.68
      var top = n[1] > 0 ? n[1] * n[1] : 0, front = n[2] < 0 ? n[2] * n[2] : 0, side = n[0] * n[0], rest = Math.max(0, 1 - top - front - side);
      var t = mix(col, WHITE, 0.2), k = front * 0.86 + side * 0.68 + rest * 0.6;
      return rgb([t[0] * top + col[0] * k, t[1] * top + col[1] * k, t[2] * top + col[2] * k]);
    }
    function box(ctx, V, o, hs, col) {   // box centred at object point o with half sizes hs along x, l, d
      var ax = [[1, 0, 0], [0, V.ct, V.st], [0, -V.st, V.ct]];    // object axes in world coordinates (X, Y, Z)
      for (var k = 0; k < 3; k++) {
        var i1 = (k + 1) % 3, i2 = (k + 2) % 3;
        if (hs[i1] < 0.01 || hs[i2] < 0.01) continue;
        for (var sg = -1; sg <= 1; sg += 2) {
          var n = [ax[k][0] * sg, ax[k][1] * sg, ax[k][2] * sg];
          if (n[1] * V.sp + V.cp * (n[0] * V.sw - n[2] * V.cw) <= 1e-4) continue;   // faces away from the camera
          var c = o.slice(); c[k] += sg * hs[k];
          var q = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(function (t) {
            var pt = c.slice(); pt[i1] += t[0] * hs[i1]; pt[i2] += t[1] * hs[i2]; return P(V, pt[0], pt[1], pt[2]);
          });
          quad(ctx, q[0][0], q[0][1], q[1][0], q[1][1], q[2][0], q[2][1], q[3][0], q[3][1]);
          ctx.fillStyle = faceColor(col, n); ctx.fill();
          if (hs[k] < 0.01) break;          // flat: one face is enough
        }
      }
    }
    function floor3(ctx, V, a) {
      if (a <= 0) return;
      var L = S.ex.layers, H = S.ex.heads, X0 = -H / 2 * V.a, X1 = H / 2 * V.a, L0 = -L / 2 * V.b, L1 = L / 2 * V.b;
      var c = [P(V, X0, L0, 0), P(V, X1, L0, 0), P(V, X1, L1, 0), P(V, X0, L1, 0)];
      ctx.globalAlpha = a;
      quad(ctx, c[0][0], c[0][1], c[1][0], c[1][1], c[2][0], c[2][1], c[3][0], c[3][1]);
      ctx.fillStyle = '#eef3f7'; ctx.fill(); ctx.strokeStyle = '#b9c8d4'; ctx.lineWidth = 0.6; ctx.stroke();
      ctx.strokeStyle = 'rgba(150,172,190,0.45)'; ctx.lineWidth = 0.25; ctx.beginPath();
      for (var l = 1; l < L; l++) { var p0 = P(V, X0, L0 + l * V.b, 0), p1 = P(V, X1, L0 + l * V.b, 0); ctx.moveTo(p0[0], p0[1]); ctx.lineTo(p1[0], p1[1]); }
      for (var h = 1; h < H; h++) { var q0 = P(V, X0 + h * V.a, L0, 0), q1 = P(V, X0 + h * V.a, L1, 0); ctx.moveTo(q0[0], q0[1]); ctx.lineTo(q1[0], q1[1]); }
      ctx.stroke(); ctx.globalAlpha = 1;
    }
    // intro: 0..1 tokens enter, the layers build bottom-up while a pulse climbs the residual stream, the word comes out.
    // morph: 0..1 the decoder turns until it lies as the rack's floor.
    // tm: ms into (a), for the labels writing themselves on (null: all written).
    var TD = { tok: 500, dec: 1300, lay: 2300, l1: 2900, heads: 3300, lL: 4800, mlp: 5200, word: 5700, next: 6400 };
    function drawDecoder(ctx, intro, morph, tm) {
      var ex = S.ex, L = ex.layers, H = ex.heads, D = DEC;
      var tok = ease(intro / 0.12), build = clamp01((intro - 0.08) / 0.7), out = ease((intro - 0.8) / 0.15);
      var lead = build * (L + 2), e = ease(morph), keep = 1 - clamp01(morph * 3), V = view(e), sc = V.a / D.a;
      var L0 = -L / 2 * V.b, L1 = L / 2 * V.b, X0 = -H / 2 * V.a, X1 = H / 2 * V.a;
      var hx = lerp(D.w, RACK.a, e) * V.a / 2, hl = lerp(D.l, RACK.a, e) * V.b / 2, hd = lerp(D.d, 0, e) / 2;
      var xs = X0 - D.stub * sc - D.sw * sc / 2, xm = X1 + D.gap * sc + D.mlp * sc / 2;   // residual stream, MLP centres
      floor3(ctx, V, clamp01((morph - 0.55) / 0.45));
      var items = [], col = mix(CUBE, liquid(0), e);
      for (var l = 0; l < L; l++) {
        var a = ease(lead - l - 0.5);
        if (a <= 0) break;
        var lo = L0 + (l + 0.5) * V.b + (1 - a) * 1.6 * V.b;     // a new layer drops in from above
        for (var h = 0; h < H; h++) {
          var o = [X0 + (h + 0.5) * V.a, lo, -hd];
          items.push({ o: o, hs: [hx, hl, hd], col: col, a: a, key: depthOf(V, o[0], o[1], o[2]) });
        }
        if (keep > 0) { var om = [xm, lo, -hd]; items.push({ o: om, hs: [D.mlp * sc / 2, hl, hd], col: MLPC, a: a * keep, key: depthOf(V, om[0], om[1], om[2]) }); }
      }
      if (keep > 0 && build > 0) {
        var sb = L0 - 1.2 * V.b, st = build >= 1 ? L1 + 0.6 * V.b + out * V.b : L0 + Math.max(0, lead - 1) * V.b, os = [xs, (sb + st) / 2, -hd];
        items.push({ o: os, hs: [D.sw * sc / 2, (st - sb) / 2, hd], col: SPINE, a: keep, key: depthOf(V, os[0], os[1], os[2]) + 1e3 });
      }
      items.sort(function (p, q) { return q.key - p.key; });
      items.forEach(function (it) { ctx.globalAlpha = it.a; box(ctx, V, it.o, it.hs, it.col); });
      ctx.globalAlpha = 1;
      if (keep <= 0) return;
      // the forward pass climbing the residual stream
      if (build > 0 && build < 1) {
        var pp = P(V, xs, L0 + Math.max(0, lead - 1) * V.b, -2 * hd);
        var gr = ctx.createRadialGradient(pp[0], pp[1], 0, pp[0], pp[1], 12);
        gr.addColorStop(0, 'rgba(70,150,220,0.95)'); gr.addColorStop(0.35, 'rgba(70,150,220,0.45)'); gr.addColorStop(1, 'rgba(70,150,220,0)');
        ctx.fillStyle = gr; ctx.fillRect(pp[0] - 12, pp[1] - 12, 24, 24);
      }
      ctx.lineWidth = 0.4; ctx.strokeStyle = 'rgba(20,40,60,0.35)'; ctx.textBaseline = 'middle';
      // input tokens
      if (tok > 0) {
        ctx.globalAlpha = keep * tok;
        var t0 = P(V, xs - D.sw * sc / 2, L0 - 1.6 * V.b, 0), ty = t0[1] + 1, tx = t0[0], ts = 12, bc = baseCanvas(), bw = bc.width / 3, bh = bc.height / 2;
        for (var qq = 0; qq < 6; qq++) { ctx.drawImage(bc, (qq % 3) * bw, Math.floor(qq / 3) * bh, bw, bh, tx, ty, ts, ts); ctx.strokeRect(tx, ty, ts, ts); tx += ts + 2; }
        ctx.font = '10px "Noto Sans", sans-serif'; ctx.textAlign = 'center';
        ['…'].concat(ex.words.slice(0, ex.target)).forEach(function (w) {
          var tw = Math.max(ts, ctx.measureText(w).width + 7);
          ctx.fillStyle = '#f4f6f8'; ctx.fillRect(tx, ty, tw, ts); ctx.strokeRect(tx, ty, tw, ts);
          ctx.fillStyle = '#2f3a45'; ctx.fillText(w, tx + tw / 2, ty + ts / 2 + 0.5); tx += tw + 2;
        });
        ctx.fillStyle = '#6b7280'; ctx.textAlign = 'left'; ctx.font = '11px "Noto Sans", sans-serif';
        ctx.globalAlpha = keep;
        write(ctx, 'image + text tokens', tx + 6, ty + ts / 2, rev(tm, TD.tok, 'image + text tokens'));
      }
      // labels: each writes itself on, its bracket fades in with it
      ctx.globalAlpha = keep;
      var xb = xs - D.sw * sc / 2 - 8, b0 = P(V, xb, L0, 0), b1 = P(V, xb, L1, 0);
      var lt = L1 + 0.9 * V.b, h0 = P(V, X0 + 0.1 * V.a, lt, 0), h1 = P(V, X1 - 0.1 * V.a, lt, 0);
      var m0 = P(V, xm - D.mlp * sc / 2, lt, 0), m1 = P(V, xm + D.mlp * sc / 2, lt, 0), mid = P(V, xb, 0, 0);
      var tHeads = H + ' attention heads per layer', tLay = L + ' layers', tTop = 'layer ' + L;
      var rDec = rev(tm, TD.dec, 'LLM decoder'), rLay = rev(tm, TD.lay, tLay), rL1 = rev(tm, TD.l1, 'layer 1'), rLL = rev(tm, TD.lL, tTop);
      var rHeads = rev(tm, TD.heads, tHeads), rMlp = rev(tm, TD.mlp, 'MLP');
      ctx.strokeStyle = '#9aa3ad'; ctx.lineWidth = 0.8;
      var bracket = function (a, pts) {
        if (a <= 0) return;
        ctx.globalAlpha = keep * a; ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]);
        for (var i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
        ctx.stroke();
      };
      // the layer bracket grows up with the layers
      var bTop = lerp(b0[1], b1[1], clamp01((Math.max(0, lead - 1)) / (L - 1)));
      bracket(Math.min(1, rLay * 3), [[b0[0] + 4, b0[1]], [b0[0], b0[1]], [b0[0], bTop]].concat(rLL > 0 ? [[b1[0], b1[1]], [b1[0] + 4, b1[1]]] : []));
      bracket(Math.min(1, rHeads * 3), [[h0[0], h0[1] + 3], [h0[0], h0[1]], [h1[0], h1[1]], [h1[0], h1[1] + 3]]);
      bracket(Math.min(1, rMlp * 3), [[m0[0], m0[1] + 3], [m0[0], m0[1]], [m1[0], m1[1]], [m1[0], m1[1] + 3]]);
      ctx.globalAlpha = keep;
      ctx.textAlign = 'right'; ctx.fillStyle = '#2f3a45'; ctx.font = '700 13px "Noto Sans", sans-serif';
      write(ctx, 'LLM decoder', mid[0] - 8, mid[1] - 9, rDec);
      ctx.font = '11px "Noto Sans", sans-serif'; ctx.fillStyle = '#6b7280';
      write(ctx, tLay, mid[0] - 8, mid[1] + 8, rLay);
      write(ctx, 'layer 1', b0[0] - 6, b0[1] - 2, rL1); write(ctx, tTop, b1[0] - 6, b1[1] + 4, rLL);
      ctx.textAlign = 'center'; ctx.fillStyle = '#2f3a45'; ctx.font = '600 12px "Noto Sans", sans-serif';
      write(ctx, tHeads, (h0[0] + h1[0]) / 2, (h0[1] + h1[1]) / 2 - 9, rHeads);
      write(ctx, 'MLP', (m0[0] + m1[0]) / 2, (m0[1] + m1[1]) / 2 - 9, rMlp);
      // the word that comes out on top: the arrow grows, then the word writes itself
      if (out > 0) {
        ctx.globalAlpha = keep;
        var top = P(V, xs, L1 + 0.6 * V.b + V.b, -hd), oy = 12, wtxt = '“' + word() + '”';
        ctx.font = '700 13px "Noto Sans", sans-serif'; ctx.textAlign = 'left'; ctx.fillStyle = rgb(RED);
        write(ctx, wtxt, top[0] - 8, oy, rev(tm, TD.word, wtxt));
        var ww = ctx.measureText(wtxt).width;
        ctx.font = '11px "Noto Sans", sans-serif'; ctx.fillStyle = '#6b7280'; write(ctx, 'next word', top[0] - 6 + ww, oy + 0.5, rev(tm, TD.next, 'next word'));
        ctx.strokeStyle = rgb(RED); ctx.lineWidth = 1;
        var ay1 = oy + 8, ay = lerp(top[1] - 2, ay1, out);
        ctx.beginPath(); ctx.moveTo(top[0], top[1] - 2); ctx.lineTo(top[0], ay); ctx.moveTo(top[0] - 3, ay + 3); ctx.lineTo(top[0], ay); ctx.lineTo(top[0] + 3, ay + 3); ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }

    // st.build: 0..1 the empty tubes rise, layer 1 first; st.fill: 0..1 they fill to their scores;
    // st.q: 0..1 the columns leave the rack and line up by rank (top heads first); st.kp: 0..1 the knee is found;
    // st.rp: 0..1 the kept heads turn red.
    function drawScene(cv, st) {
      var ex = S.ex, L = ex.layers, H = ex.heads, sc = S.sc, R = RACK, rk = ranking(), N = rk.N, k = 2.5;
      cv.width = CW * k; cv.height = CH * k;
      var ctx = cv.getContext('2d'); ctx.setTransform(k, 0, 0, k, 0, 0);
      if (st.morph != null && st.morph < 1) { drawDecoder(ctx, st.intro == null ? 1 : st.intro, st.morph, st.tm); return; }
      var build = st.build == null ? 1 : st.build, fill = st.fill == null ? 1 : st.fill, q = st.q || 0;
      var rackA = 1 - clamp01(q * 2.5), axA = clamp01((q - 0.4) / 0.4), ph = PLOT.y1 - PLOT.y0;
      var K = ex.n_selected, red = Math.round((st.rp || 0) * K), dim = clamp01((st.rp || 0) * 4), logN = Math.log(N);
      floor(ctx, R, R.ox, R.oy, rackA);
      plotAxes(ctx, axA, st);
      var cols = [];
      for (var i = 0; i < N; i++) {
        var l = Math.floor(i / H), r = rk.rank[i];
        var gl = ease((build * (L + 5) - l) / 5);
        var fl = ease((fill * (L + 8) - l) / 8), c = rackCol(R, R.ox, R.oy, i), v = sc[i], z = v * R.hmax * fl, gz = R.hmax * gl, ga = 1;
        if (q > 0) {
          var e = ease((q - 0.45 * Math.log(r + 1) / logN) / 0.55);
          if (e > 0) {
            var t = sortCol(r), lift = Math.sin(Math.PI * e) * 22;
            c = { x: lerp(c.x, t.x, e), y: lerp(c.y, t.y, e) - lift, Ux: lerp(c.Ux, t.Ux, e), Uy: lerp(c.Uy, t.Uy, e), Vx: lerp(c.Vx, t.Vx, e), Vy: lerp(c.Vy, t.Vy, e) };
            v = lerp(v, curveVal(r), e); z = lerp(z, curveVal(r) * ph, e); ga = 1 - e;
          }
        }
        var col = liquid(v * fl);   // flat tiles keep the decoder's colour until they fill
        if (r < red) col = mix(col, RED, 0.9); else if (dim) col = mix(col, FADE, 0.55 * dim);
        cols.push({ c: c, z: z, gz: gz, ga: ga * Math.min(1, gl * 1.5), col: col, key: c.y + c.x * 1e-4 });
      }
      cols.sort(function (a, b) { return a.key - b.key; });
      cols.forEach(function (o) { solid(ctx, o.c, o.z, o.col); glass(ctx, o.c, o.gz, o.ga * rackA + (1 - rackA) * o.ga * 0.6); });
      rackLabels(ctx, rackA, st);
      // the curve along the column tops, once they have landed
      var lineA = clamp01((q - 0.92) / 0.08);
      if (lineA > 0) {
        ctx.globalAlpha = lineA; ctx.strokeStyle = '#2f3a45'; ctx.lineWidth = 1.4; ctx.lineJoin = 'round'; ctx.beginPath();
        for (var rr = 0; rr < ex.curve.length; rr++) {
          var sc0 = sortCol(rr), px = sc0.x + sc0.Ux / 2, py = PLOT.y1 - curveVal(rr) * ph;
          if (rr) ctx.lineTo(px, py); else ctx.moveTo(px, py);
        }
        ctx.stroke(); ctx.globalAlpha = 1;
      }
      if (st.kp) drawKnee(ctx, st.kp, st);
    }
    function drawKnee(ctx, kp, st) {
      var ex = S.ex, K = ex.n_selected, P = PLOT, ph = P.y1 - P.y0;
      var travel = ease(kp / 0.45), grow = ease((kp - 0.45) / 0.55);
      var lastK = sortCol(K - 1), kx = (lastK.x + lastK.Ux + rankX(K)) / 2;
      var rf = Math.exp(travel * Math.log(K)) - 1, r0 = Math.floor(rf), fr = rf - r0;     // continuous rank, log scale
      var c0 = sortCol(r0), c1 = sortCol(Math.min(r0 + 1, K - 1));
      var dx = lerp(c0.x + c0.Ux / 2, c1.x + c1.Ux / 2, fr), dy = P.y1 - ph * lerp(curveVal(r0), curveVal(Math.min(r0 + 1, K - 1)), fr);
      ctx.fillStyle = 'rgba(192,57,43,' + (0.08 * grow) + ')'; ctx.fillRect(P.x0, P.y0, (kx - P.x0) * grow, ph);
      if (grow > 0) {
        ctx.strokeStyle = ACCENT; ctx.lineWidth = 1.5; ctx.setLineDash([5, 4]);
        ctx.beginPath(); ctx.moveTo(kx, P.y0); ctx.lineTo(kx, P.y0 + ph * grow); ctx.stroke(); ctx.setLineDash([]);
      }
      ctx.fillStyle = ACCENT; ctx.beginPath(); ctx.arc(dx, dy, 5 + 1.5 * Math.sin(Math.PI * grow), 0, 2 * Math.PI); ctx.fill();
      ctx.textBaseline = 'middle';
      ctx.font = '700 13px "Noto Sans", sans-serif'; ctx.textAlign = 'right'; write(ctx, 'knee: ' + K + ' heads kept', kx - 8, P.y0 + 14, st.tx ? tx(st, 'knee') : grow);
      ctx.font = '12px "Noto Sans", sans-serif'; ctx.textAlign = 'center'; write(ctx, 'kept', (P.x0 + kx) / 2, P.y0 + 34, st.tx ? tx(st, 'kept') : grow);
      ctx.globalAlpha = 1;
    }
    // Timelines in ms. (a): the decoder builds and is labelled, holds so the labels can be read, turns onto the floor
    // (from T1.rot0, where the text moves on to the scores), then the tubes rise and fill while the rack is labelled.
    var T1 = { intro: 6500, rot0: 8600, rot1: 12100, b0: 12100, b1: 14300, f0: 14000, f1: 17000, end: 19800 };
    function drawGrid(t) {
      drawScene(gridCv, { tm: t, intro: clamp01(t / T1.intro), morph: span(t, T1.rot0, T1.rot1), build: span(t, T1.b0, T1.b1), fill: span(t, T1.f0, T1.f1),
        tx: { head: rev(t, 12600, 1100), layer: rev(t, 13500, 1100), key: rev(t, 14700, 'one column = one head'), key2: rev(t, 16200, 'fill = the head’s score') } });
    }
    // (b): the columns line up by rank, the axes are written, the knee is found and labelled, the kept heads turn red.
    var T2 = { q0: 800, q1: 5800, k0: 9200, k1: 12400, r0: 14300, r1: 15700, end: 16400 };
    function drawSort(t) {
      var K = S.ex.n_selected;
      drawScene(sortCv, { q: ease(span(t, T2.q0, T2.q1)), kp: t < T2.k0 ? 0 : Math.max(ease(span(t, T2.k0, T2.k1)), 0.001), rp: ease(span(t, T2.r0, T2.r1)),
        tx: { ticks: rev(t, 4700, 1500), xt: rev(t, 5900, 'Head rank (sorted by score, log scale)'), yt: rev(t, 7700, 'Normalized score'),
              knee: rev(t, 11300, 'knee: ' + K + ' heads kept'), kept: rev(t, 12800, 'kept') } });
    }

    // ---- small score curve in (c): the sorted columns from (b), the kept heads in red
    var MINI = { W: 200, H: 124, x0: 6, x1: 192, y0: 10, y1: 116 };
    function miniX(r) { return MINI.x0 + (MINI.x1 - MINI.x0) * Math.log10(r + 1) / Math.log10(S.rk.N); }
    function miniCol(r) {
      var x = miniX(r), w = Math.max(0.5, Math.min(6, miniX(r + 1) - x - 0.8));
      return { x: x, y: MINI.y1, Ux: w, Uy: 0, Vx: w * 0.45, Vy: -w * 0.32 };
    }
    function drawMini(cv) {
      var ex = S.ex, rk = ranking(), N = rk.N, K = ex.n_selected, M = MINI, k = 3, ph = M.y1 - M.y0;
      cv.width = M.W * k; cv.height = M.H * k;
      var ctx = cv.getContext('2d'); ctx.setTransform(k, 0, 0, k, 0, 0);
      var lastK = miniCol(K - 1), kx = (lastK.x + lastK.Ux + miniX(K)) / 2;
      ctx.fillStyle = 'rgba(192,57,43,0.08)'; ctx.fillRect(M.x0, M.y0, kx - M.x0, ph);
      for (var r = N - 1; r >= 0; r--) {
        var v = curveVal(r);
        solid(ctx, miniCol(r), v * ph, r < K ? mix(liquid(v), RED, 0.9) : mix(liquid(v), FADE, 0.55));
      }
      ctx.strokeStyle = ACCENT; ctx.lineWidth = 1.2; ctx.setLineDash([4, 3]);
      ctx.beginPath(); ctx.moveTo(kx, M.y0); ctx.lineTo(kx, M.y1); ctx.stroke(); ctx.setLineDash([]);
      ctx.strokeStyle = '#5f6368'; ctx.lineWidth = 1; ctx.beginPath();
      ctx.moveTo(M.x0, M.y0 - 4); ctx.lineTo(M.x0, M.y1); ctx.lineTo(M.x1 + 4, M.y1); ctx.stroke();
      return M;
    }
    function colTop(M, r) {   // top centre of the rank-r column in the small curve, as a fraction of the canvas
      var c = miniCol(r), ph = M.y1 - M.y0;
      return [(c.x + (c.Ux + c.Vx) / 2) / M.W, (M.y1 - curveVal(r) * ph + c.Vy / 2) / M.H];
    }
    // fly(from, to): a copy of `from` moves onto `to`; if their shapes differ it crossfades into `to` on the way.
    function fly(from, to, ms, done) {
      var stage = document.getElementById('mwStage'), sr = stage.getBoundingClientRect();
      var a = from.getBoundingClientRect(), b = to.getBoundingClientRect();
      if (REDUCED || !a.width || !b.width) { if (done) done(); return; }
      var xfade = Math.abs(from.width / from.height - to.width / to.height) > 0.02;
      var copy = function (src) { var c = document.createElement('canvas'); c.width = src.width; c.height = src.height; c.getContext('2d').drawImage(src, 0, 0); return c; };
      var box = document.createElement('div'); box.className = 'mw-fly';
      var c1 = copy(from); box.appendChild(c1);
      var c2 = xfade ? copy(to) : null; if (c2) { c2.style.opacity = 0; box.appendChild(c2); }
      var place = function (r) { box.style.left = (r.left - sr.left) + 'px'; box.style.top = (r.top - sr.top) + 'px'; box.style.width = r.width + 'px'; box.style.height = r.height + 'px'; };
      place(a); stage.appendChild(box); to.style.visibility = 'hidden';
      void box.offsetWidth;
      var cb = ms + 'ms cubic-bezier(.45,0,.2,1)';
      box.style.transition = 'left ' + cb + ', top ' + cb + ', width ' + cb + ', height ' + cb;
      if (c2) { c1.style.transition = c2.style.transition = 'opacity ' + cb; c1.style.opacity = 0; c2.style.opacity = 1; }
      place(b);
      later(ms + 60, function () { box.remove(); to.style.visibility = ''; if (done) done(); });
      S.cleanup.push(function () { box.remove(); to.style.visibility = ''; });
    }
    function buildBadges(G) {
      var box = document.getElementById('mwMini3Box'), ex = S.ex;
      box.querySelectorAll('.mw-badge').forEach(function (b) { b.remove(); });
      [0, 1, 2].forEach(function (r) {
        var b = el('span', 'mw-badge', String(r + 1)), c = colTop(G, r);
        b.style.left = (c[0] * 100) + '%';
        b.style.top = 'calc(' + (c[1] * 100) + '% - 10px)';
        b.style.setProperty('--r', r);
        box.appendChild(b);
      });
    }

    // ---- (c) one row per head
    function buildFilter() {
      filt.innerHTML = '';
      var ex = S.ex, hdr = el('div', 'mw-frow mw-fhead');
      ['', 'gradient map', '', 'after 3×3 median'].forEach(function (t) { hdr.appendChild(el('div', '', t)); });
      filt.appendChild(hdr);
      ex.top.slice(0, 3).forEach(function (hd, r) {
        var row = el('div', 'mw-frow'); row.style.setProperty('--r', r);
        var lab = el('div', 'mw-hlabel'); lab.innerHTML = '<span class="mw-num">' + (r + 1) + '</span>Head'; lab.appendChild(el('small', '', 'layer ' + (hd.layer + 1) + ', head ' + (hd.head + 1)));
        var a = el('canvas', 'mw-raw'), b = el('canvas', 'mw-filt');
        draw(a, overlay(S.base, hd.raw, ex.grid[0], ex.grid[1]));
        draw(b, overlay(S.base, hd.filtered, ex.grid[0], ex.grid[1]));
        var arrow = svg('svg', { viewBox: '0 0 60 20', class: 'mw-arrow' });
        svg('path', { d: 'M4 10 H50', stroke: '#2f3a45', 'stroke-width': 2, fill: 'none', class: 'mw-arrow-line' }, arrow);
        svg('path', { d: 'M44 4 L54 10 L44 16', stroke: '#2f3a45', 'stroke-width': 2, fill: 'none' }, arrow);
        var mid = el('div', 'mw-mid'); mid.appendChild(arrow); mid.appendChild(el('span', '', 'filter'));
        row.appendChild(lab); row.appendChild(a); row.appendChild(mid); row.appendChild(b);
        filt.appendChild(row);
      });
      var more = el('div', 'mw-more'), strip = el('div', 'mw-more-strip');
      more.appendChild(el('div', 'mw-more-label', '+ ' + (ex.n_selected - 3) + ' more kept heads'));
      ex.top.slice(3).forEach(function (hd, j) {
        var c = el('canvas', 'mw-thumb'); draw(c, overlay(S.base, hd.filtered, ex.grid[0], ex.grid[1]));
        c.style.opacity = (0.9 - j * 0.15).toFixed(2); strip.appendChild(c);
      });
      for (var d = 0; d < 3; d++) strip.appendChild(el('i'));
      more.appendChild(strip); filt.appendChild(more);
    }
    // ---- (d) fan of filtered maps -> heatmap
    function buildAgg() {
      agg.innerHTML = '';
      var ex = S.ex, stack = el('div', 'mw-stack');
      stack.style.aspectRatio = S.base.width + ' / ' + S.base.height;
      ex.top.forEach(function (hd, i) {
        var c = el('canvas', 'mw-card'); draw(c, overlay(S.base, hd.filtered, ex.grid[0], ex.grid[1]));
        c.style.setProperty('--i', i); stack.appendChild(c);
      });
      var fin = el('canvas', 'mw-final'); draw(fin, overlay(S.base, ex.final, ex.grid[0], ex.grid[1]));
      stack.appendChild(fin);
      agg.appendChild(stack);
      agg.appendChild(el('div', 'mw-agg-label', aggText()));
    }
    function aggText() { return 'WISH heatmap for “' + word() + '”'; }
    function typeOn(node, text, delay) {   // DOM captions write themselves on like the plot labels
      node.textContent = '';
      if (REDUCED) { node.textContent = text; return; }
      var spans = text.split('').map(function (ch, i) {
        var sp = document.createElement('span'); sp.textContent = ch; sp.style.opacity = 0;
        sp.style.transition = 'opacity 0.3s ' + (delay + i * CH_MS * 0.6) + 'ms'; node.appendChild(sp); return sp;
      });
      void node.offsetWidth;
      spans.forEach(function (sp) { sp.style.opacity = 1; });
    }
    function restart(node, cls) { node.classList.remove('go', 'done'); void node.offsetWidth; node.classList.add(cls); }

    function showStep(n, animate, onDone) {
      stopAll(); S.step = n;
      document.querySelectorAll('.mw-step').forEach(function (b) {
        var k = +b.dataset.step;
        b.classList.toggle('active', k === n); b.classList.toggle('past', k < n);
      });
      // text first, then the visual
      titleEl.classList.add('mw-fade'); textEl.classList.add('mw-fade');
      later(animate ? 250 : 0, function () {
        titleEl.innerHTML = '<span>(' + 'abcd'[n - 1] + ')</span>' + STEPS[n][0];
        textEl.textContent = n === 1 && animate ? INTRO() : STEPS[n][1]();
        titleEl.classList.remove('mw-fade'); textEl.classList.remove('mw-fade');
      });
      document.querySelectorAll('.mw-layer').forEach(function (l) { l.classList.toggle('show', +l.dataset.layer === n); });
      var finish = function () { if (onDone) later(HOLD[n], onDone); };
      var start = animate ? 900 : 0;
      if (n === 1) {
        drawGrid(animate ? 0 : T1.end);
        var swapped = false;
        if (animate) later(start, function () {
          tween(T1.end, function (p) {
            var t = p * T1.end;
            drawGrid(t);
            if (!swapped && t >= T1.rot0) {
              swapped = true; textEl.classList.add('mw-fade');
              later(450, function () { textEl.textContent = STEPS[1][1](); textEl.classList.remove('mw-fade'); });
            }
          }, finish, true);
        }); else finish();
      } else if (n === 2) {
        if (!animate) { drawSort(T2.end); finish(); }
        else {
          drawSort(0);                           // the rack exactly as (a) left it
          tween(T2.end, function (p) { drawSort(p * T2.end); }, finish, true);
        }
      } else if (n === 3) {
        var m3 = document.getElementById('mwMini3'), cw = document.querySelector('.mw-cwrap');
        buildBadges(drawMini(m3));
        var cap3 = document.getElementById('mwMini3Cap'), capT = 'the kept heads on the score curve; numbers mark the three shown';
        if (animate) typeOn(cap3, capT, 1400); else cap3.textContent = capT;
        cw.classList.remove('go', 'done'); filt.classList.remove('go', 'done');
        if (!animate) { cw.classList.add('done'); filt.classList.add('done'); finish(); }
        else {
          drawSort(T2.end);                      // the curve from (b) shrinks into the corner
          fly(sortCv, m3, 1100, function () {
            later(200, function () {
              void cw.offsetWidth; cw.classList.add('go'); filt.classList.add('go');
              later(ANIM[3], function () { cw.classList.add('done'); filt.classList.add('done'); finish(); });
            });
          });
        }
      } else {
        agg.classList.remove('go', 'done', 'landed');
        var lab4 = agg.querySelector('.mw-agg-label');
        if (lab4) lab4.textContent = animate ? '' : aggText();
        if (!animate) { agg.classList.add('done'); finish(); }
        else {
          var srcs = Array.prototype.slice.call(filt.querySelectorAll('.mw-filt, .mw-thumb'));
          var cards = Array.prototype.slice.call(agg.querySelectorAll('.mw-card'));
          var n4 = Math.min(srcs.length, cards.length), landed = 0;
          agg.classList.add('landed');
          cards.forEach(function (c) { c.style.visibility = 'hidden'; });
          var onLand = function () {
            if (++landed < n4) return;
            later(500, function () {
              void agg.offsetWidth; agg.classList.remove('landed'); agg.classList.add('go');
              if (lab4) typeOn(lab4, aggText(), 2000);
              later(ANIM[4], function () { agg.classList.add('done'); finish(); });
            });
          };
          for (var q = 0; q < n4; q++) (function (q) {
            later(q * 110, function () { fly(srcs[q], cards[q], 1300, onLand); });
          })(q);
          if (!n4) onLand();
        }
      }
    }
    function setPlaying(on) {
      S.playing = on;
      playBtn.querySelector('i').className = on ? 'fas fa-pause' : 'fas fa-play';
      playBtn.querySelector('span:last-child').textContent = on ? 'Pause' : (S.step === 4 ? 'Replay' : 'Play');
    }
    function play(from) {
      setPlaying(true);
      (function run(n) {
        showStep(n, true, function () { if (S.playing && n < 4) run(n + 1); else setPlaying(false); });
      })(from);
    }
    function selectExample(i, autoplay) {
      var ex = M[i];
      stopAll(); setPlaying(false); S.ex = ex; S.base = null; S.sc = decode(ex.scores);
      exBox.querySelectorAll('button').forEach(function (b, j) { b.setAttribute('aria-selected', j === i ? 'true' : 'false'); });
      var cap = document.getElementById('mwCaption'); cap.innerHTML = '';
      ex.words.forEach(function (w, wi) {
        if (needsSpace(ex.words, wi)) cap.appendChild(document.createTextNode(' '));
        cap.appendChild(el('span', wi === ex.target ? 'mw-target' : '', w));
      });
      document.getElementById('mwModel').textContent = ex.model + ' · PASCAL VOC';
      loadBase('static/method/' + ex.image, function (base) {
        if (S.ex !== ex) return;
        S.base = base; draw(document.getElementById('mwImage'), base);
        buildFilter(); buildAgg();
        if (autoplay) play(1); else showStep(1, false);
      });
    }
    M.forEach(function (ex, i) {
      var b = el('button', 'la-btn'); b.type = 'button'; b.setAttribute('role', 'tab');
      b.innerHTML = 'Explain “' + ex.words[ex.target] + '”';
      b.addEventListener('click', function () { selectExample(i, !REDUCED); });
      exBox.appendChild(b);
    });
    document.querySelectorAll('.mw-step').forEach(function (b) {
      b.addEventListener('click', function () { if (S.base) { setPlaying(false); showStep(+b.dataset.step, !REDUCED); } });
    });
    playBtn.addEventListener('click', function () {
      if (!S.base) return;
      if (S.playing) { setPlaying(false); stopAll(); showStep(S.step, false); }
      else play(S.step === 4 || S.step === 1 ? 1 : S.step);
    });
    selectExample(0, false);
    // start once when the walkthrough comes into view
    if (!REDUCED && 'IntersectionObserver' in window) {
      var io = new IntersectionObserver(function (es) {
        es.forEach(function (e) {
          if (e.isIntersecting && !S.autoplayed && S.base) { S.autoplayed = true; play(1); io.disconnect(); }
        });
      }, { threshold: 0.55 });
      io.observe(document.querySelector('.mw'));
    }
  })();
})();
