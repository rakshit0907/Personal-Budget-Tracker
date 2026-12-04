(() => {
  // respect "reduce motion" in the user's system settings
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

  const AMBIENT_DROPS = true; // set to false for clicks and mouse only
  const MAX_RIPPLES = 40;

  const canvas = document.createElement("canvas");
  canvas.id = "ripples";
  document.body.prepend(canvas);
  const ctx = canvas.getContext("2d");

  let ripples = [];
  let running = false;
  let lastMove = 0;

  function resize() {
    const dpr = window.devicePixelRatio || 1;
    canvas.width = window.innerWidth * dpr;
    canvas.height = window.innerHeight * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  resize();
  window.addEventListener("resize", resize);

  function addRipple(x, y, opts) {
    if (ripples.length >= MAX_RIPPLES) ripples.shift();
    ripples.push({ x, y, born: performance.now(), ...opts });
    if (!running) {
      running = true;
      requestAnimationFrame(frame);
    }
  }

  const easeOut = (t) => 1 - Math.pow(1 - t, 3);

  function frame(now) {
    ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);

    ripples = ripples.filter((r) => {
      const t = (now - r.born) / r.life;
      if (t >= 1) return false;

      // three rings, each one starting a little after the last
      for (let i = 0; i < 3; i++) {
        const rt = t - i * 0.12;
        if (rt <= 0) continue;
        const alpha = (1 - rt) * r.alpha * (i === 0 ? 1 : 0.55);
        ctx.beginPath();
        ctx.arc(r.x, r.y, r.radius * easeOut(rt), 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(${r.color}, ${alpha})`;
        ctx.lineWidth = i === 0 ? 1.6 : 1;
        ctx.stroke();
      }
      return true;
    });

    if (ripples.length) requestAnimationFrame(frame);
    else running = false;
  }

  // click or tap: a yellow ripple
  document.addEventListener("pointerdown", (e) => {
    addRipple(e.clientX, e.clientY, {
      color: "255, 201, 40",
      radius: 220,
      life: 1800,
      alpha: 0.55,
    });
  });

  // mouse movement: faint cloud-white ripples, limited to a few per second
  document.addEventListener("pointermove", (e) => {
    if (e.pointerType !== "mouse") return;
    const now = performance.now();
    if (now - lastMove < 140) return;
    lastMove = now;
    addRipple(e.clientX, e.clientY, {
      color: "242, 244, 241",
      radius: 90,
      life: 1400,
      alpha: 0.18,
    });
  });

  // an occasional drop on its own
  function drop() {
    if (!document.hidden) {
      addRipple(
        Math.random() * window.innerWidth,
        Math.random() * window.innerHeight,
        { color: "242, 244, 241", radius: 160, life: 2600, alpha: 0.12 }
      );
    }
    setTimeout(drop, 4000 + Math.random() * 3000);
  }
  if (AMBIENT_DROPS) setTimeout(drop, 1500);
})();