/*
 * ตัวช่วยของภาพร่าง (ไม่ใช่โค้ดแอป)
 *   ?state=<ชื่อ>   แสดงสถานะนั้นของหน้าจอ (เช่น ?state=listen)
 *   ?board          แสดงทุกสถานะเรียงเป็นบอร์ดเล่าเรื่อง (อ่านรายการจาก <script id="board" type="application/json">)
 *   ?motion=reduce  ดูแบบลดการเคลื่อนไหว
 * ไอคอน: <i data-icon="mic"></i> ใช้เส้นเดียวกับ src/components/Icon.tsx
 */
(function () {
  const ICONS = {
    pause: '<rect x="6.5" y="5" width="4" height="14" rx="1.2" fill="currentColor" stroke="none"/><rect x="13.5" y="5" width="4" height="14" rx="1.2" fill="currentColor" stroke="none"/>',
    play: '<path d="M8 5.5v13l10.5-6.5z" fill="currentColor" stroke="none"/>',
    back: '<path d="M15 5l-7 7 7 7"/>',
    next: '<path d="M9 5l7 7-7 7"/>',
    close: '<path d="M6 6l12 12M18 6L6 18"/>',
    check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
    star: '<path d="M12 3.2l2.6 5.5 6 .8-4.4 4.1 1.1 6-5.3-2.9-5.3 2.9 1.1-6L3.4 9.5l6-.8z" fill="currentColor" stroke="none"/>',
    lock: '<rect x="5" y="10.5" width="14" height="10" rx="2.5"/><path d="M8.5 10.5V8a3.5 3.5 0 017 0v2.5"/>',
    speaker: '<path d="M4 9.5h3.5L12 6v12l-4.5-3.5H4z" fill="currentColor"/><path d="M15.5 9a4 4 0 010 6M18 6.5a7.5 7.5 0 010 11"/>',
    mic: '<rect x="9" y="3.5" width="6" height="11" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0013 0M12 18v3"/>',
    alert: '<path d="M12 4l9 16H3z"/><path d="M12 10v4.5M12 17.2v.1"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5.5M12 7.8v.1"/>',
    refresh: '<path d="M19.5 12a7.5 7.5 0 11-2.2-5.3"/><path d="M19.5 4.5v4h-4"/>',
    clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
    target: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.5"/><circle cx="12" cy="12" r="1" fill="currentColor"/>',
    mouth: '<path d="M4 11c2.5-2 5-2.2 8-1 3-1.2 5.5-1 8 1-2 4.5-5 6.5-8 6.5S6 15.5 4 11z"/><path d="M4.5 11.2h15"/>',
    nose: '<path d="M12 4.5c-1.2 3.5-3 6.5-4.6 9.2-.9 1.6.2 3.3 2 3.3h5.2c1.8 0 2.9-1.7 2-3.3C15 11 13.2 8 12 4.5z"/><path d="M10.3 14.6v.1M13.7 14.6v.1" stroke-width="2.6"/>',
    plug: '<path d="M9 3v5M15 3v5M7 8h10v3a5 5 0 01-10 0z"/><path d="M12 16v5"/>',
    unplug: '<path d="M9 3v5M15 3v5M7 8h10v3a5 5 0 01-10 0z"/><path d="M12 16v5M4 4l16 16"/>',
    hand: '<path d="M8 12V6.5a1.5 1.5 0 013 0V11m0-1.5V5a1.5 1.5 0 013 0v5m0-3.5a1.5 1.5 0 013 0V13c0 4-2.5 7-6 7-2.6 0-4-1.3-5.4-3.4L4.3 13.4a1.5 1.5 0 012.5-1.6L8 13.5"/>',
    chart: '<path d="M4 20h16M7 16v-5M12 16V7M17 16v-8"/>',
    user: '<circle cx="12" cy="8.5" r="3.8"/><path d="M4.5 20a7.5 7.5 0 0115 0"/>',
    wave: '<path d="M3 12h2l2-5 3 10 3-12 3 10 2-3h3"/>',
    flag: '<path d="M6 21V4m0 1h11l-2 4 2 4H6"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    ear: '<path d="M7.5 9.5a4.5 4.5 0 019 0c0 2.6-1.8 3.6-2.6 5-.8 1.5-.6 4-3 4a2.4 2.4 0 01-2.4-2.4"/><path d="M10 9.6a2 2 0 014 0c0 1.2-1 1.6-1.4 2.4"/>',
    skip: '<path d="M5 6l6 6-6 6M13 6l6 6-6 6"/>',
    save: '<path d="M5 4h11l3 3v13H5zM8 4v5h7V4M8 20v-6h8v6"/>',
    /* ไอคอนเพิ่มสำหรับภาพร่าง (เส้นแบบเดียวกัน) */
    download: '<path d="M12 4v11M7 10.5l5 5 5-5M5 20h14"/>',
    bluetooth: '<path d="M7 7.5l10 9-5 4.5V3l5 4.5-10 9"/>',
    qr: '<rect x="4" y="4" width="6" height="6" rx="1"/><rect x="14" y="4" width="6" height="6" rx="1"/><rect x="4" y="14" width="6" height="6" rx="1"/><path d="M14 14h2v2h-2zM18 18h2v2h-2zM14 18v2M18 14h2"/>',
    battery: '<rect x="3.5" y="8" width="15" height="8" rx="2"/><path d="M21 11v2"/><rect x="6" y="10.5" width="8" height="3" rx="0.6" fill="currentColor" stroke="none"/>',
    tissue: '<path d="M6 10h12l-1.2 9.5a1.5 1.5 0 01-1.5 1.3H8.7a1.5 1.5 0 01-1.5-1.3z"/><path d="M9 10c0-3 1.5-5 3-6 1.5 1 3 3 3 6"/>',
    stop: '<rect x="6.5" y="6.5" width="11" height="11" rx="2.5" fill="currentColor" stroke="none"/>',
    record: '<circle cx="12" cy="12" r="6" fill="currentColor" stroke="none"/>',
    layers: '<path d="M12 4l8.5 4.5L12 13 3.5 8.5z"/><path d="M3.5 12.5L12 17l8.5-4.5M3.5 16.5L12 21l8.5-4.5"/>',
    calendar: '<rect x="4" y="5.5" width="16" height="14.5" rx="2.5"/><path d="M4 10h16M8.5 3.5v4M15.5 3.5v4"/>',
    wind: '<path d="M3 9h11a3 3 0 10-3-3M3 13h15a3 3 0 11-3 3M3 17h6"/>',
    sparkle: '<path d="M12 3.5l1.8 5.2 5.2 1.8-5.2 1.8L12 17.5l-1.8-5.2L5 10.5l5.2-1.8z" fill="currentColor" stroke="none"/>',
  };

  function svg(name, size) {
    const body = ICONS[name];
    if (!body) return "";
    return (
      '<svg width="' + size + '" height="' + size + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' +
      body +
      "</svg>"
    );
  }

  function paintIcons(scope) {
    scope.querySelectorAll("[data-icon]").forEach((el) => {
      if (el.dataset.painted) return;
      el.dataset.painted = "1";
      el.insertAdjacentHTML("afterbegin", svg(el.dataset.icon, el.dataset.size || 22));
    });
  }


  /* กระต่ายพาพูด: <figure data-buddy="mouth=open; parts=air-mouth,nose-ring"> → ภาพเรนเดอร์ + ชั้นปาก/จมูก/ลม
     (พิกัดเดียวกับภาพ hero-bunny 440×580 · โมเดลจริงยังไม่มีปาก ภาพนี้วาดทับเพื่อเสนอแนวคิด) */
  const MOUTHS = {
    smile: '<path d="M194 259 Q201 268 208 261 Q215 268 222 259" fill="none" stroke="#6b3446" stroke-width="4" stroke-linecap="round"/>',
    flat: '<path d="M197 264 Q208 268 219 264" fill="none" stroke="#6b3446" stroke-width="4" stroke-linecap="round"/>',
    hum: '<path d="M195 263 Q208 267 221 263" fill="none" stroke="#6b3446" stroke-width="6" stroke-linecap="round"/><path d="M186 258 q-6 6 0 12M230 258 q6 6 0 12" fill="none" stroke="#e9b7c4" stroke-width="3" stroke-linecap="round"/>',
    open: '<ellipse cx="208" cy="268" rx="11" ry="13" fill="#5b2438"/><ellipse cx="208" cy="275" rx="7" ry="4" fill="#ff9fb4"/>',
    wide: '<ellipse cx="208" cy="268" rx="15" ry="12" fill="#5b2438"/><ellipse cx="208" cy="274" rx="9" ry="4" fill="#ff9fb4"/>',
    grin: '<path d="M190 257 Q208 286 226 257 Z" fill="#5b2438"/><path d="M199 270 Q208 278 217 270 Q208 266 199 270 Z" fill="#ff9fb4"/>',
    sleepy: '<path d="M200 266 Q208 262 216 266" fill="none" stroke="#6b3446" stroke-width="4" stroke-linecap="round"/>',
  };
  const PARTS = {
    "air-mouth":
      '<g class="b-air-mouth"><g class="b-under"><path d="M228 262 C 290 240 350 262 430 248" stroke-width="20"/><path d="M228 272 C 292 280 352 292 440 284" stroke-width="17"/></g>' +
      '<path d="M228 262 C 290 240 350 262 430 248" stroke-width="11"/><path d="M228 272 C 292 280 352 292 440 284" stroke-width="9"/><path d="M226 254 C 270 226 320 222 372 214" stroke-width="7" opacity=".65"/>' +
      '<circle cx="462" cy="252" r="32"/><circle cx="512" cy="276" r="21"/><circle cx="540" cy="244" r="13"/></g>',
    "nose-ring": '<g class="b-nose-ring"><path d="M190 236 A 20 20 0 0 1 226 236"/><path d="M181 228 A 32 32 0 0 1 235 228" opacity=".6"/><path d="M172 220 A 44 44 0 0 1 244 220" opacity=".3"/></g>',
    "nose-mist": '<g class="b-nose-mist"><circle cx="228" cy="224" r="10"/><circle cx="244" cy="196" r="16"/><circle cx="270" cy="168" r="22" opacity=".92"/><circle cx="310" cy="144" r="28" opacity=".8"/></g>',
    "nose-hint": '<g class="b-nose-hint"><circle cx="208" cy="244" r="30"/></g>',
    stars:
      '<g class="b-stars"><path d="M88 150l8 17 18 2-13 12 4 18-17-9-16 9 3-18-13-12 18-2z"/><path d="M350 120l6 13 14 2-10 9 3 14-13-7-12 7 2-14-10-9 14-2z"/><path d="M374 250l5 10 11 1-8 8 2 11-10-6-10 6 2-11-8-8 11-1z"/><path d="M60 300l5 10 11 1-8 8 2 11-10-6-10 6 2-11-8-8 11-1z"/></g>',
    shh: '<g class="b-shh"><rect x="201" y="252" width="14" height="40" rx="7"/><ellipse cx="208" cy="300" rx="19" ry="14"/></g>',
    zz: '<g class="b-zz"><path d="M300 120h24l-24 26h24M336 86h18l-18 20h18"/></g>',
  };
  function buildBuddies(scope) {
    scope.querySelectorAll("[data-buddy]").forEach((fig) => {
      if (fig.dataset.built) return;
      fig.dataset.built = "1";
      const opts = {};
      fig.dataset.buddy.split(";").forEach((kv) => {
        const [k, v] = kv.split("=").map((x) => (x || "").trim());
        if (k) opts[k] = v || "";
      });
      const parts = (opts.parts || "").split(",").map((x) => x.trim()).filter(Boolean);
      fig.classList.add("bfig");
      fig.insertAdjacentHTML(
        "afterbegin",
        '<img src="assets/' + (opts.img || "hero-bunny.webp") + '" alt="' + (opts.alt || "กระต่าย เพื่อนที่พาพูด") + '">' +
          '<svg class="bfig__face" viewBox="0 0 440 580" aria-hidden="true">' +
          (MOUTHS[opts.mouth || "smile"] || "") +
          parts.map((p) => PARTS[p] || "").join("") +
          "</svg>"
      );
    });
  }

  const q = new URLSearchParams(location.search);
  const root = document.documentElement;
  const state = q.get("state") || root.dataset.default || "";
  root.dataset.state = state;
  if (q.get("motion") === "reduce") root.dataset.motion = "reduce";
  if (q.has("clean")) root.classList.add("clean"); /* ซ่อนเส้นประที่ชี้จุดที่แก้ */
  if (q.has("leak")) root.classList.add("leak"); /* ใช้กับแผงเดโม E: ให้เห็นหมอกลมจากจมูกตอนฟัง */

  function showScreens() {
    const screens = document.querySelectorAll("[data-screen]");
    if (!screens.length) return;
    let any = false;
    screens.forEach((s) => {
      const on = s.dataset.screen.split(" ").includes(state);
      s.hidden = !on;
      any = any || on;
    });
    if (!any) screens[0].hidden = false;
  }

  function el(tag, cls, html) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (html != null) n.innerHTML = html;
    return n;
  }

  function buildBoard() {
    const specNode = document.getElementById("board");
    if (!specNode) return false;
    const spec = JSON.parse(specNode.textContent);
    const base = location.pathname.split("/").pop();
    const extra = q.get("motion") === "reduce" ? "&motion=reduce" : "";
    document.title = spec.title + " · บอร์ด";
    document.body.innerHTML = "";
    root.dataset.board = "";
    const main = el("main", "board");
    if (spec.scale) main.style.setProperty("--scale", spec.scale);
    if (spec.cols) main.style.setProperty("--cols", spec.cols);
    if (spec.vw) main.style.setProperty("--dw", spec.vw + "px"); /* ขนาดจอในกรอบ ค่าเริ่ม 390×844 */
    if (spec.vh) main.style.setProperty("--dh", spec.vh + "px");
    const head = el("header", "board__head");
    const left = el("div");
    left.append(el("h1", "board__title", spec.title));
    if (spec.lede) left.append(el("p", "board__lede", spec.lede));
    head.append(left);
    head.append(el("p", "board__meta", spec.meta || "ภาพร่างเพื่อขออนุมัติ · ยังไม่ใช่โค้ดจริง<br>ต้นแบบเพื่อการวิจัย ไม่ใช่เพื่อการวินิจฉัยหรือรักษา"));
    main.append(head);
    const strip = el("ol", "board__strip");
    spec.frames.forEach((f) => {
      const li = el("li", "board__frame");
      const dev = el("div", "board__device");
      const frame = document.createElement("iframe");
      frame.src = base + "?state=" + encodeURIComponent(f.state) + extra;
      frame.title = f.title;
      frame.setAttribute("loading", "eager");
      dev.append(frame);
      li.append(dev);
      const cap = el("div", "board__cap");
      cap.append(el("h2", "", f.title));
      const dl = el("dl");
      (f.notes || []).forEach(([k, v]) => {
        dl.append(el("dt", "", k));
        dl.append(el("dd", "", v));
      });
      cap.append(dl);
      li.append(cap);
      strip.append(li);
    });
    main.append(strip);
    if (spec.foot) main.append(el("footer", "board__foot", spec.foot));
    document.body.append(main);
    paintIcons(document);
    return true;
  }

  function start() {
    if (q.has("board") && buildBoard()) return;
    showScreens();
    buildBuddies(document);
    paintIcons(document);
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
})();
