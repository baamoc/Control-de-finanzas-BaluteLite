// Modulo del dashboard.
// Lee movimientos desde Firestore del usuario autenticado y usa localStorage como respaldo.

import { auth, db, isFirebaseConfigured } from "./firebase-config.js";
import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  collection,
  onSnapshot,
  orderBy,
  query,
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

const dashboardMessage = document.querySelector("#dashboard-message");
const statsCategoryField = document.querySelector("#stats-category");
const statsTableBody = document.querySelector("#stats-table-body");
const statsEmptyState = document.querySelector("#stats-empty-state");
const statsPeriodButtons = document.querySelectorAll("[data-period]");

let unsubscribeDashboard = null;
let currentDashboardMovements = [];
let currentStatsPeriod = "all";
let currentStatsCategory = "";

function getStoredMovements() {
  const rawMovements = localStorage.getItem(getStorageKey());

  if (!rawMovements) {
    return [];
  }

  try {
    const parsedMovements = JSON.parse(rawMovements);
    return Array.isArray(parsedMovements) ? parsedMovements : [];
  } catch (error) {
    console.error("No se pudieron leer los movimientos guardados localmente.", error);
    return [];
  }
}

function saveMovementsToStorage(movements) {
  localStorage.setItem(getStorageKey(), JSON.stringify(movements));
}

function getStorageKey(uid = auth?.currentUser?.uid) {
  return uid ? `baluteLiteMovimientos_${uid}` : "baluteLiteMovimientos_guest";
}

function calculateSummary(movements) {
  return movements.reduce(
    (summary, movement) => {
      const amount = Number(movement.amount) || 0;

      if (movement.type === "income") {
        summary.income += amount;
      }

      if (movement.type === "expense") {
        summary.expense += amount;
      }

      summary.balance = summary.income - summary.expense;
      return summary;
    },
    { income: 0, expense: 0, balance: 0 }
  );
}

function formatCurrency(value) {
  return `Bs ${value.toFixed(2)}`;
}

function formatDate(dateValue) {
  const parsedDate = new Date(`${dateValue}T00:00:00`);

  if (Number.isNaN(parsedDate.getTime())) {
    return dateValue;
  }

  return parsedDate.toLocaleDateString("es-BO", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function renderRecentMovements(movements) {
  const recentMovementsContent = document.querySelector("#recent-movements-content");

  if (!recentMovementsContent) {
    return;
  }

  if (movements.length === 0) {
    recentMovementsContent.innerHTML =
      "<p class=\"empty-state\">Aún no hay movimientos registrados.</p>";
    return;
  }

  const recentMovements = [...movements].slice(0, 5);
  const recentItems = recentMovements
    .map((movement) => {
      const typeLabel = movement.type === "income" ? "Ingreso" : "Gasto";

      return `
        <li class="report-list-item">
          <div class="report-item-top">
            <span class="report-chip ${movement.type === "income" ? "income" : "expense"}">${typeLabel}</span>
            <span class="report-amount">${formatCurrency(Number(movement.amount) || 0)}</span>
          </div>
          <div class="report-item-bottom">
            <span>${movement.category || "Sin categoría"}</span>
            <span>${formatDate(movement.date)}</span>
          </div>
        </li>
      `;
    })
    .join("");

  recentMovementsContent.innerHTML = `<ul class="report-list">${recentItems}</ul>`;
}

function renderExpenseCategories(movements) {
  const expenseCategoriesContent = document.querySelector("#expense-categories-content");

  if (!expenseCategoriesContent) {
    return;
  }

  const expenseTotals = movements
    .filter((movement) => movement.type === "expense")
    .reduce((totals, movement) => {
      const categoryName = movement.category || "Sin categoría";
      const amount = Number(movement.amount) || 0;
      totals[categoryName] = (totals[categoryName] || 0) + amount;
      return totals;
    }, {});

  const orderedExpenses = Object.entries(expenseTotals).sort((firstEntry, secondEntry) => {
    return secondEntry[1] - firstEntry[1];
  });

  if (orderedExpenses.length === 0) {
    expenseCategoriesContent.innerHTML =
      "<p class=\"empty-state\">Aún no hay gastos registrados.</p>";
    return;
  }

  const expenseItems = orderedExpenses
    .map(
      ([categoryName, totalAmount]) => `
        <li class="report-list-item compact">
          <span>${categoryName}</span>
          <strong class="report-amount">${formatCurrency(totalAmount)}</strong>
        </li>
      `
    )
    .join("");

  expenseCategoriesContent.innerHTML = `<ul class="report-list">${expenseItems}</ul>`;
}

function renderIncomeExpenseComparison(summary) {
  const comparisonContent = document.querySelector("#comparison-content");

  if (!comparisonContent) {
    return;
  }

  const total = summary.income + summary.expense;

  if (total <= 0) {
    comparisonContent.innerHTML =
      "<p class=\"empty-state\">Registra movimientos para ver la comparación.</p>";
    return;
  }

  const incomePercent = (summary.income / total) * 100;
  const expensePercent = (summary.expense / total) * 100;

  comparisonContent.innerHTML = `
    <div class="comparison-bar" aria-hidden="true">
      <span class="comparison-segment income" style="width: ${incomePercent.toFixed(2)}%"></span>
      <span class="comparison-segment expense" style="width: ${expensePercent.toFixed(2)}%"></span>
    </div>
    <div class="comparison-legend">
      <div class="legend-item">
        <span class="legend-dot income"></span>
        <span>Ingresos</span>
        <strong>${formatCurrency(summary.income)}</strong>
      </div>
      <div class="legend-item">
        <span class="legend-dot expense"></span>
        <span>Gastos</span>
        <strong>${formatCurrency(summary.expense)}</strong>
      </div>
    </div>
  `;
}

function parseMovementDate(dateValue) {
  const parsedDate = new Date(`${dateValue}T00:00:00`);
  return Number.isNaN(parsedDate.getTime()) ? null : parsedDate;
}

function getCurrentDateRange(period) {
  const today = new Date();
  const currentDay = new Date(today.getFullYear(), today.getMonth(), today.getDate());

  if (period === "all") {
    return null;
  }

  if (period === "year") {
    return {
      start: new Date(currentDay.getFullYear(), 0, 1),
      end: new Date(currentDay.getFullYear(), 11, 31),
    };
  }

  if (period === "month") {
    return {
      start: new Date(currentDay.getFullYear(), currentDay.getMonth(), 1),
      end: new Date(currentDay.getFullYear(), currentDay.getMonth() + 1, 0),
    };
  }

  if (period === "week") {
    const dayOfWeek = currentDay.getDay();
    const mondayOffset = dayOfWeek === 0 ? 6 : dayOfWeek - 1;
    const start = new Date(currentDay);
    start.setDate(currentDay.getDate() - mondayOffset);
    const end = new Date(start);
    end.setDate(start.getDate() + 6);
    return { start, end };
  }

  if (period === "day") {
    return {
      start: currentDay,
      end: currentDay,
    };
  }

  return null;
}

function filterMovementsForStats(movements, period, category) {
  const range = getCurrentDateRange(period);
  const normalizedCategory = String(category ?? "").trim().toLowerCase();

  return movements.filter((movement) => {
    const movementDate = parseMovementDate(movement.date);
    const matchesCategory =
      !normalizedCategory ||
      String(movement.category ?? "").trim().toLowerCase() === normalizedCategory;

    if (!matchesCategory) {
      return false;
    }

    if (!range || !movementDate) {
      return !range ? true : false;
    }

    return movementDate >= range.start && movementDate <= range.end;
  });
}

function calculateStatsSummary(filteredMovements) {
  return filteredMovements.reduce(
    (summary, movement) => {
      const amount = Number(movement.amount) || 0;

      if (movement.type === "income") {
        summary.totalIngresos += amount;
      }

      if (movement.type === "expense") {
        summary.totalGastos += amount;
      }

      summary.balance = summary.totalIngresos - summary.totalGastos;
      return summary;
    },
    { totalIngresos: 0, totalGastos: 0, balance: 0 }
  );
}

function calculateStatsByCategory(filteredMovements) {
  const categoryTotals = filteredMovements.reduce((totals, movement) => {
    const categoryName = movement.category || "Sin categoría";
    const amount = Number(movement.amount) || 0;

    if (!totals[categoryName]) {
      totals[categoryName] = { category: categoryName, ingresos: 0, gastos: 0, neto: 0 };
    }

    if (movement.type === "income") {
      totals[categoryName].ingresos += amount;
    }

    if (movement.type === "expense") {
      totals[categoryName].gastos += amount;
    }

    totals[categoryName].neto = totals[categoryName].ingresos - totals[categoryName].gastos;
    return totals;
  }, {});

  return Object.values(categoryTotals).sort((firstCategory, secondCategory) => {
    return Math.abs(secondCategory.neto) - Math.abs(firstCategory.neto);
  });
}

function renderStatsCategoryOptions(movements) {
  if (!statsCategoryField) {
    return;
  }

  const categories = Array.from(
    new Set(
      movements
        .map((movement) => String(movement.category ?? "").trim())
        .filter(Boolean)
        .sort((firstCategory, secondCategory) =>
          firstCategory.localeCompare(secondCategory, "es", { sensitivity: "base" })
        )
    )
  );

  const optionsMarkup = [
    '<option value="">Todas</option>',
    ...categories.map(
      (categoryName) => `<option value="${categoryName}">${categoryName}</option>`
    ),
  ].join("");

  statsCategoryField.innerHTML = optionsMarkup;
  statsCategoryField.value = currentStatsCategory;
  currentStatsCategory = statsCategoryField.value;
}

function renderStats() {
  const filteredMovements = filterMovementsForStats(
    currentDashboardMovements,
    currentStatsPeriod,
    currentStatsCategory
  );
  const summary = calculateStatsSummary(filteredMovements);
  const categoryRows = calculateStatsByCategory(filteredMovements);

  const totalIncome = document.querySelector("#stats-total-income");
  const totalExpense = document.querySelector("#stats-total-expense");
  const totalBalance = document.querySelector("#stats-total-balance");

  if (totalIncome && totalExpense && totalBalance) {
    totalIncome.textContent = formatCurrency(summary.totalIngresos);
    totalExpense.textContent = formatCurrency(summary.totalGastos);
    totalBalance.textContent = formatCurrency(summary.balance);
  }

  if (statsEmptyState) {
    statsEmptyState.hidden = filteredMovements.length > 0;
  }

  if (!statsTableBody) {
    return;
  }

  if (categoryRows.length === 0) {
    statsTableBody.innerHTML =
      '<tr><td colspan="4">No hay movimientos para este período.</td></tr>';
    return;
  }

  statsTableBody.innerHTML = categoryRows
    .map(
      (row) => `
        <tr>
          <td>${row.category}</td>
          <td>${formatCurrency(row.ingresos)}</td>
          <td>${formatCurrency(row.gastos)}</td>
          <td>${formatCurrency(row.neto)}</td>
        </tr>
      `
    )
    .join("");
}

function updateStatsPeriodButtons() {
  statsPeriodButtons.forEach((button) => {
    const isActive = button.dataset.period === currentStatsPeriod;
    button.classList.toggle("is-active", isActive);
    button.setAttribute("aria-pressed", String(isActive));
  });
}

function showDashboardMessage(message, type = "success") {
  if (!dashboardMessage) {
    return;
  }

  dashboardMessage.textContent = message;
  dashboardMessage.className = `feedback-message ${type}`;
}

function updateDashboardSummary(movements) {
  const totalIncome = document.querySelector("#total-income");
  const totalExpense = document.querySelector("#total-expense");
  const totalBalance = document.querySelector("#total-balance");
  const summary = calculateSummary(movements);

  if (totalIncome && totalExpense && totalBalance) {
    totalIncome.textContent = formatCurrency(summary.income);
    totalExpense.textContent = formatCurrency(summary.expense);
    totalBalance.textContent = formatCurrency(summary.balance);
  }

  renderRecentMovements(movements);
  renderExpenseCategories(movements);
  renderIncomeExpenseComparison(summary);
  currentDashboardMovements = [...movements];
  renderStatsCategoryOptions(currentDashboardMovements);
  renderStats();
}

function mapSnapshot(snapshot) {
  return snapshot.docs.map((documentItem) => {
    const data = documentItem.data();

    return {
      id: documentItem.id,
      type: data.type ?? "",
      category: data.category ?? "",
      amount: Number(data.amount) || 0,
      date: data.date ?? "",
    };
  });
}

function initializeDashboard() {
  if (statsCategoryField) {
    statsCategoryField.addEventListener("change", (event) => {
      currentStatsCategory = event.target.value;
      renderStats();
    });
  }

  statsPeriodButtons.forEach((button) => {
    button.addEventListener("click", () => {
      currentStatsPeriod = button.dataset.period || "all";
      updateStatsPeriodButtons();
      renderStats();
    });
  });

  updateStatsPeriodButtons();

  if (!isFirebaseConfigured() || !auth || !db) {
    updateDashboardSummary(getStoredMovements());
    showDashboardMessage(
      "Firebase no esta disponible. Se muestra el respaldo local temporal.",
      "error"
    );
    return;
  }

  onAuthStateChanged(auth, (user) => {
    if (unsubscribeDashboard) {
      unsubscribeDashboard();
      unsubscribeDashboard = null;
    }

    if (!user) {
      updateDashboardSummary([]);
      showDashboardMessage("", "success");
      return;
    }

    showDashboardMessage("Cargando resumen desde Firestore...", "edit");

    const movementsQuery = query(
      collection(db, "users", user.uid, "movimientos"),
      orderBy("date", "desc")
    );

    unsubscribeDashboard = onSnapshot(
      movementsQuery,
      (snapshot) => {
        const movements = mapSnapshot(snapshot);
        saveMovementsToStorage(movements);
        updateDashboardSummary(movements);
        showDashboardMessage("", "success");
      },
      (error) => {
        console.error("No se pudo leer Firestore para el dashboard.", error);
        updateDashboardSummary(getStoredMovements());
        showDashboardMessage(
          "No se pudo leer Firestore. Se muestran datos del respaldo local temporal.",
          "error"
        );
      }
    );
  });
}

initializeDashboard();
