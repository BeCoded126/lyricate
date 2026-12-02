/* Lyricate waitlist — visit tracking + signup. Talks only to Lyricate's Supabase project
   through two insert-only functions; nothing on this page can read the list back. */
(function () {
  var C = window.LYRICATE_CONFIG || {};
  var RPC = C.supabaseUrl + "/rest/v1/rpc/";
  var HEAD = { "Content-Type": "application/json", apikey: C.supabaseKey, Authorization: "Bearer " + C.supabaseKey };

  function store(kind) { try { return window[kind]; } catch (e) { return null; } }
  var ls = store("localStorage"), ss = store("sessionStorage");
  function get(s, k) { try { return s ? s.getItem(k) : null; } catch (e) { return null; } }
  function set(s, k, v) { try { if (s) s.setItem(k, v); } catch (e) {} }

  function rpc(fn, payload) {
    return fetch(RPC + fn, { method: "POST", headers: HEAD, body: JSON.stringify({ p: payload }), keepalive: true })
      .then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); });
  }

  // ---- who / where / how they got here ----
  var q = new URLSearchParams(location.search);
  var ua = navigator.userAgent || "";
  var CHANNELS = { ig: "instagram", insta: "instagram", instagram: "instagram", threads: "threads", th: "threads",
    text: "text", sms: "text", texts: "text", imessage: "text", email: "email", mail: "email", share: "share",
    fb: "facebook", facebook: "facebook", tiktok: "tiktok", x: "x", twitter: "x", qr: "qr" };
  function norm(v) { v = (v || "").toLowerCase().trim(); return CHANNELS[v] || v; }

  function fromReferrer() {
    var r = document.referrer || "";
    if (/instagram\.com/.test(r) || /Instagram/.test(ua)) return "instagram";
    if (/threads\.(net|com)/.test(r) || /Barcelona/.test(ua)) return "threads";
    if (/facebook\.com|fb\.com/.test(r) || /FBAN|FBAV/.test(ua)) return "facebook";
    if (/t\.co|twitter\.com|x\.com/.test(r)) return "x";
    if (/tiktok\.com/.test(r)) return "tiktok";
    if (/google\./.test(r)) return "google";
    if (r && r.indexOf(location.host) === -1) return "referral";
    return "";
  }

  var utm = {
    utm_source: q.get("utm_source") || q.get("s") || "",
    utm_medium: q.get("utm_medium") || q.get("m") || "",
    utm_campaign: q.get("utm_campaign") || q.get("c") || "",
    utm_content: q.get("utm_content") || ""
  };
  var channel = norm(utm.utm_source) || fromReferrer() || "direct";

  // First touch: if they came from Instagram once and come back directly later, the signup still credits Instagram
  var first = get(ls, "lyr_first_channel");
  if (!first && channel !== "direct") { set(ls, "lyr_first_channel", channel); first = channel; }
  var signupChannel = channel === "direct" && first ? first : channel;

  function device() {
    if (/iPad|Tablet/i.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return "tablet";
    if (/Mobi|iPhone|iPod|Android/i.test(ua)) return "phone";
    return "computer";
  }
  function os() {
    if (/iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return "iOS";
    if (/Android/.test(ua)) return "Android";
    if (/Mac OS X/.test(ua)) return "macOS";
    if (/Windows/.test(ua)) return "Windows";
    if (/CrOS/.test(ua)) return "ChromeOS";
    if (/Linux/.test(ua)) return "Linux";
    return "Other";
  }
  function browser() {
    if (/Instagram/.test(ua)) return "Instagram app";
    if (/Barcelona/.test(ua)) return "Threads app";
    if (/FBAN|FBAV/.test(ua)) return "Facebook app";
    if (/Edg\//.test(ua)) return "Edge";
    if (/CriOS|Chrome\//.test(ua)) return "Chrome";
    if (/FxiOS|Firefox\//.test(ua)) return "Firefox";
    if (/Safari\//.test(ua)) return "Safari";
    return "Other";
  }

  var vid = get(ls, "lyr_vid");
  if (!vid) { vid = (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(16).slice(2)); set(ls, "lyr_vid", vid); }

  var visit = {
    page: C.page || "waitlist", channel: channel,
    utm_source: utm.utm_source, utm_medium: utm.utm_medium, utm_campaign: utm.utm_campaign, utm_content: utm.utm_content,
    referrer: (document.referrer || "").slice(0, 300), device: device(), os: os(), browser: browser(),
    timezone: (Intl.DateTimeFormat().resolvedOptions().timeZone || ""), language: navigator.language || "",
    screen: screen.width + "x" + screen.height, visitor_id: vid
  };
  var geo = {};
  var visitId = null;

  var visitP = rpc("waitlist_log_visit", visit).then(function (id) { visitId = id; return id; }).catch(function () { return null; });
  var geoP = fetch("https://get.geojs.io/v1/ip/geo.json").then(function (r) { return r.json(); })
    .then(function (g) { geo = { city: g.city || "", region: g.region || "", country: g.country || "" }; return geo; })
    .catch(function () { return geo; });
  Promise.all([visitP, geoP]).then(function (a) {
    if (a[0] && geo.country) rpc("waitlist_visit_location", { visit_id: a[0], city: geo.city, region: geo.region, country: geo.country }).catch(function () {});
  });

  // ---- signup ----
  var EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
  var shareUrl = location.origin + location.pathname + "?utm_source=share";

  function doneBox() {
    var d = document.createElement("div");
    d.className = "done-box";
    d.setAttribute("tabindex", "-1");
    d.innerHTML = "<h3>You're on the list.</h3><p>We'll email you when Lyricate® is ready on iOS. Know someone who'd play?</p>" +
      '<button type="button" class="btn">Share Lyricate</button>';
    d.querySelector("button").addEventListener("click", function () {
      var b = this;
      if (navigator.share) { navigator.share({ title: "Lyricate", text: "Walk the lyrics. Earn the points. Join the Lyricate waitlist:", url: shareUrl }).catch(function () {}); }
      else if (navigator.clipboard) { navigator.clipboard.writeText(shareUrl).then(function () { b.textContent = "Link copied"; }); }
      else { window.prompt("Copy this link", shareUrl); }
    });
    return d;
  }

  function onSubmit(e) {
    e.preventDefault();
    var f = e.currentTarget, input = f.querySelector("input[type=email]"), msg = f.querySelector(".msg"), btn = f.querySelector("button[type=submit]");
    var email = (input.value || "").trim();
    msg.textContent = "";
    input.removeAttribute("aria-invalid");
    if (!EMAIL.test(email)) { msg.textContent = "Enter a valid email address."; input.setAttribute("aria-invalid", "true"); input.focus(); return; }
    btn.disabled = true; btn.textContent = "Joining…";
    var send = function () {
      return rpc("waitlist_join", {
        email: email, early_access: f.querySelector("input[name=early]").checked,
        channel: signupChannel, utm_source: utm.utm_source, utm_campaign: utm.utm_campaign,
        device: visit.device, city: geo.city || "", region: geo.region || "", country: geo.country || "",
        visit_id: visitId, visitor_id: vid
      });
    };
    // give the visit log a moment to land so the signup links to it
    Promise.race([visitP, new Promise(function (r) { setTimeout(r, 1500); })]).then(send).then(function (res) {
      if (res === "ok") {
        var d = doneBox();
        document.querySelectorAll(".wl-form").forEach(function (other) { if (other !== f) other.replaceWith(doneBox()); });
        f.replaceWith(d); d.focus();
      } else {
        msg.textContent = "Enter a valid email address."; input.setAttribute("aria-invalid", "true");
        btn.disabled = false; btn.textContent = "Join the waitlist";
      }
    }).catch(function () {
      msg.textContent = "That didn't go through. Check your connection and try again.";
      btn.disabled = false; btn.textContent = "Join the waitlist";
    });
  }
  document.querySelectorAll(".wl-form").forEach(function (f) { f.addEventListener("submit", onSubmit); });
})();
