
/* PAINEL ADMINISTRATIVO — PRESENÇA GPS */

const SUPABASE_URL = "https://ulwcqpyddxihkjrzvmiw.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_rVdxIvTAH5fxVpcnAUUkjw_BtPYwEMP";

const db = window.supabase.createClient(
  SUPABASE_URL,
  SUPABASE_ANON_KEY
);

const $ = id => document.getElementById(id);
const RADIUS_DEFAULT = 1000;

let map, marker, radiusCircle;
let selectedLat = null;
let selectedLng = null;
let attendanceCache = [];
let selectedEventId = null;

function message(text, type = "") {
  const el = $("adminMessage");
  if (!el) return;
  el.textContent = text;
  el.className = "message " + type;
}

function escapeHtml(s) {
  return String(s ?? "").replace(/[&<>"']/g, c => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  }[c]));
}

function formatDate(date) {
  if (!date) return "—";
  const parts = String(date).slice(0, 10).split("-");
  return parts.length === 3 ? `${parts[2]}/${parts[1]}/${parts[0]}` : date;
}

function formatDateTime(value) {
  if (!value) return "—";

  return new Date(value).toLocaleString("pt-BR", {
    timeZone: "America/Cuiaba",
    dateStyle: "short",
    timeStyle: "short"
  });
}

function formatTime(value) {
  if (!value) return "—";

  return new Date(value).toLocaleTimeString("pt-BR", {
    timeZone: "America/Cuiaba",
    hour: "2-digit",
    minute: "2-digit"
  });
}

function getAttendanceDate(a) {
  if (a.attendance_date) {
    return String(a.attendance_date).slice(0, 10);
  }

  if (a.created_at) {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: "America/Cuiaba",
      year: "numeric",
      month: "2-digit",
      day: "2-digit"
    }).formatToParts(new Date(a.created_at));

    const obj = Object.fromEntries(parts.map(p => [p.type, p.value]));
    return `${obj.year}-${obj.month}-${obj.day}`;
  }

  return "Data não identificada";
}

function getAttendancePeriod(a) {
  if (a.attendance_period === "Manhã" || a.attendance_period === "Tarde") {
    return a.attendance_period;
  }

  // Compatibilidade com registros antigos sem período.
  if (a.created_at) {
    const hour = Number(formatTime(a.created_at).split(":")[0]);

    if (hour >= 7 && hour < 12) return "Manhã";
    if (hour >= 12 && hour <= 19) return "Tarde";
  }

  return "Não identificado";
}

function getDailySummary(records) {
  const groups = new Map();

  records.forEach(a => {
    const date = getAttendanceDate(a);
    const cpf = String(a.cpf || "").replace(/\D/g, "");
    const identity = cpf || a.full_name;

    const key = `${identity}_${date}`;

    if (!groups.has(key)) {
      groups.set(key, {
        name: a.full_name,
        cpf: a.cpf || "",
        date,
        morning: null,
        afternoon: null
      });
    }

    const group = groups.get(key);
    const period = getAttendancePeriod(a);

    if (period === "Manhã") {
      group.morning = a;
    } else if (period === "Tarde") {
      group.afternoon = a;
    }
  });

  return Array.from(groups.values()).sort((a, b) => {
    return b.date.localeCompare(a.date) ||
      a.name.localeCompare(b.name);
  });
}

function statusHtml(record) {
  if (!record) {
    return '<span class="attendance-pending">Pendente</span>';
  }

  return `
    <span class="attendance-present">
      Presente<br>
      <small>${formatTime(record.created_at)}</small>
    </span>
  `;
}

/* MAPA */

function setMapPoint(lat, lng) {
  selectedLat = lat;
  selectedLng = lng;

  $("latValue").textContent = lat.toFixed(6);
  $("lngValue").textContent = lng.toFixed(6);

  if (marker) {
    marker.setLatLng([lat, lng]);
  } else {
    marker = L.marker([lat, lng]).addTo(map);
  }

  const radius = Number($("eventRadius").value) || RADIUS_DEFAULT;

  if (radiusCircle) {
    radiusCircle.setLatLng([lat, lng]).setRadius(radius);
  } else {
    radiusCircle = L.circle([lat, lng], {
      radius,
      color: "#176b50",
      fillOpacity: .10
    }).addTo(map);
  }
}

function initMap() {
  map = L.map("map").setView([-15.6014, -56.0979], 13);

  L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 19,
    attribution: "&copy; OpenStreetMap"
  }).addTo(map);

  map.on("click", e => setMapPoint(e.latlng.lat, e.latlng.lng));

  setTimeout(() => map.invalidateSize(), 200);
}

/* EVENTOS */

async function loadEvents() {
  const { data, error } = await db
    .from("events")
    .select("id,name,event_date,radius_m,active")
    .order("created_at", { ascending: false });

  if (error) {
    message("Erro ao carregar eventos: " + error.message, "error");
    return;
  }

  $("eventCount").textContent = data.length;

  $("eventsList").innerHTML = data.map(ev => `
    <div class="event-row">
      <div>
        <strong>${escapeHtml(ev.name)}</strong>
        <small>
          ${formatDate(ev.event_date)} · raio ${ev.radius_m} m ·
          ${ev.active ? "Ativo" : "Inativo"}
        </small>
      </div>

      <div class="event-actions">
        <button class="button button-outline"
          data-view="${ev.id}" type="button">
          Ver presenças
        </button>

        <button class="button button-outline"
          data-toggle="${ev.id}"
          data-active="${ev.active}" type="button">
          ${ev.active ? "Desativar" : "Ativar"}
        </button>

        <button class="button button-outline"
          data-delete="${ev.id}" type="button">
          Excluir
        </button>
      </div>
    </div>
  `).join("") || '<p class="muted small">Nenhum evento cadastrado.</p>';

  document.querySelectorAll("[data-view]").forEach(b => {
    b.addEventListener("click", () => loadAttendance(b.dataset.view));
  });

  document.querySelectorAll("[data-toggle]").forEach(b => {
    b.addEventListener("click", async () => {
      const { error } = await db
        .from("events")
        .update({ active: b.dataset.active !== "true" })
        .eq("id", b.dataset.toggle);

      if (error) {
        message("Erro: " + error.message, "error");
      } else {
        message("Situação do evento atualizada.", "success");
        await loadEvents();
      }
    });
  });

  document.querySelectorAll("[data-delete]").forEach(b => {
    b.addEventListener("click", async () => {
      if (!confirm("Excluir este evento e todas as presenças vinculadas?")) return;

      const { error } = await db
        .from("events")
        .delete()
        .eq("id", b.dataset.delete);

      if (error) {
        message("Erro ao excluir: " + error.message, "error");
      } else {
        message("Evento excluído.", "success");
        $("attendanceSection").classList.add("hidden");
        $("attendanceCount").textContent = "0";
        attendanceCache = [];
        selectedEventId = null;
        await loadEvents();
      }
    });
  });
}

/* CABEÇALHO DA TABELA */

function prepareAttendanceTable() {
  const table = $("attendanceRows")?.closest("table");
  if (!table) return;

  const thead = table.querySelector("thead");

  if (thead) {
    thead.innerHTML = `
      <tr>
        <th>Nome completo</th>
        <th>CPF</th>
        <th>Data</th>
        <th>Manhã</th>
        <th>Tarde</th>
      </tr>
    `;
  }
}

/* CONSULTAR PRESENÇAS */

async function loadAttendance(eventId) {
  selectedEventId = eventId;

  const [{ data: ev, error: evError }, { data, error }] =
    await Promise.all([
      db.from("events")
        .select("name")
        .eq("id", eventId)
        .single(),

      db.from("attendance")
        .select("*")
        .eq("event_id", eventId)
        .order("created_at", { ascending: false })
    ]);

  if (evError || error) {
    message(
      "Erro ao consultar presenças: " +
      (error || evError).message,
      "error"
    );
    return;
  }

  attendanceCache = data || [];

  const summary = getDailySummary(attendanceCache);

  $("attendanceCount").textContent = attendanceCache.length;
  $("selectedEventLabel").textContent = ev?.name || "";

  prepareAttendanceTable();

  $("attendanceRows").innerHTML = summary.map(a => `
    <tr>
      <td>${escapeHtml(a.name)}</td>
      <td>${escapeHtml(a.cpf || "—")}</td>
      <td>${formatDate(a.date)}</td>
      <td>${statusHtml(a.morning)}</td>
      <td>${statusHtml(a.afternoon)}</td>
    </tr>
  `).join("") || `
    <tr><td colspan="5">Nenhuma presença registrada.</td></tr>
  `;

  $("attendanceSection").classList.remove("hidden");

  const complete = summary.filter(a => a.morning && a.afternoon).length;
  const pending = summary.filter(a => !a.morning || !a.afternoon).length;

  message(
    `${attendanceCache.length} registros encontrados. ` +
    `${complete} participante(s) com os dois períodos completos; ` +
    `${pending} com pendência.`,
    "success"
  );
}

/* ATUALIZAÇÃO DO RAIO */

$("eventRadius").addEventListener("input", () => {
  if (radiusCircle) {
    radiusCircle.setRadius(
      Number($("eventRadius").value) || RADIUS_DEFAULT
    );
  }
});

/* CRIAR EVENTO */

$("eventForm").addEventListener("submit", async e => {
  e.preventDefault();

  if (selectedLat === null || selectedLng === null) {
    message("Clique no mapa para marcar o local do evento.", "error");
    return;
  }

  const payload = {
    name: $("eventName").value.trim(),
    event_date: $("eventDate").value,
    radius_m: Number($("eventRadius").value) || RADIUS_DEFAULT,
    latitude: selectedLat,
    longitude: selectedLng,
    active: true
  };

  const { error } = await db.from("events").insert(payload);

  if (error) {
    message("Não foi possível criar o evento: " + error.message, "error");
    return;
  }

  message("Evento criado com sucesso!", "success");

  $("eventForm").reset();
  $("eventRadius").value = RADIUS_DEFAULT;

  selectedLat = selectedLng = null;

  if (marker) {
    map.removeLayer(marker);
    marker = null;
  }

  if (radiusCircle) {
    map.removeLayer(radiusCircle);
    radiusCircle = null;
  }

  $("latValue").textContent = $("lngValue").textContent = "não definida";

  await loadEvents();
});

/* EXPORTAR EXCEL */

$("exportButton").addEventListener("click", () => {
  if (!attendanceCache.length) {
    message("Não há presenças para exportar.", "error");
    return;
  }

  const summary = getDailySummary(attendanceCache);

  const summaryRows = summary.map(a => ({
    "Nome completo": a.name,
    "CPF": a.cpf,
    "Data": formatDate(a.date),
    "Presença manhã": a.morning ? "Presente" : "Pendente",
    "Horário manhã": a.morning ? formatTime(a.morning.created_at) : "",
    "Presença tarde": a.afternoon ? "Presente" : "Pendente",
    "Horário tarde": a.afternoon ? formatTime(a.afternoon.created_at) : "",
    "Situação do dia": a.morning && a.afternoon
      ? "Completo"
      : "Pendente"
  }));

  const detailRows = attendanceCache.map(a => ({
    "Nome completo": a.full_name,
    "CPF": a.cpf || "",
    "Data": formatDate(getAttendanceDate(a)),
    "Período": getAttendancePeriod(a),
    "Data/hora": formatDateTime(a.created_at),
    "Latitude": a.latitude,
    "Longitude": a.longitude,
    "Precisão GPS (m)": a.accuracy_m,
    "Distância do local (m)": a.distance_m
  }));

  const wb = XLSX.utils.book_new();

  const wsSummary = XLSX.utils.json_to_sheet(summaryRows);
  const wsDetails = XLSX.utils.json_to_sheet(detailRows);

  XLSX.utils.book_append_sheet(wb, wsSummary, "Resumo diário");
  XLSX.utils.book_append_sheet(wb, wsDetails, "Registros detalhados");

  XLSX.writeFile(wb, "presencas_lacen.xlsx");
});

/* INICIALIZAÇÃO */

initMap();
loadEvents();
