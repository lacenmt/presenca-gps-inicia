
/* PAINEL ADMINISTRATIVO — PRESENÇA GPS */

const SUPABASE_URL = "https://ulwcqpyddxihkjrzvmiw.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_rVdxIvTAH5fxVpcnAUUkjw_BtPYwEMP";

const db = window.supabase.createClient(
  SUPABASE_URL,
  SUPABASE_ANON_KEY
);

const $ = id => document.getElementById(id);

const RADIUS_DEFAULT = 1000;

let map;
let marker;
let radiusCircle;

let selectedLat = null;
let selectedLng = null;

let attendanceCache = [];
let selectedEventId = null;

/* MENSAGENS */

function message(text, type = "") {
  const el = $("adminMessage");

  if (!el) return;

  el.textContent = text;
  el.className = "message " + type;
}

/* SEGURANÇA DE EXIBIÇÃO */

function escapeHtml(value) {
  return String(value ?? "").replace(
    /[&<>"']/g,
    char => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
    }[char])
  );
}

/* FORMATAÇÃO DE DATAS */

function formatDate(date) {
  if (!date) return "—";

  const parts = String(date)
    .slice(0, 10)
    .split("-");

  return parts.length === 3
    ? `${parts[2]}/${parts[1]}/${parts[0]}`
    : date;
}

function formatDateTime(value) {
  if (!value) return "—";

  return new Date(value).toLocaleString(
    "pt-BR",
    {
      timeZone: "America/Cuiaba",
      dateStyle: "short",
      timeStyle: "short"
    }
  );
}

function formatTime(value) {
  if (!value) return "—";

  return new Date(value).toLocaleTimeString(
    "pt-BR",
    {
      timeZone: "America/Cuiaba",
      hour: "2-digit",
      minute: "2-digit"
    }
  );
}

/* DATA DA PRESENÇA */

function getAttendanceDate(attendance) {
  if (attendance.attendance_date) {
    return String(
      attendance.attendance_date
    ).slice(0, 10);
  }

  if (attendance.created_at) {
    const parts = new Intl.DateTimeFormat(
      "en-CA",
      {
        timeZone: "America/Cuiaba",
        year: "numeric",
        month: "2-digit",
        day: "2-digit"
      }
    ).formatToParts(
      new Date(attendance.created_at)
    );

    const obj = Object.fromEntries(
      parts.map(part => [
        part.type,
        part.value
      ])
    );

    return (
      `${obj.year}-${obj.month}-${obj.day}`
    );
  }

  return "Data não identificada";
}

/* PERÍODO DA PRESENÇA */

function getAttendancePeriod(attendance) {
  if (
    attendance.attendance_period === "Manhã" ||
    attendance.attendance_period === "Tarde"
  ) {
    return attendance.attendance_period;
  }

  if (attendance.created_at) {
    const hour = Number(
      formatTime(attendance.created_at)
        .split(":")[0]
    );

    if (hour >= 7 && hour < 12) {
      return "Manhã";
    }

    if (hour >= 12 && hour <= 19) {
      return "Tarde";
    }
  }

  return "Não identificado";
}

/* AGRUPAR PRESENÇAS POR DIA */

function getDailySummary(records) {
  const groups = new Map();

  records.forEach(attendance => {
    const date = getAttendanceDate(attendance);

    const cpf = String(
      attendance.cpf || ""
    ).replace(/\D/g, "");

    const identity =
      cpf || attendance.full_name;

    const key = `${identity}_${date}`;

    if (!groups.has(key)) {
      groups.set(key, {
        name: attendance.full_name,
        cpf: attendance.cpf || "",
        date,
        morning: null,
        afternoon: null
      });
    }

    const group = groups.get(key);

    const period =
      getAttendancePeriod(attendance);

    if (period === "Manhã") {
      group.morning = attendance;
    }

    if (period === "Tarde") {
      group.afternoon = attendance;
    }
  });

  return Array.from(
    groups.values()
  ).sort((a, b) => {
    return (
      b.date.localeCompare(a.date) ||
      a.name.localeCompare(b.name)
    );
  });
}

/* STATUS DA PRESENÇA */

function statusHtml(record) {
  if (!record) {
    return `
      <span class="attendance-pending">
        Pendente
      </span>
    `;
  }

  return `
    <span class="attendance-present">
      Presente<br>
      <small>
        ${formatTime(record.created_at)}
      </small>
    </span>
  `;
}

/* MAPA */

function setMapPoint(lat, lng) {
  selectedLat = lat;
  selectedLng = lng;

  $("latValue").textContent =
    lat.toFixed(6);

  $("lngValue").textContent =
    lng.toFixed(6);

  if (marker) {
    marker.setLatLng([lat, lng]);
  } else {
    marker = L.marker([
      lat,
      lng
    ]).addTo(map);
  }

  const radius =
    Number($("eventRadius").value) ||
    RADIUS_DEFAULT;

  if (radiusCircle) {
    radiusCircle
      .setLatLng([lat, lng])
      .setRadius(radius);
  } else {
    radiusCircle = L.circle(
      [lat, lng],
      {
        radius,
        color: "#176b50",
        fillOpacity: 0.10
      }
    ).addTo(map);
  }
}

function initMap() {
  map = L.map("map").setView(
    [-15.6014, -56.0979],
    13
  );

  L.tileLayer(
    "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",
    {
      maxZoom: 19,
      attribution: "&copy; OpenStreetMap"
    }
  ).addTo(map);

  map.on("click", event => {
    setMapPoint(
      event.latlng.lat,
      event.latlng.lng
    );
  });

  setTimeout(() => {
    map.invalidateSize();
  }, 200);
}

/* EVENTOS */

async function loadEvents() {
  const { data, error } = await db
    .from("events")
    .select(
      "id,name,event_date,radius_m,active,limit_by_device"
    )
    .order("created_at", {
      ascending: false
    });

  if (error) {
    message(
      "Erro ao carregar eventos: " +
        error.message,
      "error"
    );

    return;
  }

  $("eventCount").textContent =
    data.length;

  $("eventsList").innerHTML =
    data.map(event => `
      <div class="event-row">

        <div>
          <strong>
            ${escapeHtml(event.name)}
          </strong>

          <small>
            ${formatDate(event.event_date)}
            · raio ${event.radius_m} m
            · ${event.active ? "Ativo" : "Inativo"}
            · Limite por aparelho:
            ${
              event.limit_by_device
                ? "ATIVADO"
                : "DESATIVADO"
            }
          </small>
        </div>

        <div class="event-actions">

          <button
            class="button button-outline"
            data-view="${event.id}"
            type="button">
            Ver presenças
          </button>

          <button
            class="button button-outline"
            data-toggle="${event.id}"
            data-active="${event.active}"
            type="button">
            ${event.active ? "Desativar" : "Ativar"}
          </button>

          <button
            class="button button-outline"
            data-device-limit="${event.id}"
            data-limit="${event.limit_by_device}"
            type="button">
            ${
              event.limit_by_device
                ? "Desativar limite por aparelho"
                : "Ativar limite por aparelho"
            }
          </button>

          <button
            class="button button-outline"
            data-delete="${event.id}"
            type="button">
            Excluir
          </button>

        </div>
      </div>
    `).join("") ||
    '<p class="muted small">Nenhum evento cadastrado.</p>';

  /* VER PRESENÇAS */

  document.querySelectorAll(
    "[data-view]"
  ).forEach(button => {
    button.addEventListener("click", () => {
      loadAttendance(button.dataset.view);
    });
  });

  /* ATIVAR / DESATIVAR EVENTO */

  document.querySelectorAll(
    "[data-toggle]"
  ).forEach(button => {
    button.addEventListener(
      "click",
      async () => {
        const { error } = await db
          .from("events")
          .update({
            active:
              button.dataset.active !== "true"
          })
          .eq("id", button.dataset.toggle);

        if (error) {
          message(
            "Erro: " + error.message,
            "error"
          );
        } else {
          message(
            "Situação do evento atualizada.",
            "success"
          );

          await loadEvents();
        }
      }
    );
  });

  /* LIMITE POR APARELHO */

  document.querySelectorAll(
    "[data-device-limit]"
  ).forEach(button => {
    button.addEventListener(
      "click",
      async () => {
        const currentlyEnabled =
          button.dataset.limit === "true";

        const newValue = !currentlyEnabled;

        const confirmation = confirm(
          newValue
            ? "Ativar o limite por aparelho neste evento? Cada navegador poderá registrar uma presença pela manhã e uma à tarde."
            : "Desativar o limite por aparelho neste evento?"
        );

        if (!confirmation) return;

        button.disabled = true;

        const { error } = await db
          .from("events")
          .update({
            limit_by_device: newValue
          })
          .eq(
            "id",
            button.dataset.deviceLimit
          );

        button.disabled = false;

        if (error) {
          message(
            "Erro ao alterar limite por aparelho: " +
              error.message,
            "error"
          );

          return;
        }

        message(
          newValue
            ? "Limite por aparelho ativado neste evento."
            : "Limite por aparelho desativado neste evento.",
          "success"
        );

        await loadEvents();
      }
    );
  });

  /* EXCLUIR EVENTO */

  document.querySelectorAll(
    "[data-delete]"
  ).forEach(button => {
    button.addEventListener(
      "click",
      async () => {
        const confirmation = confirm(
          "Excluir este evento e todas as presenças vinculadas?"
        );

        if (!confirmation) return;

        const { error } = await db
          .from("events")
          .delete()
          .eq("id", button.dataset.delete);

        if (error) {
          message(
            "Erro ao excluir: " +
              error.message,
            "error"
          );
        } else {
          message(
            "Evento excluído.",
            "success"
          );

          $("attendanceSection")
            .classList.add("hidden");

          $("attendanceCount").textContent = "0";

          attendanceCache = [];
          selectedEventId = null;

          await loadEvents();
        }
      }
    );
  });
}

/* CABEÇALHO DA TABELA */

function prepareAttendanceTable() {
  const table = $("attendanceRows")
    ?.closest("table");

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

  const [
    { data: event, error: eventError },
    { data, error }
  ] = await Promise.all([
    db
      .from("events")
      .select("name")
      .eq("id", eventId)
      .single(),

    db
      .from("attendance")
      .select("*")
      .eq("event_id", eventId)
      .order("created_at", {
        ascending: false
      })
  ]);

  if (eventError || error) {
    message(
      "Erro ao consultar presenças: " +
        (error || eventError).message,
      "error"
    );

    return;
  }

  attendanceCache = data || [];

  const summary =
    getDailySummary(attendanceCache);

  $("attendanceCount").textContent =
    attendanceCache.length;

  $("selectedEventLabel").textContent =
    event?.name || "";

  prepareAttendanceTable();

  $("attendanceRows").innerHTML =
    summary.map(attendance => `
      <tr>
        <td>
          ${escapeHtml(attendance.name)}
        </td>

        <td>
          ${escapeHtml(attendance.cpf || "—")}
        </td>

        <td>
          ${formatDate(attendance.date)}
        </td>

        <td>
          ${statusHtml(attendance.morning)}
        </td>

        <td>
          ${statusHtml(attendance.afternoon)}
        </td>
      </tr>
    `).join("") || `
      <tr>
        <td colspan="5">
          Nenhuma presença registrada.
        </td>
      </tr>
    `;

  $("attendanceSection")
    .classList.remove("hidden");

  const complete = summary.filter(
    attendance =>
      attendance.morning &&
      attendance.afternoon
  ).length;

  const pending = summary.filter(
    attendance =>
      !attendance.morning ||
      !attendance.afternoon
  ).length;

  message(
    `${attendanceCache.length} registros encontrados. ` +
    `${complete} participante(s) com os dois períodos completos; ` +
    `${pending} com pendência.`,
    "success"
  );
}

/* ATUALIZAÇÃO DO RAIO */

$("eventRadius").addEventListener(
  "input",
  () => {
    if (radiusCircle) {
      radiusCircle.setRadius(
        Number($("eventRadius").value) ||
          RADIUS_DEFAULT
      );
    }
  }
);

/* CRIAR EVENTO */

$("eventForm").addEventListener(
  "submit",
  async event => {
    event.preventDefault();

    if (
      selectedLat === null ||
      selectedLng === null
    ) {
      message(
        "Clique no mapa para marcar o local do evento.",
        "error"
      );

      return;
    }

    const payload = {
      name: $("eventName").value.trim(),
      event_date: $("eventDate").value,
      radius_m:
        Number($("eventRadius").value) ||
        RADIUS_DEFAULT,
      latitude: selectedLat,
      longitude: selectedLng,
      active: true,
      limit_by_device: false
    };

    const { error } = await db
      .from("events")
      .insert(payload);

    if (error) {
      message(
        "Não foi possível criar o evento: " +
          error.message,
        "error"
      );

      return;
    }

    message(
      "Evento criado com sucesso!",
      "success"
    );

    $("eventForm").reset();

    $("eventRadius").value =
      RADIUS_DEFAULT;

    selectedLat = null;
    selectedLng = null;

    if (marker) {
      map.removeLayer(marker);
      marker = null;
    }

    if (radiusCircle) {
      map.removeLayer(radiusCircle);
      radiusCircle = null;
    }

    $("latValue").textContent =
      "não definida";

    $("lngValue").textContent =
      "não definida";

    await loadEvents();
  }
);

/* EXPORTAR EXCEL */

$("exportButton").addEventListener(
  "click",
  () => {
    if (!attendanceCache.length) {
      message(
        "Não há presenças para exportar.",
        "error"
      );

      return;
    }

    const summary =
      getDailySummary(attendanceCache);

    const summaryRows = summary.map(
      attendance => ({
        "Nome completo": attendance.name,
        "CPF": attendance.cpf,
        "Data": formatDate(attendance.date),

        "Presença manhã":
          attendance.morning
            ? "Presente"
            : "Pendente",

        "Horário manhã":
          attendance.morning
            ? formatTime(
                attendance.morning.created_at
              )
            : "",

        "Presença tarde":
          attendance.afternoon
            ? "Presente"
            : "Pendente",

        "Horário tarde":
          attendance.afternoon
            ? formatTime(
                attendance.afternoon.created_at
              )
            : "",

        "Situação do dia":
          attendance.morning &&
          attendance.afternoon
            ? "Completo"
            : "Pendente"
      })
    );

    const detailRows = attendanceCache.map(
      attendance => ({
        "Nome completo": attendance.full_name,
        "CPF": attendance.cpf || "",

        "Data": formatDate(
          getAttendanceDate(attendance)
        ),

        "Período":
          getAttendancePeriod(attendance),

        "Data/hora":
          formatDateTime(attendance.created_at),

        "Latitude": attendance.latitude,
        "Longitude": attendance.longitude,

        "Precisão GPS (m)":
          attendance.accuracy_m,

        "Distância do local (m)":
          attendance.distance_m
      })
    );

    const workbook =
      XLSX.utils.book_new();

    const worksheetSummary =
      XLSX.utils.json_to_sheet(summaryRows);

    const worksheetDetails =
      XLSX.utils.json_to_sheet(detailRows);

    XLSX.utils.book_append_sheet(
      workbook,
      worksheetSummary,
      "Resumo diário"
    );

    XLSX.utils.book_append_sheet(
      workbook,
      worksheetDetails,
      "Registros detalhados"
    );

    XLSX.writeFile(
      workbook,
      "presencas_lacen.xlsx"
    );
  }
);

/* INICIALIZAÇÃO */

initMap();
loadEvents();
