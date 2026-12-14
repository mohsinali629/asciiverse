/* ==========================================================================
   ASCIIVERSE — Core UI, Cyber Preloader, 3D Hero Canvas & Procedural Samples
   ========================================================================== */

(function () {
  function hidePreloader() {
    const loader = document.getElementById("cyber-preloader");
    if (loader && !loader.classList.contains("hidden")) {
      loader.classList.add("hidden");
    }
  }
  window.addEventListener("DOMContentLoaded", () => setTimeout(hidePreloader, 450));
  window.addEventListener("load", () => setTimeout(hidePreloader, 250));
  setTimeout(hidePreloader, 1600);

  document.addEventListener("DOMContentLoaded", () => {
    const menuBtn = document.getElementById("mobile-menu-btn");
    const navLinks = document.getElementById("nav-links");
    if (menuBtn && navLinks) {
      menuBtn.addEventListener("click", () => {
        navLinks.classList.toggle("open");
      });
    }

    document.querySelectorAll(".tilt-card").forEach((card) => {
      card.addEventListener("mousemove", (e) => {
        const rect = card.getBoundingClientRect();
        const x = (e.clientX - rect.left) / rect.width - 0.5;
        const y = (e.clientY - rect.top) / rect.height - 0.5;
        card.style.transform = `perspective(900px) rotateY(${x * 8}deg) rotateX(${-y * 8}deg) translateY(-4px)`;
      });
      card.addEventListener("mouseleave", () => {
        card.style.transform = "";
      });
    });

    const heroCanvas = document.getElementById("hero-3d-canvas");
    if (heroCanvas) {
      initHero3D(heroCanvas);
    }
  });

  function initHero3D(canvas) {
    const ctx = canvas.getContext("2d");
    let width = (canvas.width = canvas.offsetWidth);
    let height = (canvas.height = canvas.offsetHeight);

    let mouseX = 0;
    let mouseY = 0;

    window.addEventListener("resize", () => {
      if (!canvas) return;
      width = canvas.width = canvas.offsetWidth;
      height = canvas.height = canvas.offsetHeight;
    });

    window.addEventListener("mousemove", (e) => {
      mouseX = (e.clientX / window.innerWidth - 0.5) * 1.4;
      mouseY = (e.clientY / window.innerHeight - 0.5) * 1.4;
    });

    const points = [];
    const rings = 26;
    const segs = 36;
    const R = 175;
    const r = 68;

    for (let i = 0; i < rings; i++) {
      const theta = (i / rings) * Math.PI * 2;
      for (let j = 0; j < segs; j++) {
        const phi = (j / segs) * Math.PI * 2;
        const x = (R + r * Math.cos(phi)) * Math.cos(theta);
        const y = (R + r * Math.cos(phi)) * Math.sin(theta);
        const z = r * Math.sin(phi);
        points.push({ x, y, z, color: (i + j) % 3 === 0 ? "#00f5d4" : (i % 2 === 0 ? "#3b82f6" : "#a855f7") });
      }
    }

    let angleX = 0.4;
    let angleY = 0.2;

    function render() {
      ctx.clearRect(0, 0, width, height);

      angleY += 0.0045 + mouseX * 0.006;
      angleX += 0.0025 + mouseY * 0.006;

      const cosY = Math.cos(angleY);
      const sinY = Math.sin(angleY);
      const cosX = Math.cos(angleX);
      const sinX = Math.sin(angleX);

      const cx = width * 0.5;
      const cy = height * 0.48;
      const fov = 520;

      for (let i = 0; i < points.length; i++) {
        const p = points[i];
        const x1 = p.x * cosY - p.z * sinY;
        const z1 = p.z * cosY + p.x * sinY;
        const y2 = p.y * cosX - z1 * sinX;
        const z2 = z1 * cosX + p.y * sinX;

        const scale = fov / (fov + z2 + 240);
        const sx = cx + x1 * scale;
        const sy = cy + y2 * scale;
        const alpha = Math.max(0.08, Math.min(0.75, scale * 0.65));

        ctx.fillStyle = p.color;
        ctx.globalAlpha = alpha;
        ctx.fillRect(sx, sy, Math.max(1.5, scale * 2.4), Math.max(1.5, scale * 2.4));
      }

      ctx.globalAlpha = 1;
      requestAnimationFrame(render);
    }

    render();
  }

  window.showToast = function (message) {
    let container = document.getElementById("toast-container");
    if (!container) {
      container = document.createElement("div");
      container.id = "toast-container";
      document.body.appendChild(container);
    }
    const toast = document.createElement("div");
    toast.className = "toast";
    toast.textContent = message;
    container.appendChild(toast);
    setTimeout(() => {
      toast.style.opacity = "0";
      toast.style.transform = "translateY(10px)";
      toast.style.transition = "all 0.25s ease";
      setTimeout(() => toast.remove(), 260);
    }, 2800);
  };

  window.generateDemoImage = function (preset = "cyber-portrait") {
    const c = document.createElement("canvas");
    c.width = 640;
    c.height = 480;
    const ctx = c.getContext("2d");

    if (preset === "synthwave") {
      const sky = ctx.createLinearGradient(0, 0, 0, 320);
      sky.addColorStop(0, "#070318");
      sky.addColorStop(0.55, "#2b094c");
      sky.addColorStop(1, "#ec4899");
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, 640, 480);

      const sunGrad = ctx.createLinearGradient(0, 80, 0, 290);
      sunGrad.addColorStop(0, "#fde047");
      sunGrad.addColorStop(0.5, "#f97316");
      sunGrad.addColorStop(1, "#ec4899");
      ctx.fillStyle = sunGrad;
      ctx.beginPath();
      ctx.arc(320, 205, 115, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "#1d0638";
      for (let y = 215; y < 320; y += 16) {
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
      for (let y = 310; y <= 480; y += 22) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(640, y);
        ctx.stroke();
      }
      for (let x = -300; x <= 940; x += 65) {
        ctx.beginPath();
        ctx.moveTo(320, 310);
        ctx.lineTo(x, 480);
        ctx.stroke();
      }
    } else if (preset === "quantum-orb") {
      ctx.fillStyle = "#050811";
      ctx.fillRect(0, 0, 640, 480);

      const glow = ctx.createRadialGradient(320, 240, 20, 320, 240, 220);
      glow.addColorStop(0, "rgba(0, 245, 212, 0.95)");
      glow.addColorStop(0.35, "rgba(59, 130, 246, 0.65)");
      glow.addColorStop(0.7, "rgba(168, 85, 247, 0.25)");
      glow.addColorStop(1, "rgba(5, 8, 17, 0)");
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, 640, 480);

      const sphere = ctx.createRadialGradient(275, 190, 15, 320, 240, 145);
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
      const bg = ctx.createRadialGradient(320, 220, 30, 320, 240, 360);
      bg.addColorStop(0, "#172554");
      bg.addColorStop(0.6, "#090d1a");
      bg.addColorStop(1, "#03050a");
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, 640, 480);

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

      const headGrad = ctx.createLinearGradient(220, 110, 420, 380);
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

      const visor = ctx.createLinearGradient(235, 200, 405, 225);
      visor.addColorStop(0, "#00f5d4");
      visor.addColorStop(0.5, "#ffffff");
      visor.addColorStop(1, "#ec4899");
      ctx.fillStyle = visor;
      ctx.beginPath();
      ctx.roundRect(242, 195, 156, 36, 12);
      ctx.fill();

      ctx.fillStyle = "#334155";
      ctx.beginPath();
      ctx.moveTo(165, 480);
      ctx.quadraticCurveTo(320, 355, 475, 480);
      ctx.fill();
    }

    return c;
  };
})();
