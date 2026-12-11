const canonicalOrigin = "https://www.ijunctionsalonandspa.com";
const allowedPaths = new Set(["/", "/privacy.html"]);
const pagePath = allowedPaths.has(location.pathname) ? location.pathname : "/";

const config = {
  enabled: true, // Production analytics enabled with approved consent controls.
  marketingEnabled: false, // Advertising signals remain denied.
  measurementId: "G-5DW0VLW8JP",
  pageUrl: canonicalOrigin + pagePath,
  events: {
    click_call: {
      cta_location: ["hero_details", "contact_details", "contact_actions", "footer", "mobile_bar"]
    },
    click_whatsapp: {
      cta_location: ["hero_details", "contact_details", "contact_actions", "mobile_bar"]
    },
    click_directions: {
      cta_location: ["contact_map"]
    },
    view_services: {
      cta_location: ["header", "hero", "about", "footer", "category_card", "menu_filter"],
      service_category: ["all", "hair", "makeup", "grooming", "massage", "spa", "ayurvedic-products"]
    },
    appointment_start: {
      cta_location: ["appointment_form"]
    },
    appointment_preview: {
      cta_location: ["appointment_form"]
    },
    appointment_handoff: {
      cta_location: ["appointment_preview"]
    }
  }
};

if (config.enabled && location.origin === canonicalOrigin) {
  import("./analytics.js").then(({ createAnalytics }) => {
    const analytics = createAnalytics(config);
    if (analytics) {
      initConsentControls(analytics);
      initEventTracking(analytics);
    }
  }).catch(() => {
    // Analytics runs independently of the salon's menu, form and contact links.
  });
}

function initConsentControls(analytics) {
  const panel = document.querySelector("#analytics-consent");
  const settings = document.querySelector("#analytics-settings");
  const pageTriggers = [...document.querySelectorAll("[data-open-cookie-settings]")];
  const description = document.querySelector("#analytics-consent-description");
  const categoriesGroup = panel.querySelector(".consent-categories");
  const analyticsBox = panel.querySelector('[data-consent-category="analytics"]');
  const marketingBox = panel.querySelector('[data-consent-category="marketing"]');
  const rejectButton = panel.querySelector('[data-consent-action="reject"]');
  const saveButton = panel.querySelector('[data-consent-action="save"]');
  const acceptButton = panel.querySelector('[data-consent-action="accept"]');
  const status = document.querySelector("#analytics-consent-status");
  const appointmentForm = document.querySelector("#appointment-form");
  const marketingOn = analytics.marketingEnabled;

  let openedFromSettings = false;
  let lastTrigger = settings;

  categoriesGroup.hidden = !marketingOn;
  saveButton.hidden = !marketingOn;
  rejectButton.textContent = marketingOn ? "Reject all" : "Reject";
  acceptButton.textContent = marketingOn ? "Accept all" : "Accept analytics";

  function describeConsent(state) {
    if (!marketingOn) {
      if (!state) {
        return "Allow optional Google Analytics to help us understand how visitors use the site. Advertising signals stay off, and the site works with analytics off.";
      }

      return state.analytics
        ? "Optional Google Analytics is on. Advertising signals stay off. You can withdraw consent at any time."
        : "Optional Google Analytics is off. Advertising signals stay off.";
    }

    if (!state) {
      return "Choose optional cookies. Both categories are off by default; the site works with all optional cookies off.";
    }

    if (state.analytics && state.marketing) {
      return "Analytics and Marketing cookies are on. You can adjust or withdraw consent at any time.";
    }

    if (state.analytics) {
      return "Analytics is on and Marketing is off. You can adjust or withdraw consent at any time.";
    }

    if (state.marketing) {
      return "Marketing is on and Analytics is off (Google Analytics stays disabled). You can adjust or withdraw consent at any time.";
    }

    return "All optional cookies are off. You can update your choices at any time.";
  }

  function render() {
    const state = analytics.consent;

    description.textContent = describeConsent(state);
    analyticsBox.checked = state?.analytics === true;
    marketingBox.checked = marketingOn && state?.marketing === true;

    if (!marketingOn) {
      acceptButton.hidden = state?.analytics === true;
    } else {
      acceptButton.hidden = false;
    }
  }

  function showPanel(open) {
    panel.hidden = !open;
    panel.classList.toggle(
      "analytics-settings-open",
      open && openedFromSettings
    );

    settings.setAttribute("aria-expanded", String(open));

    for (const trigger of pageTriggers) {
      trigger.setAttribute("aria-expanded", String(open));
    }

    if (!open && openedFromSettings) {
      lastTrigger.focus({ preventScroll: true });
    }

    if (!open) openedFromSettings = false;
  }

  function openFromTrigger(trigger) {
    openedFromSettings = true;
    lastTrigger = trigger;

    render();
    showPanel(true);
    panel.focus({ preventScroll: true });
  }

  settings.hidden = false;

  for (const trigger of pageTriggers) {
    trigger.hidden = false;
    trigger.addEventListener("click", () => openFromTrigger(trigger));
  }

  render();
  showPanel(analytics.consent === null);

  if (appointmentForm) {
    new IntersectionObserver(([entry]) => {
      panel.classList.toggle(
        "analytics-over-enquiry",
        entry.isIntersecting
      );
    }).observe(appointmentForm);
  }

  settings.addEventListener("click", () => openFromTrigger(settings));

  panel.addEventListener("click", (event) => {
    const actionButton = event.target.closest("[data-consent-action]");

    if (actionButton) {
      const action = actionButton.dataset.consentAction;
      let next;

      if (action === "accept") {
        next = {
          analytics: true,
          marketing: marketingOn
        };

        status.textContent = marketingOn
          ? "All optional cookies accepted."
          : "Analytics allowed.";

      } else if (action === "reject") {
        next = {
          analytics: false,
          marketing: false
        };

        status.textContent = marketingOn
          ? "All optional cookies rejected."
          : "Analytics off.";

      } else if (action === "save" && marketingOn) {
        next = {
          analytics: analyticsBox.checked,
          marketing: marketingBox.checked
        };

        status.textContent = describeConsent(next);
      }

      if (next) analytics.setConsent(next);
    }

    if (actionButton || event.target.closest("[data-close-analytics]")) {
      showPanel(false);
    }
  });

  panel.addEventListener("keydown", (event) => {
    if (event.key === "Escape") showPanel(false);
  });

  analytics.onConsentChange(render);
}

function initEventTracking(analytics) {
  const fields = document.querySelector("#appointment-fields");
  const appointmentForm = document.querySelector("#appointment-form");
  const filters = document.querySelector(".filters");

  let appointmentStarted = false;

  function startAppointment() {
    if (appointmentStarted) return;

    appointmentStarted = true;

    analytics.track("appointment_start", {
      cta_location: "appointment_form"
    });
  }

  if (fields && appointmentForm) {
    fields.addEventListener("focusin", startAppointment);
    fields.addEventListener("input", startAppointment);

    appointmentForm.addEventListener("appointment:preview", () => {
      startAppointment();

      analytics.track("appointment_preview", {
        cta_location: "appointment_form"
      });
    });
  }

  if (filters) {
    // Read the filter state before the menu's click handler updates it.
    filters.addEventListener("click", (event) => {
      const filter = event.target.closest(
        '[data-filter][aria-pressed="false"]'
      );

      if (filter) {
        analytics.track("view_services", {
          cta_location: "menu_filter",
          service_category: filter.dataset.filter
        });
      }
    }, { capture: true });
  }

  document.addEventListener("click", (event) => {
    const link = event.target.closest("a[data-analytics-event][href]");

    if (!link || event.defaultPrevented || link.closest("[hidden]")) {
      return;
    }

    analytics.track(link.dataset.analyticsEvent, {
      cta_location: link.dataset.ctaLocation,
      service_category: link.dataset.categoryLink || "all"
    });
  });
}
