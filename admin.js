
const $ = id => document.getElementById(id);

let ownerMenuItems = [];


// ---------- Messages ----------

function showMessage(id, message, error = false){

    const element = $(id);

    element.textContent = message;

    element.classList.toggle("error-message", error);

}


// ---------- Owner Authentication ----------

async function checkOwner(){

    $("dashboard").hidden = true;

    const { data: { user }, error } =
        await db.auth.getUser();

    if(error || !user){

        $("login-section").hidden = false;

        return false;

    }

    const { data, error: ownerError } = await db
        .from("owner_accounts")
        .select("user_id")
        .eq("user_id", user.id)
        .maybeSingle();

    if(ownerError || !data){

        await db.auth.signOut();

        $("login-section").hidden = false;

        showMessage(
            "login-message",
            "Kein Administratorzugang vorhanden.",
            true
        );

        return false;

    }

    $("login-section").hidden = true;
    $("dashboard").hidden = false;

    await Promise.all([
        loadAdminMenu(),
        loadSettings()
    ]);

    return true;

}


// ---------- Login ----------

$("login-form").addEventListener(
    "submit",
    async event => {

        event.preventDefault();

        const button = event.currentTarget
            .querySelector("button");

        button.disabled = true;

        showMessage(
            "login-message",
            "Anmeldung läuft..."
        );

        try{

            const { error } =
                await db.auth.signInWithPassword({

                    email: $("email").value.trim(),
                    password: $("password").value

                });

            if(error){

                showMessage(
                    "login-message",
                    "Anmeldung fehlgeschlagen.",
                    true
                );

                return;

            }

            $("password").value = "";

            await checkOwner();

        } catch(error){

            showMessage(
                "login-message",
                "Verbindungsfehler.",
                true
            );

        } finally{

            button.disabled = false;

        }

    }
);


// ---------- Logout ----------

$("logout-button").addEventListener(
    "click",
    async () => {

        const { error } = await db.auth.signOut();

        if(error){

            showMessage(
                "dashboard-message",
                "Abmeldung fehlgeschlagen.",
                true
            );

            return;

        }

        location.reload();

    }
);


// ---------- Dashboard Navigation ----------

document.querySelectorAll("[data-panel]")
    .forEach(button => {

        button.addEventListener("click", () => {

            document.querySelectorAll(".admin-panel")
                .forEach(panel => {

                    panel.hidden = true;

                });

            $(button.dataset.panel).hidden = false;

            showMessage("dashboard-message", "");

        });

    });


// ---------- Load Menu ----------

async function loadAdminMenu(){

    const { data, error } = await db
        .from("menu_items")
        .select("*")
        .order("id", { ascending: true });

    if(error){

        showMessage(
            "dashboard-message",
            "Speisekarte konnte nicht geladen werden.",
            true
        );

        return;

    }

    ownerMenuItems = data || [];

    renderAdminMenu();

}


// ---------- Render Menu ----------

function renderAdminMenu(){

    const list = $("admin-menu-list");

    list.replaceChildren();

    ownerMenuItems.forEach(item => {

        const card = document.createElement("article");
        card.className = "admin-menu-item";

        const title = document.createElement("h3");
        title.textContent = item.name;

        const category = document.createElement("p");
        category.textContent = item.category;

        const price = document.createElement("div");
        price.className = "admin-price";

        price.textContent = Number(item.price)
            .toLocaleString("de-DE", {
                style: "currency",
                currency: "EUR"
            });

        const status = document.createElement("p");

        status.textContent = item.available
            ? "Verfügbar"
            : "Nicht verfügbar";

        status.className = item.available
            ? "available-status"
            : "unavailable-status";

        const actions = document.createElement("div");
        actions.className = "admin-actions";


        // Edit button

        const edit = document.createElement("button");

        edit.textContent = "Bearbeiten";

        edit.addEventListener("click", () => {

            editItem(item);

        });


        // Availability button

        const toggle = document.createElement("button");

        toggle.className = "secondary-button";

        toggle.textContent = item.available
            ? "Deaktivieren"
            : "Aktivieren";

        toggle.addEventListener("click", async () => {

            toggle.disabled = true;

            await toggleAvailability(item);

            toggle.disabled = false;

        });


        // Delete button

        const remove = document.createElement("button");

        remove.className = "delete-button";
        remove.textContent = "Löschen";

        remove.addEventListener("click", async () => {

            await deleteItem(item);

        });

        actions.append(edit, toggle, remove);

        card.append(
            title,
            category,
            price,
            status,
            actions
        );

        list.appendChild(card);

    });

}


// ---------- Edit Existing Item ----------

function editItem(item){

    $("item-id").value = item.id;
    $("item-name").value = item.name;
    $("item-category").value = item.category;
    $("item-description").value = item.description || "";
    $("item-price").value = item.price;
    $("item-allergens").value = item.allergens || "";
    $("item-image").value = item.image_url || "";
    $("item-available").checked = item.available;

    $("form-title").textContent = "Gericht bearbeiten";

    $("menu-form").scrollIntoView({
        behavior: "smooth",
        block: "center"
    });

}


// ---------- Reset Form ----------

function resetMenuForm(){

    $("menu-form").reset();

    $("item-id").value = "";
    $("item-available").checked = true;

    $("form-title").textContent =
        "Neues Gericht hinzufügen";

}

$("cancel-edit").addEventListener(
    "click",
    resetMenuForm
);


// ---------- Save Menu Item ----------

$("menu-form").addEventListener(
    "submit",
    async event => {

        event.preventDefault();

        const button = event.currentTarget
            .querySelector('button[type="submit"]');

        button.disabled = true;

        try{

            const id = $("item-id").value;

            const item = {

                name: $("item-name").value.trim(),

                category: $("item-category").value.trim(),

                description: $("item-description").value.trim(),

                price: Number($("item-price").value),

                allergens: $("item-allergens").value.trim(),

                image_url: $("item-image").value.trim() || null,

                available: $("item-available").checked

            };

            let result;

            if(id){

                result = await db
                    .from("menu_items")
                    .update(item)
                    .eq("id", id)
                    .select("id")
                    .single();

            } else {

                result = await db
                    .from("menu_items")
                    .insert(item)
                    .select("id")
                    .single();

            }

            if(result.error){

                throw result.error;

            }

            resetMenuForm();

            await loadAdminMenu();

            showMessage(
                "dashboard-message",
                "Gericht erfolgreich gespeichert."
            );

        } catch(error){

            console.error(error);

            showMessage(
                "dashboard-message",
                "Speichern fehlgeschlagen.",
                true
            );

        } finally{

            button.disabled = false;

        }

    }
);


// ---------- Change Availability ----------

async function toggleAvailability(item){

    const { error } = await db
        .from("menu_items")
        .update({
            available: !item.available
        })
        .eq("id", item.id)
        .select("id")
        .single();

    if(error){

        showMessage(
            "dashboard-message",
            "Änderung fehlgeschlagen.",
            true
        );

        return;

    }

    await loadAdminMenu();

    showMessage(
        "dashboard-message",
        "Verfügbarkeit aktualisiert."
    );

}


// ---------- Delete Item ----------

async function deleteItem(item){

    const confirmed = confirm(
        item.name + " wirklich löschen?"
    );

    if(!confirmed){

        return;

    }

    const { error } = await db
        .from("menu_items")
        .delete()
        .eq("id", item.id)
        .select("id")
        .single();

    if(error){

        showMessage(
            "dashboard-message",
            "Löschen fehlgeschlagen.",
            true
        );

        return;

    }

    resetMenuForm();

    await loadAdminMenu();

    showMessage(
        "dashboard-message",
        "Gericht gelöscht."
    );

}


// ---------- Load Restaurant Settings ----------

async function loadSettings(){

    const { data, error } = await db
        .from("restaurant_settings")
        .select("*")
        .eq("id", 1)
        .single();

    if(error){

        showMessage(
            "dashboard-message",
            "Restaurantdaten konnten nicht geladen werden.",
            true
        );

        return;

    }

    $("restaurant-name").value =
        data.restaurant_name || "";

    $("restaurant-slogan").value =
        data.slogan || "";

    $("restaurant-phone").value =
        data.phone || "";

    $("restaurant-address").value =
        data.address || "";

    $("restaurant-hours").value =
        data.opening_hours || "";

    $("restaurant-announcement").value =
        data.announcement || "";

}


// ---------- Save Restaurant Settings ----------

$("settings-form").addEventListener(
    "submit",
    async event => {

        event.preventDefault();

        const button = event.currentTarget
            .querySelector("button");

        button.disabled = true;

        try{

            const { error } = await db
                .from("restaurant_settings")
                .update({

                    restaurant_name:
                        $("restaurant-name").value.trim(),

                    slogan:
                        $("restaurant-slogan").value.trim(),

                    phone:
                        $("restaurant-phone").value.trim(),

                    address:
                        $("restaurant-address").value.trim(),

                    opening_hours:
                        $("restaurant-hours").value.trim(),

                    announcement:
                        $("restaurant-announcement").value.trim()

                })
                .eq("id", 1)
                .select("id")
                .single();

            if(error){

                throw error;

            }

            showMessage(
                "dashboard-message",
                "Restaurantdaten erfolgreich gespeichert."
            );

        } catch(error){

            showMessage(
                "dashboard-message",
                "Speichern fehlgeschlagen.",
                true
            );

        } finally{

            button.disabled = false;

        }

    }
);


// ---------- Start Administration ----------

checkOwner().catch(error => {

    console.error(error);

    $("dashboard").hidden = true;
    $("login-section").hidden = false;

    showMessage(
        "login-message",
        "Verbindung fehlgeschlagen.",
        true
    );

});
