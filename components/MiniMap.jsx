import React, { useEffect, useRef } from "react";

export function MiniMap({ world }) {
  const canvasRef = useRef(null);

  useEffect(() => {
    let timer = 0;
    let frame = 0;

    function draw() {
      const c = canvasRef.current;
      const snap = world.current?.getMapSnapshot?.();
      if (!c || !snap) return;
      const ctx = c.getContext("2d");
      const W = c.width,
        H = c.height;
      ctx.clearRect(0, 0, W, H);

      const minX = snap.bounds?.minX ?? -7.6,
        maxX = snap.bounds?.maxX ?? 7.6;
      const minZ = snap.bounds?.minZ ?? snap.back - 0.5,
        maxZ = snap.bounds?.maxZ ?? 7.0;
      const mapX = (x) => ((x - minX) / (maxX - minX)) * W;
      const mapY = (z) => ((z - minZ) / (maxZ - minZ)) * H;

      // Store interior background
      ctx.fillStyle = "rgba(21, 43, 35, 0.85)";
      ctx.fillRect(0, 0, W, H);

      // Bays / Fixtures
      for (const b of snap.bays) {
        const bd = b.d ?? 0.85;
        const bx = mapX(b.x - b.w / 2);
        const bz = mapY(b.z - bd / 2);
        const bw = (b.w / (maxX - minX)) * W;
        const bh = (bd / (maxZ - minZ)) * H;
        ctx.fillStyle = "#5c8570";
        ctx.fillRect(bx, bz, Math.max(2, bw), Math.max(2, bh));
      }

      // Promotional Displays (Entrance Featured & Central Gondola Endcaps)
      for (const p of snap.promoDisplays || []) {
        const cx = mapX(p.x);
        const cy = mapY(p.z);
        const pw = Math.max(3, ((p.w ?? 0.88) / (maxX - minX)) * W);
        const ph = Math.max(3, ((p.d ?? 0.44) / (maxZ - minZ)) * H);
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(-(p.rotY || 0));
        ctx.fillStyle = p.accent || "#d8ad48";
        ctx.fillRect(-pw * 0.5, -ph * 0.5, pw, ph);
        ctx.strokeStyle = "#fff5d6";
        ctx.lineWidth = 0.8;
        ctx.strokeRect(-pw * 0.5, -ph * 0.5, pw, ph);
        ctx.restore();
      }

      // Checkouts
      for (const ch of snap.checkouts) {
        ctx.fillStyle = "#e6a05b";
        ctx.fillRect(mapX(ch.x) - 3, mapY(ch.z) - 3, 6, 6);
      }

      // Entrance & Trolley Station markers
      if (snap.entrance) {
        ctx.fillStyle = "#7ce0a8";
        ctx.fillRect(mapX(snap.entrance.x) - 4, mapY(snap.entrance.z) - 2, 8, 4);
      }
      if (snap.trolleyStation) {
        ctx.fillStyle = "#7eb8ff";
        ctx.fillRect(mapX(snap.trolleyStation.x) - 3, mapY(snap.trolleyStation.z) - 3, 6, 6);
      }

      // Active A* walking route path
      if (snap.path?.length) {
        ctx.strokeStyle = "#ffd07b";
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(mapX(snap.x), mapY(snap.z));
        for (const pt of snap.path) {
          ctx.lineTo(mapX(pt.x), mapY(pt.z));
        }
        ctx.stroke();
      }

      // Shopper position & facing cone
      const px = mapX(snap.x);
      const py = mapY(snap.z);
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(-snap.yaw + Math.PI);
      ctx.fillStyle = "rgba(255, 198, 122, 0.35)";
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(-7, -14);
      ctx.lineTo(7, -14);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      ctx.fillStyle = "#fff5d6";
      ctx.beginPath();
      ctx.arc(px, py, 3.5, 0, Math.PI * 2);
      ctx.fill();
    }

    timer = setInterval(() => {
      frame = requestAnimationFrame(draw);
    }, 90);
    return () => {
      clearInterval(timer);
      cancelAnimationFrame(frame);
    };
  }, [world]);

  function handleClick(e) {
    const c = canvasRef.current;
    const snap = world.current?.getMapSnapshot?.();
    if (!c || !snap) return;
    const rect = c.getBoundingClientRect();
    const u = (e.clientX - rect.left) / rect.width;
    const v = (e.clientY - rect.top) / rect.height;
    const x = -7.6 + u * 15.2;
    const z = snap.back - 0.5 + v * (7.0 - (snap.back - 0.5));
    world.current?.visitPoint(x, z);
  }

  return (
    <div className="minimap" title="Click anywhere on the map to walk there">
      <canvas ref={canvasRef} width={132} height={156} onClick={handleClick} />
      <span>FLOOR MAP</span>
    </div>
  );
}
