"use strict";

// Общие вспомогательные функции: парсинг, форматирование, безопасный HTML.

const EMPTY = "__EMPTY__";
const TODAY = new Date();
TODAY.setHours(0, 0, 0, 0);

function esc(value) {
  return String(value ?? "").replace(/[&<>'"]/g, (ch) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", '"': "&quot;"
  }[ch]));
}

function norm(value) {
  return String(value ?? "").toLocaleLowerCase("ru-RU").replace(/ё/g, "е").replace(/\s+/g, " ").trim();
}

function normHeader(value) {
  return norm(value).replace(/[^a-zа-я0-9]+/gi, " ").trim();
}

function empty(value) {
  return value === null || value === undefined || value === "" || (typeof value === "string" && !value.trim());
}

function clean(value) {
  if (typeof value !== "string") return value;
  let text = value.replace(/_x000D_/gi, "\n").replace(/\r\n?/g, "\n").replace(/\u0000/g, "").trim();
  return /^(null|none|nan)$/i.test(text) ? null : text;
}

function parseNum(value) {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "boolean" || empty(value)) return null;
  const text = String(value).replace(/\s/g, "").replace(/,/g, ".").replace(/[^0-9.\-]/g, "");
  if (!text || text === "-" || (text.match(/\./g) || []).length > 1) return null;
  const num = Number(text);
  return Number.isFinite(num) ? num : null;
}

function parseBool(value) {
  if (typeof value === "boolean") return value;
  if (typeof value === "number") return value !== 0;
  const text = norm(value);
  if (["да", "true", "1", "есть", "активен", "активный"].includes(text)) return true;
  if (["нет", "false", "0", "не активен", "неактивен"].includes(text)) return false;
  return null;
}

function parseDate(value) {
  if (value instanceof Date && !isNaN(value)) {
    const date = new Date(value);
    date.setHours(0, 0, 0, 0);
    return date;
  }
  if (typeof value === "number" && value > 20000 && value < 90000) {
    const date = new Date(Date.UTC(1899, 11, 30) + value * 86400000);
    date.setHours(0, 0, 0, 0);
    return date;
  }
  if (empty(value)) return null;
  const text = String(value).trim();
  let match = text.match(/^(\d{1,2})[.\/-](\d{1,2})[.\/-](\d{2,4})/);
  if (match) {
    let year = +match[3];
    if (year < 100) year += year < 50 ? 2000 : 1900;
    const date = new Date(year, +match[2] - 1, +match[1]);
    return isNaN(date) ? null : date;
  }
  match = text.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (match) {
    const date = new Date(+match[1], +match[2] - 1, +match[3]);
    return isNaN(date) ? null : date;
  }
  const date = new Date(text.replace(/([+-]\d{2})$/, "$1:00"));
  if (!isNaN(date)) {
    date.setHours(0, 0, 0, 0);
    return date;
  }
  return null;
}

function fmtDate(value) {
  const date = value instanceof Date ? value : parseDate(value);
  return date && !isNaN(date) ? new Intl.DateTimeFormat("ru-RU").format(date) : (empty(value) ? "" : String(value));
}

function fmtNum(value, maxFraction = 2) {
  const num = parseNum(value);
  return num === null
    ? (empty(value) ? "" : String(value))
    : new Intl.NumberFormat("ru-RU", { maximumFractionDigits: maxFraction }).format(num);
}

function inputDate(date) {
  if (!(date instanceof Date) || isNaN(date)) return "";
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function addMonths(date, months) {
  const copy = new Date(date);
  copy.setMonth(copy.getMonth() + months);
  return copy;
}

function tezisUrl(value) {
  if (empty(value)) return null;
  try {
    const url = new URL(String(value).trim());
    if (["http:", "https:"].includes(url.protocol) && url.hostname.toLowerCase() === "edo-tezis.luzhniki.ru") {
      return url.href;
    }
    return null;
  } catch {
    return null;
  }
}

function facetKey(value) {
  if (empty(value)) return EMPTY;
  if (value instanceof Date) return `date:${inputDate(value)}`;
  if (typeof value === "boolean") return value ? "bool:true" : "bool:false";
  return String(value).trim();
}

function facetLabel(key) {
  if (key === EMPTY) return "Не указано";
  if (key === "bool:true") return "Да";
  if (key === "bool:false") return "Нет";
  return key.startsWith("date:") ? fmtDate(key.slice(5)) : key;
}

function rawDisplay(value) {
  if (empty(value)) return "";
  if (value instanceof Date) return fmtDate(value);
  if (typeof value === "boolean") return value ? "Да" : "Нет";
  return String(value);
}

function normalizeCell(value) {
  if (value instanceof Date) return new Date(value);
  return typeof value === "string" ? clean(value) : (value === undefined ? null : value);
}

function debounce(fn, ms = 200) {
  let timer;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), ms);
  };
}
