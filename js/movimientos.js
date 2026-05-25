// Modulo de movimientos con Firestore como fuente principal.
// localStorage se conserva como respaldo temporal si Firestore no responde.

import { auth, db, isFirebaseConfigured } from "./firebase-config.js";
import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDocs,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

const movementForm = document.querySelector("#movement-form");
const typeField = document.querySelector("#type");
const categoryField = document.querySelector("#category");
const amountField = document.querySelector("#amount");
const dateField = document.querySelector("#date");
const filterTypeField = document.querySelector("#filter-type");
const filterCategoryField = document.querySelector("#filter-category");
const tableBody = document.querySelector("#movements-table-body");
const formMessage = document.querySelector("#form-message");
const categoryMessage = document.querySelector("#category-message");
const submitButton = document.querySelector("#submit-button");
const clearFiltersButton = document.querySelector("#clear-filters-button");
const clearDataButton = document.querySelector("#clear-data-button");
const newCategoryField = document.querySelector("#new-category");
const newCategoryGroupField = document.querySelector("#new-category-group");
const addCategoryButton = document.querySelector("#add-category-button");

let editingMovementId = null;
let activeUser = null;
let currentMovements = [];
let unsubscribeMovements = null;
let unsubscribeCategories = null;
let userCategories = [];

const DEFAULT_CUSTOM_GROUP = "Mis categorías";
const LEGACY_CATEGORY_GROUP = "Categorías anteriores";
const BASE_CATEGORY_GROUPS = [
  {
    label: "Comida",
    options: ["Alimentación"],
  },
  {
    label: "Transporte",
    options: ["Transporte"],
  },
  {
    label: "Servicios y hogar",
    options: ["Servicios", "Hogar"],
  },
  {
    label: "Salud y educación",
    options: ["Salud", "Educación"],
  },
  {
    label: "Trabajo e ingresos",
    options: ["Trabajo"],
  },
  {
    label: "Otros",
    options: ["Ocio", "Otros"],
  },
];

function getTodayDateString() {
  return new Date().toISOString().split("T")[0];
}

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

function clearMovementsStorage() {
  localStorage.removeItem(getStorageKey());
}

function getStorageKey(uid = activeUser?.uid) {
  return uid ? `baluteLiteMovimientos_${uid}` : "baluteLiteMovimientos_guest";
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
    month: "long",
    year: "numeric",
  });
}

function showFormMessage(message, type = "success") {
  if (!formMessage) {
    return;
  }

  formMessage.textContent = message;
  formMessage.className = `feedback-message ${type}`;
}

function showCategoryMessage(message, type = "success") {
  if (!categoryMessage) {
    return;
  }

  categoryMessage.textContent = message;
  categoryMessage.className = `feedback-message ${type}`;
}

function applyDateLimits() {
  if (!dateField) {
    return;
  }

  dateField.max = getTodayDateString();
}

function applyDefaultDate() {
  if (!dateField || dateField.value) {
    return;
  }

  dateField.value = getTodayDateString();
}

function updateSubmitButton() {
  if (!submitButton) {
    return;
  }

  submitButton.textContent =
    editingMovementId === null ? "Guardar movimiento" : "Guardar cambios";
}

function validateMovement(movement) {
  const validTypes = ["income", "expense"];
  const cleanedCategory = movement.category.trim();
  const parsedAmount = Number(movement.amount);
  const selectedDate = movement.date ? new Date(`${movement.date}T00:00:00`) : null;
  const today = new Date();
  const currentDate = new Date(
    today.getFullYear(),
    today.getMonth(),
    today.getDate()
  );

  if (!validTypes.includes(movement.type)) {
    return "Selecciona un tipo de movimiento v\u00E1lido.";
  }

  if (!cleanedCategory) {
    return "La categor\u00EDa es obligatoria.";
  }

  if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
    return "El monto debe ser mayor que cero.";
  }

  if (!movement.date) {
    return "La fecha es obligatoria.";
  }

  if (!selectedDate || Number.isNaN(selectedDate.getTime())) {
    return "La fecha ingresada no es v\u00E1lida.";
  }

  if (selectedDate > currentDate) {
    return "No se permiten movimientos con fechas futuras.";
  }

  return "";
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

function updateMovementsSummary(movements) {
  const totalIncome = document.querySelector("#movements-total-income");
  const totalExpense = document.querySelector("#movements-total-expense");
  const totalBalance = document.querySelector("#movements-total-balance");

  if (!totalIncome || !totalExpense || !totalBalance) {
    return;
  }

  const summary = calculateSummary(movements);

  totalIncome.textContent = formatCurrency(summary.income);
  totalExpense.textContent = formatCurrency(summary.expense);
  totalBalance.textContent = formatCurrency(summary.balance);
}

function normalizeText(value) {
  return String(value ?? "")
    .trim()
    .toLowerCase();
}

function normalizeCategoryName(value) {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase();
}

function normalizeGroupName(value) {
  return String(value ?? "").trim();
}

function sortMovementsByDate(movements) {
  return [...movements].sort((firstMovement, secondMovement) => {
    const firstDate = new Date(`${firstMovement.date}T00:00:00`).getTime();
    const secondDate = new Date(`${secondMovement.date}T00:00:00`).getTime();

    if (secondDate !== firstDate) {
      return secondDate - firstDate;
    }

    return String(secondMovement.id).localeCompare(String(firstMovement.id));
  });
}

function filterMovements(movements) {
  const selectedType = filterTypeField ? filterTypeField.value : "";
  const categoryTerm = normalizeText(filterCategoryField ? filterCategoryField.value : "");

  return movements.filter((movement) => {
    const matchesType = !selectedType || movement.type === selectedType;
    const matchesCategory =
      !categoryTerm || normalizeText(movement.category).includes(categoryTerm);

    return matchesType && matchesCategory;
  });
}

function renderMovementsTable(movements) {
  if (!tableBody) {
    return;
  }

  if (movements.length === 0) {
    tableBody.innerHTML =
      '<tr><td colspan="5">No hay movimientos que coincidan con el filtro actual.</td></tr>';
    return;
  }

  const rows = movements
    .map((movement) => {
      const typeLabel = movement.type === "income" ? "Ingreso" : "Gasto";
      const typeClass =
        movement.type === "income" ? "movement-badge income" : "movement-badge expense";

      return `
        <tr>
          <td data-label="Fecha">${formatDate(movement.date)}</td>
          <td data-label="Tipo"><span class="${typeClass}">${typeLabel}</span></td>
          <td data-label="Categor\u00EDa">${movement.category}</td>
          <td data-label="Monto" class="amount-cell">${formatCurrency(Number(movement.amount))}</td>
          <td data-label="Acciones" class="actions-cell">
            <button type="button" class="table-action" data-action="edit" data-id="${movement.id}">
              Editar
            </button>
            <button type="button" class="table-action" data-action="delete" data-id="${movement.id}">
              Eliminar
            </button>
          </td>
        </tr>
      `;
    })
    .join("");

  tableBody.innerHTML = rows;
}

function refreshMovementsView() {
  const orderedMovements = sortMovementsByDate(currentMovements);
  const filteredMovements = filterMovements(orderedMovements);

  renderMovementsTable(filteredMovements);
  updateMovementsSummary(currentMovements);
}

function buildMovement() {
  return {
    type: typeField ? typeField.value : "",
    category: categoryField ? categoryField.value.trim() : "",
    amount: amountField ? Number(amountField.value) : 0,
    date: dateField ? dateField.value : "",
  };
}

function getUserCategoriesCollection(uid) {
  return collection(db, "users", uid, "categorias");
}

function buildGroupedCategoryOptions(selectedValue = "") {
  const normalizedSelectedValue = String(selectedValue).trim();
  const selectedNameKey = normalizeCategoryName(normalizedSelectedValue);
  const groupedOptions = [];
  const dedupedCategories = new Map();

  BASE_CATEGORY_GROUPS.forEach((group) => {
    const options = [];

    group.options.forEach((option) => {
      const normalizedName = normalizeCategoryName(option);

      if (!normalizedName || dedupedCategories.has(normalizedName)) {
        return;
      }

      dedupedCategories.set(normalizedName, { name: option, group: group.label });
      options.push(option);
    });

    if (options.length > 0) {
      groupedOptions.push({ label: group.label, options });
    }
  });

  const customGroups = new Map();

  userCategories.forEach((category) => {
    const categoryName = String(category.name ?? "").trim();
    const normalizedName = normalizeCategoryName(categoryName);

    if (!normalizedName || dedupedCategories.has(normalizedName)) {
      return;
    }

    const groupName = normalizeGroupName(category.group) || DEFAULT_CUSTOM_GROUP;

    if (!customGroups.has(groupName)) {
      customGroups.set(groupName, []);
    }

    customGroups.get(groupName).push(categoryName);
    dedupedCategories.set(normalizedName, { name: categoryName, group: groupName });
  });

  Array.from(customGroups.entries())
    .sort((firstGroup, secondGroup) =>
      firstGroup[0].localeCompare(secondGroup[0], "es", { sensitivity: "base" })
    )
    .forEach(([groupName, options]) => {
      groupedOptions.push({
        label: groupName,
        options: options.sort((firstOption, secondOption) =>
          firstOption.localeCompare(secondOption, "es", { sensitivity: "base" })
        ),
      });
    });

  if (selectedNameKey && !dedupedCategories.has(selectedNameKey)) {
    groupedOptions.push({
      label: LEGACY_CATEGORY_GROUP,
      options: [normalizedSelectedValue],
    });
  }

  return groupedOptions;
}

function updateCategoryOptions(selectedValue = "") {
  if (!categoryField) {
    return;
  }

  const normalizedSelectedValue = String(selectedValue).trim();
  const groupedOptions = buildGroupedCategoryOptions(normalizedSelectedValue);

  const optionsMarkup = [
    '<option value="">Selecciona una categor\u00EDa</option>',
    ...groupedOptions.map(
      (group) => `
        <optgroup label="${group.label}">
          ${group.options
            .map((option) => `<option value="${option}">${option}</option>`)
            .join("")}
        </optgroup>
      `
    ),
  ].join("");

  categoryField.innerHTML = optionsMarkup;
  categoryField.value = normalizedSelectedValue;
}

function resetFormState() {
  editingMovementId = null;

  if (typeField) {
    typeField.value = "income";
  }

  if (categoryField) {
    categoryField.value = "";
  }

  if (newCategoryField) {
    newCategoryField.value = "";
  }

  if (newCategoryGroupField) {
    newCategoryGroupField.value = "";
  }

  if (amountField) {
    amountField.value = "";
  }

  if (dateField) {
    dateField.value = "";
  }

  applyDateLimits();
  applyDefaultDate();
  updateSubmitButton();
  updateCategoryOptions();
  showCategoryMessage("", "success");
}

function loadMovementIntoForm(movementId) {
  const movementToEdit = currentMovements.find((movement) => movement.id === movementId);

  if (!movementToEdit || !typeField || !categoryField || !amountField || !dateField) {
    showFormMessage("No se pudo cargar el movimiento seleccionado.", "error");
    return;
  }

  editingMovementId = movementToEdit.id;
  typeField.value = movementToEdit.type;
  updateCategoryOptions(movementToEdit.category);
  amountField.value = movementToEdit.amount;
  dateField.value = movementToEdit.date;
  applyDateLimits();
  updateSubmitButton();
  showFormMessage("Modo edición activo: actualiza los datos y guarda los cambios.", "edit");
}

function getUserMovementsCollection(uid) {
  return collection(db, "users", uid, "movimientos");
}

function transformSnapshot(snapshot) {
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

function transformCategoriesSnapshot(snapshot) {
  return snapshot.docs.map((documentItem) => {
    const data = documentItem.data();

    return {
      id: documentItem.id,
      name: String(data.name ?? "").trim(),
      group: normalizeGroupName(data.group) || DEFAULT_CUSTOM_GROUP,
    };
  });
}

function applyUserCategories(categories) {
  userCategories = categories.filter((category) => category.name);
  updateCategoryOptions(categoryField ? categoryField.value : "");
}

function applyMovementsData(movements, source = "firestore") {
  currentMovements = sortMovementsByDate(movements);
  saveMovementsToStorage(currentMovements);
  refreshMovementsView();

  if (source === "storage") {
    showFormMessage(
      "Se cargaron movimientos desde el respaldo local. Firestore no esta disponible en este momento.",
      "Se cargaron movimientos desde el respaldo local. Firestore no está disponible en este momento.",
      "error"
    );
    return;
  }

  showFormMessage("", "success");
}

async function loadMovementsFromFirestore(uid) {
  showFormMessage("Cargando movimientos desde Firestore...", "edit");

  try {
    const movementsQuery = query(
      getUserMovementsCollection(uid),
      orderBy("date", "desc")
    );

    if (unsubscribeMovements) {
      unsubscribeMovements();
    }

    unsubscribeMovements = onSnapshot(
      movementsQuery,
      (snapshot) => {
        applyMovementsData(transformSnapshot(snapshot), "firestore");
      },
      async (error) => {
        console.error("No se pudo escuchar Firestore.", error);

        try {
          const fallbackSnapshot = await getDocs(movementsQuery);
          applyMovementsData(transformSnapshot(fallbackSnapshot), "firestore");
        } catch (fallbackError) {
          console.error("No se pudo leer Firestore.", fallbackError);
          applyMovementsData(getStoredMovements(), "storage");
        }
      }
    );
  } catch (error) {
    console.error("No se pudo inicializar la lectura de Firestore.", error);
    applyMovementsData(getStoredMovements(), "storage");
  }
}

function loadCategoriesFromFirestore(uid) {
  try {
    const categoriesQuery = query(
      getUserCategoriesCollection(uid),
      orderBy("name", "asc")
    );

    if (unsubscribeCategories) {
      unsubscribeCategories();
    }

    unsubscribeCategories = onSnapshot(
      categoriesQuery,
      (snapshot) => {
        applyUserCategories(transformCategoriesSnapshot(snapshot));
        showCategoryMessage("", "success");
      },
      (error) => {
        console.error("No se pudieron leer las categorias personalizadas.", error);
        userCategories = [];
        updateCategoryOptions(categoryField ? categoryField.value : "");
        showCategoryMessage(
          "No se pudieron cargar las categorias personalizadas desde Firestore.",
          "error"
        );
      }
    );
  } catch (error) {
    console.error("No se pudo inicializar la lectura de categorias.", error);
    userCategories = [];
    updateCategoryOptions(categoryField ? categoryField.value : "");
    showCategoryMessage(
      "No se pudieron inicializar las categorias personalizadas.",
      "error"
    );
  }
}

async function addCustomCategory() {
  const newCategoryName = String(newCategoryField ? newCategoryField.value : "").trim();
  const categoryGroupName =
    normalizeGroupName(newCategoryGroupField ? newCategoryGroupField.value : "") ||
    DEFAULT_CUSTOM_GROUP;

  if (!activeUser || !db) {
    showCategoryMessage("Debes iniciar sesion para agregar categorias.", "error");
    return;
  }

  if (!newCategoryName) {
    showCategoryMessage("Ingresa un nombre para la nueva categoria.", "error");
    return;
  }

  const alreadyExists = buildGroupedCategoryOptions()
    .flatMap((group) => group.options)
    .some((categoryName) => normalizeCategoryName(categoryName) === normalizeCategoryName(newCategoryName));

  if (alreadyExists) {
    showCategoryMessage("La categoria ya existe para este usuario.", "error");
    return;
  }

  try {
    await addDoc(getUserCategoriesCollection(activeUser.uid), {
      name: newCategoryName,
      group: categoryGroupName,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    if (newCategoryField) {
      newCategoryField.value = "";
    }

    if (newCategoryGroupField) {
      newCategoryGroupField.value = "";
    }

    updateCategoryOptions(newCategoryName);
    showCategoryMessage("Categoria agregada correctamente.", "success");
  } catch (error) {
    console.error("No se pudo guardar la categoria en Firestore.", error);
    showCategoryMessage(
      "No se pudo guardar la categoria en Firestore. Intenta nuevamente.",
      "error"
    );
  }
}

async function deleteMovement(movementId) {
  const shouldDelete = window.confirm(
    "¿Deseas eliminar este movimiento? Esta acción afectará los datos del usuario autenticado."
  );

  if (!shouldDelete || !activeUser || !db) {
    return;
  }

  try {
    await deleteDoc(doc(db, "users", activeUser.uid, "movimientos", movementId));

    if (editingMovementId === movementId) {
      resetFormState();
    }

    showFormMessage("Movimiento eliminado correctamente.", "success");
  } catch (error) {
    console.error("No se pudo eliminar el movimiento en Firestore.", error);
    showFormMessage(
      "No se pudo eliminar en Firestore. Verifica la conexion o las reglas.",
      "error"
    );
  }
}

function clearFilters() {
  if (filterTypeField) {
    filterTypeField.value = "";
  }

  if (filterCategoryField) {
    filterCategoryField.value = "";
  }

  refreshMovementsView();
  showFormMessage("Filtros limpiados correctamente.", "success");
}

async function clearStoredData() {
  if (!activeUser || !db) {
    showFormMessage("No hay sesión válida para borrar movimientos.", "error");
    return;
  }

  if (currentMovements.length === 0) {
    clearMovementsStorage();
    showFormMessage("No hay movimientos guardados para borrar.", "error");
    return;
  }

  const shouldClear = window.confirm(
    "¿Deseas borrar todos los movimientos del usuario autenticado?"
  );

  if (!shouldClear) {
    return;
  }

  try {
    const deletionTasks = currentMovements.map((movement) =>
      deleteDoc(doc(db, "users", activeUser.uid, "movimientos", movement.id))
    );

    await Promise.all(deletionTasks);
    clearMovementsStorage();
    resetFormState();
    showFormMessage("Movimientos eliminados correctamente.", "success");
  } catch (error) {
    console.error("No se pudieron borrar los movimientos en Firestore.", error);
    showFormMessage(
      "No se pudieron borrar los movimientos en Firestore.",
      "error"
    );
  }
}

async function saveMovement(event) {
  event.preventDefault();

  if (!activeUser || !db) {
    showFormMessage("Debes iniciar sesión para guardar movimientos.", "error");
    return;
  }

  const newMovement = buildMovement();
  const validationMessage = validateMovement(newMovement);

  if (validationMessage) {
    showFormMessage(validationMessage, "error");
    return;
  }

  try {
    if (editingMovementId) {
      await updateDoc(
        doc(db, "users", activeUser.uid, "movimientos", editingMovementId),
        newMovement
      );
      resetFormState();
      showFormMessage("Movimiento actualizado correctamente.", "success");
    } else {
      await addDoc(getUserMovementsCollection(activeUser.uid), newMovement);
      resetFormState();
      showFormMessage("Movimiento guardado correctamente.", "success");
    }
  } catch (error) {
    console.error("No se pudo guardar el movimiento en Firestore.", error);
    showFormMessage(
      "No se pudo guardar en Firestore. Verifica la conexion o las reglas.",
      "error"
    );
  }
}

if (movementForm) {
  movementForm.addEventListener("submit", saveMovement);
}

if (filterTypeField) {
  filterTypeField.addEventListener("change", refreshMovementsView);
}

if (filterCategoryField) {
  filterCategoryField.addEventListener("input", refreshMovementsView);
}

if (typeField) {
  typeField.addEventListener("change", () => {
    updateCategoryOptions(categoryField ? categoryField.value : "");
  });
}

if (addCategoryButton) {
  addCategoryButton.addEventListener("click", addCustomCategory);
}

if (clearFiltersButton) {
  clearFiltersButton.addEventListener("click", clearFilters);
}

if (clearDataButton) {
  clearDataButton.addEventListener("click", clearStoredData);
}

if (tableBody) {
  tableBody.addEventListener("click", (event) => {
    const target = event.target;

    if (!(target instanceof HTMLElement)) {
      return;
    }

    const action = target.dataset.action;
    const movementId = target.dataset.id;

    if (!action || !movementId) {
      return;
    }

    if (action === "edit") {
      loadMovementIntoForm(movementId);
    }

    if (action === "delete") {
      deleteMovement(movementId);
    }
  });
}

function initializeMovementsModule() {
  applyDateLimits();
  applyDefaultDate();
  updateSubmitButton();
  updateCategoryOptions();

  if (!isFirebaseConfigured() || !auth || !db) {
    userCategories = [];
    currentMovements = sortMovementsByDate(getStoredMovements());
    refreshMovementsView();
    updateCategoryOptions();
    showFormMessage(
      "Firebase no esta disponible. Se uso el respaldo local temporal.",
      "error"
    );
    return;
  }

  onAuthStateChanged(auth, (user) => {
    if (unsubscribeMovements) {
      unsubscribeMovements();
      unsubscribeMovements = null;
    }

    if (unsubscribeCategories) {
      unsubscribeCategories();
      unsubscribeCategories = null;
    }

    activeUser = user;

    if (!user) {
      userCategories = [];
      updateCategoryOptions();
      currentMovements = [];
      refreshMovementsView();
      return;
    }

    loadCategoriesFromFirestore(user.uid);
    loadMovementsFromFirestore(user.uid);
  });
}

initializeMovementsModule();
