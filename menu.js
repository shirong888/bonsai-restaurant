
let menuItems = [];

const menuList = document.getElementById("menu-list");

const categoriesContainer =
    document.getElementById("categories");


// ---------- Load Menu ----------

async function loadMenu(){

    try{

        const { data, error } = await db
            .from("menu_items")
            .select("*")
            .eq("available", true)
            .order("id", { ascending: true });

        if(error){
            throw error;
        }

        menuItems = data || [];

        createCategories();
        displayMenu("Alle");

    } catch(error){

        console.error(error);

        menuList.textContent =
            "Die Speisekarte konnte nicht geladen werden.";

    }

}


// ---------- Categories ----------

function createCategories(){

    const categories = [
        "Alle",
        ...new Set(menuItems.map(item => item.category))
    ];

    categoriesContainer.replaceChildren();

    categories.forEach(category => {

        const button = document.createElement("button");

        button.className = "category-button";
        button.textContent = category;

        if(category === "Alle"){
            button.classList.add("active");
        }

        button.addEventListener("click", () => {

            document.querySelectorAll(".category-button")
                .forEach(btn => btn.classList.remove("active"));

            button.classList.add("active");

            displayMenu(category);

        });

        categoriesContainer.appendChild(button);

    });

}


// ---------- Display Menu ----------

function displayMenu(category){

    menuList.replaceChildren();

    const filteredItems = category === "Alle"
        ? menuItems
        : menuItems.filter(item => item.category === category);

    if(filteredItems.length === 0){

        menuList.textContent = "Keine Gerichte verfügbar.";

        return;

    }

    filteredItems.forEach(item => {

        const card = document.createElement("article");
        card.className = "menu-item";


        // ---------- Food Image ----------

        if(item.image_url){

            try{

                const imageURL = new URL(item.image_url);

                if(imageURL.protocol === "https:"){

                    const image = document.createElement("img");

                    image.className = "menu-image";
                    image.alt = item.name;
                    image.loading = "lazy";
                    image.referrerPolicy = "no-referrer";

                    image.addEventListener("error", () => {
                        image.remove();
                    });

                    image.src = imageURL.href;

                    card.appendChild(image);

                }

            } catch(error){

                console.warn("Ungültige Bild-URL:", item.name);

            }

        }


        // ---------- Card Content ----------

        const content = document.createElement("div");
        content.className = "menu-content";


        // Category

        const categoryLabel = document.createElement("div");

        categoryLabel.className = "menu-category";
        categoryLabel.textContent = item.category;


        // Dish Name

        const title = document.createElement("h3");

        title.textContent = item.name;


        // Description

        const description = document.createElement("p");

        description.className = "menu-description";
        description.textContent = item.description || "";


        // Price

        const price = document.createElement("div");

        price.className = "menu-price";

        price.textContent = Number(item.price)
            .toLocaleString("de-DE", {
                style: "currency",
                currency: "EUR"
            });


        content.append(
            categoryLabel,
            title,
            description,
            price
        );


        // ---------- Allergens ----------

        const allergens = document.createElement("details");

        allergens.className = "menu-allergens";

        const allergenTitle = document.createElement("summary");

        allergenTitle.textContent = "Allergeninformationen";

        const allergenText = document.createElement("p");

        allergenText.textContent = item.allergens?.trim()
            ? item.allergens
            : "Keine Angaben hinterlegt. Bitte fragen Sie das Personal.";

        allergens.append(
            allergenTitle,
            allergenText
        );

        content.appendChild(allergens);

        card.appendChild(content);

        menuList.appendChild(card);

    });

}


// ---------- Start ----------

loadMenu();
