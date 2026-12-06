'use strict'
let language = 'fr'
try { language = localStorage.getItem('cyberdog.site.language') === 'en' ? 'en' : 'fr' } catch {}
// Comparison pages link here with ?lang=en or ?lang=fr so visitors stay in their language.
try { const asked = new URLSearchParams(location.search).get('lang'); if (asked === 'en' || asked === 'fr') { language = asked; localStorage.setItem('cyberdog.site.language', asked) } } catch {}
const views = {
  explorer: { image:'assets/explorer.png', fr:'Fichiers distants, recherche, copier-coller entre serveurs et raccourcis clavier : un explorateur pensé pour le quotidien.', en:'Remote files, search, copy and paste between servers, keyboard shortcuts: an explorer built for everyday work.' },
  editor: { image:'assets/editor-split.png', fr:'L’éditeur de VS Code intégré : onglets, côte à côte, ⌘S enregistre directement sur le serveur.', en:'The VS Code editor, built in: tabs, side by side, ⌘S saves straight to the server.' },
  server: { image:'assets/server-editor.png', fr:'Une fiche serveur par pages : connexion, comportement à l’ouverture, bastion et options, avec un récapitulatif et le test de connexion.', en:'A server editor in pages: connection, what happens when it opens, bastion and options, with a summary and a connection test.' },
  dashboard: { image:'assets/dashboard.png', fr:'CPU, mémoire, stockage et alertes : prenez le pouls de votre serveur.', en:'CPU, memory, storage and alerts: take your server’s pulse.' },
  docker: { image:'assets/docker-logs.png', fr:'Conteneurs et logs en direct, sans quitter votre espace de travail.', en:'Containers and live logs, without leaving your workspace.' },
  actions: { image:'assets/actions.png', fr:'Vos scripts enregistrés, lancés sur un serveur ou sur tous les serveurs ouverts, avec le résultat de chacun.', en:'Your saved scripts, run on one server or on every open server, with each result.' },
  teams: { image:'assets/teams.png', fr:'Équipes, rôles et permissions : partagez vos serveurs tout en gardant la main.', en:'Teams, roles and permissions: share your servers while staying in control.' }
}
let selectedView = 'explorer', demoPaused = matchMedia('(prefers-reduced-motion: reduce)').matches
function updateView(key) {
  selectedView = key
  const view = views[key], image = document.querySelector('#gallery-image')
  image.src = view.image; image.alt = view[language]
  document.querySelector('#gallery-open').dataset.image = view.image
  document.querySelector('#gallery-caption').textContent = view[language]
  document.querySelector('#view-panel').setAttribute('aria-labelledby', 'tab-' + key)
  document.querySelectorAll('[data-view]').forEach(button => { const on = button.dataset.view === key; button.setAttribute('aria-selected', String(on)); button.tabIndex = on ? 0 : -1 })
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
  updateView(selectedView)
  if (typeof paintHeroToggle === 'function') paintHeroToggle()
}
document.querySelector('#language').addEventListener('click', () => { language = language === 'fr' ? 'en' : 'fr'; try { localStorage.setItem('cyberdog.site.language', language) } catch {} translate() })
document.querySelectorAll('[data-view]').forEach(button => {
  button.addEventListener('click', () => updateView(button.dataset.view))
  button.addEventListener('keydown', event => {
    const buttons = [...document.querySelectorAll('[data-view]')], index = buttons.indexOf(button)
    let target
    if (event.key === 'ArrowRight') target = buttons[(index + 1) % buttons.length]
    if (event.key === 'ArrowLeft') target = buttons[(index + buttons.length - 1) % buttons.length]
    if (event.key === 'Home') target = buttons[0]
    if (event.key === 'End') target = buttons.at(-1)
    if (target) { event.preventDefault(); target.focus(); updateView(target.dataset.view) }
  })
})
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
