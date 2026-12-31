(() => {
  "use strict";

  const $ = id => document.getElementById(id);

  const el = (tag, cls = "", text = "") => {
    const node = document.createElement(tag);
    node.className = cls;
    node.textContent = text;
    return node;
  };

  const dateFormat = new Intl.DateTimeFormat("de-DE", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Europe/Berlin"
  });

  let owner = false,
      busy = false,
      loading = false,
      timer = null,
      generation = 0;

  let viewRevision = 0,
      refreshAgain = false,
      lastQueryKey = "";

  const reservationView = $("reservation-view");

  function reservationQuery(view, day) {

    let query = db.from("bonsai_reservations")
      .select("id,test_name,reservation_date,reservation_time,guests,status,created_at,test_email_state");

    if (view === "today") {
      query = BonsaiDaily.filterToday(query, day);
    }

    if (view === "upcoming") {
      return query
        .gte("reservation_date", day.date)
        .in("status", ["pending", "accepted"])
        .order("reservation_date")
        .order("reservation_time")
        .limit(100);
    }

    if (view === "open") {
      query = query.eq("status", "pending");
    }

    return query.order("id", {
      ascending: false
    }).limit(100);
  }

  function reservationHint(view, day) {

    if (view === "today")
      return "Heute eingegangen · " + day.label +
        " · Automatischer Tageswechsel um 00:00 Uhr (Dresden).";

    if (view === "upcoming")
      return "Heutige und zukünftige Termine, auch aus früheren Tagen (max. 100).";

    if (view === "open")
      return "Alle offenen Testanfragen, auch aus früheren Tagen (max. 100).";

    return "Verlauf · Neueste 100 gespeicherte Testanfragen.";
  }

  reservationView.value = "today";

  reservationView.addEventListener("change", () => {

    viewRevision++;

    $("reservation-list").replaceChildren();

    $("reservation-view-hint").textContent =
      reservationHint(
        reservationView.value,
        BonsaiDaily.today()
      );

    refresh();
  });

  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) refresh();
  });

  function notify(text, error = false, id = "status-message") {

    $(id).textContent = text;

    $(id).className = error
      ? "error-text"
      : "success-text";
  }

  function loginView() {

    generation++;
    owner = false;
    busy = false;
    loading = false;

    clearInterval(timer);

    $("dashboard").hidden = true;
    $("login-section").hidden = false;
    $("startup-message").hidden = true;

    $("reservation-list").replaceChildren();

    $("config-status").textContent = "";
    $("enabled").checked = false;
    $("enabled").disabled = true;
    $("save-config").disabled = true;

    notify("");
  }

  async function checkOwner() {

    const { data, error } = await db.auth.getUser();

    if (error || !data?.user) {
      loginView();
      return;
    }

    const allowed = await db
      .from("owner_accounts")
      .select("user_id")
      .eq("user_id", data.user.id)
      .maybeSingle();

    if (allowed.error || !allowed.data) {

      await db.auth.signOut();

      loginView();

      notify(
        "Kein Inhaberzugang vorhanden.",
        true,
        "login-message"
      );

      return;
    }

    generation++;
    owner = true;

    $("login-section").hidden = true;
    $("dashboard").hidden = false;
    $("startup-message").hidden = true;

    await loadConfig();
    await refresh();

    clearInterval(timer);

    if (owner) {
      timer = setInterval(() => {
        if (!document.hidden) refresh();
      }, 8000);
    }
  }

  async function loadConfig() {

    const current = generation;

    const { data, error } = await db
      .from("bonsai_reservation_config")
      .select("enabled")
      .eq("id", 1)
      .single();

    if (!owner || current !== generation) return;

    if (error) {

      notify(
        "Freigabe konnte nicht geladen werden: " +
        error.message,
        true
      );

      return;
    }

    $("enabled").checked = data.enabled;
    $("enabled").disabled = false;
    $("save-config").disabled = false;

    $("config-status").textContent = data.enabled
      ? "Testreservierungen sind aktiv."
      : "Testreservierungen sind deaktiviert.";
  }

  async function rpc(name, args) {

    if (!owner) {
      throw new Error("Nicht angemeldet.");
    }

    const { data, error } = await db.rpc(name, args);

    if (error) throw error;

    if (!data?.ok) {
      throw new Error(
        data?.message || "Aktion fehlgeschlagen."
      );
    }

    return data;
  }


  // ================= EMAIL FUNCTION =================

  async function sendTestEmail(id) {

    if (!owner) {
      return {
        ok: false,
        message: "Nicht angemeldet."
      };
    }

    try {

      const reservationId = Number(id);

      if (
        !Number.isSafeInteger(reservationId) ||
        reservationId < 1
      ) {
        return {
          ok: false,
          message: "Ungültige Reservierungsnummer."
        };
      }

      let timeout;
      let result;

      try {

        result = await Promise.race([

          db.functions.invoke("hyper-handler", {
            body: {
              reservation_id: reservationId
            }
          }),

          new Promise((_, reject) => {
            timeout = setTimeout(
              () => reject(new Error("timeout")),
              30000
            );
          })

        ]);

      } finally {
        clearTimeout(timeout);
      }

      const { data, error } = result;

      if (error) {
        return {
          ok: false,
          message:
            "Test-E-Mail-Funktion nicht erreichbar. Bitte Edge Function und Secrets prüfen."
        };
      }

      if (!data || typeof data.ok !== "boolean") {
        return {
          ok: false,
          message:
            "Unbekannte Antwort der Test-E-Mail-Funktion."
        };
      }

      return {
        ok: data.ok,
        message:
          data.message || "Unbekannter Versandstatus."
      };

    } catch {

      return {
        ok: false,
        message:
          "Test-E-Mail-Versand momentan nicht möglich."
      };
    }
  }


  // ================= LOGIN =================

  $("login-form").addEventListener("submit", async e => {

    e.preventDefault();

    const button = e.currentTarget.querySelector("button");

    button.disabled = true;

    try {

      const { error } = await db.auth.signInWithPassword({
        email: $("email").value.trim(),
        password: $("password").value
      });

      if (error) throw error;

      $("password").value = "";

      await checkOwner();

    } catch (error) {

      console.error(error);

      notify(
        "Anmeldung fehlgeschlagen.",
        true,
        "login-message"
      );

    } finally {
      button.disabled = false;
    }
  });


  // ================= LOGOUT =================

  $("logout").onclick = async () => {

    try {

      const { error } = await db.auth.signOut();

      if (error) throw error;

      loginView();

      notify("Abgemeldet.", false, "login-message");

    } catch (error) {

      notify("Abmeldung fehlgeschlagen.", true);
    }
  };


  // ================= ADMIN ACTIONS =================

  async function action(work) {

    if (!owner || busy) return;

    busy = true;

    const current = generation;

    try {

      await work(current);

    } catch (error) {

      if (owner && current === generation) {
        notify(
          error.message || "Aktion fehlgeschlagen.",
          true
        );
      }

    } finally {

      if (current === generation) {
        busy = false;
        await refresh();
      }
    }
  }


  // ================= RESERVATION SETTINGS =================

  $("config-form").addEventListener("submit", e => {

    e.preventDefault();

    action(async current => {

      $("save-config").disabled = true;

      try {

        await rpc("bonsai_set_reservation_enabled", {
          p_enabled: $("enabled").checked
        });

        if (owner && current === generation) {

          await loadConfig();

          notify("Reservierungsfreigabe gespeichert.");
        }

      } finally {

        if (owner && current === generation) {
          $("save-config").disabled = false;
        }
      }
    });
  });

  $("refresh").onclick = refresh;


  // ================= REFRESH RESERVATIONS =================

  async function refresh() {

    if (!owner) return;

    if (busy || loading) {
      refreshAgain = true;
      return;
    }

    loading = true;

    const current = generation;
    const revision = viewRevision;
    const view = reservationView.value;
    const day = BonsaiDaily.today();

    const queryKey = view + ":" +
      (
        (view === "today" || view === "upcoming")
          ? day.date
          : ""
      );

    if (queryKey !== lastQueryKey) {

      lastQueryKey = queryKey;

      $("reservation-list").replaceChildren(
        el("p", "", "Wird geladen …")
      );
    }

    $("reservation-view-hint").textContent =
      reservationHint(view, day);

    try {

      const { data, error } =
        await reservationQuery(view, day);

      if (!owner || current !== generation) return;

      if (error) throw error;

      if (
        viewRevision !== revision ||
        (
          (view === "today" || view === "upcoming") &&
          BonsaiDaily.today().date !== day.date
        )
      ) {
        refreshAgain = true;
        return;
      }

      render(data || []);

    } catch (error) {

      if (owner && current === generation) {

        if (
          revision === viewRevision &&
          queryKey === lastQueryKey
        ) {

          $("reservation-list").replaceChildren(
            el(
              "p",
              "",
              "Reservierungsliste momentan nicht abrufbar."
            )
          );
        }

        notify(
          "Aktualisierung fehlgeschlagen: " +
          error.message,
          true
        );
      }

    } finally {

      if (current === generation) {

        loading = false;

        if (refreshAgain) {
          refreshAgain = false;
          refresh();
        }
      }
    }
  }


  // ================= DISPLAY RESERVATIONS =================

  function render(rows) {

    const list = $("reservation-list");

    list.replaceChildren();

    if (!rows.length) {

      list.append(
        el(
          "p",
          "",
          reservationView.value === "today"
            ? "Heute noch keine Testreservierungen."
            : "Keine Testreservierungen in dieser Ansicht."
        )
      );

      return;
    }

    const labels = {
      pending: "Wartet auf Freigabe",
      accepted: "Angenommen (Test)",
      declined: "Abgelehnt (Test)"
    };

    for (const row of rows) {

      const entry = el(
        "article",
        "order-entry " +
        (row.status === "pending" ? "pending" : "")
      );

      const day = row.reservation_date
        .split("-")
        .reverse()
        .join(".");

      entry.append(

        el("h4", "", "Testanfrage #" + row.id),

        el(
          "div",
          "summary",
          labels[row.status] || row.status
        ),

        el(
          "p",
          "",
          "Testname: " +
          (row.test_name || "Testkunde")
        ),

        el(
          "p",
          "",
          day + " · " +
          row.reservation_time.slice(0, 5) +
          " Uhr · " +
          row.guests + " " +
          (row.guests === 1 ? "Person" : "Personen")
        ),

        el(
          "div",
          "meta",
          "Eingegangen: " +
          dateFormat.format(new Date(row.created_at))
        )
      );


      // ================= ACCEPT / DECLINE =================

      if (row.status === "pending") {

        const actions = el("div", "actions");

        for (const [newStatus, label, cls] of [
          ["accepted", "Annehmen", "primary"],
          ["declined", "Ablehnen", "danger"]
        ]) {

          const button = el("button", cls, label);

          button.type = "button";

          button.onclick = () => {

            action(async current => {

              await rpc(
                "bonsai_set_reservation_status",
                {
                  p_id: row.id,
                  p_status: newStatus
                }
              );

              if (owner && current === generation) {

                notify(
                  "Testanfrage #" + row.id +
                  " aktualisiert. Test-E-Mail wird versendet …"
                );

                const result =
                  await sendTestEmail(row.id);

                if (owner && current === generation) {

                  notify(
                    "Testanfrage #" + row.id +
                    " aktualisiert. " + result.message,
                    !result.ok
                  );
                }
              }
            });
          };

          actions.append(button);
        }

        entry.append(actions);
      }


      // ================= EMAIL STATUS =================

      if (row.status !== "pending") {

        const emailLabels = {
          none: "Keine Test-E-Mail vorgemerkt",
          queued: "Versand ausstehend",
          sending: "Versand in Arbeit",
          sent: "Vom Maildienst angenommen",
          failed: "Versand fehlgeschlagen",
          expired: "Testversand abgelaufen"
        };

        entry.append(
          el(
            "p",
            "meta",
            "Test-E-Mail: " +
            (
              emailLabels[row.test_email_state] ||
              "Unbekannt"
            )
          )
        );


        // ================= RETRY EMAIL =================

        if (
          ["queued", "sending", "failed"]
            .includes(row.test_email_state)
        ) {

          const retry = el(
            "button",
            "secondary",
            "Test-E-Mail erneut versuchen"
          );

          retry.type = "button";

          retry.onclick = () => action(
            async current => {

              notify("Test-E-Mail wird versendet …");

              const result =
                await sendTestEmail(row.id);

              if (owner && current === generation) {

                notify(
                  result.message,
                  !result.ok
                );
              }
            }
          );

          const actions = el("div", "actions");

          actions.append(retry);

          entry.append(actions);
        }
      }

      list.append(entry);
    }
  }


  // ================= INITIALIZATION =================

  if (typeof db === "undefined") {

    loginView();

    notify(
      "Supabase konnte nicht geladen werden.",
      true,
      "login-message"
    );

    return;
  }

  checkOwner().catch(error => {

    console.error(error);

    loginView();

    notify(
      "Verbindung fehlgeschlagen.",
      true,
      "login-message"
    );
  });

})();
