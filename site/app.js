'use strict'
let language = 'fr'
try { language = localStorage.getItem('cyberdog.site.language') === 'en' ? 'en' : 'fr' } catch {}
// Comparison pages link here with ?lang=en or ?lang=fr so visitors stay in their language.
try { const asked = new URLSearchParams(location.search).get('lang'); if (asked === 'en' || asked === 'fr') { language = asked; localStorage.setItem('cyberdog.site.language', asked) } } catch {}
// The tour of the app: steps by theme, each a screenshot of the Linux lab (test/e2e/tour.spec.ts makes them)
const tourGroups = [
  { fr:'Fichiers', en:'Files', steps:[
    { key:'explorer', fr:'Explorateur', en:'Explorer', caption:{ fr:'Le serveur s’ouvre sur ses fichiers : dossiers, recherche, copier-coller entre serveurs et raccourcis clavier.', en:'The server opens on its files: folders, search, copy and paste between servers, keyboard shortcuts.' } },
    { key:'editor', fr:'Éditeur', en:'Editor', caption:{ fr:'Un fichier de configuration ouvert dans l’éditeur de VS Code intégré ; ⌘S l’enregistre sur le serveur.', en:'A configuration file open in the built-in VS Code editor; ⌘S saves it to the server.' } },
    { key:'transfers', fr:'Transferts', en:'Transfers', caption:{ fr:'Une archive envoyée depuis cet ordinateur : la file des transferts, leur progression et leur historique.', en:'An archive sent from this computer: the transfer queue, its progress and its history.' } },
    { key:'transfer-conflict', fr:'Fichier existant', en:'File conflict', caption:{ fr:'Le fichier existe déjà : écraser, reprendre, garder les deux ou passer, tailles et dates sous les yeux.', en:'The file already exists: overwrite, resume, keep both or skip, with sizes and dates in sight.' } },
    { key:'sync-preview', fr:'Comparer', en:'Compare', caption:{ fr:'Avant de synchroniser un dossier : l’aperçu des fichiers ajoutés, modifiés et supprimés.', en:'Before syncing a folder: a preview of the files added, modified and deleted.' } },
    { key:'sync', fr:'Synchronisation', en:'Sync', caption:{ fr:'Le dossier de votre ordinateur reste synchronisé : chaque enregistrement part sur le serveur.', en:'The folder on your computer stays in sync: every save goes to the server.' } },
    { key:'saved-paths', fr:'Dossiers favoris', en:'Saved folders', caption:{ fr:'Les dossiers favoris de ce serveur et ceux de tous les serveurs, à un clic.', en:'Saved folders for this server and for every server, one click away.' } },
  ] },
  { fr:'Terminal et scripts', en:'Shell and scripts', steps:[
    { key:'terminal', fr:'Terminal', en:'Terminal', caption:{ fr:'Un shell SSH sous l’explorateur, ouvert dans le dossier courant.', en:'An SSH shell below the explorer, opened in the current folder.' } },
    { key:'actions', fr:'Actions', en:'Actions', caption:{ fr:'Un script qui pose sa question (Staging ou Production ?), puis se lance sur le serveur.', en:'A script that asks its question (Staging or Production?), then runs on the server.' } },
    { key:'tunnels', fr:'Tunnels', en:'Tunnels', caption:{ fr:'La base PostgreSQL du serveur sur un port de votre ordinateur, et un proxy SOCKS vers le réseau privé.', en:'The server’s PostgreSQL on a port of your computer, and a SOCKS proxy to the private network.' } },
  ] },
  { fr:'Santé', en:'Health', steps:[
    { key:'dashboard', fr:'Vue d’ensemble', en:'Overview', caption:{ fr:'Le serveur d’un coup d’œil : CPU, mémoire, charge, disques, latence et alertes.', en:'The server at a glance: CPU, memory, load, disks, latency and alerts.' } },
    { key:'processes', fr:'Processus', en:'Processes', caption:{ fr:'Les processus regroupés par programme, avec leur CPU et leur mémoire, les anomalies d’abord.', en:'Processes grouped by program, with their CPU and memory, anomalies first.' } },
    { key:'services', fr:'Services', en:'Services', caption:{ fr:'Les services systemd, celui en échec en tête, à redémarrer d’un clic.', en:'systemd services, the failed one on top, restarted in one click.' } },
    { key:'logs', fr:'Logs', en:'Logs', caption:{ fr:'Le journal système en direct, avec l’erreur du service en échec.', en:'The live system journal, with the error of the failed service.' } },
    { key:'schedules', fr:'Tâches planifiées', en:'Scheduled tasks', caption:{ fr:'Crontabs et timers systemd écrits en clair, avec le dernier résultat de chacun.', en:'Crontabs and systemd timers in plain words, with the last result of each.' } },
  ] },
  { fr:'Infrastructure', en:'Infrastructure', steps:[
    { key:'docker', fr:'Docker', en:'Docker', caption:{ fr:'Les conteneurs du serveur, leurs ressources, leurs logs et un shell.', en:'The server’s containers, their resources, their logs and a shell.' } },
    { key:'kube', fr:'Kubernetes', en:'Kubernetes', caption:{ fr:'Les pods du cluster avec le kubectl du serveur : état, redémarrages, CPU et mémoire.', en:'The cluster’s pods through the server’s kubectl: status, restarts, CPU and memory.' } },
    { key:'databases', fr:'Bases de données', en:'Databases', caption:{ fr:'PostgreSQL, MariaDB et Redis trouvés tout seuls ; une table parcourue en lecture seule.', en:'PostgreSQL, MariaDB and Redis found on their own; a table browsed read-only.' } },
    { key:'certificates', fr:'Certificats', en:'Certificates', caption:{ fr:'Les certificats TLS du serveur et leur échéance : celui qui expire bientôt est signalé.', en:'The server’s TLS certificates and their expiry: the one about to expire is flagged.' } },
    { key:'keys', fr:'Clés SSH', en:'SSH keys', caption:{ fr:'Les clés autorisées sur le compte et leurs empreintes ; générez ou installez les vôtres.', en:'The keys authorized on the account and their fingerprints; generate or install your own.' } },
  ] },
  { fr:'Serveurs et équipes', en:'Servers and teams', steps:[
    { key:'server-editor', fr:'Nouveau serveur', en:'New server', caption:{ fr:'Ajouter un serveur : type, groupe, une clé SSH de cet ordinateur, récapitulatif et test de connexion.', en:'Adding a server: type, group, an SSH key of this computer, a summary and a connection test.' } },
    { key:'teams', fr:'Équipes', en:'Teams', caption:{ fr:'Équipes, rôles et permissions : partagez vos serveurs tout en gardant la main.', en:'Teams, roles and permissions: share your servers while staying in control.' } },
  ] },
]
const tourSteps = tourGroups.flatMap(group => group.steps)
const stepImage = step => 'assets/tour/' + step.key + '.webp'
let selectedView = 'explorer', demoPaused = matchMedia('(prefers-reduced-motion: reduce)').matches
function renderTourSteps() {
  const nav = document.querySelector('#tour-steps')
  nav.replaceChildren(...tourGroups.map(group => {
    const section = document.createElement('div'), title = document.createElement('h3'), list = document.createElement('div')
    section.className = 'tour-group'; title.textContent = group[language]
    list.append(...group.steps.map(step => {
      const button = document.createElement('button'), number = document.createElement('small')
      button.type = 'button'; button.dataset.view = step.key
      number.textContent = String(tourSteps.indexOf(step) + 1).padStart(2, '0')
      button.append(number, step[language])
      return button
    }))
    section.append(title, list)
    return section
  }))
}
function updateView(key) {
  selectedView = key
  const index = tourSteps.findIndex(step => step.key === key), step = tourSteps[index], image = document.querySelector('#gallery-image')
  image.src = stepImage(step); image.alt = step.caption[language]
  document.querySelector('#gallery-open').dataset.image = stepImage(step)
  document.querySelector('#gallery-caption').textContent = step.caption[language]
  document.querySelector('#tour-count').textContent = (index + 1) + ' / ' + tourSteps.length
  document.querySelectorAll('[data-view]').forEach(button => {
    if (button.dataset.view === key) button.setAttribute('aria-current', 'step'); else button.removeAttribute('aria-current')
  })
  // on a phone the steps scroll sideways: the current one stays in sight
  const nav = document.querySelector('#tour-steps'), current = nav.querySelector('[aria-current]')
  if (current && nav.scrollWidth > nav.clientWidth) nav.scrollLeft += current.getBoundingClientRect().left - nav.getBoundingClientRect().left - 16
  // the next screenshot is ready before it is asked for
  const next = tourSteps[(index + 1) % tourSteps.length]
  if (next) new Image().src = stepImage(next)
}
function moveTour(offset) {
  const index = tourSteps.findIndex(step => step.key === selectedView)
  updateView(tourSteps[(index + offset + tourSteps.length) % tourSteps.length].key)
}
function translate() {
  document.documentElement.lang = language
  document.querySelectorAll('[data-fr][data-en]').forEach(el => { el.textContent = el.dataset[language].replaceAll('\\n', '\n') })
  document.querySelectorAll('[data-href-fr][data-href-en]').forEach(el => { el.href = language === 'fr' ? el.dataset.hrefFr : el.dataset.hrefEn })
  document.title = language === 'fr' ? 'Cyberdog — Vos serveurs, une seule fenêtre.' : 'Cyberdog — Your servers, one window.'
  const langButton = document.querySelector('#language')
  langButton.textContent = language === 'fr' ? 'EN' : 'FR'
  langButton.setAttribute('aria-label', language === 'fr' ? 'Switch to English' : 'Passer en français')
  document.querySelector('#demo-toggle').textContent = demoPaused ? (language === 'fr' ? 'Relancer' : 'Resume') : 'Pause'
  document.querySelector('#demo-toggle').setAttribute('aria-pressed', String(demoPaused))
  renderTourSteps()
  updateView(selectedView)
  if (typeof paintHeroToggle === 'function') paintHeroToggle()
}
document.querySelector('#language').addEventListener('click', () => { language = language === 'fr' ? 'en' : 'fr'; try { localStorage.setItem('cyberdog.site.language', language) } catch {} translate() })
document.querySelector('#tour-steps').addEventListener('click', event => {
  const button = event.target.closest('[data-view]')
  if (button) updateView(button.dataset.view)
})
document.querySelector('#tour-steps').addEventListener('keydown', event => {
  const moves = { ArrowRight:1, ArrowDown:1, ArrowLeft:-1, ArrowUp:-1 }
  if (!event.target.closest('[data-view]')) return
  if (event.key in moves) moveTour(moves[event.key])
  else if (event.key === 'Home') updateView(tourSteps[0].key)
  else if (event.key === 'End') updateView(tourSteps.at(-1).key)
  else return
  event.preventDefault()
  document.querySelector(`[data-view="${selectedView}"]`).focus()
})
document.querySelector('#tour-prev').addEventListener('click', () => moveTour(-1))
document.querySelector('#tour-next').addEventListener('click', () => moveTour(1))
const lightbox = document.querySelector('#lightbox')
document.querySelectorAll('.screenshot-open').forEach(button => button.addEventListener('click', () => {
  const image = document.querySelector('#lightbox-image'); image.src = button.dataset.image; image.alt = button.querySelector('img').alt
  lightbox.showModal()
}))
document.querySelector('#lightbox-close').addEventListener('click', () => lightbox.close())
lightbox.addEventListener('keydown', event => { if (event.key === 'Escape') { event.preventDefault(); lightbox.close() } })
lightbox.addEventListener('click', event => { if (event.target === lightbox) lightbox.close() })
document.querySelector('#year').textContent = new Date().getFullYear()
document.querySelector('#demo-toggle').addEventListener('click', () => { demoPaused = !demoPaused; translate() })
let progress = 52
setInterval(() => {
  if (demoPaused || document.hidden) return
  progress = progress >= 100 ? 0 : progress + .3
  document.querySelector('#demo-progress').style.width = progress + '%'
  document.querySelector('#demo-label').textContent = (48 * progress / 100).toFixed(1) + ' MB / 48 MB'
}, 150)
if ('IntersectionObserver' in window) {
  document.documentElement.classList.add('js')
  const observer = new IntersectionObserver(entries => entries.forEach(entry => { if (entry.isIntersecting) { entry.target.classList.add('visible'); observer.unobserve(entry.target) } }), { threshold:.08 })
  document.querySelectorAll('.reveal').forEach(el => observer.observe(el))
}
// Hero demo video: plays on its own, never when the visitor prefers reduced motion, and can always be paused.
const heroVideo = document.querySelector('#hero-video'), heroToggle = document.querySelector('#hero-toggle')
function paintHeroToggle() {
  if (!heroVideo || !heroToggle) return
  heroToggle.textContent = heroVideo.paused ? (language === 'fr' ? 'Lecture' : 'Play') : 'Pause'
  heroToggle.setAttribute('aria-pressed', String(heroVideo.paused))
}
if (heroVideo && heroToggle) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) { heroVideo.removeAttribute('autoplay'); heroVideo.pause() }
  heroToggle.addEventListener('click', () => { heroVideo.paused ? heroVideo.play().catch(() => {}) : heroVideo.pause() })
  heroVideo.addEventListener('play', paintHeroToggle); heroVideo.addEventListener('pause', paintHeroToggle)
}
translate()
// Keep the site usable when GitHub's API is blocked or rate limited: links already point to Releases.
fetch('https://api.github.com/repos/pickywawa/cyberdog/releases/latest', { signal:AbortSignal.timeout(8000), credentials:'omit' }).then(response => { if (!response.ok) throw new Error('Release unavailable'); return response.json() }).then(release => {
  if (!/^v\d+\.\d+\.\d+$/.test(release.tag_name) || !Array.isArray(release.assets)) return
  const version = document.querySelector('#version'); version.textContent = release.tag_name + ' · GitHub Releases ↗'
  document.querySelectorAll('[data-asset]').forEach(link => {
    const type = link.dataset.asset
    const asset = release.assets.find(a => type === 'setup' ? /^Cyberdog-Setup-.*\.exe$/.test(a.name) : type === 'portable' ? /portable-x64\.exe$/.test(a.name) : a.name.endsWith(type))
    if (asset?.browser_download_url?.startsWith('https://github.com/pickywawa/cyberdog/releases/download/')) link.href = asset.browser_download_url
  })
}).catch(() => {})
