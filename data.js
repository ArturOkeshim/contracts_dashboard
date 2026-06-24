"use strict";

// Загрузка Excel и превращение строк таблицы в записи приложения.

function canonForHeader(header) {
  const name = normHeader(header);
  const map = {
    "id": "id", "ид": "id",
    "вид": "kind", "вид документа": "kind",
    "процесс": "process", "статус": "status",
    "регистрационный номер": "regNo", "номер договора": "regNo", "рег номер": "regNo",
    "регистрационный номер договора": "regNo",
    "дата": "date", "дата регистрации": "date", "дата документа": "date",
    "основание": "basis",
    "конрагент": "counterparty", "контрагент": "counterparty", "наименование контрагента": "counterparty",
    "контактное лицо контрагента": "contact", "контактное лицо": "contact", "контакт контрагента": "contact",
    "описание": "description", "предмет": "description", "предмет договора": "description",
    "условия оплаты": "payment", "порядок оплаты": "payment",
    "начало обязательств": "start", "дата начала обязательств": "start", "начало действия": "start",
    "окончание обязательств": "end", "дата окончания обязательств": "end", "окончание действия": "end",
    "сумма": "amount", "сумма договора": "amount", "валюта": "currency",
    "ндс": "vat", "процент": "vatRate", "ставка ндс": "vatRate", "процент ндс": "vatRate",
    "категория договора": "contractType", "тип договора": "contractType",
    "куратор": "curator", "ответственный куратор": "curator",
    "организация": "organization",
    "отдел объект": "department", "подразделение": "department", "отдел": "department", "объект": "department",
    "активен": "active", "активный": "active",
    "ссылка": "link", "ссылка на сэд": "link", "ссылка на тезис": "link", "тезис": "link", "сэд": "link",
    "категория": "topic", "тема": "topic", "тема договора": "topic", "тематическая категория": "topic",
    "точность определения": "confidence", "точность": "confidence", "уверенность": "confidence"
  };
  if (map[name]) return map[name];
  if (name.includes("регистрац") && name.includes("номер")) return "regNo";
  if (name.includes("контрагент") && name.includes("контакт")) return "contact";
  if (name.includes("контрагент")) return "counterparty";
  if (name.includes("начал") && (name.includes("обяз") || name.includes("действ"))) return "start";
  if ((name.includes("оконч") || name.includes("заверш")) && (name.includes("обяз") || name.includes("действ"))) return "end";
  if (name.includes("точност") || name.includes("уверенност")) return "confidence";
  if (name.includes("ссыл") && (name.includes("сэд") || name.includes("тезис"))) return "link";
  return null;
}

function uniqueHeaders(input) {
  const seen = new Map();
  return input.map((header, index) => {
    const base = String(clean(header) || `Поле ${index + 1}`);
    const count = (seen.get(base) || 0) + 1;
    seen.set(base, count);
    return count === 1 ? base : `${base} (${count})`;
  });
}

function cellValue(cell) {
  const value = cell.value;
  if (value instanceof Date) return new Date(value);
  if (value && typeof value === "object") {
    if (value.hyperlink) return value.hyperlink;
    if (Array.isArray(value.richText)) return value.richText.map((part) => part.text || "").join("");
    if (Object.prototype.hasOwnProperty.call(value, "result")) return value.result ?? value.formula ?? null;
    if (value.error) return value.error;
    if (typeof value.text === "string") return value.text;
  }
  return value;
}

function headerScore(values) {
  const nonEmpty = values.filter((value) => !empty(value));
  let known = 0;
  nonEmpty.forEach((value) => { if (canonForHeader(value)) known++; });
  return known * 30 + nonEmpty.length + nonEmpty.filter((value) => typeof value === "string").length * 0.2;
}

// Заполняет state.records из строк Excel. Отрисовку делает onDatasetLoaded() в app.js.
function buildDataset(inputHeaders, inputRows, info) {
  const headers = uniqueHeaders(inputHeaders);
  state.sourceVersion++;
  state.fileName = info.fileName || "Данные.xlsx";
  state.sheetName = info.sheetName || "Лист1";
  state.headers = headers;
  state.meta = headers.map((name, index) => ({ name, index, canon: canonForHeader(name) }));
  state.byCanon = {};
  state.meta.forEach((meta) => {
    if (meta.canon && !state.byCanon[meta.canon]) state.byCanon[meta.canon] = meta.name;
  });

  state.records = inputRows.map((row, index) => {
    const values = {};
    const canon = {};
    state.meta.forEach((meta, columnIndex) => {
      const raw = normalizeCell(Array.isArray(row) ? row[columnIndex] : row?.[meta.name]);
      values[meta.name] = raw;
      if (!meta.canon || canon[meta.canon] !== undefined) return;
      if (["date", "start", "end"].includes(meta.canon)) canon[meta.canon] = parseDate(raw);
      else if (["amount", "confidence", "vatRate"].includes(meta.canon)) canon[meta.canon] = parseNum(raw);
      else if (["vat", "active"].includes(meta.canon)) canon[meta.canon] = parseBool(raw);
      else canon[meta.canon] = raw;
    });
    return {
      __key: `${state.sourceVersion}:${index}:${canon.id ?? canon.regNo ?? index + 1}`,
      __index: index,
      values,
      canon,
      __search: norm(headers.map((header) => rawDisplay(values[header])).join(" | ")),
      quality: {}
    };
  });

  const ids = new Map();
  const regs = new Map();
  state.records.forEach((record) => {
    const id = facetKey(record.canon.id);
    const reg = norm(record.canon.regNo);
    if (id !== EMPTY) ids.set(id, (ids.get(id) || 0) + 1);
    if (reg) regs.set(reg, (regs.get(reg) || 0) + 1);
  });

  state.records.forEach((record) => {
    record.quality.missingCounterparty = empty(record.canon.counterparty);
    record.quality.missingDescription = empty(record.canon.description);
    record.quality.missingEnd = !record.canon.end;
    record.quality.missingContractType = empty(record.canon.contractType);
    record.quality.missingCurator = empty(record.canon.curator);
    record.quality.lowConfidence = record.canon.confidence == null || record.canon.confidence < 80;
    record.quality.missingLink = !tezisUrl(record.canon.link);
    const id = facetKey(record.canon.id);
    const reg = norm(record.canon.regNo);
    record.quality.duplicate = (id !== EMPTY && (ids.get(id) || 0) > 1) || (reg && (regs.get(reg) || 0) > 1);
  });
}

async function readWorkbookBuffer(buffer, fileName) {
  if (!window.ExcelJS) throw new Error("Компонент Excel не загружен");
  loading("Читаем Excel-файл", fileName);

  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer);
  const sheets = workbook.worksheets.filter((sheet) => sheet.actualRowCount > 0 && sheet.actualColumnCount > 0);
  if (!sheets.length) throw new Error("В книге нет заполненных листов");

  let best = { score: -1 };
  for (const sheet of sheets) {
    const maxRow = Math.min(sheet.rowCount, 30);
    const maxCol = Math.min(Math.max(sheet.columnCount, 1), 250);
    for (let row = 1; row <= maxRow; row++) {
      const values = [];
      for (let col = 1; col <= maxCol; col++) values.push(cellValue(sheet.getCell(row, col)));
      let last = 0;
      values.forEach((value, index) => { if (!empty(value)) last = index + 1; });
      const trimmed = values.slice(0, last);
      const score = headerScore(trimmed);
      if (score > best.score) best = { score, ws: sheet, row, values: trimmed };
    }
  }

  if (!best.ws || best.values.length < 2) throw new Error("Не удалось определить строку заголовков");
  const headers = best.values.map((value, index) => clean(value) || `Поле ${index + 1}`);
  const rows = [];
  const total = Math.max(0, best.ws.rowCount - best.row);

  for (let row = best.row + 1; row <= best.ws.rowCount; row++) {
    const rowData = [];
    let filled = false;
    for (let col = 1; col <= headers.length; col++) {
      const value = normalizeCell(cellValue(best.ws.getCell(row, col)));
      rowData.push(value);
      if (!empty(value)) filled = true;
    }
    if (filled) rows.push(rowData);
    if ((row - best.row) % 1000 === 0) {
      loadingText(`Обработано ${Math.min(row - best.row, total).toLocaleString("ru-RU")} из ${total.toLocaleString("ru-RU")} строк`);
      await new Promise(requestAnimationFrame);
    }
  }

  if (!rows.length) throw new Error("После строки заголовков нет данных");
  return { headers, rows, fileName, sheetName: best.ws.name };
}

async function readWorkbookFile(file) {
  if (!file) return null;
  const buffer = await file.arrayBuffer();
  return readWorkbookBuffer(buffer, file.name);
}

async function loadDefaultExcel() {
  try {
    const url = new URL(DEFAULT_EXCEL_FILE, window.location.href).href;
    const response = await fetch(url);
    if (!response.ok) throw new Error(`Файл не найден (${response.status})`);
    const buffer = await response.arrayBuffer();
    const fileLabel = DEFAULT_EXCEL_FILE.split("/").pop();
    const dataset = await readWorkbookBuffer(buffer, fileLabel);
    buildDataset(dataset.headers, dataset.rows, dataset);
    onDatasetLoaded();
    toast(`Загружено: ${dataset.rows.length.toLocaleString("ru-RU")} записей`, "success");
  } catch (error) {
    console.warn("Автозагрузка Excel:", error);
    if (window.location.protocol === "file:") {
      toast("Откройте сайт через GitHub Pages или start.bat — при прямом открытии файла браузер блокирует fetch.", "");
    } else {
      toast(`Не удалось загрузить ${DEFAULT_EXCEL_FILE}. Убедитесь, что файл закоммичен в репозиторий.`, "error");
    }
  } finally {
    stopLoading();
  }
}

async function handleFile(file) {
  if (!file) return;
  try {
    const dataset = await readWorkbookFile(file);
    buildDataset(dataset.headers, dataset.rows, dataset);
    onDatasetLoaded();
    toast(`Загружено: ${dataset.rows.length.toLocaleString("ru-RU")} записей, ${dataset.headers.length} полей`, "success");
  } catch (error) {
    console.error(error);
    toast(`Не удалось открыть файл: ${error.message || error}`, "error");
  } finally {
    stopLoading();
    E.fileInput.value = "";
  }
}
