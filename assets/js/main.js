"use strict";

const primaryNav = document.querySelector("#primary-nav");
const menuToggle = document.querySelector(".menu-toggle");
const desktopLayout = window.matchMedia("(min-width: 56.25rem)");

function setMobileMenu(open) {
  menuToggle.setAttribute("aria-expanded", String(open));
  menuToggle.setAttribute("aria-label", open ? "Close menu" : "Open menu");
  primaryNav.hidden = !desktopLayout.matches && !open;
}

primaryNav.classList.add("is-enhanced");
menuToggle.classList.add("is-enhanced");
setMobileMenu(false);

menuToggle.addEventListener("click", () => setMobileMenu(primaryNav.hidden));
desktopLayout.addEventListener("change", () => setMobileMenu(false));
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && menuToggle.getAttribute("aria-expanded") === "true") {
    setMobileMenu(false);
    menuToggle.focus();
  }
});

const header = document.querySelector(".site-header");
const sections = [...document.querySelectorAll("main > section[id]")];
const sectionLinks = [...document.querySelectorAll(".primary-nav a, .header-appointment, .quick-actions a[href='#enquiry']")];
let currentSection;
let navigationFrame;

function updateCurrentLocation() {
  navigationFrame = undefined;
  const activationLine = header.getBoundingClientRect().bottom + 36;
  const visibleSection = sections.findLast((section) => section.getBoundingClientRect().top <= activationLine);
  const atPageEnd = Math.ceil(window.scrollY + document.documentElement.clientHeight) >= document.documentElement.scrollHeight;
  const sectionId = atPageEnd ? "contact" : visibleSection?.id || "home";
  const location = sectionId === "explore" ? "#services" : "#" + sectionId;
  if (location === currentSection) return;
  currentSection = location;

  for (const link of sectionLinks) {
    if (link.hash === location) {
      link.setAttribute("aria-current", "location");
    } else {
      link.removeAttribute("aria-current");
    }
  }
}

function scheduleNavigationUpdate() {
  if (navigationFrame === undefined) {
    navigationFrame = window.requestAnimationFrame(updateCurrentLocation);
  }
}

function updateHeaderHeight() {
  document.documentElement.style.setProperty("--header-height", header.offsetHeight + "px");
  scheduleNavigationUpdate();
}

new ResizeObserver(updateHeaderHeight).observe(header);
window.addEventListener("scroll", scheduleNavigationUpdate, { passive: true });
window.addEventListener("resize", scheduleNavigationUpdate);
window.addEventListener("hashchange", scheduleNavigationUpdate);

const serviceRows = [...document.querySelectorAll("[data-service-category]")];
const filters = document.querySelector(".filters");
const filterButtons = filters ? [...filters.querySelectorAll("button")] : [];
const filterStatus = document.querySelector("#filter-status");

function filterServices(category) {
  if (!filters) return;
  let visibleCount = 0;
  for (const row of serviceRows) {
    row.hidden = category !== "all" && row.dataset.serviceCategory !== category;
    if (!row.hidden) visibleCount++;
  }

  for (const button of filterButtons) {
    button.setAttribute("aria-pressed", String(button.dataset.filter === category));
  }

  const activeButton = filters.querySelector('[aria-pressed="true"]');
  if (filterStatus && activeButton) {
    filterStatus.textContent = activeButton.textContent + ": " + visibleCount
      + (visibleCount === 1 ? " service shown." : " services shown.");
  }

  if (activeButton && filters.scrollWidth > filters.clientWidth) {
    const buttonBounds = activeButton.getBoundingClientRect();
    const filterBounds = filters.getBoundingClientRect();
    filters.scrollBy({ left: buttonBounds.left - filterBounds.left - (filterBounds.width - buttonBounds.width) / 2 });
  }
}

if (filters) {
  filters.hidden = false;
  filters.addEventListener("click", (event) => {
    const button = event.target.closest("[data-filter]");
    if (button) filterServices(button.dataset.filter);
  });

  for (const link of document.querySelectorAll("[data-category-link]")) {
    link.addEventListener("click", () => filterServices(link.dataset.categoryLink));
  }
}

document.addEventListener("click", (event) => {
  const link = event.target.closest('a[href^="#"]');
  if (!link || event.defaultPrevented || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;

  if (primaryNav.contains(link)) setMobileMenu(false);

  const target = document.getElementById(link.hash.slice(1));
  const focusTarget = target?.matches("section")
    ? target.querySelector("h1[tabindex], h2[tabindex]")
    : target;
  if (focusTarget) window.requestAnimationFrame(() => focusTarget.focus({ preventScroll: true }));
});

const appointment = document.querySelector("#appointment-form");
if (appointment) {
  const customerName = appointment.elements.customerName;
  const phone = appointment.elements.customerPhone;
  const service = appointment.elements.service;
  const preferredDate = appointment.elements.date;
  const preferredTime = appointment.elements.time;
  const notes = appointment.elements.notes;
  const preview = document.querySelector("#message-preview");
  const messageText = document.querySelector("#message-text");
  const continueLink = document.querySelector("#continue-whatsapp");
  const whatsappUrl = new URL(document.querySelector(".quick-actions a[href^='https://wa.me/']").href);

  for (const row of serviceRows) {
    const serviceName = row.querySelector("h3").textContent;
    service.add(new Option(serviceName, serviceName));
    row.querySelector("a").addEventListener("click", () => {
      if (service.value !== serviceName) {
        service.value = serviceName;
        clearPreview();
      }
    });
  }

  const salonClock = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23"
  });

  const dateFormat = new Intl.DateTimeFormat("en-IN", {
    dateStyle: "full",
    timeZone: "UTC"
  });

  function refreshDateMinimum() {
    const { year, month, day, hour, minute } = Object.fromEntries(
      salonClock.formatToParts().map(({ type, value }) => [type, value])
    );

    preferredDate.min = year + "-" + month + "-" + day;
    return hour + ":" + minute;
  }

  function clearPreview() {
    preview.hidden = true;
    messageText.textContent = "";
    continueLink.removeAttribute("href");
  }

  refreshDateMinimum();
  preferredDate.addEventListener("focus", refreshDateMinimum);
  appointment.addEventListener("input", (event) => {
    event.target.setCustomValidity("");
    if (event.target === preferredDate) preferredTime.setCustomValidity("");
    clearPreview();
  });

  appointment.addEventListener("submit", (event) => {
    event.preventDefault();
    clearPreview();

    const currentTime = refreshDateMinimum();
    const nameValue = customerName.value.trim();
    const phoneValue = phone.value.trim();
    const phoneDigits = phoneValue.replace(/\D/g, "").length;

    customerName.setCustomValidity(nameValue ? "" : "Enter your name.");
    phone.setCustomValidity(
      /^\+?[\d\s().-]+$/.test(phoneValue) && phoneDigits >= 7 && phoneDigits <= 15
        ? ""
        : "Enter a phone number with 7 to 15 digits."
    );

    preferredTime.setCustomValidity(
      preferredDate.value === preferredDate.min && preferredTime.value && preferredTime.value <= currentTime
        ? "Choose a later time today in Bengaluru."
        : ""
    );

    if (!appointment.reportValidity()) return;

    const [hour, minute] = preferredTime.value.split(":");
    const timeLabel = (Number(hour) % 12 || 12) + ":" + minute + (Number(hour) >= 12 ? " PM" : " AM");
    const message = [
      "Hello I Junction Salons & Spa, I’d like to enquire about an appointment.",
      "",
      "Name: " + nameValue,
      "Phone: " + phoneValue,
      "Service: " + service.value,
      "Preferred date: " + dateFormat.format(preferredDate.valueAsDate),
      "Preferred time: " + timeLabel + " (Bengaluru time)"
    ];

    if (notes.value.trim()) message.push("Notes: " + notes.value.trim());
    message.push("", "Please let me know if this time is available. Thank you.");

    messageText.textContent = message.join("\n");
    const whatsappLink = new URL(whatsappUrl);
    whatsappLink.searchParams.set("text", messageText.textContent);
    continueLink.href = whatsappLink.href;
    preview.hidden = false;
    const previewTitle = document.querySelector("#message-title");
    previewTitle.focus({ preventScroll: true });
    previewTitle.scrollIntoView({ block: "nearest" });
    appointment.dispatchEvent(new Event("appointment:preview"));
  });

  appointment.noValidate = true;
  document.querySelector("#appointment-fields").disabled = false;
}

// Gallery originals stay in the HTML so touch scrolling and photo links work without JavaScript.
function initGallery() {
  const gallery = document.querySelector("#gallery");
  if (!gallery) return;
  const strip = gallery.querySelector(".gallery-strip");
  const track = gallery.querySelector(".gallery-track");
  const photos = [...track.querySelectorAll("a.photo-frame")];
  const controls = gallery.querySelector(".gallery-controls");
  const playback = controls.querySelector(".gallery-playback");
  const viewer = document.querySelector(".gallery-viewer");
  const viewerImage = viewer.querySelector("img");
  const viewerCount = viewer.querySelector(".viewer-count");
  const desktop = window.matchMedia("(min-width: 56.25rem)");
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const copies = photos.map((photo, index) => {
    const copy = document.createElement("div");
    const image = photo.querySelector("img").cloneNode();
    image.alt = "";
    copy.className = photo.className;
    copy.dataset.photoCopy = index;
    copy.setAttribute("aria-hidden", "true");
    copy.append(image);
    return copy;
  });

  let userPaused = false;
  let inView = false;
  let animationFrame;
  let lastTime;
  let manualTimer;
  let position;
  let photoStep;
  let opener;
  let activeIndex;

  const wrapIndex = (index) => (index % photos.length + photos.length) % photos.length;

  function advance(time) {
    if (lastTime !== undefined) {
      // Keep the fraction of a pixel in JS because scrollLeft can round it away.
      const elapsed = Math.min(time - lastTime, 50);
      position = (position + elapsed * .024) % (photoStep * photos.length);
      strip.scrollLeft = position;
    }
    lastTime = time;
    animationFrame = window.requestAnimationFrame(advance);
  }

  function updatePlayback() {
    const canPlay = desktop.matches && !reducedMotion.matches && !userPaused
      && inView && photoStep > 0 && !document.hidden && !viewer.open
      && manualTimer === undefined && !gallery.matches(":hover")
      && !gallery.querySelector(":focus-visible");

    if (canPlay && animationFrame === undefined) {
      position = strip.scrollLeft;
      animationFrame = window.requestAnimationFrame(advance);
    } else if (!canPlay && animationFrame !== undefined) {
      window.cancelAnimationFrame(animationFrame);
      animationFrame = undefined;
      lastTime = undefined;
    }
  }

  function measurePhotos() {
    const second = photos[1] || copies[0];
    photoStep = second.getBoundingClientRect().left - photos[0].getBoundingClientRect().left;
    updatePlayback();
  }

  function updateLayout() {
    if (desktop.matches) {
      track.append(...copies);
    } else {
      copies.forEach((copy) => copy.remove());
    }
    playback.hidden = reducedMotion.matches;
    measurePhotos();
  }

  function pauseForInteraction() {
    if (!desktop.matches) return;
    window.clearTimeout(manualTimer);
    manualTimer = window.setTimeout(() => {
      manualTimer = undefined;
      updatePlayback();
    }, 1400);
    updatePlayback();
  }

  function showPhoto(index) {
    activeIndex = wrapIndex(index);
    const photo = photos[activeIndex];
    viewerImage.src = photo.href;
    viewerImage.alt = photo.querySelector("img").alt;
    viewerCount.textContent = (activeIndex + 1) + " of " + photos.length;
  }

  track.addEventListener("click", (event) => {
    const photo = event.target.closest(".photo-frame");
    if (!photo || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;

    event.preventDefault();
    const index = photo.hasAttribute("data-photo-copy") ? Number(photo.dataset.photoCopy) : photos.indexOf(photo);
    opener = photos[index];
    showPhoto(index);
    viewer.showModal();
    updatePlayback();
  });

  viewer.querySelector(".gallery-close").addEventListener("click", () => viewer.close());
  viewer.addEventListener("close", () => {
    opener.focus();
    updatePlayback();
  });
  viewer.addEventListener("keydown", (event) => {
    if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
      event.preventDefault();
      showPhoto(activeIndex + (event.key === "ArrowLeft" ? -1 : 1));
    }
  });
  viewer.querySelectorAll("[data-gallery-step]").forEach((button) => {
    button.addEventListener("click", () => showPhoto(activeIndex + Number(button.dataset.galleryStep)));
  });

  controls.querySelectorAll("[data-gallery-step]").forEach((button) => {
    button.addEventListener("click", () => {
      pauseForInteraction();
      const index = Math.round(strip.scrollLeft / photoStep) + Number(button.dataset.galleryStep);
      strip.scrollLeft = wrapIndex(index) * photoStep;
    });
  });
  playback.addEventListener("click", () => {
    userPaused = !userPaused;
    playback.setAttribute("aria-label", userPaused ? "Play automatic scrolling" : "Pause automatic scrolling");
    playback.querySelector("use").setAttribute("href", userPaused ? "#icon-play" : "#icon-pause");
    updatePlayback();
  });

  new IntersectionObserver(([entry]) => {
    inView = entry.isIntersecting;
    updatePlayback();
  }).observe(strip);
  new ResizeObserver(measurePhotos).observe(strip);
  desktop.addEventListener("change", updateLayout);
  reducedMotion.addEventListener("change", updateLayout);
  document.addEventListener("visibilitychange", updatePlayback);
  gallery.addEventListener("pointerenter", updatePlayback);
  gallery.addEventListener("pointerleave", updatePlayback);
  gallery.addEventListener("focusin", updatePlayback);
  gallery.addEventListener("focusout", () => window.requestAnimationFrame(updatePlayback));
  strip.addEventListener("pointerdown", pauseForInteraction);
  strip.addEventListener("wheel", pauseForInteraction, { passive: true });
  controls.hidden = false;
  window.requestAnimationFrame(updateLayout);
}

initGallery();

const mapToggle = document.querySelector(".map-toggle");
const salonMap = document.querySelector("#salon-map");
if (mapToggle && salonMap) {
  mapToggle.hidden = false;
  mapToggle.addEventListener("click", () => {
    const enabled = mapToggle.getAttribute("aria-pressed") !== "true";
    mapToggle.setAttribute("aria-pressed", String(enabled));
    salonMap.classList.toggle("is-interactive", enabled);
    salonMap.tabIndex = enabled ? 0 : -1;
  });
}

const footerYear = document.querySelector("#footer-year");
if (footerYear) {
  footerYear.textContent = footerYear.dateTime = String(new Date().getFullYear());
}
