"use strict";

const supplies = [
  { name: "Bars of soap", available: 8 },
  { name: "Exercise books", available: 12 },
  { name: "Packets of rice", available: 4 }
];

const guide = document.querySelector(".guide");
const panels = [...guide.querySelectorAll("[data-page]")];
const stepButtons = [...guide.querySelectorAll(".progress button")];
const form = document.querySelector("#delivery-form");
const list = document.querySelector("#supply-list");
const quantities = supplies.map(() => 0);

function syncControls() {
  const total = quantities.reduce((sum, amount) => sum + amount, 0);
  quantities.forEach((amount, index) => {
    const row = list.children[index];
    row.querySelector("input").checked = amount > 0;
    row.querySelector(".quantity").textContent = String(amount);
    row.querySelector(".minus").disabled = amount === 0;
    row.querySelector(".plus").disabled = amount >= supplies[index].available;
  });
  document.querySelector("#selection-status").textContent = total
    ? total + (total === 1 ? " item selected" : " items selected")
    : "Choose at least one item to continue.";
  document.querySelector("#to-delivery").disabled = total === 0;
  stepButtons[2].disabled = total === 0;
}

function addSupply(supply, index) {
  const row = document.createElement("div");
  row.className = "supply";
  row.innerHTML = '<label><input type="checkbox"><span class="supply-name"></span></label><div class="counter"><button type="button" class="minus">−</button><span class="quantity"></span><button type="button" class="plus">+</button></div>';
  const name = row.querySelector(".supply-name");
  name.textContent = supply.name;
  const remaining = document.createElement("small");
  remaining.textContent = supply.available + " still needed";
  name.append(remaining);

  row.querySelector("input").addEventListener("change", event => {
    quantities[index] = event.target.checked ? 1 : 0;
    syncControls();
  });
  [[".minus", "Remove one", -1], [".plus", "Add one", 1]].forEach(([selector, label, change]) => {
    const button = row.querySelector(selector);
    button.setAttribute("aria-label", label + " · " + supply.name);
    button.addEventListener("click", () => {
      quantities[index] = Math.min(supply.available, Math.max(0, quantities[index] + change));
      syncControls();
    });
  });
  list.append(row);
}

function deliveryLabel() {
  return form.elements.delivery.value === "Visit"
    ? form.elements.visit.value + " visit"
    : "Drop-off only";
}

function chosenSupplies() {
  return supplies.map((supply, index) => ({ name: supply.name, count: quantities[index] }))
    .filter(supply => supply.count > 0);
}

function buildSummary() {
  document.querySelector("#delivery-summary").textContent = deliveryLabel();
  const items = chosenSupplies().map(supply => {
    const item = document.createElement("li");
    const count = document.createElement("strong");
    count.textContent = "× " + supply.count;
    item.append(supply.name, count);
    return item;
  });
  document.querySelector("#packed-items").replaceChildren(...items);
}

function showPage(page, focusHeading = true) {
  if (page >= 2 && !quantities.some(Boolean)) page = 1;
  if (page === 3) buildSummary();
  panels.forEach((panel, index) => { panel.hidden = index !== page; });
  stepButtons.forEach((button, index) => {
    if (index === Math.min(page, 2)) button.setAttribute("aria-current", "step");
    else button.removeAttribute("aria-current");
  });
  if (focusHeading) {
    panels[page].querySelector("h2").focus({ preventScroll: true });
    if (guide.getBoundingClientRect().top < 0) guide.scrollIntoView();
  }
}

guide.addEventListener("click", event => {
  const button = event.target.closest("button[data-go]");
  if (button) showPage(Number(button.dataset.go));
});

function syncVisitType() {
  const isDropOff = form.elements.delivery.value !== "Visit";
  document.querySelector("#visit-types").hidden = isDropOff;
  document.querySelector("#visit-reminder").hidden = isDropOff;
}

form.addEventListener("change", syncVisitType);
form.addEventListener("submit", event => {
  event.preventDefault();
  showPage(3);
});
document.querySelector("#print").addEventListener("click", () => window.print());
document.querySelector("#download").addEventListener("click", () => {
  const lines = [
    "Lifeline · Practice packing list",
    deliveryLabel(),
    "",
    ...chosenSupplies().map(supply => "[ ] " + supply.name + " × " + supply.count),
    "",
    "Practice list only. Arrange your visit or drop-off with the home through Lifeline."
  ];
  const url = URL.createObjectURL(new Blob([lines.join("\n") + "\n"], { type: "text/plain;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = "lifeline-packing-list.txt";
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
});
document.querySelector("#restart").addEventListener("click", () => {
  quantities.fill(0);
  form.reset();
  syncVisitType();
  syncControls();
  showPage(0);
});

supplies.forEach(addSupply);
syncControls();
syncVisitType();
guide.hidden = false;
showPage(0, false);
