
/* PRESENÇA GPS — PARTICIPANTES */

const SUPABASE_URL = "https://ulwcqpyddxihkjrzvmiw.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_rVdxIvTAH5fxVpcnAUUkjw_BtPYwEMP";

const RADIUS_DEFAULT = 1000;

const $ = id => document.getElementById(id);

const db = window.supabase.createClient(
  SUPABASE_URL,
  SUPABASE_ANON_KEY
);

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

/* CPF: MÁSCARA E VALIDAÇÃO */

function formatCPF(value) {
  return value
    .replace(/\D/g, "")
    .slice(0, 11)
    .replace(/(\d{3})(\d)/, "$1.$2")
    .replace(/(\d{3})(\d)/, "$1.$2")
    .replace(/(\d{3})(\d{1,2})$/, "$1-$2");
}

function validCPF(value) {
  const cpf = value.replace(/\D/g, "");

  if (cpf.length !== 11 || /^(\d)\1{10}$/.test(cpf)) {
    return false;
  }

  let sum = 0;

  for (let i = 0; i < 9; i++) {
    sum += Number(cpf[i]) * (10 - i);
  }

  let digit = (sum * 10) % 11;
  if (digit === 10) digit = 0;

  if (digit !== Number(cpf[9])) return false;

  sum = 0;

  for (let i = 0; i < 10; i++) {
    sum += Number(cpf[i]) * (11 - i);
  }

  digit = (sum * 10) % 11;
  if (digit === 10) digit = 0;

  return digit === Number(cpf[10]);
}

if ($("cpf")) {
  $("cpf").addEventListener("input", e => {
    e.target.value = formatCPF(e.target.value);
  });
}

/* IDENTIFICAÇÃO DO DISPOSITIVO */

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
  else if (/Chrome\//i.test(ua)) browser = "Google Chrome";
  else if (/Firefox\//i.test(ua)) browser = "Mozilla Firefox";
  else if (/Safari\//i.test(ua)) browser = "Safari";

  return {
    device,
    platform,
    browser,
    userAgent: ua
  };
}

/* MOSTRAR EVENTO ATIVO */

async function loadPublicEvents() {
  if (!db) {
    message("participantMessage", "Sistema não conectado ao Supabase.", "error");
    return;
  }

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
    message("participantMessage", "Não existe evento ativo no momento.", "error");
    return;
  }

  if (data.length > 1) {
    activeEvent = null;
    message("participantMessage", "Há mais de um evento ativo. O administrador precisa deixar apenas um ativo.", "error");
    return;
  }

  activeEvent = data[0];

  // Exibe o evento automaticamente, sem seletor.
  let label = $("activeEventLabel");

  if (!label) {
    label = document.createElement("div");
    label.id = "activeEventLabel";
    label.className = "active-event-label";

    const form = $("attendanceForm");
    const firstField = $("fullName");

    if (form && firstField) {
      form.insertBefore(label, firstField);
    }
  }

  if (label) {
    label.innerHTML = "<strong>Evento:</strong> " + escapeHtml(activeEvent.name);
    label.style.display = "block";
  }
}

/* REGISTRAR PRESENÇA */

if ($("attendanceForm")) {
  $("attendanceForm").addEventListener("submit", async e => {
    e.preventDefault();

    message("participantMessage", "");

    if (!activeEvent) {
      await loadPublicEvents();
      if (!activeEvent) return;
    }

    const name = $("fullName").value.trim();
    const cpf = $("cpf").value.replace(/\D/g, "");

    if (name.length < 5) {
      message("participantMessage", "Informe seu nome completo.", "error");
      return;
    }

    if (!validCPF(cpf)) {
      message("participantMessage", "CPF inválido. Confira os números digitados.", "error");
      $("cpf").focus();
      return;
    }

    if (!navigator.geolocation) {
      message("participantMessage", "Este navegador não oferece geolocalização.", "error");
      return;
    }

    const button = $("submitAttendance");

    button.disabled = true;
    button.textContent = "Registrando presença...";
    $("locationStatus").textContent = "Obtendo localização...";

    navigator.geolocation.getCurrentPosition(
      async pos => {
        try {
          const { latitude, longitude, accuracy } = pos.coords;

          $("locationStatus").textContent =
            `Localização obtida. Precisão aproximada: ${Math.round(accuracy)} m.`;

          // Confirma que ainda existe somente um evento ativo.
          await loadPublicEvents();

          if (!activeEvent) return;

          const eventId = activeEvent.id;

          const { data, error } = await db.rpc("register_attendance", {
            p_event_id: eventId,
            p_full_name: name,
            p_cpf: cpf,
            p_latitude: latitude,
            p_longitude: longitude,
            p_accuracy_m: accuracy
          });

          if (error) {
            message("participantMessage", "Não foi possível registrar: " + error.message, "error");
            return;
          }

          if (!data?.ok) {
            message("participantMessage", data?.message || "Presença não autorizada.", "error");
            return;
          }

          // Registra os dados técnicos do aparelho.
          // Mostra a confirmação imediatamente.
message(
  "participantMessage",
  `Presença registrada com sucesso! Distância do local: ${Math.round(data.distance_m)} metros.`,
  "success"
);

// Registra os dados do aparelho em segundo plano.
const device = getDeviceInfo();

db.rpc("register_device_info", {
  p_event_id: eventId,
  p_full_name: name,
  p_device_label: device.device,
  p_platform: device.platform,
  p_browser: device.browser,
  p_user_agent: device.userAgent
}).then(({ error }) => {
  if (error) {
    console.error("Erro ao registrar dispositivo:", error);
  }
});

          // Confirmação visível.
          message(
            "participantMessage",
            "PRESENÇA REGISTRADA COM SUCESSO! Obrigado, " + name + ".",
            "success"
          );

          $("attendanceForm").reset();

          $("locationStatus").textContent =
            "Sua localização será solicitada ao confirmar.";

        } catch (err) {
          console.error(err);
          message("participantMessage", "Ocorreu um erro inesperado. Tente novamente.", "error");
        } finally {
          button.disabled = false;
          button.textContent = "Obter localização e registrar presença";
        }
      },

      err => {
        button.disabled = false;
        button.textContent = "Obter localização e registrar presença";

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
