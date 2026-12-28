(function () {
  try {
    var theme = localStorage.getItem("kairo:active_theme");
    if (!theme) {
      var candidateKeys = [
        "kairo.settings.local",
        "kairo.settings.guest",
        "kairo:user_settings",
      ];
      for (var i = 0; i < candidateKeys.length; i++) {
        var raw = localStorage.getItem(candidateKeys[i]);
        if (!raw) continue;
        try {
          var parsed = JSON.parse(raw);
          if (parsed && parsed.appearance && parsed.appearance.theme) {
            theme = parsed.appearance.theme;
            break;
          }
        } catch {}
      }
    }
    if (!theme) {
      theme = "dark-modern";
    }
    var migrationMap = {
      dark: "dark-modern",
      "github-dark": "dark-modern",
      light: "light-modern",
      "vs-dark": "vs-dark",
      "vs-light": "vs-light",
      "one-dark-pro": "dark-modern",
      dracula: "dark-modern",
      "tokyo-night": "dark-modern",
      monokai: "dark-modern",
      graphite: "dark-modern",
      "forest-dark": "dark-modern",
    };
    if (migrationMap[theme]) {
      theme = migrationMap[theme];
    }
    var isSystem = theme === "system";
    var isDark = true;
    if (isSystem) {
      isDark = window.matchMedia
        ? window.matchMedia("(prefers-color-scheme: dark)").matches
        : true;
      theme = isDark ? "dark-modern" : "light-modern";
    } else {
      var lightThemes = [
        "light-modern",
        "light-plus",
        "vs-light",
        "hc-light",
        "arctic-blue",
        "warm-sand",
        "mint-light",
      ];
      isDark = lightThemes.indexOf(theme) === -1;
    }
    if (isDark) {
      document.documentElement.classList.add("dark");
      document.documentElement.classList.remove("kairo-light");
      document.documentElement.classList.add("kairo-dark");
    } else {
      document.documentElement.classList.remove("dark");
      document.documentElement.classList.remove("kairo-dark");
      document.documentElement.classList.add("kairo-light");
    }
    document.documentElement.setAttribute("data-theme", theme);
    if (typeof document.querySelector === "function") {
      var metaColorScheme = document.querySelector('meta[name="color-scheme"]');
      if (metaColorScheme) {
        metaColorScheme.setAttribute(
          "content",
          isSystem ? "light dark" : isDark ? "dark" : "light"
        );
      }
    }
  } catch {}
})();
