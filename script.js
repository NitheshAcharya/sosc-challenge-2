"use strict";

/*
  OpenSource Buddy — Shared site interactions
  -------------------------------------------
  This file handles the shared page shell:
  1. Legacy single-page hash redirects
  2. Mobile navigation menu
  3. Sticky header shadow and active navigation link
  4. Scroll-reveal animations
  5. Footer year
  6. Starting the page's tool (Git Command Visualizer, Repository Analyzer
     or Git Learning Guide) when its scripts are loaded on that page.

  The visualizer logic lives in git-visualizer/visualizer.js, the Repository
  Analyzer logic lives in repo-analyzer/, and the learning guide lessons live
  in git-guide/guide.js.
*/

// Let CSS know JavaScript is available before the page finishes loading.
document.documentElement.classList.add("js");

document.addEventListener("DOMContentLoaded", () => {
  /* ----------------------------------------------------------------------
     1. Legacy single-page hash links
     ---------------------------------------------------------------------- */
  const page = document.body ? document.body.dataset.page || "" : "";
  const legacyHashPages = {
    "#git-visualizer": "git-visualizer.html",
    "#issue-explainer": "repository-analyzer.html",
    "#git-learning-guide": "git-learning-guide.html",
  };

  if (page === "home" && legacyHashPages[window.location.hash]) {
    window.location.replace(legacyHashPages[window.location.hash] + window.location.hash);
    return;
  }

  const header = document.getElementById("site-header");
  const navToggle = document.getElementById("nav-toggle");
  const navigation = document.getElementById("primary-navigation");
  const navLinks = Array.from(document.querySelectorAll(".nav-link"));

  /* ----------------------------------------------------------------------
     2. Mobile navigation menu
     ---------------------------------------------------------------------- */
  function setMenuOpen(isOpen) {
    if (!navToggle || !navigation) {
      return;
    }

    navToggle.setAttribute("aria-expanded", String(isOpen));
    navToggle.setAttribute(
      "aria-label",
      isOpen ? "Close navigation menu" : "Open navigation menu"
    );
    navigation.classList.toggle("is-open", isOpen);
  }

  if (navToggle && navigation) {
    navToggle.addEventListener("click", () => {
      const isOpen = navToggle.getAttribute("aria-expanded") === "true";
      setMenuOpen(!isOpen);
    });

    // Close the menu after choosing a destination so it never covers the page.
    navLinks.forEach((link) => {
      link.addEventListener("click", () => setMenuOpen(false));
    });

    // Close the menu when clicking outside the header.
    document.addEventListener("click", (event) => {
      if (navToggle.getAttribute("aria-expanded") !== "true") {
        return;
      }

      if (header && !header.contains(event.target)) {
        setMenuOpen(false);
      }
    });

    // Escape closes the menu and returns focus to the menu button.
    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && navToggle.getAttribute("aria-expanded") === "true") {
        setMenuOpen(false);
        navToggle.focus();
      }
    });

    // If the window grows to desktop size, reset the mobile menu state.
    const desktopMedia = window.matchMedia("(min-width: 901px)");
    desktopMedia.addEventListener("change", (event) => {
      if (event.matches) {
        setMenuOpen(false);
      }
    });
  }

  /* ----------------------------------------------------------------------
     3. Sticky header shadow + active navigation link
     ---------------------------------------------------------------------- */
  function setActiveLink() {
    navLinks.forEach((link) => {
      const isActive = page ? link.dataset.navPage === page : link.classList.contains("is-active");

      link.classList.toggle("is-active", isActive);

      if (isActive) {
        link.setAttribute("aria-current", "page");
      } else {
        link.removeAttribute("aria-current");
      }
    });
  }

  function updateHeaderShadow() {
    if (header) {
      header.classList.toggle("is-scrolled", window.scrollY > 8);
    }
  }

  let scrollTicking = false;

  function updateOnScroll() {
    updateHeaderShadow();
    scrollTicking = false;
  }

  function requestScrollUpdate() {
    if (scrollTicking) {
      return;
    }

    scrollTicking = true;
    window.requestAnimationFrame(updateOnScroll);
  }

  window.addEventListener("scroll", requestScrollUpdate, { passive: true });
  window.addEventListener("resize", updateHeaderShadow);
  window.addEventListener("load", updateHeaderShadow);

  /* ----------------------------------------------------------------------
     4. Scroll-reveal animations
     ---------------------------------------------------------------------- */
  function setupRevealAnimations() {
    const revealItems = document.querySelectorAll("[data-reveal]");

    if (revealItems.length === 0) {
      return;
    }

    const prefersReducedMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)"
    ).matches;

    // Show everything immediately if motion is reduced or the browser is old.
    if (prefersReducedMotion || !("IntersectionObserver" in window)) {
      revealItems.forEach((item) => item.classList.add("is-visible"));
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) {
            return;
          }

          entry.target.classList.add("is-visible");
          observer.unobserve(entry.target);
        });
      },
      {
        threshold: 0.12,
        rootMargin: "0px 0px -36px 0px",
      }
    );

    revealItems.forEach((item) => observer.observe(item));
  }

  /* ----------------------------------------------------------------------
     5. Footer year
     ---------------------------------------------------------------------- */
  const yearElement = document.getElementById("current-year");

  if (yearElement) {
    yearElement.textContent = new Date().getFullYear();
  }

  // Set the initial state once the page is ready.
  setMenuOpen(false);
  setActiveLink();
  setupRevealAnimations();
  updateHeaderShadow();

  /* ----------------------------------------------------------------------
     6. Start the page's interactive tool when present
     ---------------------------------------------------------------------- */
  if (window.GitVisualizer && typeof window.GitVisualizer.init === "function") {
    window.GitVisualizer.init();
  }

  // RepositoryAnalyzer is the current name; IssueExplainer is kept as a
  // compatibility alias in repo-analyzer/app.js.
  const analyzer = window.RepositoryAnalyzer || window.IssueExplainer;

  if (analyzer && typeof analyzer.init === "function") {
    analyzer.init();
  }

  if (
    window.GitLearningGuide &&
    typeof window.GitLearningGuide.init === "function"
  ) {
    window.GitLearningGuide.init();
  }
});
