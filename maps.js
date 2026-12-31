(() => {
    "use strict";
    const toggle = document.getElementById("bonsai-map-toggle");
    const panel = document.getElementById("bonsai-map-frame");
    if (!toggle || !panel) return;

    // Official iframe URL generated using Google Maps > Teilen > Karten einbetten.
    // No iframe or external map request is created before the visitor clicks.
    const mapUrl = "https://www.google.com/maps/embed?pb=!1m18!1m12!1m3!1d2508.954325978252!2d13.748774699999998!3d51.0354643!2m3!1f0!2f0!3f0!3m2!1i1024!2i768!4f13.1!3m3!1m2!1s0x4709c5174ffcad01%3A0x2a44e48c02935b1b!2sCompasia%20(Bonsai)%20%26%20Sushibar%20Restaurant!5e0!3m2!1sde!2sde!4v1798718575884!5m2!1sde!2sde";

    let loaded = false;
    toggle.hidden = false;
    toggle.addEventListener("click", () => {
        if (loaded) {
            panel.replaceChildren();
            panel.hidden = true;
            loaded = false;
        } else {
            const frame = document.createElement("iframe");
            frame.title = "Google Maps – Standort des Restaurant Bonsai in Dresden";
            frame.setAttribute("allowfullscreen", "");
            frame.referrerPolicy = "strict-origin-when-cross-origin";
            frame.src = mapUrl;
            panel.replaceChildren(frame);
            panel.hidden = false;
            loaded = true;
        }

        toggle.setAttribute("aria-expanded", String(loaded));
        toggle.textContent = loaded ? "Karte ausblenden" : "Interaktive Karte anzeigen";
    });
})();
