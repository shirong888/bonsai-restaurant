
// ========================================
// BONSAI RESTAURANT
// Dynamic Homepage
// ========================================


// ---------- Load Restaurant Announcement ----------

async function loadAnnouncement(){

    const announcementSection =
        document.getElementById("announcement");

    const announcementText =
        document.getElementById("announcement-text");

    try{

        const { data, error } = await db
            .from("restaurant_settings")
            .select("announcement")
            .eq("id", 1)
            .single();

        if(error){

            throw error;

        }

        const message =
            (data?.announcement || "").trim();


        // Display announcement if text exists

        if(message){

            announcementText.textContent = message;

            announcementSection.hidden = false;

        } else {

            announcementText.textContent = "";

            announcementSection.hidden = true;

        }

    } catch(error){

        console.error(
            "Mitteilung konnte nicht geladen werden:",
            error
        );

        announcementText.textContent = "";

        announcementSection.hidden = true;

    }

}


// ---------- Start Homepage ----------

loadAnnouncement();
