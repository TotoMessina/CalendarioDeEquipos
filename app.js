// app.js
import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.39.7/+esm";

/* 🔧 PEGÁ ACÁ TU URL Y ANON KEY DE SUPABASE */
const SUPABASE_URL = "https://vcpfhqagbyxpzvgdjzbd.supabase.co";
const SUPABASE_ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InZjcGZocWFnYnl4cHp2Z2RqemJkIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NjQwNTEyMDgsImV4cCI6MjA3OTYyNzIwOH0.BnYRYDufW8L2mpfdv2dAZvpQUJoBjpsfdkC9s3xcgr4";

const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

let currentUser = null;      // auth.users
let profilesById = {};       // { user_id: profile }
let calendar = null;
let selectedEvent = null;
let modalMode = null;        // "create" | "edit"
let pendingStart = null;     // Date para creación
let pendingEnd = null;

// Para filtro y horas
let allEventsRaw = [];       // array de rows tal como vienen de Supabase
let currentFilterUserId = "all";

/* ---------- DOM ---------- */
const fullNameInput = document.getElementById("full-name");
const emailInput = document.getElementById("email");
const passwordInput = document.getElementById("password");
const signUpBtn = document.getElementById("sign-up");
const signInBtn = document.getElementById("sign-in");
const signOutBtn = document.getElementById("sign-out");

const authForm = document.getElementById("auth-form");
const userInfo = document.getElementById("user-info");
const userEmailSpan = document.getElementById("user-email");

const profilePanel = document.getElementById("profile-panel");
const colorInput = document.getElementById("color-input");
const saveColorBtn = document.getElementById("save-color");

const usersListEl = document.getElementById("users-list");
const userFilterSelect = document.getElementById("user-filter");
const weeklyHoursLabel = document.getElementById("weekly-hours-label");

/* Modal */
const eventModal = document.getElementById("event-modal");
const modalHeaderTitle = document.getElementById("modal-header-title");
const modalOwner = document.getElementById("modal-owner");
const modalTime = document.getElementById("modal-time");
const modalTitleInput = document.getElementById("modal-title-input");
const modalDescInput = document.getElementById("modal-desc-input");
const modalOwnershipNote = document.getElementById("modal-ownership-note");
const repeatEndInput = document.getElementById("repeat-end-date");
const repeatConfirmBtn = document.getElementById("repeat-confirm-btn");
const deleteEventBtn = document.getElementById("delete-event-btn");
const saveEventBtn = document.getElementById("save-event-btn");
const closeModalBtn = document.getElementById("close-modal-btn");

/* ---------- AUTH ---------- */

async function initAuth() {
  const { data: { session } } = await supabase.auth.getSession();
  if (session?.user) {
    currentUser = session.user;
    await ensureProfile(currentUser);
    await loadProfiles();
    renderUsersList();
    renderUserFilterOptions();
    showSignedIn();
    await loadEvents();
  } else {
    showSignedOut();
  }

  supabase.auth.onAuthStateChange(async (_event, session) => {
    if (session?.user) {
      currentUser = session.user;
      await ensureProfile(currentUser);
      await loadProfiles();
      renderUsersList();
      renderUserFilterOptions();
      showSignedIn();
      await loadEvents();
    } else {
      currentUser = null;
      showSignedOut();
      clearCalendarEvents();
      allEventsRaw = [];
      updateWeeklyHours();
    }
  });
}

function showSignedIn() {
  authForm.style.display = "flex";
  // pero escondemos inputs de registro si querés mantenerlos, por ahora dejamos todo
  userInfo.style.display = "flex";
  profilePanel.style.display = "flex";
  userEmailSpan.textContent = currentUser.email;

  const myProfile = profilesById[currentUser.id];
  if (myProfile && myProfile.color && colorInput) {
    colorInput.value = myProfile.color;
  }
}

function showSignedOut() {
  authForm.style.display = "flex";
  userInfo.style.display = "none";
  profilePanel.style.display = "none";
}

/* ---------- SIGN UP / SIGN IN ---------- */

async function signUpEmailPassword() {
  const fullName = fullNameInput.value.trim();
  const email = emailInput.value.trim();
  const password = passwordInput.value.trim();

  if (!fullName || !email || !password) {
    alert("Completá nombre, email y contraseña para registrarte.");
    return;
  }

  const { data, error } = await supabase.auth.signUp({ email, password });
  if (error) {
    alert("Error creando cuenta: " + error.message);
    return;
  }

  // Crear el perfil con el nombre ingresado
  if (data?.user) {
    const { error: profileError } = await supabase.from("profiles").upsert({
      id: data.user.id,
      email,
      full_name: fullName,
      color: "#4f46e5"
    });

    if (profileError) {
      console.error("Error creando perfil al registrarse:", profileError);
    }
  }

  alert("Cuenta creada. Ahora podés iniciar sesión.");
}

async function signInEmailPassword() {
  const email = emailInput.value.trim();
  const password = passwordInput.value.trim();

  if (!email || !password) {
    alert("Completá email y contraseña.");
    return;
  }

  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) {
    alert("Error al iniciar sesión: " + error.message);
    return;
  }
}

/* ---------- PROFILES (nombre + color) ---------- */

async function ensureProfile(user) {
  const { data, error } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", user.id)
    .single();

  if (error && error.code === "PGRST116") {
    // Si no existe, crear algo básico con email
    const { error: insError } = await supabase.from("profiles").insert({
      id: user.id,
      email: user.email,
      full_name: user.email,
      color: "#4f46e5"
    });

    if (insError) {
      console.error("Error creando perfil por defecto:", insError);
    }
  } else if (error) {
    console.error("Error cargando perfil:", error);
  }
}

async function loadProfiles() {
  const { data, error } = await supabase
    .from("profiles")
    .select("*");

  if (error) {
    console.error("loadProfiles error", error);
    return;
  }

  profilesById = {};
  (data || []).forEach(p => {
    profilesById[p.id] = p;
  });

  if (currentUser && colorInput) {
    const myProfile = profilesById[currentUser.id];
    if (myProfile?.color) {
      colorInput.value = myProfile.color;
    }
  }
}

function renderUsersList() {
  if (!usersListEl) return;
  usersListEl.innerHTML = "";

  Object.values(profilesById).forEach(p => {
    const li = document.createElement("li");
    const dot = document.createElement("div");
    dot.className = "user-dot";
    dot.style.background = p.color || "#4f46e5";

    const name = document.createElement("span");
    name.className = "user-name";
    name.textContent = p.full_name || p.email;

    li.appendChild(dot);
    li.appendChild(name);
    usersListEl.appendChild(li);
  });
}

function renderUserFilterOptions() {
  if (!userFilterSelect) return;

  const previous = currentFilterUserId;

  userFilterSelect.innerHTML = "";
  const optAll = document.createElement("option");
  optAll.value = "all";
  optAll.textContent = "Todos";
  userFilterSelect.appendChild(optAll);

  Object.values(profilesById).forEach(p => {
    const opt = document.createElement("option");
    opt.value = p.id;
    opt.textContent = p.full_name || p.email;
    userFilterSelect.appendChild(opt);
  });

  // restaurar selección si sigue existiendo, sino "all"
  const exists = [...userFilterSelect.options].some(o => o.value === previous);
  currentFilterUserId = exists ? previous : "all";
  userFilterSelect.value = currentFilterUserId;
}

async function saveProfileColor() {
  if (!currentUser) return;
  const newColor = colorInput.value || "#4f46e5";

  const { error } = await supabase
    .from("profiles")
    .update({ color: newColor })
    .eq("id", currentUser.id);

  if (error) {
    alert("Error guardando color: " + error.message);
    return;
  }

  await loadProfiles();
  renderUsersList();
  renderUserFilterOptions();
  await loadEvents();
}

/* ---------- EVENTS (Supabase) ---------- */

async function loadEvents() {
  if (!calendar) return;

  const { data, error } = await supabase
    .from("events")
    .select("*")
    .order("start", { ascending: true });

  if (error) {
    console.error("loadEvents error", error);
    return;
  }

  allEventsRaw = data || [];
  renderFilteredEvents();
}

function renderFilteredEvents() {
  if (!calendar) return;
  clearCalendarEvents();

  const eventsToShow = allEventsRaw.filter(ev => {
    if (currentFilterUserId === "all") return true;
    return ev.user_id === currentFilterUserId;
  });

  eventsToShow.forEach(ev => {
    const profile = profilesById[ev.user_id];
    const color = profile?.color || "#4f46e5";
    const ownerLabel = profile?.full_name || profile?.email || ev.owner_email || "";

    calendar.addEvent({
      id: ev.id,
      title: ownerLabel ? `${ev.title} — ${ownerLabel}` : ev.title,
      start: ev.start,
      end: ev.end,
      backgroundColor: color,
      borderColor: color,
      textColor: "#f9fafb",
      extendedProps: {
        rawTitle: ev.title,
        description: ev.description,
        owner_email: ev.owner_email,
        user_id: ev.user_id
      }
    });
  });

  updateWeeklyHours();
}

function clearCalendarEvents() {
  if (!calendar) return;
  calendar.getEvents().forEach(e => e.remove());
}

async function createEventOnSupabase({ title, start, end, description = "" }) {
  if (!currentUser) {
    alert("Tenés que iniciar sesión para crear eventos.");
    return;
  }

  const { error } = await supabase
    .from("events")
    .insert({
      title,
      description,
      start,
      end,
      user_id: currentUser.id,
      owner_email: currentUser.email
    });

  if (error) {
    console.error("Error insertando evento:", error);
    alert("Error creando evento: " + error.message);
    return;
  }

  await loadEvents();
}

async function updateEventOnSupabase(id, updates) {
  const { error } = await supabase
    .from("events")
    .update(updates)
    .eq("id", id);

  if (error) {
    alert("Error actualizando evento: " + error.message);
  }
}

async function deleteEventOnSupabase(id) {
  const { error } = await supabase
    .from("events")
    .delete()
    .eq("id", id);

  if (error) {
    alert("Error eliminando evento: " + error.message);
  }
}

/* ---------- HORAS SEMANALES ---------- */

function updateWeeklyHours() {
  if (!weeklyHoursLabel || !calendar) return;

  const view = calendar.view;
  const rangeStart = view.activeStart;
  const rangeEnd = view.activeEnd;

  let totalMs = 0;

  allEventsRaw.forEach(ev => {
    if (currentFilterUserId !== "all" && ev.user_id !== currentFilterUserId) return;

    const start = new Date(ev.start);
    const end = new Date(ev.end || ev.start);
    if (isNaN(start.getTime()) || isNaN(end.getTime())) return;

    const s = start < rangeStart ? rangeStart : start;
    const e = end > rangeEnd ? rangeEnd : end;

    if (e > s) {
      totalMs += e - s;
    }
  });

  const hours = totalMs / (1000 * 60 * 60);
  weeklyHoursLabel.textContent = `${hours.toFixed(1)} h en esta semana`;
}

/* ---------- SERIE SEMANAL ---------- */

async function createWeeklySeriesFromEvent(event, endDateStr) {
  if (!currentUser) {
    alert("Tenés que iniciar sesión.");
    return;
  }

  const ownerId = event.extendedProps.user_id;
  if (ownerId !== currentUser.id) {
    alert("Solo podés repetir tus propios eventos.");
    return;
  }

  if (!endDateStr) {
    alert("Elegí una fecha de fin.");
    return;
  }

  const endDate = new Date(endDateStr + "T23:59:59");
  if (isNaN(endDate.getTime())) {
    alert("Fecha de fin inválida.");
    return;
  }

  const baseStart = event.start;
  const baseEnd = event.end || new Date(baseStart.getTime() + 60 * 60 * 1000);

  let currentStart = new Date(baseStart.getTime() + 7 * 24 * 60 * 60 * 1000);
  let currentEnd = new Date(baseEnd.getTime() + 7 * 24 * 60 * 60 * 1000);

  const rows = [];
  const rawTitle = event.extendedProps.rawTitle || event.title.replace(/ — .+$/, "");
  const description = event.extendedProps.description || "";

  while (currentStart <= endDate) {
    rows.push({
      title: rawTitle,
      description,
      start: currentStart.toISOString(),
      end: currentEnd.toISOString(),
      user_id: currentUser.id,
      owner_email: currentUser.email
    });

    currentStart = new Date(currentStart.getTime() + 7 * 24 * 60 * 60 * 1000);
    currentEnd = new Date(currentEnd.getTime() + 7 * 24 * 60 * 60 * 1000);
  }

  if (!rows.length) {
    alert("No hay semanas adicionales dentro del rango indicado.");
    return;
  }

  const { error } = await supabase.from("events").insert(rows);
  if (error) {
    console.error("Error creando serie semanal:", error);
    alert("Error creando eventos recurrentes: " + error.message);
    return;
  }

  alert(`Se crearon ${rows.length} eventos semanales.`);
  await loadEvents();
}

/* ---------- MODAL (CREAR / EDITAR) ---------- */

function openCreateEventModal(startDate, endDate) {
  if (!currentUser) {
    alert("Iniciá sesión para crear eventos.");
    return;
  }

  modalMode = "create";
  selectedEvent = null;
  pendingStart = startDate;
  pendingEnd = endDate;

  modalHeaderTitle.textContent = "Nuevo evento";
  modalOwner.textContent = `Se creará como ${currentUser.email}`;

  modalTitleInput.value = "";
  modalDescInput.value = "";

  const startStr = startDate.toLocaleString();
  const endStr = endDate.toLocaleString();
  modalTime.textContent = `${startStr} — ${endStr}`;

  repeatEndInput.value = "";

  saveEventBtn.disabled = false;
  deleteEventBtn.disabled = true;
  repeatEndInput.disabled = true;
  repeatConfirmBtn.disabled = true;

  modalOwnershipNote.textContent = "Vas a crear un nuevo evento en tu calendario.";

  eventModal.classList.remove("hidden");
}

function openEditEventModal(ev) {
  selectedEvent = ev;
  modalMode = "edit";
  pendingStart = null;
  pendingEnd = null;

  const rawTitle = ev.extendedProps.rawTitle || ev.title.replace(/ — .+$/, "");
  const description = ev.extendedProps.description || "";
  const ownerText = ev.extendedProps.owner_email || "Sin datos de creador";

  modalHeaderTitle.textContent = "Editar evento";
  modalOwner.textContent = `Creado por ${ownerText}`;

  modalTitleInput.value = rawTitle;
  modalDescInput.value = description;

  const startStr = ev.start?.toLocaleString() || "";
  const endStr = ev.end?.toLocaleString() || "";
  modalTime.textContent = endStr ? `${startStr} — ${endStr}` : startStr;

  repeatEndInput.value = "";

  const isOwner = currentUser && ev.extendedProps.user_id === currentUser.id;

  saveEventBtn.disabled = !isOwner;
  deleteEventBtn.disabled = !isOwner;
  repeatEndInput.disabled = !isOwner;
  repeatConfirmBtn.disabled = !isOwner;

  modalOwnershipNote.textContent = isOwner
    ? "Este evento es tuyo: podés editarlo, eliminarlo o repetirlo semanalmente."
    : "Este evento fue creado por otra persona. Solo el dueño puede modificarlo.";

  eventModal.classList.remove("hidden");
}

function closeEventModal() {
  selectedEvent = null;
  modalMode = null;
  pendingStart = null;
  pendingEnd = null;
  eventModal.classList.add("hidden");
}

/* ---------- CALENDAR ---------- */

function initCalendar() {
  const calendarEl = document.getElementById("calendar");

  calendar = new FullCalendar.Calendar(calendarEl, {
    initialView: "timeGridWeek",
    locale: "es",
    selectable: true,
    editable: true,
    headerToolbar: {
      left: "prev,next today",
      center: "title",
      right: "dayGridMonth,timeGridWeek,timeGridDay"
    },

    dateClick(info) {
      const start = info.date;
      const end = new Date(start.getTime() + 60 * 60 * 1000);
      openCreateEventModal(start, end);
    },

    eventClick(info) {
      openEditEventModal(info.event);
    },

    eventDrop(info) {
      const ev = info.event;
      const ownerId = ev.extendedProps.user_id;

      if (currentUser && ownerId !== currentUser.id) {
        alert("Solo podés mover tus propios eventos.");
        info.revert();
        return;
      }

      updateEventOnSupabase(ev.id, {
        start: ev.start.toISOString(),
        end: ev.end.toISOString()
      });
    },

    eventResize(info) {
      const ev = info.event;
      const ownerId = ev.extendedProps.user_id;

      if (currentUser && ownerId !== currentUser.id) {
        alert("Solo podés cambiar la duración de tus propios eventos.");
        info.revert();
        return;
      }

      updateEventOnSupabase(ev.id, {
        start: ev.start.toISOString(),
        end: ev.end.toISOString()
      });
    },

    datesSet() {
      updateWeeklyHours();
    }
  });

  calendar.render();
}

/* ---------- EVENT LISTENERS ---------- */

signUpBtn.addEventListener("click", signUpEmailPassword);
signInBtn.addEventListener("click", signInEmailPassword);
signOutBtn.addEventListener("click", async () => {
  await supabase.auth.signOut();
  currentUser = null;
  showSignedOut();
  clearCalendarEvents();
  allEventsRaw = [];
  updateWeeklyHours();
});

saveColorBtn.addEventListener("click", saveProfileColor);

if (userFilterSelect) {
  userFilterSelect.addEventListener("change", () => {
    currentFilterUserId = userFilterSelect.value;
    renderFilteredEvents();
  });
}

/* Modal listeners */
closeModalBtn.addEventListener("click", closeEventModal);
eventModal.querySelector(".modal-backdrop").addEventListener("click", closeEventModal);

saveEventBtn.addEventListener("click", async () => {
  const title = modalTitleInput.value.trim();
  const description = modalDescInput.value.trim();

  if (!title) {
    alert("El título no puede estar vacío.");
    return;
  }

  if (modalMode === "create") {
    if (!pendingStart || !pendingEnd) return;
    await createEventOnSupabase({
      title,
      start: pendingStart.toISOString(),
      end: pendingEnd.toISOString(),
      description
    });
    closeEventModal();
  } else if (modalMode === "edit" && selectedEvent) {
    if (!currentUser || selectedEvent.extendedProps.user_id !== currentUser.id) {
      alert("Solo podés editar tus propios eventos.");
      return;
    }
    await updateEventOnSupabase(selectedEvent.id, {
      title,
      description
    });
    closeEventModal();
    await loadEvents();
  }
});

deleteEventBtn.addEventListener("click", async () => {
  if (!selectedEvent) return;
  if (!currentUser || selectedEvent.extendedProps.user_id !== currentUser.id) {
    alert("Solo podés eliminar tus propios eventos.");
    return;
  }

  if (!confirm("¿Seguro que querés eliminar este evento?")) return;

  await deleteEventOnSupabase(selectedEvent.id);
  closeEventModal();
  await loadEvents();
});

repeatConfirmBtn.addEventListener("click", async () => {
  if (!selectedEvent) return;
  await createWeeklySeriesFromEvent(selectedEvent, repeatEndInput.value);
});

/* ---------- INIT ---------- */

document.addEventListener("DOMContentLoaded", async () => {
  initCalendar();
  await initAuth();
});
