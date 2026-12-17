/* Kerflet docs prototype interactions. No build step, no dependencies. */

(function () {
  "use strict";

  var root = document.documentElement;
  var THEME_KEY = "kerflet-site-theme";

  function readTheme() {
    try {
      return localStorage.getItem(THEME_KEY) || localStorage.getItem("kerflet-prototype-theme");
    } catch {
      return null;
    }
  }

  function saveTheme(value) {
    try {
      localStorage.setItem(THEME_KEY, value);
    } catch {
      /* storage blocked; theme still applies for this page */
    }
  }

  function applyTheme(value) {
    if (value === "dark") root.setAttribute("data-theme", "dark");
    else root.removeAttribute("data-theme");
    var button = document.querySelector("[data-theme-toggle]");
    if (button) {
      var dark = value === "dark";
      button.setAttribute("aria-label", dark ? "Switch to light theme" : "Switch to dark theme");
      button.setAttribute("title", dark ? "Light theme" : "Dark theme");
      button.setAttribute("aria-pressed", dark ? "true" : "false");
    }
  }

  applyTheme(readTheme() === "dark" ? "dark" : "light");

  document.addEventListener("click", function (event) {
    var themeButton = event.target.closest("[data-theme-toggle]");
    if (themeButton) {
      var next = root.getAttribute("data-theme") === "dark" ? "light" : "dark";
      applyTheme(next);
      saveTheme(next);
      return;
    }

    var copyButton = event.target.closest("[data-copy]");
    if (copyButton) {
      var targetId = copyButton.getAttribute("data-copy");
      var source = document.getElementById(targetId);
      if (!source) return;
      var text = source.getAttribute("data-copy-text") || source.textContent || "";
      copyText(text, function (ok) {
        var original = copyButton.getAttribute("data-label") || "Copy";
        copyButton.setAttribute("data-label", original);
        copyButton.querySelector("[data-copy-label]").textContent = ok ? "Copied" : "Select";
        if (!ok) selectText(source);
        window.setTimeout(function () {
          var label = copyButton.querySelector("[data-copy-label]");
          if (label) label.textContent = original;
        }, 1600);
      });
      return;
    }

    var navToggle = event.target.closest("[data-nav-toggle]");
    if (navToggle) {
      toggleNav();
      return;
    }

    if (event.target.closest("[data-nav-scrim]")) {
      closeNav();
    }
  });

  function copyText(text, done) {
    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(text).then(
        function () {
          done(true);
        },
        function () {
          done(fallbackCopy(text));
        },
      );
      return;
    }
    done(fallbackCopy(text));
  }

  function fallbackCopy(text) {
    var area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.top = "-1000px";
    document.body.appendChild(area);
    area.focus();
    area.select();
    area.setSelectionRange(0, text.length);
    var ok = false;
    try {
      ok = document.execCommand("copy");
    } catch {
      ok = false;
    }
    document.body.removeChild(area);
    return ok;
  }

  function selectText(element) {
    var selection = window.getSelection();
    if (!selection) return;
    var range = document.createRange();
    range.selectNodeContents(element);
    selection.removeAllRanges();
    selection.addRange(range);
  }

  function toggleNav() {
    var open = document.body.classList.toggle("nav-open");
    var toggles = document.querySelectorAll("[data-nav-toggle]");
    for (var i = 0; i < toggles.length; i += 1) {
      toggles[i].setAttribute("aria-expanded", open ? "true" : "false");
    }
  }

  function closeNav() {
    document.body.classList.remove("nav-open");
    var toggles = document.querySelectorAll("[data-nav-toggle]");
    for (var i = 0; i < toggles.length; i += 1) {
      toggles[i].setAttribute("aria-expanded", "false");
    }
  }

  document.addEventListener("keydown", function (event) {
    if (event.key === "Escape") closeNav();
    if (event.key === "/" && !event.metaKey && !event.ctrlKey && !event.altKey) {
      var target = event.target;
      var typing = target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable);
      var search = document.getElementById("error-search");
      if (!typing && search) {
        event.preventDefault();
        search.focus();
      }
    }
  });

  /* Table of contents scrollspy */
  var tocLinks = Array.prototype.slice.call(document.querySelectorAll(".toc-links a"));
  if (tocLinks.length > 0) {
    var sections = tocLinks
      .map(function (link) {
        var id = link.getAttribute("href").slice(1);
        return document.getElementById(id);
      })
      .filter(Boolean);
    var setActive = function (id) {
      tocLinks.forEach(function (link) {
        var active = link.getAttribute("href") === "#" + id;
        link.classList.toggle("active", active);
        if (active) link.setAttribute("aria-current", "location");
        else link.removeAttribute("aria-current");
      });
    };
    var ticking = false;
    var updateToc = function () {
      if (sections.length === 0) return;
      var current = sections[0];
      for (var i = 0; i < sections.length; i += 1) {
        if (sections[i].getBoundingClientRect().top <= 128) current = sections[i];
      }
      var atBottom = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4;
      if (atBottom) current = sections[sections.length - 1];
      setActive(current.id);
      ticking = false;
    };
    var requestToc = function () {
      if (ticking) return;
      ticking = true;
      window.requestAnimationFrame(updateToc);
    };
    window.addEventListener("scroll", requestToc, { passive: true });
    window.addEventListener("resize", requestToc);
    updateToc();
  }

  /* Error catalog */
  var catalog = document.getElementById("error-catalog");
  if (catalog && window.KERFLET_ERRORS) {
    var entries = window.KERFLET_ERRORS;
    var list = document.getElementById("error-list");
    var filters = document.getElementById("filters");
    var search = document.getElementById("error-search");
    var count = document.getElementById("catalog-count");
    var empty = document.getElementById("catalog-empty");
    var activeFamily = "all";

    var familyLabels = { schema: "Schema", migrations: "Migrations", runtime: "Runtime", config: "CLI & config" };
    var families = ["all", "schema", "migrations", "runtime", "config"];

    function escapeHtml(value) {
      return String(value)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;");
    }

    function inline(value) {
      return escapeHtml(value).replace(/`([^`]+)`/g, "<code>$1</code>");
    }

    function familyCount(family) {
      if (family === "all") return entries.length;
      return entries.filter(function (entry) {
        return entry.family === family;
      }).length;
    }

    families.forEach(function (family) {
      var button = document.createElement("button");
      button.type = "button";
      button.className = "chip";
      button.setAttribute("data-family", family);
      button.setAttribute("aria-pressed", family === "all" ? "true" : "false");
      button.innerHTML =
        (family === "all" ? "All" : familyLabels[family]) +
        ' <span class="count">' +
        familyCount(family) +
        "</span>";
      button.addEventListener("click", function () {
        activeFamily = family;
        var chips = filters.querySelectorAll(".chip");
        for (var i = 0; i < chips.length; i += 1) {
          chips[i].setAttribute("aria-pressed", chips[i].getAttribute("data-family") === family ? "true" : "false");
        }
        applyFilters();
      });
      filters.appendChild(button);
    });

    if (list.children.length === 0) {
      entries.forEach(function (entry) {
      var row = document.createElement("article");
      row.className = "err-row";
      row.id = entry.slug;
      row.setAttribute("data-family", entry.family);
      row.innerHTML =
        '<a class="err-code" href="#' +
        entry.slug +
        '" aria-label="Link to ' +
        entry.code +
        '">' +
        entry.code +
        "</a>" +
        '<div class="err-body">' +
        "<h3>" +
        inline(entry.message) +
        "</h3>" +
        '<p class="meaning">' +
        inline(entry.meaning) +
        "</p>" +
        '<p class="fix"><span class="fix-label">Fix</span><span>' +
        inline(entry.fix) +
        "</span></p>" +
        "</div>";
        list.appendChild(row);
      });
    }

    function applyFilters() {
      var query = (search.value || "").trim().toLowerCase();
      var shown = 0;
      var rows = list.querySelectorAll(".err-row");
      for (var i = 0; i < rows.length; i += 1) {
        var row = rows[i];
        var entry = entries[i];
        var familyMatch = activeFamily === "all" || entry.family === activeFamily;
        var haystack = (entry.code + " " + entry.message + " " + entry.meaning + " " + entry.fix).toLowerCase();
        var queryMatch = query === "" || haystack.indexOf(query) !== -1;
        var show = familyMatch && queryMatch;
        row.hidden = !show;
        if (show) shown += 1;
      }
      count.textContent = "Showing " + shown + " of " + entries.length + " codes";
      empty.hidden = shown !== 0;
      if (shown === 0) {
        empty.innerHTML = "No code matches <b>" + escapeHtml(search.value.trim()) + "</b>. Try a code, a message, or a family.";
      }
    }

    search.addEventListener("input", applyFilters);
    applyFilters();
  }
})();
