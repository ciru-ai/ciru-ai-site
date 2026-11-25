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
