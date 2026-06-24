// Константы приложения: настройки, подписи фильтров, списки вариантов.
window.App = window.App || {};

// ЗАМЕТКА ДЛЯ ОБУЧЕНИЯ: путь к Excel относительно index.html.
// На GitHub Pages данные подгружаются через fetch автоматически.
App.DEFAULT_EXCEL_FILE = "data/contracts.xlsx";

App.EMPTY = "__EMPTY__";

App.TODAY = new Date();
App.TODAY.setHours(0, 0, 0, 0);

App.EXT_ICON = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 3h7v7"></path><path d="M10 14 21 3"></path><path d="M21 14v5a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5"></path></svg>';

// Боковые фильтры-чекбоксы (организация, куратор и т.д.)
App.FACETS = [
  { key: "organization", label: "Организация", open: false },
  { key: "department", label: "Подразделение", open: true },
  { key: "curator", label: "Куратор", open: false },
  { key: "counterparty", label: "Контрагент", open: true },
  { key: "contractType", label: "Тип договора", open: false },
  { key: "topic", label: "Тема договора", open: true },
  { key: "status", label: "Статус", open: false },
];

// Проверки качества данных
App.QUALITY = [
  ["missingCounterparty", "Не указан контрагент"],
  ["missingDescription", "Нет описания или предмета"],
  ["missingEnd", "Не указано окончание обязательств"],
  ["missingContractType", "Не указан тип договора"],
  ["missingCurator", "Не указан куратор"],
  ["lowConfidence", "Низкая точность классификации (< 80%)"],
  ["missingLink", "Нет корректной ссылки на Тезис"],
  ["duplicate", "Возможный дубль номера или ID"],
];

// Состояние срока обязательств
App.OBLIGATION = [
  ["notStarted", "Ещё не началось"],
  ["active", "Действует"],
  ["ending30", "Завершается в течение 30 дней"],
  ["ending90", "Завершается в течение 90 дней"],
  ["ended", "Завершилось"],
  ["unknown", "Срок не указан"],
];

// Основные поля для режима «Только основные столбцы»
App.MAIN_CANON = new Set([
  "regNo", "date", "counterparty", "department", "curator",
  "description", "amount", "currency", "start", "end",
  "contractType", "topic", "status", "link",
]);
