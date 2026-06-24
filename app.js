"use strict";

// Слой интерфейса: фильтры, таблица, карточка, выгрузка, события.
// Данные и утилиты — в data.js и utils.js (подключаются раньше в index.html).

const EXT_ICON = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 3h7v7"></path><path d="M10 14 21 3"></path><path d="M21 14v5a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5"></path></svg>';

const FACETS = [
  { key: "organization", label: "Организация", open: false },
  { key: "department", label: "Подразделение", open: true },
  { key: "curator", label: "Куратор", open: false },
  { key: "counterparty", label: "Контрагент", open: true },
  { key: "contractType", label: "Тип договора", open: false },
  { key: "topic", label: "Тема договора", open: true },
  { key: "status", label: "Статус", open: false },
];

const QUALITY = [
  ["missingCounterparty", "Не указан контрагент"],
  ["missingDescription", "Нет описания или предмета"],
  ["missingEnd", "Не указано окончание обязательств"],
  ["missingContractType", "Не указан тип договора"],
  ["missingCurator", "Не указан куратор"],
  ["lowConfidence", "Низкая точность классификации (< 80%)"],
  ["missingLink", "Нет корректной ссылки на Тезис"],
  ["duplicate", "Возможный дубль номера или ID"],
];

const OBLIGATION = [
  ["notStarted", "Ещё не началось"],
  ["active", "Действует"],
  ["ending30", "Завершается в течение 30 дней"],
  ["ending90", "Завершается в течение 90 дней"],
  ["ended", "Завершилось"],
  ["unknown", "Срок не указан"],
];

const MAIN_CANON = new Set([
  "regNo", "date", "counterparty", "department", "curator",
  "description", "amount", "currency", "start", "end",
  "contractType", "topic", "status", "link",
]);

// ЗАМЕТКА ДЛЯ ОБУЧЕНИЯ: state — «память» приложения: данные, фильтры, выбор строки.
const state = {
  fileName: "",
  sheetName: "",
  headers: [],
  meta: [],
  byCanon: {},
  records: [],
  filtered: [],
  sourceVersion: 0,
  search: "",
  facets: {},
  facetSearch: {},
  facetExpanded: {},
  dateMode: "date",
  dateFrom: "",
  dateTo: "",
  datePreset: "all",
  amountMin: "",
  amountMax: "",
  obligation: new Set(),
  quality: new Set(),
  sort: "source",
  page: 1,
  pageSize: 100,
  selectedKey: null,
  checked: new Set(),
  visibleHeaders: new Set(),
};

FACETS.forEach(function (facet) {
  state.facets[facet.key] = new Set();
  state.facetSearch[facet.key] = "";
  state.facetExpanded[facet.key] = false;
});
state.facets.currency = new Set();

function $(id) {
  return document.getElementById(id);
}

// Кэш DOM-элементов — не ищем их заново при каждом клике.
const E = {
  sourceMeta: $("sourceMeta"),
  globalSearch: $("globalSearch"),
  clearSearch: $("clearSearch"),
  loadFileBtn: $("loadFileBtn"),
  fileInput: $("fileInput"),
  exportBtn: $("exportBtn"),
  exportBtnLabel: $("exportBtnLabel"),
  exportMenu: $("exportMenu"),
  exportFilteredHint: $("exportFilteredHint"),
  exportSelectedBtn: $("exportSelectedBtn"),
  exportSelectedHint: $("exportSelectedHint"),
  filtersPanel: $("filtersPanel"),
  allContractsBtn: $("allContractsBtn"),
  allCount: $("allCount"),
  filteredCountSmall: $("filteredCountSmall"),
  activeChips: $("activeChips"),
  noFiltersText: $("noFiltersText"),
  resetTop: $("resetFiltersTop"),
  resetBottom: $("resetFiltersBottom"),
  dateMode: $("dateMode"),
  quickDates: $("quickDates"),
  dateFrom: $("dateFrom"),
  dateTo: $("dateTo"),
  facetSections: $("facetSections"),
  amountMin: $("amountMin"),
  amountMax: $("amountMax"),
  amountNote: $("amountNote"),
  currencyFacet: $("currencyFacet"),
  obligationChecks: $("obligationChecks"),
  qualityChecks: $("qualityChecks"),
  listTitle: $("listTitle"),
  listCount: $("listCount"),
  listSubtitle: $("listSubtitle"),
  openSelectedTezis: $("openSelectedTezis"),
  sortSelect: $("sortSelect"),
  columnsBtn: $("columnsBtn"),
  columnsMenu: $("columnsMenu"),
  columnList: $("columnList"),
  tableHead: $("tableHead"),
  tableBody: $("tableBody"),
  selectionInfo: $("selectionInfo"),
  pageSize: $("pageSize"),
  pageFirst: $("pageFirst"),
  pagePrev: $("pagePrev"),
  pageInfo: $("pageInfo"),
  pageNext: $("pageNext"),
  pageLast: $("pageLast"),
  detailPane: $("detailPane"),
  rightWorkspace: $("rightWorkspace"),
  splitter: $("splitter"),
  loadingOverlay: $("loadingOverlay"),
  loadingTitle: $("loadingTitle"),
  loadingText: $("loadingText"),
  dropOverlay: $("dropOverlay"),
  toastStack: $("toastStack"),
};

// Вызывается из data.js после buildDataset — сбрасывает UI и перерисовывает экран.
function onDatasetLoaded() {
  state.checked.clear();
  state.selectedKey = state.records[0]?.__key || null;
  state.visibleHeaders = new Set(state.headers);
  state.page = 1;
  resetFilters(false);
  renderFacetSections();
  renderColumnMenu();
  applyAndRender(true);
}

function displayValue(record, header) {
  const meta = state.meta.find(function (item) { return item.name === header; });
  const value = record.values[header];
  const canon = meta?.canon;

  if (empty(value)) return "";

  if (["date", "start", "end"].includes(canon)) {
    return fmtDate(record.canon[canon] || value);
  }
  if (canon === "amount") {
    return fmtNum(record.canon.amount ?? value);
  }
  if (canon === "confidence") {
    const num = parseNum(record.canon.confidence ?? value);
    return num === null ? String(value) : `${fmtNum(num, 1)}%`;
  }
  if (["vat", "active"].includes(canon)) {
    const bool = parseBool(value);
    return bool === null ? String(value) : (bool ? "Да" : "Нет");
  }
  return String(value);
}

function obligationState(record) {
  const start = record.canon.start;
  const end = record.canon.end;

  if (!start && !end) return "unknown";
  if (start && start > TODAY) return "notStarted";

  if (end) {
    const days = Math.floor((end - TODAY) / 86400000);
    if (days < 0) return "ended";
    if (days <= 30) return "ending30";
    if (days <= 90) return "ending90";
  }
  return "active";
}

function obligationLabel(key) {
  const found = OBLIGATION.find(function (item) { return item[0] === key; });
  return found?.[1] || key;
}

function hasFilters() {
  if (state.search) return true;
  if (FACETS.some(function (facet) { return state.facets[facet.key].size; })) return true;
  if (state.facets.currency.size) return true;
  if (state.dateFrom || state.dateTo) return true;
  if (state.amountMin || state.amountMax) return true;
  if (state.obligation.size) return true;
  if (state.quality.size) return true;
  return false;
}

function matches(record, excludeFacet) {
  if (state.search) {
    const tokens = norm(state.search).split(" ").filter(Boolean);
    if (!tokens.every(function (token) { return record.__search.includes(token); })) {
      return false;
    }
  }

  const facetList = [...FACETS, { key: "currency" }];
  for (const facet of facetList) {
    if (facet.key === excludeFacet) continue;
    const selected = state.facets[facet.key];
    if (selected?.size && !selected.has(facetKey(record.canon[facet.key]))) {
      return false;
    }
  }

  if (state.dateFrom || state.dateTo) {
    const from = state.dateFrom ? parseDate(state.dateFrom) : null;
    const to = state.dateTo ? parseDate(state.dateTo) : null;

    if (state.dateMode === "activePeriod") {
      const start = record.canon.start;
      const end = record.canon.end;
      if (!start && !end) return false;
      if (from && end && end < from) return false;
      if (to && start && start > to) return false;
    } else {
      const date = record.canon[state.dateMode];
      if (!date) return false;
      if (from && date < from) return false;
      if (to && date > to) return false;
    }
  }

  const min = parseNum(state.amountMin);
  const max = parseNum(state.amountMax);
  if (min !== null || max !== null) {
    const amount = record.canon.amount;
    if (amount == null) return false;
    if (min !== null && amount < min) return false;
    if (max !== null && amount > max) return false;
  }

  if (state.obligation.size && !state.obligation.has(obligationState(record))) {
    return false;
  }

  if (state.quality.size) {
    const hasQualityMatch = Array.from(state.quality).some(function (key) {
      return record.quality[key];
    });
    if (!hasQualityMatch) return false;
  }

  return true;
}

function sortRecords(records) {
  const copy = records.slice();

  function cmp(x, y, dir) {
    if (dir === undefined) dir = 1;
    if (x == null && y == null) return 0;
    if (x == null) return 1;
    if (y == null) return -1;
    if (x < y) return -dir;
    if (x > y) return dir;
    return 0;
  }

  switch (state.sort) {
    case "dateDesc":
      copy.sort(function (x, y) { return cmp(x.canon.date, y.canon.date, -1); });
      break;
    case "dateAsc":
      copy.sort(function (x, y) { return cmp(x.canon.date, y.canon.date, 1); });
      break;
    case "endAsc":
      copy.sort(function (x, y) { return cmp(x.canon.end, y.canon.end, 1); });
      break;
    case "amountDesc":
      copy.sort(function (x, y) { return cmp(x.canon.amount, y.canon.amount, -1); });
      break;
    case "amountAsc":
      copy.sort(function (x, y) { return cmp(x.canon.amount, y.canon.amount, 1); });
      break;
    case "regAsc":
      copy.sort(function (x, y) {
        return String(x.canon.regNo || "").localeCompare(String(y.canon.regNo || ""), "ru", { numeric: true });
      });
      break;
    default:
      copy.sort(function (x, y) { return x.__index - y.__index; });
  }

  return copy;
}

function applyAndRender(filtersChanged) {
  if (filtersChanged === undefined) filtersChanged = false;

  state.filtered = sortRecords(state.records.filter(function (record) {
    return matches(record);
  }));

  const pages = Math.max(1, Math.ceil(state.filtered.length / state.pageSize));
  state.page = Math.min(Math.max(1, state.page), pages);

  if (!state.filtered.some(function (record) { return record.__key === state.selectedKey; })) {
    state.selectedKey = state.filtered[0]?.__key || null;
  }

  renderSummary();
  renderTable();
  renderDetails();

  if (filtersChanged) {
    renderActiveChips();
    renderAllFacets();
    renderAmountInfo();
    renderChecks();
  }
}

function selectedRecord() {
  return state.records.find(function (record) { return record.__key === state.selectedKey; }) || null;
}

function renderSummary() {
  const active = hasFilters();
  const selected = selectedRecord();
  const url = selected && tezisUrl(selected.canon.link);

  E.sourceMeta.textContent = `${state.fileName} · ${state.sheetName} · ${state.records.length.toLocaleString("ru-RU")} записей · ${state.headers.length} полей`;
  E.allCount.textContent = state.records.length.toLocaleString("ru-RU");
  E.filteredCountSmall.textContent = state.filtered.length.toLocaleString("ru-RU");
  E.listTitle.textContent = active ? "Результат отбора" : "Все договоры";
  E.listCount.textContent = `${state.filtered.length.toLocaleString("ru-RU")} / ${state.records.length.toLocaleString("ru-RU")}`;

  if (state.checked.size) {
    E.listSubtitle.textContent = `Отмечено для выгрузки: ${state.checked.size.toLocaleString("ru-RU")}`;
  } else {
    E.listSubtitle.textContent = "Щёлкните строку для просмотра карточки; ссылка на Тезис открывается отдельно";
  }

  E.selectionInfo.textContent = `Отмечено: ${state.checked.size.toLocaleString("ru-RU")}`;
  E.resetTop.disabled = !active;
  E.resetBottom.disabled = !active;
  E.clearSearch.classList.toggle("hidden", !state.search);
  E.exportFilteredHint.textContent = `${state.filtered.length.toLocaleString("ru-RU")} записей`;

  if (state.checked.size) {
    E.exportSelectedHint.textContent = `${state.checked.size.toLocaleString("ru-RU")} записей`;
  } else {
    E.exportSelectedHint.textContent = "Нет отмеченных записей";
  }

  E.exportSelectedBtn.disabled = !state.checked.size;
  E.exportBtnLabel.textContent = `Выгрузить ${state.filtered.length.toLocaleString("ru-RU")}`;
  E.openSelectedTezis.disabled = !url;
}

function renderFacetSections() {
  E.facetSections.innerHTML = FACETS.map(function (facet) {
    if (!state.byCanon[facet.key]) return "";
    const openAttr = facet.open ? "open" : "";
    return `<details class="filter-section" ${openAttr}><summary>${esc(facet.label)}</summary><div class="filter-body" id="facet-${facet.key}"></div></details>`;
  }).join("");
}

function facetCounts(key) {
  const counts = new Map();
  state.records.forEach(function (record) {
    if (matches(record, key)) {
      const valueKey = facetKey(record.canon[key]);
      counts.set(valueKey, (counts.get(valueKey) || 0) + 1);
    }
  });
  return counts;
}

function renderFacet(key, container) {
  if (!container) return;

  const counts = facetCounts(key);
  const selected = state.facets[key];
  const search = norm(state.facetSearch[key]);
  const values = new Set(counts.keys());
  selected.forEach(function (value) { values.add(value); });

  let list = Array.from(values).filter(function (value) {
    return !search || norm(facetLabel(value)).includes(search);
  });

  list.sort(function (a, b) {
    const selectedDiff = selected.has(b) - selected.has(a);
    if (selectedDiff !== 0) return selectedDiff;
    const countDiff = (counts.get(b) || 0) - (counts.get(a) || 0);
    if (countDiff !== 0) return countDiff;
    return facetLabel(a).localeCompare(facetLabel(b), "ru");
  });

  const total = list.length;
  const expanded = state.facetExpanded[key] || search;
  const limit = expanded ? total : 8;
  list = list.slice(0, limit);

  let html = "";

  if (total > 8) {
    html += `<div class="facet-search"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="7"></circle><path d="m20 20-3.5-3.5"></path></svg><input data-facet-search="${key}" value="${esc(state.facetSearch[key])}" placeholder="Найти значение…"></div>`;
  }

  html += '<div class="option-list">';
  if (list.length) {
    html += list.map(function (value) {
      const checked = selected.has(value) ? "checked" : "";
      const label = facetLabel(value);
      const count = (counts.get(value) || 0).toLocaleString("ru-RU");
      return `<label class="option" title="${esc(label)}"><input type="checkbox" data-facet="${key}" data-value="${esc(value)}" ${checked}><span class="option-name">${esc(label)}</span><span class="option-count">${count}</span></label>`;
    }).join("");
  } else {
    html += '<div class="filter-note">Нет значений в текущем контексте.</div>';
  }
  html += "</div>";

  if (!state.facetExpanded[key] && total > 8 && !search) {
    html += `<button class="show-more" data-more="${key}">Показать ещё ${total - 8}</button>`;
  }
  if (state.facetExpanded[key] && total > 8 && !search) {
    html += `<button class="show-more" data-less="${key}">Свернуть список</button>`;
  }
  if (values.size === 1) {
    html += '<div class="filter-note" style="margin-top:7px">В текущем файле это поле содержит одно значение.</div>';
  }

  container.innerHTML = html;
}

function renderAllFacets() {
  FACETS.forEach(function (facet) {
    renderFacet(facet.key, $(`facet-${facet.key}`));
  });
  renderFacet("currency", E.currencyFacet);
}

function renderAmountInfo() {
  const amounts = state.records
    .map(function (record) { return record.canon.amount; })
    .filter(Number.isFinite);

  if (!amounts.length) {
    E.amountNote.textContent = "Поле суммы не найдено или не заполнено.";
    return;
  }

  const min = Math.min(...amounts);
  const max = Math.max(...amounts);

  if (min === max) {
    E.amountNote.textContent = `Во всех заполненных строках: ${fmtNum(min)}`;
  } else {
    E.amountNote.textContent = `Диапазон в источнике: ${fmtNum(min)} — ${fmtNum(max)}`;
  }
}

function renderChecks() {
  E.obligationChecks.innerHTML = OBLIGATION.map(function (item) {
    const key = item[0];
    const label = item[1];
    const checked = state.obligation.has(key) ? "checked" : "";
    return `<label class="check-row"><input type="checkbox" data-obligation="${key}" ${checked}><span>${esc(label)}</span></label>`;
  }).join("");

  const counts = {};
  QUALITY.forEach(function (item) {
    const key = item[0];
    counts[key] = state.records.filter(function (record) { return record.quality[key]; }).length;
  });

  E.qualityChecks.innerHTML = QUALITY.map(function (item) {
    const key = item[0];
    const label = item[1];
    const checked = state.quality.has(key) ? "checked" : "";
    const count = counts[key].toLocaleString("ru-RU");
    return `<label class="check-row"><input type="checkbox" data-quality="${key}" ${checked}><span>${esc(label)} <span class="option-count">(${count})</span></span></label>`;
  }).join("");
}

function renderActiveChips() {
  const chips = [];

  if (state.search) {
    chips.push({ type: "search", label: `Поиск: ${state.search}` });
  }

  if (state.dateFrom || state.dateTo) {
    const fromLabel = state.dateFrom ? fmtDate(state.dateFrom) : "…";
    const toLabel = state.dateTo ? fmtDate(state.dateTo) : "…";
    chips.push({ type: "date", label: `Период: ${fromLabel} — ${toLabel}` });
  }

  const facetItems = [...FACETS, { key: "currency", label: "Валюта" }];
  facetItems.forEach(function (facet) {
    state.facets[facet.key].forEach(function (value) {
      chips.push({
        type: "facet",
        key: facet.key,
        value: value,
        label: `${facet.label}: ${facetLabel(value)}`,
      });
    });
  });

  if (state.amountMin || state.amountMax) {
    chips.push({
      type: "amount",
      label: `Сумма: ${state.amountMin || "…"} — ${state.amountMax || "…"}`,
    });
  }

  state.obligation.forEach(function (value) {
    chips.push({ type: "obligation", value: value, label: obligationLabel(value) });
  });

  state.quality.forEach(function (value) {
    const qualityItem = QUALITY.find(function (item) { return item[0] === value; });
    chips.push({ type: "quality", value: value, label: qualityItem?.[1] || value });
  });

  E.activeChips.innerHTML = chips.map(function (chip, index) {
    return `<span class="chip"><span title="${esc(chip.label)}">${esc(chip.label)}</span><button data-chip="${index}">×</button></span>`;
  }).join("");

  E.activeChips._data = chips;
  E.noFiltersText.classList.toggle("hidden", chips.length > 0);
}

function colWidth(header) {
  const meta = state.meta.find(function (item) { return item.name === header; });
  const canon = meta?.canon;
  const widths = {
    id: 72, kind: 130, process: 180, status: 140, regNo: 180, date: 116,
    basis: 260, counterparty: 230, contact: 210, description: 360, payment: 360,
    start: 130, end: 130, amount: 145, currency: 90, vat: 90, vatRate: 105,
    contractType: 230, curator: 190, organization: 190, department: 270,
    active: 90, link: 300, topic: 240, confidence: 130,
  };
  if (widths[canon]) return widths[canon];
  return Math.max(140, Math.min(280, header.length * 8 + 55));
}

function tableColumns() {
  const reg = state.byCanon.regNo;
  const date = state.byCanon.date;
  const columns = [];

  if (reg && state.visibleHeaders.has(reg)) columns.push(reg);
  if (date && date !== reg && state.visibleHeaders.has(date)) columns.push(date);

  state.headers.forEach(function (header) {
    if (header !== reg && header !== date && state.visibleHeaders.has(header)) {
      columns.push(header);
    }
  });

  return columns;
}

function pageRows() {
  const start = (state.page - 1) * state.pageSize;
  return state.filtered.slice(start, start + state.pageSize);
}

function renderCell(record, header, stickyClass) {
  const meta = state.meta.find(function (item) { return item.name === header; });
  const value = displayValue(record, header);
  const width = colWidth(header);
  let html;

  if (meta?.canon === "link") {
    const url = tezisUrl(record.values[header]);
    if (url) {
      html = `<a class="tezis-link" href="${esc(url)}" target="_blank" rel="noopener">Открыть ${EXT_ICON}</a>`;
    } else {
      html = '<span class="empty-value">—</span>';
    }
  } else if (!value) {
    html = '<span class="empty-value">—</span>';
  } else {
    let confidenceClass = "";
    if (meta?.canon === "confidence") {
      confidenceClass = parseNum(record.canon.confidence) < 80 ? "confidence-low" : "confidence-good";
    }
    const title = esc(value.replace(/\n/g, " "));
    const text = esc(value).replace(/\n/g, " ↵ ");
    html = `<span class="${confidenceClass}" title="${title}">${text}</span>`;
  }

  return `<td class="${stickyClass}" style="width:${width}px;min-width:${width}px;max-width:${width}px">${html}</td>`;
}

function renderTable() {
  const cols = tableColumns();
  const rows = pageRows();
  const reg = state.byCanon.regNo;
  const date = state.byCanon.date;

  const allChecked = rows.length && rows.every(function (record) {
    return state.checked.has(record.__key);
  });
  const someChecked = rows.some(function (record) {
    return state.checked.has(record.__key);
  });

  E.tableHead.innerHTML = `<tr><th class="sticky-select"><input class="row-check" id="checkPage" type="checkbox" ${allChecked ? "checked" : ""}></th><th class="sticky-tezis">Тезис</th>${cols.map(function (header) {
    const stickyClass = header === reg ? "sticky-reg" : header === date ? "sticky-date" : "";
    const width = colWidth(header);
    return `<th class="${stickyClass}" style="width:${width}px;min-width:${width}px;max-width:${width}px" title="${esc(header)}">${esc(header)}</th>`;
  }).join("")}</tr>`;

  const checkPage = $("checkPage");
  if (checkPage) checkPage.indeterminate = someChecked && !allChecked;

  if (rows.length) {
    E.tableBody.innerHTML = rows.map(function (record) {
      const url = tezisUrl(record.canon.link);
      const selectedClass = record.__key === state.selectedKey ? "selected" : "";
      const checked = state.checked.has(record.__key) ? "checked" : "";
      const tezisCell = url
        ? `<a class="tezis-link" href="${esc(url)}" target="_blank" rel="noopener">Тезис ${EXT_ICON}</a>`
        : '<span class="tezis-link disabled">Нет ссылки</span>';

      return `<tr data-key="${esc(record.__key)}" class="${selectedClass}"><td class="sticky-select"><input class="row-check" data-check="${esc(record.__key)}" type="checkbox" ${checked}></td><td class="sticky-tezis">${tezisCell}</td>${cols.map(function (header) {
        const stickyClass = header === reg ? "sticky-reg" : header === date ? "sticky-date" : "";
        return renderCell(record, header, stickyClass);
      }).join("")}</tr>`;
    }).join("");
  } else {
    E.tableBody.innerHTML = `<tr><td colspan="${cols.length + 2}" style="height:90px;text-align:center;color:var(--muted)">По выбранным условиям договоры не найдены</td></tr>`;
  }

  const pages = Math.max(1, Math.ceil(state.filtered.length / state.pageSize));
  E.pageInfo.textContent = `${state.page.toLocaleString("ru-RU")} / ${pages.toLocaleString("ru-RU")}`;
  E.pageFirst.disabled = state.page <= 1;
  E.pagePrev.disabled = state.page <= 1;
  E.pageNext.disabled = state.page >= pages;
  E.pageLast.disabled = state.page >= pages;
}

function kv(label, value) {
  const display = empty(value)
    ? '<span class="empty-value">Не указано</span>'
    : esc(String(value));
  return `<div class="detail-label">${esc(label)}</div><div class="detail-value">${display}</div>`;
}

function canonDisplay(record, key) {
  const header = state.byCanon[key];
  return header ? displayValue(record, header) : "";
}

function detailField(record, header) {
  const meta = state.meta.find(function (item) { return item.name === header; });
  const value = displayValue(record, header);

  if (meta?.canon === "link") {
    const url = tezisUrl(record.values[header]);
    if (url) {
      return `<a class="tezis-link" href="${esc(url)}" target="_blank" rel="noopener">Открыть в Тезис ${EXT_ICON}</a>`;
    }
    return '<span class="empty-value">Не указано</span>';
  }

  return value ? esc(value) : '<span class="empty-value">Не указано</span>';
}

function renderDetails() {
  const record = selectedRecord();

  if (!record) {
    E.detailPane.innerHTML = '<div class="detail-empty"><div><strong>Выберите договор в верхней таблице</strong><div style="margin-top:6px">Здесь появятся все сведения и ссылка на первоисточник.</div></div></div>';
    return;
  }

  const url = tezisUrl(record.canon.link);
  const reg = canonDisplay(record, "regNo") || `Строка ${record.__index + 1}`;
  const topic = canonDisplay(record, "topic");
  const desc = canonDisplay(record, "description");
  const subject = desc || canonDisplay(record, "contractType") || topic || "Предмет не указан";
  const qual = QUALITY.filter(function (item) { return record.quality[item[0]]; });
  const amount = canonDisplay(record, "amount");
  const currency = canonDisplay(record, "currency");
  const confidenceClass = record.canon.confidence < 80 ? "confidence-low" : "confidence-good";

  const qualityHtml = qual.length
    ? qual.map(function (item) { return `<span class="quality-badge warn">⚠ ${esc(item[1])}</span>`; }).join("")
    : '<span class="quality-badge ok">Данные по основным полям заполнены</span>';

  const copyDisabled = url ? "" : "disabled";
  const tezisButton = url
    ? `<a class="btn btn-primary" href="${esc(url)}" target="_blank" rel="noopener">Открыть в Тезис ${EXT_ICON}</a>`
    : '<button class="btn btn-primary" disabled>Нет ссылки на Тезис</button>';

  E.detailPane.innerHTML = `<div class="detail-header"><div class="detail-title-wrap"><div class="detail-kicker">Выбранный договор</div><div class="detail-title">${esc(reg)}</div><div class="detail-subtitle" title="${esc(subject)}">${esc(subject)}</div></div><div class="detail-actions"><button class="btn btn-small" data-copy ${copyDisabled}>Скопировать ссылку</button>${tezisButton}</div></div><div class="detail-body"><div class="detail-grid"><section class="detail-card"><div class="detail-card-title">Основные сведения</div><div class="detail-list">${kv("Регистрационный номер", canonDisplay(record, "regNo"))}${kv("Дата регистрации", canonDisplay(record, "date"))}${kv("Вид", canonDisplay(record, "kind"))}${kv("Процесс", canonDisplay(record, "process"))}${kv("Статус", canonDisplay(record, "status"))}${kv("Основание", canonDisplay(record, "basis"))}${kv("Активен", canonDisplay(record, "active"))}</div></section><section class="detail-card"><div class="detail-card-title">Стороны и ответственные</div><div class="detail-list">${kv("Организация", canonDisplay(record, "organization"))}${kv("Подразделение", canonDisplay(record, "department"))}${kv("Куратор", canonDisplay(record, "curator"))}${kv("Контрагент", canonDisplay(record, "counterparty"))}${kv("Контактное лицо", canonDisplay(record, "contact"))}</div></section><section class="detail-card"><div class="detail-card-title">Обязательства и финансы</div><div class="detail-list">${kv("Начало", canonDisplay(record, "start"))}${kv("Окончание", canonDisplay(record, "end"))}${kv("Состояние", obligationLabel(obligationState(record)))}${kv("Сумма", [amount, currency].filter(Boolean).join(" "))}${kv("НДС", canonDisplay(record, "vat"))}${kv("Ставка НДС", canonDisplay(record, "vatRate"))}${kv("Условия оплаты", canonDisplay(record, "payment"))}</div></section><section class="detail-card full"><div class="detail-card-title">Предмет и классификация</div><div class="description-meta"><div><span class="meta-label">Тип договора</span><span class="meta-value">${esc(canonDisplay(record, "contractType") || "Не указан")}</span></div><div><span class="meta-label">Тема договора</span><span class="meta-value">${esc(topic || "Не указана")}</span></div><div><span class="meta-label">Точность определения</span><span class="meta-value ${confidenceClass}">${esc(canonDisplay(record, "confidence") || "Не указана")}</span></div></div><div class="description-block">${esc(desc || "Описание отсутствует")}</div></section><section class="detail-card full"><div class="detail-card-title">Качество данных</div><div class="quality-list">${qualityHtml}</div></section></div><details class="all-fields"><summary>Все поля исходной записи (${state.headers.length})</summary><div class="all-fields-grid">${state.headers.map(function (header) {
    return `<div>${esc(header)}</div><div>${detailField(record, header)}</div>`;
  }).join("")}</div></details></div>`;
}

function renderColumnMenu() {
  const mandatory = new Set([state.byCanon.regNo, state.byCanon.date].filter(Boolean));

  E.columnList.innerHTML = state.headers.map(function (header) {
    const checked = state.visibleHeaders.has(header) ? "checked" : "";
    const disabled = mandatory.has(header) ? "disabled" : "";
    const pinned = mandatory.has(header) ? ' <span class="option-count">(закреплено)</span>' : "";
    return `<label class="column-option"><input type="checkbox" data-column="${esc(header)}" ${checked} ${disabled}><span>${esc(header)}${pinned}</span></label>`;
  }).join("");
}

function resetFilters(render) {
  if (render === undefined) render = true;

  state.search = "";
  state.dateMode = "date";
  state.dateFrom = "";
  state.dateTo = "";
  state.datePreset = "all";
  state.amountMin = "";
  state.amountMax = "";

  FACETS.forEach(function (facet) {
    state.facets[facet.key].clear();
  });
  state.facets.currency.clear();
  state.obligation.clear();
  state.quality.clear();

  E.globalSearch.value = "";
  E.dateMode.value = "date";
  E.dateFrom.value = "";
  E.dateTo.value = "";
  E.amountMin.value = "";
  E.amountMax.value = "";
  E.quickDates.querySelectorAll("[data-preset]").forEach(function (button) {
    button.classList.toggle("active", button.dataset.preset === "all");
  });

  state.page = 1;

  if (render) applyAndRender(true);
}

function setDatePreset(preset) {
  let from = "";
  let to = "";
  const today = new Date(TODAY);

  if (preset === "90d") {
    from = inputDate(new Date(today.getTime() - 89 * 86400000));
    to = inputDate(today);
  } else if (preset === "180d") {
    from = inputDate(new Date(today.getTime() - 179 * 86400000));
    to = inputDate(today);
  } else if (preset === "12m") {
    from = inputDate(addMonths(today, -12));
    to = inputDate(today);
  } else if (preset === "24m") {
    from = inputDate(addMonths(today, -24));
    to = inputDate(today);
  } else if (preset === "year") {
    from = `${today.getFullYear()}-01-01`;
    to = `${today.getFullYear()}-12-31`;
  }

  state.datePreset = preset;
  state.dateFrom = from;
  state.dateTo = to;
  E.dateFrom.value = from;
  E.dateTo.value = to;
  E.quickDates.querySelectorAll("[data-preset]").forEach(function (button) {
    button.classList.toggle("active", button.dataset.preset === preset);
  });

  state.page = 1;
  applyAndRender(true);
}

function removeChip(chip) {
  if (chip.type === "search") {
    state.search = "";
    E.globalSearch.value = "";
  } else if (chip.type === "date") {
    state.dateFrom = "";
    state.dateTo = "";
    E.dateFrom.value = "";
    E.dateTo.value = "";
    state.datePreset = "all";
    E.quickDates.querySelectorAll("[data-preset]").forEach(function (button) {
      button.classList.toggle("active", button.dataset.preset === "all");
    });
  } else if (chip.type === "facet") {
    state.facets[chip.key].delete(chip.value);
  } else if (chip.type === "amount") {
    state.amountMin = "";
    state.amountMax = "";
    E.amountMin.value = "";
    E.amountMax.value = "";
  } else if (chip.type === "obligation") {
    state.obligation.delete(chip.value);
  } else if (chip.type === "quality") {
    state.quality.delete(chip.value);
  }

  state.page = 1;
  applyAndRender(true);
}

function loading(title, text) {
  if (text === undefined) text = "";
  E.loadingTitle.textContent = title;
  E.loadingText.textContent = text;
  E.loadingOverlay.classList.remove("hidden");
}

function loadingText(text) {
  E.loadingText.textContent = text;
}

function stopLoading() {
  E.loadingOverlay.classList.add("hidden");
}

function toast(text, type) {
  if (type === undefined) type = "";
  const element = document.createElement("div");
  element.className = `toast ${type}`;
  element.textContent = text;
  E.toastStack.appendChild(element);
  setTimeout(function () { element.remove(); }, 5000);
}

function closeMenus() {
  E.exportMenu.classList.add("hidden");
  E.columnsMenu.classList.add("hidden");
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
  } catch (error) {
    const textarea = document.createElement("textarea");
    textarea.value = text;
    textarea.style.position = "fixed";
    textarea.style.opacity = "0";
    document.body.appendChild(textarea);
    textarea.select();
    document.execCommand("copy");
    textarea.remove();
  }
}

function exportOrder() {
  return [...new Set([
    state.byCanon.regNo,
    state.byCanon.date,
    state.byCanon.link,
    ...state.headers,
  ].filter(Boolean))];
}

function excelWidth(header) {
  const meta = state.meta.find(function (item) { return item.name === header; });
  const canon = meta?.canon;
  const widths = {
    id: 10, kind: 18, process: 24, status: 18, regNo: 24, date: 15,
    basis: 36, counterparty: 32, contact: 28, description: 60, payment: 60,
    start: 16, end: 16, amount: 18, currency: 12, vat: 12, vatRate: 14,
    contractType: 34, curator: 26, organization: 26, department: 38,
    active: 12, link: 24, topic: 34, confidence: 18,
  };
  if (widths[canon]) return widths[canon];
  return Math.max(12, Math.min(38, header.length + 4));
}

function excelValue(record, header) {
  const meta = state.meta.find(function (item) { return item.name === header; });
  const canon = meta?.canon;
  const value = record.values[header];

  if (empty(value)) return null;

  if (["date", "start", "end"].includes(canon)) {
    return record.canon[canon] || value;
  }
  if (["amount", "confidence", "vatRate"].includes(canon)) {
    return record.canon[canon] ?? value;
  }
  if (["vat", "active"].includes(canon)) {
    const bool = parseBool(value);
    return bool === null ? value : (bool ? "Да" : "Нет");
  }
  if (canon === "link") {
    const url = tezisUrl(value);
    if (url) return { text: "Открыть в Тезис", hyperlink: url };
    return String(value);
  }

  return value;
}

function filterLines() {
  const lines = [];

  if (state.search) lines.push(`Поиск: ${state.search}`);

  if (state.dateFrom || state.dateTo) {
    const fromLabel = state.dateFrom ? fmtDate(state.dateFrom) : "…";
    const toLabel = state.dateTo ? fmtDate(state.dateTo) : "…";
    lines.push(`Период: ${fromLabel} — ${toLabel}`);
  }

  const facetItems = [...FACETS, { key: "currency", label: "Валюта" }];
  facetItems.forEach(function (facet) {
    if (state.facets[facet.key].size) {
      const labels = Array.from(state.facets[facet.key]).map(facetLabel).join(", ");
      lines.push(`${facet.label}: ${labels}`);
    }
  });

  if (state.amountMin || state.amountMax) {
    lines.push(`Сумма: ${state.amountMin || "…"} — ${state.amountMax || "…"}`);
  }

  if (state.obligation.size) {
    const labels = Array.from(state.obligation).map(obligationLabel).join(", ");
    lines.push(`Состояние обязательств: ${labels}`);
  }

  if (state.quality.size) {
    const labels = Array.from(state.quality).map(function (key) {
      const item = QUALITY.find(function (entry) { return entry[0] === key; });
      return item?.[1] || key;
    }).join(", ");
    lines.push(`Качество данных: ${labels}`);
  }

  return lines.length ? lines : ["Фильтры не применены"];
}

async function exportExcel(kind) {
  closeMenus();

  const selected = kind.startsWith("selected");
  const worklist = kind.endsWith("worklist");
  const records = selected
    ? state.records.filter(function (record) { return state.checked.has(record.__key); })
    : state.filtered;

  if (!records.length) {
    toast("В выборке нет записей для выгрузки", "error");
    return;
  }

  try {
    loading("Формируем Excel", `${records.length.toLocaleString("ru-RU")} записей`);

    const workbook = new ExcelJS.Workbook();
    workbook.creator = "Навигатор договоров";
    workbook.created = new Date();

    const sheetName = worklist ? "Список на отработку" : "Реестр";
    const sheet = workbook.addWorksheet(sheetName, {
      views: [{ state: "frozen", xSplit: 4, ySplit: 1 }],
      pageSetup: { orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0 },
    });

    const base = exportOrder();
    const workColumns = worklist
      ? ["Ответственный исполнитель", "Требуемое действие", "Срок ответа", "Статус обработки", "Комментарий подразделения"]
      : [];
    const allColumns = [...base, ...workColumns];

    sheet.columns = allColumns.map(function (header) {
      const width = workColumns.includes(header)
        ? (header.includes("Комментарий") ? 40 : 24)
        : excelWidth(header);
      return { header: header, key: header, width: width };
    });

    const headerRow = sheet.getRow(1);
    headerRow.height = 30;
    headerRow.eachCell(function (cell) {
      cell.font = { bold: true, color: { argb: "FFFFFFFF" }, size: 10 };
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF155F9F" } };
      cell.alignment = { vertical: "middle", horizontal: "center", wrapText: true };
      cell.border = { bottom: { style: "thin", color: { argb: "FF0F4F87" } } };
    });

    for (let i = 0; i < records.length; i++) {
      const record = records[i];
      const rowData = {};

      base.forEach(function (header) {
        rowData[header] = excelValue(record, header);
      });
      workColumns.forEach(function (header) {
        rowData[header] = null;
      });

      const row = sheet.addRow(rowData);
      row.height = 34;

      row.eachCell({ includeEmpty: true }, function (cell, colNumber) {
        const header = allColumns[colNumber - 1];
        const meta = state.meta.find(function (item) { return item.name === header; });
        const canon = meta?.canon;

        cell.font = { size: 9, color: { argb: "FF1F2937" } };
        cell.alignment = { vertical: "top", wrapText: true };
        cell.border = {
          bottom: { style: "hair", color: { argb: "FFD9E1EA" } },
          right: { style: "hair", color: { argb: "FFE4E9EF" } },
        };

        if (i % 2) {
          cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF7F9FC" } };
        }

        if (["date", "start", "end"].includes(canon) && cell.value instanceof Date) {
          cell.numFmt = "dd.mm.yyyy";
        }
        if (canon === "amount" && typeof cell.value === "number") {
          cell.numFmt = "#,##0.00";
        }
        if (canon === "confidence" && typeof cell.value === "number") {
          cell.numFmt = '0.0"%"';
        }
        if (canon === "link" && cell.value && typeof cell.value === "object") {
          cell.font = { size: 9, color: { argb: "FF155F9F" }, underline: true };
        }
      });

      if ((i + 1) % 1000 === 0) {
        loadingText(`Оформлено ${(i + 1).toLocaleString("ru-RU")} из ${records.length.toLocaleString("ru-RU")} строк`);
        await new Promise(requestAnimationFrame);
      }
    }

    sheet.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: allColumns.length } };

    const paramsSheet = workbook.addWorksheet("Параметры отбора", { views: [{ state: "frozen", ySplit: 1 }] });
    paramsSheet.columns = [{ width: 31 }, { width: 80 }];
    paramsSheet.mergeCells("A1:B1");
    paramsSheet.getCell("A1").value = "Параметры выгрузки";
    paramsSheet.getCell("A1").font = { bold: true, color: { argb: "FFFFFFFF" }, size: 14 };
    paramsSheet.getCell("A1").fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF155F9F" } };
    paramsSheet.getRow(1).height = 30;

    let modeLabel = "Текущая выборка";
    if (worklist) modeLabel = "Список на отработку";
    else if (selected) modeLabel = "Отмеченные записи";

    [
      ["Источник", state.fileName],
      ["Лист", state.sheetName],
      ["Дата и время выгрузки", new Date().toLocaleString("ru-RU")],
      ["Количество записей", records.length],
      ["Режим", modeLabel],
      ["Применённые условия", filterLines().join("\n")],
    ].forEach(function (row) {
      paramsSheet.addRow(row);
    });

    paramsSheet.eachRow(function (row, rowIndex) {
      if (rowIndex > 1) {
        row.getCell(1).font = { bold: true, color: { argb: "FF45586C" } };
        row.getCell(1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF5F7FA" } };
        row.eachCell(function (cell) {
          cell.alignment = { vertical: "top", wrapText: true };
          cell.border = { bottom: { style: "thin", color: { argb: "FFE3E8EE" } } };
        });
      }
    });
    paramsSheet.getRow(7).height = 75;

    loadingText("Собираем файл…");
    const buffer = await workbook.xlsx.writeBuffer();
    const blob = new Blob([buffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;

    let fileSuffix = "выборка";
    if (worklist) fileSuffix = "на_отработку";
    else if (selected) fileSuffix = "отмеченные";
    link.download = `Договоры_${fileSuffix}_${new Date().toISOString().slice(0, 10)}.xlsx`;

    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1500);

    toast(`Excel сформирован: ${records.length.toLocaleString("ru-RU")} записей`, "success");
  } catch (error) {
    console.error(error);
    toast(`Не удалось сформировать Excel: ${error.message || error}`, "error");
  } finally {
    stopLoading();
  }
}

function bindSplitter() {
  let saved = 0;
  try {
    saved = Number(localStorage.getItem("contractsNavigatorListPct"));
  } catch (error) {
    // localStorage может быть недоступен — просто используем значение по умолчанию из CSS
  }

  if (saved >= 28 && saved <= 72) {
    document.documentElement.style.setProperty("--list-height", saved + "%");
  }

  let startY = 0;
  let startHeight = 0;
  let totalHeight = 0;

  function onMove(event) {
    const pct = Math.min(72, Math.max(28, (startHeight + event.clientY - startY) / totalHeight * 100));
    document.documentElement.style.setProperty("--list-height", pct + "%");
    try {
      localStorage.setItem("contractsNavigatorListPct", String(pct));
    } catch (error) {
      // игнорируем ошибку записи
    }
  }

  function onUp() {
    document.removeEventListener("pointermove", onMove);
    document.removeEventListener("pointerup", onUp);
    E.splitter.classList.remove("dragging");
    document.body.style.userSelect = "";
  }

  E.splitter.addEventListener("pointerdown", function (event) {
    startY = event.clientY;
    startHeight = E.rightWorkspace.firstElementChild.getBoundingClientRect().height;
    totalHeight = E.rightWorkspace.getBoundingClientRect().height;
    E.splitter.classList.add("dragging");
    document.body.style.userSelect = "none";
    document.addEventListener("pointermove", onMove);
    document.addEventListener("pointerup", onUp);
  });
}

function bindEvents() {
  E.loadFileBtn.addEventListener("click", function () {
    E.fileInput.click();
  });

  E.fileInput.addEventListener("change", function (event) {
    handleFile(event.target.files[0]);
  });

  E.exportBtn.addEventListener("click", function (event) {
    event.stopPropagation();
    E.exportMenu.classList.toggle("hidden");
    E.columnsMenu.classList.add("hidden");
  });

  E.columnsBtn.addEventListener("click", function (event) {
    event.stopPropagation();
    E.columnsMenu.classList.toggle("hidden");
    E.exportMenu.classList.add("hidden");
  });

  document.addEventListener("click", function (event) {
    if (!event.target.closest(".menu-wrap")) closeMenus();
  });

  E.exportMenu.addEventListener("click", function (event) {
    const button = event.target.closest("[data-export]");
    if (button && !button.disabled) exportExcel(button.dataset.export);
  });

  const onSearch = debounce(function () {
    state.search = E.globalSearch.value.trim();
    state.page = 1;
    applyAndRender(true);
  }, 180);
  E.globalSearch.addEventListener("input", onSearch);

  E.clearSearch.addEventListener("click", function () {
    E.globalSearch.value = "";
    state.search = "";
    state.page = 1;
    applyAndRender(true);
    E.globalSearch.focus();
  });

  E.resetTop.addEventListener("click", function () { resetFilters(); });
  E.resetBottom.addEventListener("click", function () { resetFilters(); });
  E.allContractsBtn.addEventListener("click", function () { resetFilters(); });

  E.dateMode.addEventListener("change", function () {
    state.dateMode = E.dateMode.value;
    state.page = 1;
    applyAndRender(true);
  });

  E.quickDates.addEventListener("click", function (event) {
    const button = event.target.closest("[data-preset]");
    if (button) setDatePreset(button.dataset.preset);
  });

  [E.dateFrom, E.dateTo].forEach(function (element) {
    element.addEventListener("change", function () {
      state.dateFrom = E.dateFrom.value;
      state.dateTo = E.dateTo.value;
      E.quickDates.querySelectorAll("[data-preset]").forEach(function (button) {
        button.classList.remove("active");
      });
      state.page = 1;
      applyAndRender(true);
    });
  });

  const onAmount = debounce(function () {
    state.amountMin = E.amountMin.value.trim();
    state.amountMax = E.amountMax.value.trim();
    state.page = 1;
    applyAndRender(true);
  }, 220);
  E.amountMin.addEventListener("input", onAmount);
  E.amountMax.addEventListener("input", onAmount);

  E.filtersPanel.addEventListener("change", function (event) {
    const target = event.target;

    if (target.matches("[data-facet]")) {
      const set = state.facets[target.dataset.facet];
      if (target.checked) set.add(target.dataset.value);
      else set.delete(target.dataset.value);
      state.page = 1;
      applyAndRender(true);
    } else if (target.matches("[data-obligation]")) {
      if (target.checked) state.obligation.add(target.dataset.obligation);
      else state.obligation.delete(target.dataset.obligation);
      state.page = 1;
      applyAndRender(true);
    } else if (target.matches("[data-quality]")) {
      if (target.checked) state.quality.add(target.dataset.quality);
      else state.quality.delete(target.dataset.quality);
      state.page = 1;
      applyAndRender(true);
    }
  });

  E.filtersPanel.addEventListener("input", debounce(function (event) {
    const target = event.target;
    if (target.matches("[data-facet-search]")) {
      state.facetSearch[target.dataset.facetSearch] = target.value;
      renderFacet(target.dataset.facetSearch, $(`facet-${target.dataset.facetSearch}`));
    }
  }, 120));

  E.filtersPanel.addEventListener("click", function (event) {
    const moreButton = event.target.closest("[data-more]");
    if (moreButton) {
      state.facetExpanded[moreButton.dataset.more] = true;
      renderFacet(moreButton.dataset.more, $(`facet-${moreButton.dataset.more}`));
    }

    const lessButton = event.target.closest("[data-less]");
    if (lessButton) {
      state.facetExpanded[lessButton.dataset.less] = false;
      renderFacet(lessButton.dataset.less, $(`facet-${lessButton.dataset.less}`));
    }
  });

  E.activeChips.addEventListener("click", function (event) {
    const button = event.target.closest("[data-chip]");
    if (button) {
      const chip = E.activeChips._data?.[Number(button.dataset.chip)];
      if (chip) removeChip(chip);
    }
  });

  E.sortSelect.addEventListener("change", function () {
    state.sort = E.sortSelect.value;
    state.page = 1;
    applyAndRender(false);
  });

  E.pageSize.addEventListener("change", function () {
    state.pageSize = +E.pageSize.value;
    state.page = 1;
    renderTable();
  });

  E.pageFirst.addEventListener("click", function () {
    state.page = 1;
    renderTable();
  });

  E.pagePrev.addEventListener("click", function () {
    state.page = Math.max(1, state.page - 1);
    renderTable();
  });

  E.pageNext.addEventListener("click", function () {
    const maxPage = Math.max(1, Math.ceil(state.filtered.length / state.pageSize));
    state.page = Math.min(maxPage, state.page + 1);
    renderTable();
  });

  E.pageLast.addEventListener("click", function () {
    state.page = Math.max(1, Math.ceil(state.filtered.length / state.pageSize));
    renderTable();
  });

  E.tableHead.addEventListener("change", function (event) {
    if (event.target.id === "checkPage") {
      pageRows().forEach(function (record) {
        if (event.target.checked) state.checked.add(record.__key);
        else state.checked.delete(record.__key);
      });
      renderSummary();
      renderTable();
    }
  });

  E.tableBody.addEventListener("change", function (event) {
    const target = event.target;
    if (target.matches("[data-check]")) {
      if (target.checked) state.checked.add(target.dataset.check);
      else state.checked.delete(target.dataset.check);
      renderSummary();
      renderTable();
      event.stopPropagation();
    }
  });

  E.tableBody.addEventListener("click", function (event) {
    if (event.target.closest("a") || event.target.closest("input")) return;
    const row = event.target.closest("[data-key]");
    if (row) {
      state.selectedKey = row.dataset.key;
      renderSummary();
      renderTable();
      renderDetails();
    }
  });

  E.openSelectedTezis.addEventListener("click", function () {
    const record = selectedRecord();
    const url = record && tezisUrl(record.canon.link);
    if (url) window.open(url, "_blank", "noopener");
  });

  E.detailPane.addEventListener("click", function (event) {
    const button = event.target.closest("[data-copy]");
    if (button) {
      const record = selectedRecord();
      const url = record && tezisUrl(record.canon.link);
      if (url) {
        copyText(url).then(function () {
          toast("Ссылка на Тезис скопирована", "success");
        });
      }
    }
  });

  E.columnsMenu.addEventListener("change", function (event) {
    const target = event.target;
    if (target.matches("[data-column]")) {
      if (target.checked) state.visibleHeaders.add(target.dataset.column);
      else state.visibleHeaders.delete(target.dataset.column);
      renderTable();
    }
  });

  E.columnsMenu.addEventListener("click", function (event) {
    const button = event.target.closest("[data-columns]");
    if (!button) return;

    if (button.dataset.columns === "all") {
      state.visibleHeaders = new Set(state.headers);
    } else {
      state.visibleHeaders = new Set(
        state.meta.filter(function (meta) { return MAIN_CANON.has(meta.canon); }).map(function (meta) { return meta.name; })
      );
      [state.byCanon.regNo, state.byCanon.date].filter(Boolean).forEach(function (header) {
        state.visibleHeaders.add(header);
      });
    }

    renderColumnMenu();
    renderTable();
  });

  let dragDepth = 0;

  window.addEventListener("dragenter", function (event) {
    if (Array.from(event.dataTransfer?.types || []).includes("Files")) {
      event.preventDefault();
      dragDepth++;
      E.dropOverlay.classList.remove("hidden");
    }
  });

  window.addEventListener("dragover", function (event) {
    event.preventDefault();
  });

  window.addEventListener("dragleave", function (event) {
    event.preventDefault();
    dragDepth--;
    if (dragDepth <= 0) {
      dragDepth = 0;
      E.dropOverlay.classList.add("hidden");
    }
  });

  window.addEventListener("drop", function (event) {
    event.preventDefault();
    dragDepth = 0;
    E.dropOverlay.classList.add("hidden");
    const file = event.dataTransfer?.files?.[0];
    if (file) handleFile(file);
  });

  bindSplitter();
}

async function init() {
  bindEvents();
  renderChecks();
  await loadDefaultExcel();
}

// --- Вход по паролю (пароль задаётся в config.js) ---

const AUTH_STORAGE_KEY = "contractsNavigatorAuth";

function startApp() {
  document.getElementById("authGate")?.classList.add("hidden");
  init();
}

function setupAuthGate() {
  // Уже вводили пароль в этой вкладке — не спрашиваем снова
  if (sessionStorage.getItem(AUTH_STORAGE_KEY) === "1") {
    startApp();
    return;
  }

  const form = document.getElementById("authForm");
  const passwordInput = document.getElementById("authPassword");
  const errorText = document.getElementById("authError");

  form.addEventListener("submit", function (event) {
    event.preventDefault();
    if (passwordInput.value === ACCESS_PASSWORD) {
      sessionStorage.setItem(AUTH_STORAGE_KEY, "1");
      errorText.classList.add("hidden");
      startApp();
    } else {
      errorText.classList.remove("hidden");
      passwordInput.value = "";
      passwordInput.focus();
    }
  });

  passwordInput.focus();
}

setupAuthGate();
