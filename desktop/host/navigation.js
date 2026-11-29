(() => {
  const existing = document.querySelector('studio-desktop-nav');
  if (existing) { existing.dismiss(); return; }
  const host = document.createElement('studio-desktop-nav');
  const previous = document.activeElement;
  const root = host.attachShadow({ mode: 'open' });
  const groups = [
    ['角色管理', 'characters', 'M8 10a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm-5 6a5 5 0 0 1 10 0m0-10a3 3 0 0 1 0 5m2 2a4 4 0 0 1 2 3'],
    ['圖片生成', 'generate', 'm10 2 2.2 5.8L18 10l-5.8 2.2L10 18l-2.2-5.8L2 10l5.8-2.2Z'],
    ['工作流管理', 'workflows', 'M2 2h5v5H2zM13 13h5v5h-5zM7 4.5h7v8M4.5 7v8H13'],
    ['素材整理', 'assets', 'M2 3h6v6H2zM12 3h6v6h-6zM2 12h6v6H2zM12 12h6v6h-6z'],
    ['LoRA 一覽', 'lora', 'm10 2 8 4-8 4-8-4 8-4Zm-8 8 8 4 8-4M2 14l8 4 8-4'],
    ['參考資源', 'references', 'M2 3h16v14H2zM3 14l4-5 3 3 3-4 4 6M13 6h1'],
    ['任務監控', 'jobs', 'M2 2v15h16M4 12l3-4 3 3 4-7 3 2']
  ];
  const base = 'http://127.0.0.1:8190/';
  root.innerHTML = `<style>
    :host{all:initial;position:fixed;inset:0;z-index:2147483647;font:14px "Microsoft JhengHei UI",sans-serif;color:var(--text,#223344)}
    *{box-sizing:border-box} .back{position:absolute;inset:0;background:#14263526}
    nav{position:absolute;left:6px;top:4px;width:min(342px,calc(100% - 12px));max-height:calc(100% - 10px);overflow:auto;background:var(--card,#f8f9fb);border:1px solid var(--line-strong,#aab7c4);border-top:3px solid var(--accent,#008ca9);box-shadow:0 10px 36px #0c172740;padding:12px}
    header,footer{display:flex;align-items:center;justify-content:space-between;gap:8px}
    header{padding:0 2px 10px;border-bottom:1px solid var(--line-strong,#bec9d2)}
    a,button,summary{font:inherit;color:inherit;cursor:pointer;text-decoration:none}
    button{border:0;background:transparent}header a{font-weight:750;padding:5px 8px}header a::before{content:'';display:inline-block;width:5px;height:13px;margin-right:9px;background:var(--accent,#008ca9);transform:skewX(-10deg);vertical-align:-1px}
    section{display:grid;grid-template-columns:1fr 1fr;gap:4px;margin:8px 0}
    section a{display:flex;align-items:center;gap:8px;min-height:37px;padding:6px 8px}
    svg{width:18px;height:18px;flex:none;stroke:var(--accent,#008ca9);stroke-width:1.45;stroke-linecap:round;stroke-linejoin:round;fill:none}
    a:hover,button:hover,summary:hover,a[aria-current=page]{background:color-mix(in srgb,var(--accent,#008ca9) 14%,transparent)}
    :focus-visible{outline:2px solid var(--accent,#008ca9);outline-offset:-2px}
    details,footer{border-top:1px solid var(--line-strong,#bec9d2);padding-top:8px}
    summary,footer>*{padding:6px}footer{margin-top:8px;font-size:12px}
  </style><div class="back"></div><nav role="dialog" aria-modal="true" aria-label="工作室導覽">
    <header><a href="${base}desktop/#/">工作室大廳</a><button aria-label="關閉導覽">✕</button></header>
    <section class="primary"></section><details><summary>原工作室</summary><section class="legacy"></section></details>
    <footer><a href="https://studio-app.example/index.html#/">設計原型預覽</a><button>重新整理 ↻</button></footer></nav>`;
  function links(selector, prefix, entries) {
    for (const [name, route, icon] of entries) {
      const link = document.createElement('a'); link.href = prefix + route;
      if (icon) {
        const svg = document.createElementNS('http://www.w3.org/2000/svg','svg');
        const path = document.createElementNS(svg.namespaceURI,'path');
        svg.setAttribute('viewBox','0 0 20 20'); svg.setAttribute('aria-hidden','true');
        path.setAttribute('d',icon); svg.append(path); link.append(svg);
      }
      link.append(name); root.querySelector(selector).append(link);
    }
  }
  links('.primary', base + 'desktop/#/', groups);
  links('.legacy', base + '#/', [
    ['角色專案','projects'],['圖片生成','generate'],['圖片審核','gallery'],['作品參考庫','artworks'],
    ['資料集','datasets'],['LoRA 訓練','training'],['版本比較','compare'],['模型與工作流','library'],['任務紀錄','jobs']
  ]);
  const active = [...root.querySelectorAll('a')].find(a => a.href === location.href || location.href.startsWith(a.href + '/'));
  active?.setAttribute('aria-current','page');
  host.dismiss = () => {
    host.remove();
    if (previous instanceof HTMLElement && previous.isConnected) previous.focus({preventScroll:true});
  };
  root.querySelector('.back').onclick = host.dismiss;
  root.querySelector('header button').onclick = host.dismiss;
  root.querySelector('footer button').onclick = () => { host.dismiss(); location.reload(); };
  root.addEventListener('click', e => {
    const link = e.target.closest('a');
    if (link) { e.preventDefault(); host.dismiss(); location.assign(link.href); }
  });
  root.addEventListener('keydown', e => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); host.dismiss(); return; }
    if (!['Tab','ArrowDown','ArrowUp'].includes(e.key)) return;
    const list = [...root.querySelectorAll('a,button,summary')].filter(el => el.getClientRects().length);
    const offset = e.key === 'ArrowUp' || (e.key === 'Tab' && e.shiftKey) ? -1 : 1;
    e.preventDefault(); e.stopPropagation();
    list[(list.indexOf(root.activeElement) + offset + list.length) % list.length].focus();
  });
  document.body.append(host);
  (active || root.querySelector('header a')).focus();
})();
