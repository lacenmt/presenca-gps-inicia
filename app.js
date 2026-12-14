
/* PRESENÇA GPS — PÁGINA DOS PARTICIPANTES */

const SUPABASE_URL = "https://ulwcqpyddxihkjrzvmiw.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_rVdxIvTAH5fxVpcnAUUkjw_BtPYwEMP";

const RADIUS_DEFAULT = 1000;

const $ = (id) => document.getElementById(id);

const configured =
  SUPABASE_URL.startsWith("https://") &&
  !SUPABASE_ANON_KEY.startsWith("COLE_");

const db = configured
  ? window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY)
  : null;

let activeEvent = null;

function message(id, text, type = "") {
  const el = $(id);
  if (!el) return;
  el.textContent = text;
  el.className = "message " + type;
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, c => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  }[c]));
}

function getDeviceInfo() {
  const ua = navigator.userAgent || "";

  let device = "Dispositivo não identificado";
  let platform = "Não identificado";
  let browser = "Não identificado";

  if (/iPhone/i.test(ua)) {
    device = "iPhone";
    platform = "iOS";
  } else if (/iPad/i.test(ua)) {
    device = "iPad";
    platform = "iPadOS";
  } else if (/Android/i.test(ua)) {
    platform = "Android";

    const match = ua.match(/;\s*([^;)]+)\s+Build\//i);
    device = match ? match[1].trim() : "Android - modelo não identificado";
  } else if (/Windows/i.test(ua)) {
    platform = "Windows";
    device = "Computador Windows";
  } else if (/Macintosh|Mac OS X/i.test(ua)) {
    platform = "macOS";
    device = "Computador Apple";
  }

  if (/Edg\//i.test(ua)) browser = "Microsoft Edge";
  else if (/Chrome\//i.test(ua) && !/Edg\//i.test(ua)) browser = "Google Chrome";
  else if (/Firefox\//i.test(ua)) browser = "Mozilla Firefox";
  else if (/Safari\//i.test(ua) && !/Chrome\//i.test(ua)) browser = "Safari";

  return {
    device,
    platform,
    browser,
    userAgent: ua
  };
}


/* MOSTRAR EVENTO AUTOMATICAMENTE */

async function loadPublicEvents() {
  const select = $("eventSelect");

  if (!db) {
    message("participantMessage", "Não foi possível conectar ao Supabase.", "error");
    return;
  }

  message("participantMessage", "Carregando evento...");

  const { data, error } = await db
    .from("events")
    .select("id,name,event_date,radius_m")
    .eq("active", true)
    .order("event_date", { ascending: false })
    .limit(2);

  if (error) {
    activeEvent = null;
    message("participantMessage", "Erro ao carregar evento: " + error.message, "error");
    return;
  }

  if (!data || data.length === 0) {
    activeEvent = null;
    message("participantMessage", "Não existe nenhum evento ativo no momento.", "error");
    return;
  }

  if (data.length > 1) {
    activeEvent = null;
    message("participantMessage", "Há mais de um evento ativo. O administrador precisa deixar apenas um ativo.", "error");
    return;
  }

  activeEvent = data[0];

  // Esconde a seleção de evento, mantendo o elemento para compatibilidade.
  if (select) {
    select.value = activeEvent.id;
    select.style.display = "none";

    let eventLabel = $("activeEventLabel");

    if (!eventLabel) {
      eventLabel = document.createElement("div");
      eventLabel.id = "activeEventLabel";
      eventLabel.className = "active-event-label";
      select.parentNode.insertBefore(eventLabel, select);
    }

    eventLabel.innerHTML =
      "<strong>Evento:</strong> " + escapeHtml(activeEvent.name);
    eventLabel.style.display = "block";
  }

  message("participantMessage", "");
}

/* REGISTRO DE PRESENÇA */

if ($("attendanceForm")) {
  $("attendanceForm").addEventListener("submit", async e => {
    e.preventDefault();

    message("participantMessage", "");

    if (!db) {
      message("participantMessage", "Sistema não conectado ao Supabase.", "error");
      return;
    }

    // Busca novamente para garantir que o evento continua ativo.
    await loadPublicEvents();

    if (!activeEvent) {
      return;
    }

    const eventId = activeEvent.id;
    const name = $("fullName").value.trim();

    if (name.length < 5) {
      message("participantMessage", "Informe seu nome completo.", "error");
      return;
    }

    if (!navigator.geolocation) {
      message("participantMessage", "Este navegador não oferece geolocalização.", "error");
      return;
    }

    $("submitAttendance").disabled = true;
    $("locationStatus").textContent = "Obtendo localização...";

    navigator.geolocation.getCurrentPosition(
      async pos => {
        const { latitude, longitude, accuracy } = pos.coords;

        $("locationStatus").textContent =
          `Localização obtida (precisão aproximada de ${Math.round(accuracy)} m).`;

        const { data, error } = await db.rpc("register_attendance", {
          p_event_id: eventId,
          p_full_name: name,
          p_latitude: latitude,
          p_longitude: longitude,
          p_accuracy_m: accuracy
        });

        $("submitAttendance").disabled = false;

        if (error) {
          message("participantMessage", "Não foi possível registrar: " + error.message, "error");
          return;
        }

        if (!data?.ok) {
          message("participantMessage", data?.message || "Presença não autorizada.", "error");
          return;
        }


const device = getDeviceInfo();

const { error: deviceError } = await db.rpc("register_device_info", {
  p_event_id: eventId,
  p_full_name: name,
  p_device_label: device.device,
  p_platform: device.platform,
  p_browser: device.browser,
  p_user_agent: device.userAgent
});

if (deviceError) {
  console.error("Erro ao registrar dispositivo:", deviceError);
}

        
        message(
          "participantMessage",
          `Presença confirmada! Distância do local: ${Math.round(data.distance_m)} metros.`,
          "success"
        );

        $("attendanceForm").reset();
        $("locationStatus").textContent =
          "Sua localização será solicitada ao confirmar.";

        await loadPublicEvents();
      },

      err => {
        $("submitAttendance").disabled = false;

        const msg = err.code === 1
          ? "Você precisa permitir o acesso à localização para registrar presença."
          : "Não foi possível obter sua localização. Verifique o GPS e tente novamente.";

        $("locationStatus").textContent = "Localização não obtida.";
        message("participantMessage", msg, "error");
      },

      {
        enableHighAccuracy: true,
        timeout: 20000,
        maximumAge: 0
      }
    );
  });
}

/* INICIALIZAÇÃO */

loadPublicEvents();
