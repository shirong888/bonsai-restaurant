let menuItems = [];

const menuList = document.getElementById("menu-list");

const categoriesContainer =
    document.getElementById("categories");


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

        const categoryLabel = document.createElement("div");
        categoryLabel.className = "menu-category";
        categoryLabel.textContent = item.category;

        const title = document.createElement("h3");
        title.textContent = item.name;

        const description = document.createElement("p");
        description.textContent = item.description || "";

        const price = document.createElement("div");
        price.className = "menu-price";

        price.textContent = Number(item.price)
            .toLocaleString("de-DE", {
                style: "currency",
                currency: "EUR"
            });

        card.append(
            categoryLabel,
            title,
            description,
            price
        );

        menuList.appendChild(card);

    });

}


loadMenu();
