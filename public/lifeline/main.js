const menuToggle = document.querySelector('.menu-toggle');
const navigation = document.querySelector('#main-nav');

function setMenu(open) {
  menuToggle.setAttribute('aria-expanded', String(open));
  menuToggle.setAttribute('aria-label', open ? 'Close navigation menu' : 'Open navigation menu');
  menuToggle.querySelector('use').setAttribute('href', 'assets/visual/icons.svg#' + (open ? 'close' : 'menu'));
  navigation.classList.toggle('open', open);
}

menuToggle.addEventListener('click', () => {
  const open = menuToggle.getAttribute('aria-expanded') === 'false';
  setMenu(open);
  if (open) navigation.querySelector('a').focus();
});
document.querySelector('.site-header').addEventListener('focusout', event => {
  if (!event.currentTarget.contains(event.relatedTarget)) setMenu(false);
});
navigation.addEventListener('click', () => setMenu(false));
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && menuToggle.getAttribute('aria-expanded') === 'true') {
    setMenu(false);
    menuToggle.focus();
  }
});
document.addEventListener('click', event => {
  if (!event.target.closest('.site-header')) setMenu(false);
});
window.matchMedia('(min-width: 721px)').addEventListener('change', () => setMenu(false));

const tabList = document.querySelector('.guide-tabs');
const tabs = Array.from(tabList.querySelectorAll('a'));
const panels = Array.from(document.querySelectorAll('.guide-panel'));
tabList.setAttribute('role', 'tablist');
for (const panel of panels) {
  panel.setAttribute('role', 'tabpanel');
  panel.setAttribute('aria-labelledby', panel.dataset.panel + '-tab');
  panel.tabIndex = 0;
}

function selectTab(selectedTab) {
  for (const tab of tabs) {
    const selected = tab === selectedTab;
    tab.setAttribute('aria-selected', String(selected));
    tab.tabIndex = selected ? 0 : -1;
  }
  for (const panel of panels) panel.hidden = panel.dataset.panel !== selectedTab.dataset.tab;
}

for (const tab of tabs) {
  tab.setAttribute('role', 'tab');
  tab.setAttribute('aria-controls', tab.dataset.tab + '-panel');
  tab.addEventListener('click', event => {
    event.preventDefault();
    selectTab(tab);
  });
}

tabList.addEventListener('keydown', event => {
  const index = tabs.indexOf(document.activeElement);
  if (index === -1) return;
  const keyPositions = {ArrowRight: (index + 1) % tabs.length, ArrowLeft: (index + tabs.length - 1) % tabs.length, Home: 0, End: tabs.length - 1};
  if (!(event.key in keyPositions)) return;
  event.preventDefault();
  const newTab = tabs[keyPositions[event.key]];
  selectTab(newTab);
  newTab.focus();
});
selectTab(tabs.find(tab => tab.hash === window.location.hash) || tabs[0]);

function revealLinkedGuide(hash) {
  const anchor = document.getElementById(hash.slice(1));
  const section = anchor?.closest('details.fold');
  if (!section) return;
  section.open = true;
  const relatedTab = tabs.find(tab => tab.hash === hash);
  if (relatedTab) selectTab(relatedTab);
}

navigation.querySelectorAll('a').forEach(link => {
  link.addEventListener('click', () => revealLinkedGuide(link.hash));
});
revealLinkedGuide(window.location.hash);
window.addEventListener('hashchange', () => revealLinkedGuide(window.location.hash));

const scenes = [
  {kind:'map', title:'Find a home', image:'assets/brand/map-phone.webp', alt:'The original Lifeline map screen, with homes marked near Nairobi.', copy:'Browse nearby homes and see which supplies they need.'},
  {kind:'pack', title:'Choose supplies', image:'assets/editorial/care-supplies.webp', alt:'Hands packing books, towels and soap.', copy:'Use the home’s checklist to choose what you can bring.'},
  {kind:'calendar', title:'Plan a visit', image:'assets/brand/visit-calendar.webp', alt:'Lifeline’s original October 2018 visit calendar, showing available days and time slots.', copy:'Request a visit or drop-off. The home confirms the time.'},
];
const viewer = document.querySelector('.viewer');
const viewerArt = viewer.querySelector('.viewer-art');
const viewerImage = viewer.querySelector('#viewer-image');
let activeSlide = 0;

function showSlide(index) {
  activeSlide = (index + scenes.length) % scenes.length;
  const scene = scenes[activeSlide];
  viewerArt.dataset.scene = scene.kind;
  viewerImage.src = scene.image;
  viewerImage.alt = scene.alt;
  viewer.querySelector('#viewer-title').textContent = scene.title;
  viewer.querySelector('#viewer-copy').textContent = scene.copy;
  const position = 'Step ' + (activeSlide + 1) + ' of ' + scenes.length;
  viewer.querySelector('.viewer-count').textContent = position;
  viewer.querySelector('.viewer-announcement').textContent = position + '. ' + scene.title + '.';
}

for (const button of document.querySelectorAll('.plate')) {
  button.addEventListener('click', () => {
    showSlide(Number(button.dataset.slide));
    viewer.showModal();
    viewer.querySelector('.viewer-close').focus();
  });
}
viewer.querySelector('.viewer-prev').addEventListener('click', () => showSlide(activeSlide - 1));
viewer.querySelector('.viewer-next').addEventListener('click', () => showSlide(activeSlide + 1));
viewer.querySelector('.viewer-close').addEventListener('click', () => viewer.close());
viewer.addEventListener('click', event => {
  if (event.target === viewer) viewer.close();
});
viewer.addEventListener('keydown', event => {
  if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
  event.preventDefault();
  showSlide(activeSlide + (event.key === 'ArrowLeft' ? -1 : 1));
});
