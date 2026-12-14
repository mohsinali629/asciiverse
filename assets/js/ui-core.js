/* ==========================================================================
   ASCIIVERSE — shared UI: toasts, procedural demo images, navigation,
   scroll reveal, spotlight tracking, hero canvas, contact form.
   Classic script, loaded before the module scripts. Defines
   window.showToast and window.generateDemoImage immediately so later
   scripts can rely on them.
   ========================================================================== */

(function () {
  "use strict";
  if (typeof window === "undefined" || typeof document === "undefined") return;

  var reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

  /* ------------------------------ toasts ------------------------------ */

  window.showToast = function (message) {
    var container = document.getElementById("toast-container");
    if (!container) {
      container = document.createElement("div");
      container.id = "toast-container";
      document.body.appendChild(container);
    }
    container.setAttribute("aria-live", "polite");
    container.setAttribute("aria-atomic", "false");

    var toast = document.createElement("div");
    toast.className = "toast";
    toast.textContent = String(message);
    container.appendChild(toast);

    window.setTimeout(function () {
      toast.style.opacity = "0";
      toast.style.transform = "translateY(10px)";
      toast.style.transition = "opacity 0.25s ease, transform 0.25s ease";
      window.setTimeout(function () {
        toast.remove();
      }, 260);
    }, 3000);
  };

  /* --------------------------- range fills ---------------------------- */
  /* Paint the filled portion of every range track via a --fill CSS var. */

  function paintRange(input) {
    var min = parseFloat(input.min) || 0;
    var max = parseFloat(input.max);
    if (!Number.isFinite(max) || max <= min) max = min + 100;
    var value = parseFloat(input.value);
    if (!Number.isFinite(value)) value = min;
    var pct = Math.min(100, Math.max(0, ((value - min) / (max - min)) * 100));
    input.style.setProperty("--fill", pct + "%");
  }

  window.updateRangeFills = function () {
    document.querySelectorAll('input[type="range"]').forEach(paintRange);
  };

  /* ------------------------- procedural demo art ----------------------- */
  /* Returns a 640×480 canvas. Keys: cyber-portrait (default), synthwave,
     quantum-orb. Unknown keys fall back to cyber-portrait. */

  window.generateDemoImage = function (preset) {
    var c = document.createElement("canvas");
    c.width = 640;
    c.height = 480;
    var ctx = c.getContext("2d");

    if (preset === "synthwave") {
      var sky = ctx.createLinearGradient(0, 0, 0, 320);
      sky.addColorStop(0, "#070318");
      sky.addColorStop(0.55, "#2b094c");
      sky.addColorStop(1, "#ec4899");
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, 640, 480);

      // Stars
      ctx.fillStyle = "rgba(255,255,255,0.85)";
      for (var i = 0; i < 90; i++) {
        var sx = 10 + ((i * 173) % 620);
        var sy = 10 + ((i * 97) % 172);
        ctx.fillRect(sx, sy, i % 5 === 0 ? 2.4 : 1.3, i % 5 === 0 ? 2.4 : 1.3);
      }

      var sunGrad = ctx.createLinearGradient(0, 80, 0, 290);
      sunGrad.addColorStop(0, "#fde047");
      sunGrad.addColorStop(0.5, "#f97316");
      sunGrad.addColorStop(1, "#ec4899");
      ctx.fillStyle = sunGrad;
      ctx.beginPath();
      ctx.arc(320, 205, 115, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "#1d0638";
      for (var y = 215; y < 320; y += 16) {
        ctx.fillRect(190, y, 260, (y - 200) * 0.08 + 2);
      }

      ctx.fillStyle = "#090418";
      ctx.beginPath();
      ctx.moveTo(0, 310);
      ctx.lineTo(130, 210);
      ctx.lineTo(240, 295);
      ctx.lineTo(350, 195);
      ctx.lineTo(480, 290);
      ctx.lineTo(580, 220);
      ctx.lineTo(640, 310);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = "#050712";
      ctx.fillRect(0, 310, 640, 170);
      ctx.strokeStyle = "#00f5d4";
      ctx.lineWidth = 2;
      for (var gy = 310; gy <= 480; gy += 22) {
        ctx.beginPath();
        ctx.moveTo(0, gy);
        ctx.lineTo(640, gy);
        ctx.stroke();
      }
      for (var gx = -300; gx <= 940; gx += 65) {
        ctx.beginPath();
        ctx.moveTo(320, 310);
        ctx.lineTo(gx, 480);
        ctx.stroke();
      }
    } else if (preset === "quantum-orb") {
      ctx.fillStyle = "#050811";
      ctx.fillRect(0, 0, 640, 480);

      ctx.fillStyle = "rgba(255,255,255,0.8)";
      for (var s = 0; s < 110; s++) {
        ctx.fillRect(10 + ((s * 149) % 620), 10 + ((s * 211) % 460), s % 7 === 0 ? 2.2 : 1.2, s % 7 === 0 ? 2.2 : 1.2);
      }

      var glow = ctx.createRadialGradient(320, 240, 20, 320, 240, 220);
      glow.addColorStop(0, "rgba(0, 245, 212, 0.95)");
      glow.addColorStop(0.35, "rgba(59, 130, 246, 0.65)");
      glow.addColorStop(0.7, "rgba(168, 85, 247, 0.25)");
      glow.addColorStop(1, "rgba(5, 8, 17, 0)");
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, 640, 480);

      var sphere = ctx.createRadialGradient(275, 190, 15, 320, 240, 145);
      sphere.addColorStop(0, "#ffffff");
      sphere.addColorStop(0.25, "#00f5d4");
      sphere.addColorStop(0.65, "#2563eb");
      sphere.addColorStop(1, "#090d1a");
      ctx.fillStyle = sphere;
      ctx.beginPath();
      ctx.arc(320, 240, 140, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = "#f472b6";
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.ellipse(320, 240, 215, 58, -0.32, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = "#00f5d4";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.ellipse(320, 240, 215, 58, 0.42, 0, Math.PI * 2);
      ctx.stroke();
    } else {
      var bg = ctx.createRadialGradient(320, 220, 30, 320, 240, 360);
      bg.addColorStop(0, "#172554");
      bg.addColorStop(0.6, "#090d1a");
      bg.addColorStop(1, "#03050a");
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, 640, 480);

      ctx.save();
      ctx.translate(320, 228);
      ctx.scale(1.14, 1.14);
      ctx.translate(-320, -228);
      ctx.strokeStyle = "#00f5d4";
      ctx.lineWidth = 8;
      ctx.beginPath();
      ctx.arc(320, 235, 165, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = "#a855f7";
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(320, 235, 182, 0, Math.PI * 2);
      ctx.stroke();

      var headGrad = ctx.createLinearGradient(220, 110, 420, 380);
      headGrad.addColorStop(0, "#e2e8f0");
      headGrad.addColorStop(0.5, "#64748b");
      headGrad.addColorStop(1, "#1e293b");
      ctx.fillStyle = headGrad;
      ctx.beginPath();
      ctx.moveTo(320, 105);
      ctx.bezierCurveTo(405, 105, 425, 185, 405, 275);
      ctx.lineTo(365, 365);
      ctx.lineTo(275, 365);
      ctx.lineTo(235, 275);
      ctx.bezierCurveTo(215, 185, 235, 105, 320, 105);
      ctx.fill();

      var visor = ctx.createLinearGradient(235, 200, 405, 225);
      visor.addColorStop(0, "#00f5d4");
      visor.addColorStop(0.5, "#ffffff");
      visor.addColorStop(1, "#ec4899");
      ctx.fillStyle = visor;
      ctx.beginPath();
      if (typeof ctx.roundRect === "function") {
        ctx.roundRect(242, 195, 156, 36, 12);
      } else {
        ctx.rect(242, 195, 156, 36);
      }
      ctx.fill();

      ctx.fillStyle = "#334155";
      ctx.beginPath();
      ctx.moveTo(165, 480);
      ctx.quadraticCurveTo(320, 355, 475, 480);
      ctx.fill();
      ctx.restore();
    }

    return c;
  };

  /* ------------------------------- hero -------------------------------- */
  /* Point-cloud torus. Pauses when off-screen or when the tab is hidden;
     under prefers-reduced-motion it draws a single static frame. */

  function initHero(canvas) {
    var ctx = canvas.getContext("2d");
    if (!ctx) return;

    var width = 0;
    var height = 0;
    var mouseX = 0;
    var mouseY = 0;
    var angleX = 0.4;
    var angleY = 0.2;
    var rafId = null;
    var onScreen = true;

    var points = [];
    var rings = 26;
    var segs = 36;
    var R = 175;
    var r = 68;
    for (var i = 0; i < rings; i++) {
      var theta = (i / rings) * Math.PI * 2;
      for (var j = 0; j < segs; j++) {
        var phi = (j / segs) * Math.PI * 2;
        points.push({
          x: (R + r * Math.cos(phi)) * Math.cos(theta),
          y: (R + r * Math.cos(phi)) * Math.sin(theta),
          z: r * Math.sin(phi),
          color: (i + j) % 3 === 0 ? "#00f5d4" : i % 2 === 0 ? "#3b82f6" : "#a855f7",
        });
      }
    }

    function resize() {
      var dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = canvas.offsetWidth;
      height = canvas.offsetHeight;
      canvas.width = Math.max(1, Math.round(width * dpr));
      canvas.height = Math.max(1, Math.round(height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    function drawFrame() {
      if (!width || !height) return;
      ctx.clearRect(0, 0, width, height);
      var cosY = Math.cos(angleY);
      var sinY = Math.sin(angleY);
      var cosX = Math.cos(angleX);
      var sinX = Math.sin(angleX);
      var cx = width * 0.5;
      var cy = height * 0.48;
      var fov = 520;

      for (var k = 0; k < points.length; k++) {
        var p = points[k];
        var x1 = p.x * cosY - p.z * sinY;
        var z1 = p.z * cosY + p.x * sinY;
        var y2 = p.y * cosX - z1 * sinX;
        var z2 = z1 * cosX + p.y * sinX;
        var scale = fov / (fov + z2 + 240);
        var size = Math.max(1.5, scale * 2.4);
        ctx.fillStyle = p.color;
        ctx.globalAlpha = Math.max(0.08, Math.min(0.75, scale * 0.65));
        ctx.fillRect(cx + x1 * scale, cy + y2 * scale, size, size);
      }
      ctx.globalAlpha = 1;
    }

    function shouldAnimate() {
      return onScreen && !document.hidden && !reducedMotion.matches;
    }

    function tick() {
      rafId = null;
      if (!shouldAnimate()) return;
      angleY += 0.0045 + mouseX * 0.006;
      angleX += 0.0025 + mouseY * 0.006;
      drawFrame();
      rafId = window.requestAnimationFrame(tick);
    }

    function updateRunning() {
      if (shouldAnimate()) {
        if (rafId === null) rafId = window.requestAnimationFrame(tick);
      } else {
        if (rafId !== null) {
          window.cancelAnimationFrame(rafId);
          rafId = null;
        }
        if (reducedMotion.matches) drawFrame(); // one static frame
      }
    }

    resize();
    drawFrame();
    updateRunning();

    window.addEventListener("resize", function () {
      resize();
      drawFrame();
    });
    window.addEventListener(
      "mousemove",
      function (e) {
        mouseX = (e.clientX / window.innerWidth - 0.5) * 1.4;
        mouseY = (e.clientY / window.innerHeight - 0.5) * 1.4;
      },
      { passive: true }
    );
    document.addEventListener("visibilitychange", updateRunning);
    if (typeof reducedMotion.addEventListener === "function") {
      reducedMotion.addEventListener("change", updateRunning);
    }
    if ("IntersectionObserver" in window) {
      new IntersectionObserver(
        function (entries) {
          onScreen = entries[0].isIntersecting;
          updateRunning();
        },
        { threshold: 0.02 }
      ).observe(canvas);
    }
  }

  /* ----------------------------- contact ------------------------------- */
  /* No backend and no invented email address: the form opens a pre-filled
     GitHub issue in a new tab. Nothing is sent by this site. */

  function initContactForm(form) {
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var field = function (id, name) {
        var byId = document.getElementById(id);
        if (byId) return byId.value.trim();
        var byName = form.elements.namedItem(name);
        return byName ? String(byName.value || "").trim() : "";
      };
      var name = field("c-name", "name");
      var topic = field("c-topic", "topic");
      var message = field("c-msg", "message");

      var title = (topic ? "[" + topic + "] " : "") + (name ? "Message from " + name : "Message from the ASCIIVERSE site");
      var bodyLines = [];
      if (name) bodyLines.push("Name: " + name);
      if (topic) bodyLines.push("Topic: " + topic);
      bodyLines.push("", message);

      var url =
        "https://github.com/mohsinali629/asciiverse/issues/new" +
        "?title=" + encodeURIComponent(title.slice(0, 200)) +
        "&body=" + encodeURIComponent(bodyLines.join("\n"));

      var opened = window.open(url, "_blank", "noopener");
      if (opened) {
        window.showToast("Opening GitHub to file your message — nothing was sent by this site.");
      } else {
        window.showToast("Your browser blocked the GitHub tab — nothing was sent by this site.");
      }
    });
  }

  /* ------------------------------- init -------------------------------- */

  function init() {
    // Mobile navigation
    var menuBtn = document.getElementById("mobile-menu-btn");
    var navLinks = document.getElementById("nav-links");
    if (menuBtn && navLinks) {
      menuBtn.setAttribute("aria-expanded", "false");
      if (!menuBtn.getAttribute("aria-controls")) menuBtn.setAttribute("aria-controls", "nav-links");
      menuBtn.addEventListener("click", function () {
        var open = navLinks.classList.toggle("open");
        menuBtn.setAttribute("aria-expanded", String(open));
      });
      navLinks.addEventListener("click", function (e) {
        if (e.target.closest("a")) {
          navLinks.classList.remove("open");
          menuBtn.setAttribute("aria-expanded", "false");
        }
      });
      document.addEventListener("keydown", function (e) {
        if (e.key === "Escape" && navLinks.classList.contains("open")) {
          navLinks.classList.remove("open");
          menuBtn.setAttribute("aria-expanded", "false");
          menuBtn.focus();
        }
      });
    }

    // Navbar shadow once the page is scrolled
    var nav = document.querySelector(".navbar");
    if (nav) {
      var onScroll = function () {
        nav.classList.toggle("scrolled", window.scrollY > 8);
      };
      window.addEventListener("scroll", onScroll, { passive: true });
      onScroll();
    }

    // Scroll reveal
    var revealEls = document.querySelectorAll(".reveal");
    if (reducedMotion.matches || !("IntersectionObserver" in window)) {
      revealEls.forEach(function (el) {
        el.classList.add("revealed");
      });
    } else if (revealEls.length) {
      var revealObserver = new IntersectionObserver(
        function (entries) {
          entries.forEach(function (entry) {
            if (entry.isIntersecting) {
              entry.target.classList.add("revealed");
              revealObserver.unobserve(entry.target);
            }
          });
        },
        { threshold: 0.12, rootMargin: "0px 0px -40px 0px" }
      );
      revealEls.forEach(function (el) {
        revealObserver.observe(el);
      });
    }

    // Spotlight pointer tracking (--mx / --my in px, relative to the element)
    document.querySelectorAll(".spotlight").forEach(function (el) {
      el.addEventListener(
        "pointermove",
        function (e) {
          var rect = el.getBoundingClientRect();
          el.style.setProperty("--mx", e.clientX - rect.left + "px");
          el.style.setProperty("--my", e.clientY - rect.top + "px");
        },
        { passive: true }
      );
    });

    // Tilt cards (kept from the previous design; off for reduced motion)
    if (!reducedMotion.matches && window.matchMedia("(pointer: fine)").matches) {
      document.querySelectorAll(".tilt-card").forEach(function (card) {
        card.addEventListener("mousemove", function (e) {
          var rect = card.getBoundingClientRect();
          var x = (e.clientX - rect.left) / rect.width - 0.5;
          var y = (e.clientY - rect.top) / rect.height - 0.5;
          card.style.transform =
            "perspective(900px) rotateY(" + x * 8 + "deg) rotateX(" + -y * 8 + "deg) translateY(-4px)";
        });
        card.addEventListener("mouseleave", function () {
          card.style.transform = "";
        });
      });
    }

    window.updateRangeFills();
    document.addEventListener(
      "input",
      function (e) {
        if (e.target && e.target.matches && e.target.matches('input[type="range"]')) paintRange(e.target);
      },
      { passive: true }
    );

    var heroCanvas = document.getElementById("hero-3d-canvas");
    if (heroCanvas) initHero(heroCanvas);

    var contactForm = document.getElementById("contact-form");
    if (contactForm) initContactForm(contactForm);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
