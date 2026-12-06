(function(){
  'use strict';

  const page=((location.pathname||'').split('/').pop()||'admin.html').toLowerCase();
  if(page==='login-admin.html'||document.getElementById('mtd-dashboard-shell'))return;

  const routes={
    'admin.html':{icon:'layout-dashboard',title:'Tableau de bord',subtitle:'Vue opérationnelle du laboratoire, alimentée par les données de production.'},
    'admin-isolement.html':{icon:'flask-conical',title:'Isolement tissulaire',subtitle:'Gestion des isolations, géloses, boîtes de Petri, QR et cycles P1 / P2 / P3.'},
    'admin-isolement-journal.html':{icon:'clipboard-pen-line',title:'Journal d’isolement',subtitle:'Observation quotidienne, photos, scores, piquage, validation et traçabilité de la boîte.'},
    'admin-myc-liquide.html':{icon:'beaker',title:'Mycélium liquide',subtitle:'P3 transférables, solutions nutritives, lots LC, validation et stockage.'},
    'admin-lc-cycle.html':{icon:'test-tube-2',title:'Journal LC',subtitle:'Suivi pot par pot, contrôles quotidiens, photos, qualité et conservation.'},
    'admin-myc-grain.html':{icon:'wheat',title:'Mycélium sur grain',subtitle:'Préparation, inoculation, suivi des unités et traçabilité des sources LC / P3.'},
    'admin-myc-grain-journal.html':{icon:'notebook-tabs',title:'Journal grain',subtitle:'Suivi quotidien de la propagation, qualité, photos et statut de chaque unité.'},
    'admin-souches.html':{icon:'sprout',title:'Souches',subtitle:'Bibliothèque biologique, certification, provenance, échéances et disponibilité.'},
    'admin-souche-journal.html':{icon:'dna',title:'Journal de souche',subtitle:'Historique et traçabilité détaillée de la souche sélectionnée.'},
    'admin-taches.html':{icon:'clipboard-check',title:'Tâches obligatoires',subtitle:'Contrôles réellement dus aujourd’hui, retards et échéances calculés depuis la base.'},
    'admin-users.html':{icon:'users',title:'Gestion des utilisateurs',subtitle:'Comptes, rôles, état d’accès et activité de production.'},
    'admin-approvals.html':{icon:'shield-check',title:'Demandes d’approbation',subtitle:'Validez les opérations sensibles soumises par les opérateurs.'},
    'admin-production.html':{icon:'factory',title:'Production',subtitle:'Objectifs mensuels, suivi réel par espèce / variété et allocations par client.'},

    'change-password.html':{icon:'key-round',title:'Sécurité du compte',subtitle:'Mise à jour du mot de passe utilisateur.'}
  };

  const activeNavPage={
    'admin-isolement-journal.html':'admin-isolement.html',
    'admin-lc-cycle.html':'admin-myc-liquide.html',
    'admin-myc-grain-journal.html':'admin-myc-grain.html',
    'admin-souche-journal.html':'admin-souches.html'
  }[page]||page;

  const navSections=[
    {label:'TABLEAU DE BORD',items:[['admin.html','layout-dashboard','Tableau de bord']]},
    {label:'GESTION',items:[
      ['admin-users.html','users','Utilisateurs','admin'],
      ['admin-taches.html','clipboard-check','Tâches obligatoires'],
      ['admin-isolement.html','flask-conical','Isolement tissulaire'],
      ['admin-myc-liquide.html','beaker','Mycélium liquide (LC)'],
      ['admin-myc-grain.html','wheat','Mycélium sur grain'],
      ['admin-souches.html','sprout','Souches']
    ]},
    {label:'APPROBATIONS',admin:true,items:[
      ['admin-approvals.html','shield-check','Demandes d’approbation','admin']
    ]},
    {label:'PRODUCTION',items:[
      ['admin-production.html','factory','Production']
    ]}
  ];

  const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const date=v=>v?new Date(v).toLocaleString('fr-FR',{dateStyle:'short',timeStyle:'short'}):'';
  const sleep=ms=>new Promise(r=>setTimeout(r,ms));
  let searchTimer=null;
  let iconRefreshTimer=null;
  // MTD_PERF_V1: avoid duplicate approval fan-out.
  let requestsLoadedAt=0;
  let requestsLoading=false;

  function iconMarkup(name){return `<i data-lucide="${name}"></i>`}

  function build(){
    if(document.getElementById('mtd-dashboard-shell'))return;
    document.body.classList.add('mtd-dashboard-shell');
  document.documentElement.classList.remove('mtd-shell-loading');

    const overlay=document.createElement('div');
    overlay.className='mtd-shell-overlay';overlay.id='mtd-shell-overlay';

    const sidebar=document.createElement('aside');
    sidebar.className='mtd-shell-sidebar';sidebar.id='mtd-dashboard-shell';
    sidebar.innerHTML=`
      <a class="mtd-shell-brand" href="admin.html">
        <img src="images/logo-agro.jpeg" alt="Mycelium Tech Digital">
        <span><strong>Mycelium Tech Digital</strong><small>ADMINISTRATION</small></span>
      </a>
      <nav class="mtd-shell-nav">
        ${navSections.map(section=>`<div class="mtd-shell-nav-section"${section.admin?' data-mtd-admin-section hidden':''}>${section.label?`<div class="mtd-shell-nav-label">${section.label}</div>`:''}${section.items.map(([href,icon,label,role])=>{const base=href.split('?')[0];const active=activeNavPage===base;return `<a href="${href}"${active?' class="active"':''}${role?' data-mtd-admin-link hidden':''}>${iconMarkup(icon)}<span>${label}</span>${base==='admin-approvals.html'?'<span class="mtd-nav-count" id="mtd-nav-approval-count" hidden>0</span>':''}</a>`}).join('')}</div>`).join('')}
      </nav>
      <section class="mtd-shell-system" id="mtd-shell-system">
        <div class="mtd-shell-system-head"><span>État du système</span><small id="mtd-system-time">—</small></div>
        <strong><span class="mtd-system-dot" id="mtd-system-dot"></span><span id="mtd-system-label">Vérification…</span></strong>
        <p id="mtd-system-copy">Connexion à PostgreSQL et aux services de production.</p>
      </section>
      <div class="mtd-shell-footer">Cultiver l’avenir, naturellement.<br><strong>Mycelium Tech Digital</strong></div>`;

    const top=document.createElement('header');
    top.className='mtd-shell-topbar';
    top.innerHTML=`
      <button class="mtd-shell-menu" type="button" aria-label="Ouvrir le menu">${iconMarkup('menu')}</button>
      <div class="mtd-shell-search-wrap">
        <label class="mtd-shell-search">${iconMarkup('search')}<input id="mtd-global-search" type="search" placeholder="Rechercher boîte, souche, LC, grain…" autocomplete="off" aria-label="Recherche globale"></label>
        <div class="mtd-shell-search-results" id="mtd-search-results"></div>
      </div>
      <span class="mtd-shell-spacer"></span>
      <button class="mtd-shell-icon" id="mtd-shell-bell" type="button" title="Demandes d’approbation" aria-label="Demandes d’approbation" hidden>${iconMarkup('bell')}<span class="mtd-shell-badge" id="mtd-shell-badge" hidden>0</span></button>
      <div class="mtd-shell-profile"><img src="images/logo-agro.jpeg" alt=""><span><strong id="mtd-shell-name">Utilisateur</strong><small id="mtd-shell-role">Connexion…</small></span></div>
      <button class="mtd-shell-logout" type="button" title="Déconnexion" aria-label="Déconnexion">${iconMarkup('log-out')}</button>`;

    const notifications=document.createElement('section');
    notifications.className='mtd-shell-notifications';notifications.id='mtd-shell-notifications';
    notifications.innerHTML='<h3>Demandes d’approbation</h3><div id="mtd-shell-request-list"><div class="mtd-shell-empty">Chargement…</div></div><a href="admin-approvals.html" class="mtd-shell-review">Gérer toutes les demandes</a>';

    document.body.prepend(overlay,sidebar,top,notifications);
    window.lucide?.createIcons();

    top.querySelector('.mtd-shell-menu').addEventListener('click',()=>{sidebar.classList.toggle('open');overlay.classList.toggle('open')});
    overlay.addEventListener('click',()=>{sidebar.classList.remove('open');overlay.classList.remove('open')});
    top.querySelector('.mtd-shell-logout').addEventListener('click',()=>window.logoutAdmin&&window.logoutAdmin());
    top.querySelector('#mtd-shell-bell').addEventListener('click',event=>{event.stopPropagation();const opening=!notifications.classList.contains('open');notifications.classList.toggle('open');if(opening)loadRequests();});
    document.addEventListener('click',event=>{if(!notifications.contains(event.target)&&!event.target.closest('#mtd-shell-bell'))notifications.classList.remove('open')});
    bindSearch();
    injectPageHeader();
    cleanLegacyIcons();
    loadSystemStatus();
    runRouteAction();
    const observer=new MutationObserver(()=>{clearTimeout(iconRefreshTimer);iconRefreshTimer=setTimeout(cleanLegacyIcons,120)});
    observer.observe(document.body,{childList:true,subtree:true});
  }

  function pageHost(){
    return document.querySelector('.admin-wrapper .container,.wrapper .container,main.wrap,main.approvals-wrap,main.password-page,section.wrapper .container,body>.container');
  }

  function injectPageHeader(){
    if(page==='admin.html'||document.querySelector('.mtd-page-header'))return;
    const config=routes[page];if(!config)return;
    const host=pageHost();if(!host)return;
    const legacy=host.querySelector(':scope > h1,:scope > h3');if(legacy)legacy.classList.add('mtd-legacy-page-title');
    const header=document.createElement('section');header.className='mtd-page-header';
    header.innerHTML=`<span class="mtd-page-header-icon">${iconMarkup(config.icon)}</span><div class="mtd-page-header-copy"><h1>${esc(config.title)}</h1><p>${esc(config.subtitle)}</p></div><div class="mtd-page-header-actions"><a href="admin.html">${iconMarkup('layout-dashboard')}Tableau de bord</a></div>`;
    host.prepend(header);window.lucide?.createIcons();
  }

  function stripLeadingSymbols(node){
    for(const child of node.childNodes){
      if(child.nodeType===Node.TEXT_NODE&&child.nodeValue&&child.nodeValue.trim()){
        child.nodeValue=child.nodeValue.replace(/^\s*[\u2600-\u27BF\u{1F300}-\u{1FAFF}\uFE0F\u200D➕✅❌⚠ℹ]+\s*/u,'');
        return;
      }
      if(child.nodeType===Node.ELEMENT_NODE)stripLeadingSymbols(child);
    }
  }

  function cleanLegacyIcons(){
    const selector='button,.btn-main,.btn-action,.button-primary,.btnx,h2,h3,h4,h5,.image-upload-btn';
    const map=[
      [/scan|qr/i,'scan-line'],[/photo|image|album/i,'image'],[/gelos|agar/i,'flask-round'],[/isolement|petri|boîte/i,'flask-conical'],[/liquide|\blc\b|solution/i,'beaker'],[/grain|sac/i,'wheat'],[/souche/i,'sprout'],[/cycle|timeline/i,'calendar-range'],[/récap|recap|résumé|resume/i,'clipboard-list'],[/supprim|effacer|retirer/i,'trash-2'],[/enregistrer|sauvegard/i,'save'],[/imprimer|étiquette/i,'printer'],[/ajouter|créer|nouveau/i,'circle-plus'],[/retour|fermer|annuler/i,'arrow-left'],[/valider|validation/i,'circle-check'],[/piquer|piquage|repiqu/i,'git-branch'],[/périm|perim/i,'archive-x'],[/stock|frigo|conservation/i,'archive'],[/historique|journal|suivi/i,'notebook-tabs'],[/protocole|compar/i,'chart-no-axes-combined'],[/utilisateur|compte/i,'users'],[/export/i,'download']
    ];
    document.querySelectorAll(selector).forEach(el=>{
      if(el.closest('.mtd-shell-sidebar,.mtd-shell-topbar,.mtd-page-header'))return;
      if(el.querySelector('.mtd-ui-icon,[data-lucide]'))return;
      const text=(el.textContent||'').trim();if(!text)return;
      const found=map.find(([re])=>re.test(text));
      const hasSymbol=/^[\s\u2600-\u27BF\u{1F300}-\u{1FAFF}➕✅❌⚠ℹ]/u.test(text);
      if(!found&&!hasSymbol)return;
      stripLeadingSymbols(el);
      if(found){const icon=document.createElement('i');icon.className='mtd-ui-icon';icon.setAttribute('data-lucide',found[1]);el.prepend(icon)}
    });
    window.lucide?.createIcons();
  }

  function runRouteAction(){
    const params=new URLSearchParams(location.search||'');
    const action=params.get('action');
    if(page==='admin-isolement.html'&&action==='new-isolation'){
      setTimeout(()=>{const button=document.getElementById('btn-new-isolation');if(button){button.click();setTimeout(()=>document.getElementById('form-new-isolation-container')?.scrollIntoView({behavior:'smooth',block:'start'}),80)}},450);
    }
  }

  async function loadSystemStatus(){
    const label=document.getElementById('mtd-system-label'),dot=document.getElementById('mtd-system-dot'),copy=document.getElementById('mtd-system-copy'),time=document.getElementById('mtd-system-time');
    const cacheKey='mtd:system-status:v1';
    const renderOk=(serverNow)=>{label.textContent='Opérationnel';dot.classList.remove('error');copy.textContent='PostgreSQL répond correctement. Données de production disponibles.';time.textContent=new Date(serverNow||Date.now()).toLocaleTimeString('fr-FR',{hour:'2-digit',minute:'2-digit'})};
    const renderError=()=>{label.textContent='Connexion limitée';dot.classList.add('error');copy.textContent='La base de données ne répond pas correctement. Certaines pages peuvent être indisponibles.';time.textContent='—'};
    try{const cached=JSON.parse(sessionStorage.getItem(cacheKey)||'null');if(cached&&Date.now()-Number(cached.at||0)<120000){cached.ok?renderOk(cached.now):renderError();return}}catch(_){}
    // MTD_PERF_V1: let the page's primary data request use the DB pool first.
    await sleep(800);
    try{const response=await fetch('/api/ping',{credentials:'same-origin',cache:'no-store'});const data=await response.json().catch(()=>({}));if(!response.ok||data.db!=='ok')throw new Error();renderOk(data.now);try{sessionStorage.setItem(cacheKey,JSON.stringify({at:Date.now(),ok:true,now:data.now||Date.now()}))}catch(_){}}
    catch(_){renderError();try{sessionStorage.setItem(cacheKey,JSON.stringify({at:Date.now(),ok:false}))}catch(_){}}
  }

  function bindSearch(){
    const input=document.getElementById('mtd-global-search'),results=document.getElementById('mtd-search-results');if(!input||!results)return;
    input.addEventListener('input',()=>{clearTimeout(searchTimer);const q=input.value.trim();if(q.length<2){results.classList.remove('open');results.innerHTML='';return}results.innerHTML='<div class="mtd-search-empty">Recherche…</div>';results.classList.add('open');searchTimer=setTimeout(()=>runSearch(q),180)});
    input.addEventListener('keydown',event=>{if(event.key==='Escape'){results.classList.remove('open');input.blur()}});
    document.addEventListener('click',event=>{if(!event.target.closest('.mtd-shell-search-wrap'))results.classList.remove('open')});
  }

  async function runSearch(q){
    const results=document.getElementById('mtd-search-results');
    try{
      const response=await fetch('/api/search?q='+encodeURIComponent(q),{credentials:'same-origin',cache:'no-store'});const data=await response.json();if(!response.ok)throw new Error(data.error||'Recherche indisponible');
      const rows=Array.isArray(data.results)?data.results:[];
      results.innerHTML=rows.length?rows.map(row=>`<a class="mtd-search-result" href="${esc(row.href)}"><span class="mtd-search-result-icon">${iconMarkup(row.icon||'search')}</span><span><strong>${esc(row.label)}</strong><small>${esc(row.meta||'')}</small></span>${iconMarkup('chevron-right')}</a>`).join(''):'<div class="mtd-search-empty">Aucun résultat dans les données de production.</div>';
      results.classList.add('open');window.lucide?.createIcons();
    }catch(_){results.innerHTML='<div class="mtd-search-empty">Recherche temporairement indisponible.</div>'}
  }

  async function loadRequests(){
    const list=document.getElementById('mtd-shell-request-list');
    if(requestsLoading)return;
    if(Date.now()-requestsLoadedAt<30000)return;
    requestsLoading=true;
    try{
      const endpoints=[
        ['/api/admin/photo-deletion-requests','Suppression photo','trash-2'],
        ['/api/admin/petri-deletion-requests','Suppression Petri','flask-conical'],
        ['/api/admin/lc-deletion-requests','Suppression LC','beaker'],
        ['/api/admin/grain-deletion-requests','Suppression grain','wheat'],
        ['/api/strain-creation-requests','Création souche','sprout'],
        ['/api/strain-certification-requests','Certification souche','badge-check']
      ];
      const settled=await Promise.allSettled(endpoints.map(([url])=>fetch(url,{credentials:'same-origin',cache:'no-store'}).then(async r=>{if(!r.ok)throw new Error();return r.json()})));
      const items=[];let total=0;
      settled.forEach((result,index)=>{if(result.status!=='fulfilled')return;const [url,label,icon]=endpoints[index];const rows=Array.isArray(result.value)?result.value:[];const pending=url.includes('strain-certification')?rows:rows.filter(row=>String(row.status||'pending').toLowerCase()==='pending');total+=pending.length;pending.slice(0,3).forEach(row=>items.push({label,icon,row,url}))});
      const badge=document.getElementById('mtd-shell-badge');if(badge){badge.hidden=!total;badge.textContent=total>99?'99+':total}
      const navBadge=document.getElementById('mtd-nav-approval-count');if(navBadge){navBadge.hidden=!total;navBadge.textContent=total>99?'99+':total}
      list.innerHTML=items.length?items.slice(0,8).map(item=>{const row=item.row;const who=row.requested_by_name||row.actor_name||'Utilisateur';const when=row.requested_at||row.created_at;let subject='Demande en attente';if(item.url.includes('photo-deletion'))subject=`Photo #${esc(row.photo_record_id||'')}`;else if(item.url.includes('petri-deletion'))subject=esc(row.petri_code||('Petri #'+(row.petri_id||'')));else if(item.url.includes('lc-deletion'))subject=esc(row.pot_code||row.lot_code||'Élément LC');else if(item.url.includes('grain-deletion'))subject=esc(row.unit_code||('Grain #'+(row.grain_unit_id||'')));else if(item.url.includes('strain-creation'))subject=esc(row.requested_code||row.payload?.code||'Souche externe');else if(item.url.includes('strain-certification'))subject=esc(row.strain_code||'Certification souche');return `<div class="mtd-shell-request"><span class="mtd-shell-request-icon">${iconMarkup(item.icon)}</span><span><strong>${esc(item.label)} — ${subject}</strong><small>${esc(who)} · ${esc(date(when))}</small></span></div>`}).join(''):'<div class="mtd-shell-empty">Aucune demande en attente.</div>';
      window.lucide?.createIcons();
    }catch(_){list.innerHTML='<div class="mtd-shell-empty">Impossible de charger les demandes.</div>'}
    finally{requestsLoading=false;requestsLoadedAt=Date.now();if(list)list.dataset.ready='1'}
  }

  function applySession(auth){
    if(!document.getElementById('mtd-dashboard-shell'))build();
    const user=auth||window.mtdSession||{},isAdmin=user.role==='admin';
    const name=document.getElementById('mtd-shell-name'),role=document.getElementById('mtd-shell-role');
    if(name)name.textContent=user.username||'Utilisateur';if(role)role.textContent=isAdmin?'Administrateur':user.role==='operator'?'Opérateur':user.role==='visitor'?'Visiteur':'Lecture seule';
    document.querySelectorAll('[data-mtd-admin-link]').forEach(el=>{el.hidden=!isAdmin;el.style.display=isAdmin?'':'none'});document.querySelectorAll('[data-mtd-admin-section]').forEach(el=>{el.hidden=!isAdmin;el.style.display=isAdmin?'':'none'});
    const bell=document.getElementById('mtd-shell-bell');if(bell){bell.hidden=!isAdmin;bell.style.display=isAdmin?'':'none';if(isAdmin){const list=document.getElementById('mtd-shell-request-list');if(list&&!list.dataset.ready)list.innerHTML='<div class="mtd-shell-empty">Ouvrez la cloche pour charger les demandes.</div>'}else document.getElementById('mtd-shell-notifications')?.classList.remove('open')}
  }

  const init=()=>{build();applySession(window.mtdSession);setTimeout(()=>{applySession(window.mtdSession);cleanLegacyIcons()},320)};
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
  window.addEventListener('mtd:session-ready',event=>applySession(event.detail));
})();
