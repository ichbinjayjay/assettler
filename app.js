"use strict";

const types = {
  deposit: { label: "예금", icon: "bank", example: "예: 정기예금" },
  stock: { label: "주식", icon: "stock", example: "예: 보유 주식" },
  property: { label: "부동산", icon: "home", example: "예: 아파트" },
};
const examples = [
  { id: "example-property", type: "property", name: "아파트", amount: 360000000, note: "현재 평가액" },
  { id: "example-stock", type: "stock", name: "국내 주식 계좌", amount: 56800000, note: "보유 주식 평가액" },
  { id: "example-deposit", type: "deposit", name: "정기예금", amount: 42000000, note: "예금 잔액" },
  { id: "example-savings", type: "deposit", name: "비상금 통장", amount: 12500000, note: "" },
];
const storageKey = "assettler.assets.v1";
const money = new Intl.NumberFormat("ko-KR");
const percent = new Intl.NumberFormat("ko-KR", { style: "percent", maximumFractionDigits: 1 });
const byId = (id) => document.getElementById(id);
const assetDialog = byId("asset-dialog");
const deleteDialog = byId("delete-dialog");
const form = byId("asset-form");
const typeInput = byId("asset-type");
const nameInput = byId("asset-name");
const amountInput = byId("asset-amount");
const noteInput = byId("asset-note");
const formError = byId("form-error");
const deleteError = byId("delete-error");

let assets = [];
let storageReadable = true;
let sampleMode = false;
let filter = "all";
let editingId = null;
let deletingId = null;

function element(tag, className, content) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (content !== undefined) node.textContent = content;
  return node;
}

function icon(name) {
  const namespace = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(namespace, "svg");
  const use = document.createElementNS(namespace, "use");
  svg.classList.add("icon");
  svg.setAttribute("aria-hidden", "true");
  use.setAttribute("href", "#i-" + name);
  svg.append(use);
  return svg;
}

function showMessage(target, message) {
  target.textContent = message;
  target.hidden = !message;
}

function loadAssets() {
  assets = [];
  sampleMode = false;
  storageReadable = true;
  const warning = byId("storage-warning");
  showMessage(warning, "");
  try {
    const saved = localStorage.getItem(storageKey);
    if (saved === null) {
      sampleMode = true;
      return;
    }
    const records = JSON.parse(saved);
    const valid = Array.isArray(records) && records.every((record) =>
      record && typeof record.id === "string" && Object.hasOwn(types, record.type) &&
      typeof record.name === "string" && typeof record.note === "string" &&
      Number.isSafeInteger(record.amount) && record.amount >= 0
    );
    if (!valid || new Set(records.map((record) => record.id)).size !== records.length) {
      throw new Error("Invalid asset records");
    }
    assets = records;
  } catch {
    storageReadable = false;
    showMessage(warning, "저장된 자산을 불러올 수 없어요. 기존 데이터를 보호하기 위해 이 화면에서는 저장할 수 없습니다.");
  }
}

function saveAssets(nextAssets, errorTarget, message) {
  if (!storageReadable) {
    showMessage(errorTarget, "저장된 자산을 먼저 불러와야 변경할 수 있어요.");
    return false;
  }
  try {
    localStorage.setItem(storageKey, JSON.stringify(nextAssets));
  } catch {
    showMessage(errorTarget, "변경 사항을 저장할 수 없어요. 브라우저의 저장 공간이나 설정을 확인해 주세요.");
    return false;
  }
  assets = nextAssets;
  sampleMode = false;
  showMessage(byId("storage-warning"), "");
  byId("status").textContent = message;
  return true;
}

function renderSummary(records) {
  const amounts = { deposit: 0n, stock: 0n, property: 0n };
  for (const record of records) amounts[record.type] += BigInt(record.amount);
  const total = Object.values(amounts).reduce((sum, amount) => sum + amount, 0n);
  byId("total-amount").textContent = money.format(total);
  byId("total-count").textContent = money.format(records.length) + "개";

  let start = 0;
  const segments = [];
  const legend = Object.entries(types).map(([type, { label }]) => {
    const share = total ? Number(amounts[type]) / Number(total) : 0;
    if (share > 0) {
      const end = start + share * 100;
      segments.push("var(--" + type + ") " + start + "% " + end + "%");
      start = end;
    }
    const item = element("li", type);
    const dot = element("span", "dot");
    dot.setAttribute("aria-hidden", "true");
    item.append(dot, element("span", null, label), element("strong", null, percent.format(share)));
    return item;
  });
  byId("legend").replaceChildren(...legend);
  const donut = byId("donut");
  donut.style.background = segments.length ? "conic-gradient(" + segments.join(", ") + ")" : "";
}

function managementButton(name, label, action) {
  const button = element("button", "icon-button");
  button.type = "button";
  button.setAttribute("aria-label", label);
  button.title = label;
  button.append(icon(name));
  button.addEventListener("click", action);
  return button;
}

function assetRow(record) {
  const { label, icon: iconName } = types[record.type];
  const row = element("tr", record.type);
  const identity = element("div", "asset-identity");
  const symbol = element("span", "asset-icon");
  symbol.append(icon(iconName));
  const details = element("div", "asset-text");
  details.append(element("span", "asset-name", record.name));
  if (record.note) details.append(element("span", "asset-note", record.note));
  identity.append(symbol, details);
  const nameCell = element("td");
  nameCell.append(identity);
  const typeCell = element("td");
  typeCell.append(element("span", "asset-type", label));
  const actionsCell = element("td");
  if (!sampleMode) {
    const actions = element("div", "row-actions");
    actions.append(
      managementButton("edit", record.name + " 수정", () => openForm(record)),
      managementButton("trash", record.name + " 삭제", () => openDelete(record))
    );
    actionsCell.append(actions);
  }
  row.append(nameCell, typeCell, element("td", "amount-cell", money.format(record.amount) + "원"), actionsCell);
  return row;
}

function render() {
  const records = sampleMode ? examples : assets;
  const visible = filter === "all" ? records : records.filter((record) => record.type === filter);
  byId("sample-notice").hidden = !sampleMode;
  renderSummary(records);
  byId("assets-title").textContent = filter === "all" ? "자산 목록" : types[filter].label + " 목록";
  byId("list-count").textContent = money.format(visible.length) + "개";
  byId("asset-rows").replaceChildren(...visible.map(assetRow));
  byId("asset-table").hidden = visible.length === 0;
  byId("empty-assets").hidden = visible.length > 0;
  byId("empty-label").textContent = filter === "all"
    ? "등록한 자산이 없어요."
    : types[filter].label + " 유형에 등록한 자산이 없어요.";
  for (const button of byId("navigation").querySelectorAll("[data-filter]")) {
    if (button.dataset.filter === filter) button.setAttribute("aria-current", "page");
    else button.removeAttribute("aria-current");
  }
}

function openForm(record = null) {
  editingId = record?.id ?? null;
  form.reset();
  byId("form-title").textContent = record ? "자산 수정" : "자산 추가";
  byId("sample-form-note").hidden = !sampleMode;
  typeInput.value = record?.type ?? (filter === "all" ? "deposit" : filter);
  nameInput.placeholder = types[typeInput.value].example;
  nameInput.value = record?.name ?? "";
  amountInput.value = record ? money.format(record.amount) : "";
  noteInput.value = record?.note ?? "";
  showMessage(formError, "");
  assetDialog.showModal();
  nameInput.focus();
}

function openDelete(record) {
  deletingId = record.id;
  byId("delete-description").textContent = "‘" + record.name + "’ 자산을 삭제할까요?";
  showMessage(deleteError, "");
  deleteDialog.showModal();
  byId("cancel-delete").focus();
}

byId("navigation").addEventListener("click", (event) => {
  const button = event.target.closest("[data-filter]");
  if (!button) return;
  filter = button.dataset.filter;
  render();
});
byId("clear-sample").addEventListener("click", () => {
  if (!saveAssets([], byId("storage-warning"), "예시 자산을 지웠습니다.")) return;
  render();
  byId("add-asset").focus();
});
byId("add-asset").addEventListener("click", () => openForm());
byId("empty-add").addEventListener("click", () => openForm());
byId("close-form").addEventListener("click", () => assetDialog.close());
byId("cancel-form").addEventListener("click", () => assetDialog.close());
byId("cancel-delete").addEventListener("click", () => deleteDialog.close());
typeInput.addEventListener("change", () => {
  nameInput.placeholder = types[typeInput.value].example;
});

form.addEventListener("submit", (event) => {
  event.preventDefault();
  const name = nameInput.value.trim();
  if (!name) {
    showMessage(formError, "자산명을 입력해 주세요.");
    nameInput.focus();
    return;
  }
  const input = amountInput.value.trim();
  const amount = Number(input.replaceAll(",", ""));
  if (!/^(?:[0-9]+|[0-9]{1,3}(?:,[0-9]{3})+)$/.test(input) || !Number.isSafeInteger(amount)) {
    showMessage(formError, "0원부터 9,007,199,254,740,991원까지 정수로 입력해 주세요.");
    amountInput.focus();
    return;
  }

  const record = {
    id: editingId ?? crypto.randomUUID(),
    type: typeInput.value,
    name,
    amount,
    note: noteInput.value.trim(),
  };
  if (editingId && !assets.some((asset) => asset.id === editingId)) {
    showMessage(formError, "이 자산이 이미 삭제되었어요. 창을 닫고 목록을 확인해 주세요.");
    return;
  }
  const next = editingId
    ? assets.map((asset) => asset.id === editingId ? record : asset)
    : [record, ...assets];
  if (!saveAssets(next, formError, editingId ? "자산을 수정했습니다." : "자산을 추가했습니다.")) return;
  if (filter !== "all") filter = record.type;
  assetDialog.close();
  render();
  byId("assets-title").focus();
});

byId("confirm-delete").addEventListener("click", () => {
  const next = assets.filter((record) => record.id !== deletingId);
  if (!saveAssets(next, deleteError, "자산을 삭제했습니다.")) return;
  deleteDialog.close();
  render();
  byId("assets-title").focus();
});

window.addEventListener("storage", (event) => {
  if (event.storageArea !== localStorage || (event.key !== storageKey && event.key !== null)) return;
  loadAssets();
  render();
});

loadAssets();
render();
