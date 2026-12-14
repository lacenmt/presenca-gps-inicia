
/* PRESENÇA GPS — PÁGINA DOS PARTICIPANTES */

const SUPABASE_URL = "https://ulwcqpyddxihkjrzvmiw.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_rVdxIvTAH5fxVpcnAUUkjw_BtPYwEMP";
const RADIUS_DEFAULT = 1000;

const db = window.supabase.createClient(
  SUPABASE_URL,
  SUPABASE_ANON_KEY
);

const $ = id => document.getElementById(id);

/* MENSAGENS */

function showMessage(text, type = "") {
  const el =
    $("message") ||
    $("formMessage") ||
    $("attendanceMessage");

  if (el) {
    el.textContent = text;
    el.className = "message " + type;
  } else {
    alert(text);
  }
}

/* CPF */

function onlyDigits(value) {
  return String(value || "").replace(/\D/g, "");
}

function validCPF(value) {
  const cpf = onlyDigits(value);

  if (
    cpf.length !== 11 ||
    /^(\d)\1{10}$/.test(cpf)
  ) {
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

/* IDENTIFICAÇÃO DO APARELHO */

function getDeviceId() {
  const key = "presenca_gps_device_id_v1";

  let id = localStorage.getItem(key);

  if (!id) {
    id = (
      crypto?.randomUUID
        ? crypto.randomUUID()
        : "dev-" +
          Date.now() +
          "-" +
          Math.random().toString(36).slice(2)
    );

    localStorage.setItem(key, id);
  }

  return id;
}

/* INFORMAÇÕES DO DISPOSITIVO */

function getDeviceInfo() {
  return {
    user_agent: navigator.userAgent,
    platform:
      navigator.userAgentData?.platform ||
      navigator.platform ||
      "",
    language: navigator.language || "",
    screen_width: screen.width,
    screen_height: screen.height
  };
}

async function registerDeviceInfo(eventId) {
  try {
    await db.rpc("register_device_info", {
      p_event_id: eventId,
      ...getDeviceInfo()
    });
  } catch (error) {
    console.warn(
      "Informação do aparelho não registrada",
      error
    );
  }
}

/* CARREGAR EVENTO ATIVO */

async function loadPublicEvents() {
  const label = $("activeEventLabel");

  if (label) {
    label.textContent = "Carregando evento...";
  }

  const { data, error } = await db
    .from("events")
    .select("id,name,event_date,radius_m")
    .eq("active", true)
    .order("created_at", { ascending: false })
    .limit(2);

  if (error) {
    if (label) {
      label.textContent =
        "Não foi possível carregar o evento.";
    }

    showMessage(
      "Erro ao carregar evento: " + error.message,
      "error"
    );

    return null;
  }

  if (!data || data.length === 0) {
    if (label) {
      label.textContent =
        "Nenhum evento ativo no momento.";
    }

    return null;
  }

  if (data.length > 1) {
    if (label) {
      label.textContent =
        "Há mais de um evento ativo. Entre em contato com a organização.";
    }

    return null;
  }

  const event = data[0];

  window.activeAttendanceEvent = event;

  if (label) {
    label.textContent =
      `${event.name} · ` +
      new Date(
        event.event_date + "T12:00:00"
      ).toLocaleDateString("pt-BR");
  }

  return event;
}

/* LOCALIZAÇÃO GPS */

function getPosition() {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(
        new Error(
          "Este dispositivo não oferece localização."
        )
      );

      return;
    }

    navigator.geolocation.getCurrentPosition(
      resolve,
      reject,
      {
        enableHighAccuracy: true,
        timeout: 20000,
        maximumAge: 0
      }
    );
  });
}

function friendlyGeoError(error) {
  if (error.code === 1) {
    return "Autorize o acesso à localização do celular para registrar presença.";
  }

  if (error.code === 2) {
    return "Não foi possível obter sua localização. Verifique o GPS.";
  }

  if (error.code === 3) {
    return "A localização demorou demais. Tente novamente.";
  }

  return (
    error.message ||
    "Erro ao obter localização."
  );
}

/* REGISTRO DE PRESENÇA */

const form = $("attendanceForm");

if (form) {
  form.addEventListener("submit", async event => {
    event.preventDefault();

    const name =
      $("fullName")?.value.trim() ||
      $("full_name")?.value.trim() ||
      $("name")?.value.trim() ||
      "";

    const cpf = onlyDigits(
      $("cpf")?.value
    );

    if (name.length < 3) {
      showMessage(
        "Informe seu nome completo.",
        "error"
      );

      return;
    }

    if (!validCPF(cpf)) {
      showMessage(
        "Informe um CPF válido.",
        "error"
      );

      return;
    }

    const submit = form.querySelector(
      '[type="submit"]'
    );

    if (submit) {
      submit.disabled = true;
    }

    try {
      const ev = await loadPublicEvents();

      if (!ev) return;

      showMessage(
        "Obtendo localização do dispositivo..."
      );

      const position = await getPosition();

      const accuracy = Number(
        position.coords.accuracy
      );

      if (
        !Number.isFinite(accuracy) ||
        accuracy > 250
      ) {
        showMessage(
          `A precisão da localização está baixa (${Math.round(accuracy)} m). Tente novamente em local aberto.`,
          "error"
        );

        return;
      }

      /* IDENTIFICADOR DO APARELHO */

      const deviceId = getDeviceId();

      /* REGISTRO NO SUPABASE */

      const { data, error } = await db.rpc(
        "register_attendance",
        {
          p_event_id: ev.id,
          p_full_name: name,
          p_cpf: cpf,
          p_latitude: position.coords.latitude,
          p_longitude: position.coords.longitude,
          p_accuracy_m: accuracy,
          p_device_id: deviceId
        }
      );

      if (error) {
        showMessage(
          "Não foi possível registrar: " +
            error.message,
          "error"
        );

        return;
      }

      if (!data?.ok) {
        showMessage(
          data?.message ||
            "Registro não autorizado.",
          "error"
        );

        return;
      }

      showMessage(
        data.message ||
          `Presença registrada com sucesso! (${data.period || ""})`,
        "success"
      );

      /* REGISTRAR INFORMAÇÕES DO APARELHO */

      registerDeviceInfo(ev.id);

      form.reset();

    } catch (error) {
      console.error(error);

      showMessage(
        friendlyGeoError(error),
        "error"
      );

    } finally {
      if (submit) {
        submit.disabled = false;
      }
    }
  });
}

/* INICIALIZAÇÃO */

loadPublicEvents();
