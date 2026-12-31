(() => {
    "use strict";

    if (document.getElementById("bonsai-music-toggle")) return;

    const musicURL = new URL(
        "background-music.mp3",
        document.currentScript.src
    ).href;

    const enabledKey = "bonsai-music-enabled";
    const timeKey = "bonsai-music-time";

    function read(key) {
        try {
            return sessionStorage.getItem(key);
        } catch (_) {
            return null;
        }
    }

    function write(key, value) {
        try {
            sessionStorage.setItem(key, String(value));
        } catch (_) {}
    }

    // ================= BUTTON DESIGN =================

    const style = document.createElement("style");

    style.textContent = `
        #bonsai-music-toggle {
            position: fixed;
            left: 18px;
            bottom: 18px;
            bottom: max(18px, env(safe-area-inset-bottom));
            z-index: 9000;
            border: 1px solid #dfe5d8;
            border-radius: 30px;
            padding: 11px 17px;
            background: #f8f6f2;
            color: #405638;
            font: 600 14px/1.35 Arial, Helvetica, sans-serif;
            cursor: pointer;
            box-shadow: 0 4px 18px rgba(0,0,0,.10);
        }

        #bonsai-music-toggle[aria-pressed="true"] {
            background: #6E8B5B;
            color: #ffffff;
        }

        #bonsai-music-toggle:focus-visible {
            outline: 3px solid #567046;
            outline-offset: 3px;
        }
    `;

    document.head.appendChild(style);

    // ================= AUDIO SETTINGS =================

    const audio = new Audio();

    audio.loop = true;
    audio.preload = "none";
    audio.volume = 0.18;

    // ================= MUSIC BUTTON =================

    const button = document.createElement("button");

    button.id = "bonsai-music-toggle";
    button.type = "button";

    document.body.appendChild(button);

    let pending = false;
    let attempt = 0;

    function update(message) {

        const playing = !audio.paused && !pending;

        button.setAttribute(
            "aria-pressed",
            String(playing)
        );

        button.textContent = message || (
            pending ? "♫ Laden…"
            : playing ? "♫ Musik aus"
            : "♫ Musik an"
        );

        button.setAttribute(
            "aria-label",
            pending || playing
                ? "Hintergrundmusik ausschalten"
                : "Hintergrundmusik einschalten"
        );
    }

    // ================= SAVE PLAYBACK POSITION =================

    function rememberTime() {

        if (
            audio.src &&
            Number.isFinite(audio.currentTime)
        ) {
            write(timeKey, audio.currentTime);
        }

    }

    audio.addEventListener("loadedmetadata", () => {

        const saved = Number(read(timeKey));

        if (
            Number.isFinite(audio.duration) &&
            audio.duration > 0 &&
            Number.isFinite(saved) &&
            saved > 0
        ) {
            audio.currentTime = saved % audio.duration;
        }

    });

    // ================= START MUSIC =================

    async function startMusic() {

        const thisAttempt = ++attempt;

        pending = true;

        update();

        if (!audio.src) {
            audio.src = musicURL;
        }

        try {

            await audio.play();

            if (thisAttempt !== attempt) return;

            pending = false;

            write(enabledKey, "1");

            update();

        } catch (error) {

            if (thisAttempt !== attempt) return;

            pending = false;

            write(enabledKey, "0");

            update(
                error.name === "NotAllowedError"
                    ? "♫ Musik an"
                    : "♫ Musik nicht verfügbar"
            );

        }

    }

    // ================= STOP MUSIC =================

    function stopMusic() {

        ++attempt;

        pending = false;

        rememberTime();

        audio.pause();

        write(enabledKey, "0");

        update();

    }

    // ================= BUTTON INTERACTION =================

    button.addEventListener("click", () => {

        if (pending || !audio.paused) {

            stopMusic();

        } else {

            startMusic();

        }

    });

    audio.addEventListener("playing", () => {

        if (!pending) update();

    });

    window.addEventListener("pagehide", rememberTime);

    window.addEventListener("pageshow", (event) => {

        if (event.persisted) {

            if (
                read(enabledKey) === "1" &&
                audio.paused
            ) {

                startMusic();

            } else if (
                read(enabledKey) !== "1" &&
                !audio.paused
            ) {

                stopMusic();

            } else {

                update();

            }

        }

    });

    // ================= INITIALIZE =================

    update();

    if (read(enabledKey) === "1") {
        startMusic();
    }

})();
