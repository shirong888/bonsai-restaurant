const loaderStyle = document.createElement("style");

loaderStyle.textContent = `
    #bonsai-loader {
        position: fixed;
        inset: 0;
        background: #f8f6f2;
        z-index: 99999;
        display: flex;
        justify-content: center;
        align-items: center;
    }

    #bonsai-loader[hidden] {
        display: none;
    }

    .loader-flower {
        font-size: 65px;
        line-height: 1;
        animation: bonsaiSpin 0.9s linear infinite;
    }

    @keyframes bonsaiSpin {
        from {
            transform: rotate(0deg);
        }

        to {
            transform: rotate(360deg);
        }
    }

    @media (prefers-reduced-motion: reduce) {
        .loader-flower {
            animation: none;
        }
    }
`;

document.head.appendChild(loaderStyle);

const loader = document.createElement("div");

loader.id = "bonsai-loader";
loader.hidden = true;
loader.setAttribute("role", "status");
loader.setAttribute("aria-label", "Seite wird geladen");

loader.innerHTML = `
    <span class="loader-flower">🌸</span>
`;

document.body.appendChild(loader);

let navigationTimer;

document.addEventListener("click", function(event) {

    const link = event.target.closest("a[href]");

    if (!link || event.defaultPrevented) return;

    if (
        event.button !== 0 ||
        event.ctrlKey ||
        event.metaKey ||
        event.shiftKey ||
        event.altKey
    ) return;

    if (link.target && link.target !== "_self") return;

    if (link.hasAttribute("download")) return;

    const url = new URL(link.href, window.location.href);

    if (url.origin !== window.location.origin) return;

    if (
        url.pathname === window.location.pathname &&
        url.search === window.location.search
    ) return;

    if (/\.[^/]+$/.test(url.pathname) &&
        !/\.html?$/i.test(url.pathname)) return;

    event.preventDefault();

    if (!loader.hidden) return;

    loader.hidden = false;

    navigationTimer = setTimeout(function() {
        window.location.assign(url.href);
    }, 700);

});

window.addEventListener("pageshow", function() {

    clearTimeout(navigationTimer);

    loader.hidden = true;

});
