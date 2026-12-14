function scanning() {
  return location.pathname === "/controller/" && new URLSearchParams(location.hash.slice(1)).has("token");
}

async function claimController(token) {
  document.documentElement.classList.add("pairing");
  const status = document.querySelector("#claim");
  const fragment = location.hash;
  let message = "This QR code is invalid or expired. Press K in the game and scan a new code.";
  if (token && new URLSearchParams(location.search).get("claimed") !== "1") {
    status.textContent = "Connecting to your game…";
    try {
      const response = await fetch("/claim", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token }),
        redirect: "error",
        signal: AbortSignal.timeout(12000)
      });
      if (response.ok && location.hash === fragment) {
        location.replace("/controller/?claimed=1" + fragment);
        return;
      }
      if (response.status >= 500 || response.status === 429) {
        message = "The game is busy. Wait a moment and scan the QR code again.";
      }
    } catch {
      message = "Couldn’t reach your game. Check your connection and scan the QR code again.";
    }
  }
  if (location.hash !== fragment) return;
  history.replaceState(null, "", location.pathname);
  status.textContent = message;
}

function openInvite() {
  if (scanning()) claimController(new URLSearchParams(location.hash.slice(1)).get("token"));
}
addEventListener("hashchange", openInvite);
openInvite();

const draftKey = "six:username-draft";
const validName = name => /^[A-Za-z0-9_]{3,16}$/.test(name);
const cleanName = text => text.trim().replace(/^@/, "");

// keep a suggestion in this tab across the google redirect or an email retry.
// a fragment can only prefill the editor. saving always needs a form submission.
function remember(name) {
  try {
    if (name) sessionStorage.setItem(draftKey, name);
    else sessionStorage.removeItem(draftKey);
  } catch {}
}

function suggestedName() {
  // the account callback returns to /play/ after linking the hub. resume
  // this tab's draft there, but accept new suggestions only on the account page.
  const account = location.pathname === "/account/" || location.pathname === "/account";
  if (!account && location.pathname !== "/play/") return "";
  const incoming = account ? new URLSearchParams(location.hash.slice(1)).get("claim") : null;
  if (incoming !== null) {
    const name = cleanName(incoming);
    const draft = validName(name) ? name : "";
    remember(draft);
    history.replaceState(null, "", location.pathname + location.search);
    return draft;
  }
  try {
    const name = sessionStorage.getItem(draftKey);
    if (name && validName(name)) return name;
  } catch {}
  return "";
}

const el = id => document.getElementById(id);

function driverIdentity(player, draft, callbackURL, edition, memberSince) {
  const form = el("username-form");
  const input = el("username");
  const edit = el("username-edit");
  const save = el("username-save");
  const error = el("username-error");
  const nav = el("member").querySelector("nav");
  if (edition && el("licence-open")) {
    el("edition").textContent = edition.label;
    const openLicence = el("licence-open");
    openLicence.hidden = false;
    openLicence.onclick = async () => {
      openLicence.disabled = true;
      try {
        const { showLicence } = await import("/licence.js");
        await showLicence(player, edition, memberSince);
      } catch {
        el("auth-error").textContent = "Couldn’t load your licence. Please refresh and try again.";
      } finally {
        openLicence.disabled = false;
      }
    };
  }

  function show(message = "") {
    form.hidden = true;
    el("profile").hidden = false;
    el("founder-number").textContent = "#" + String(player.number).padStart(4, "0");
    el("driver").textContent = player.name;
    el("driver").classList.toggle("named", !!player.username);
    el("driver").classList.toggle("long", player.username && player.username.length > 11);
    el("welcome").hidden = !message;
    el("welcome").textContent = message;
    edit.querySelector("span").textContent = player.username ? "Edit username" : "Claim username";
  }

  function clearError() {
    error.textContent = "";
    input.removeAttribute("aria-invalid");
  }

  function open(name) {
    clearError();
    el("profile").hidden = true;
    el("username-label").textContent = player.username ? "Edit username" : "Claim your username";
    el("username-help").textContent = player.username
      ? "Changing names lets others claim @" + player.username + "."
      : "Other drivers see this above your car.";
    save.textContent = player.username ? "Save username" : "Claim username";
    input.value = name;
    form.hidden = false;
  }

  function cancel() {
    remember("");
    show();
    edit.focus();
  }

  edit.onclick = () => {
    open(player.username || "");
    input.focus();
    input.select();
  };
  el("username-cancel").onclick = cancel;
  form.onkeydown = event => {
    if (event.key === "Escape" && !save.disabled) cancel();
  };
  input.oninput = () => {
    clearError();
    if (/^@(?!@)/.test(input.value)) input.value = input.value.slice(1);
  };
  function saving(active) {
    input.readOnly = active;
    nav.inert = active;
    for (const button of [save, el("username-cancel"), el("signout")]) button.disabled = active;
    save.textContent = active ? "Saving…" : player.username ? "Save username" : "Claim username";
  }
  form.onsubmit = async event => {
    event.preventDefault();
    if (save.disabled) return;
    clearError();
    const username = cleanName(input.value);
    if (!validName(username)) {
      error.textContent = "Use 3 to 16 letters, numbers or underscores.";
      input.setAttribute("aria-invalid", "true");
      input.focus();
      return;
    }
    if (username === player.username) return cancel();
    saving(true);
    try {
      const response = await fetch("/api/username/claim", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username }), redirect: "error", signal: AbortSignal.timeout(15000)
      });
      if (response.ok) {
        const message = player.username ? "Username updated" : "Welcome to The 6ix,";
        player = (await response.json()).player;
        remember("");
        show(message);
        el("greeting").focus({ preventScroll: true });
        return;
      }
      if (response.status === 401) {
        remember(username);
        location.replace(callbackURL);
        return;
      }
      if (response.status === 409 || response.status === 400) {
        error.textContent = "That username isn’t available. Try another.";
        input.setAttribute("aria-invalid", "true");
        input.focus();
        input.select();
      } else if (response.status === 429) error.textContent = "Too many attempts. Wait a minute and try again.";
      else error.textContent = "Couldn’t save your username. Try again shortly.";
    } catch {
      error.textContent = "Couldn’t connect. Check your connection and try again.";
    } finally {
      saving(false);
    }
  };

  show();
  if (draft && draft !== player.username) open(draft);
  else remember("");
}

function startingPoints({ next, spawns }) {
  const picker = el("start-picker");
  const trigger = el("spawn");
  const list = el("start-list");
  function choose(path) {
    const target = path + (path.includes("?") ? "&" : "?") + "online=";
    el("drive").href = target + "0";
    el("join").href = target + "1";
    if (!spawns) return;
    const spot = spawns.find(s => s.path === path);
    el("spawn-title").textContent = spot.title;
    trigger.hidden = false;
    for (const button of list.children)
      button.setAttribute("aria-pressed", String(button.value === path));
  }
  choose(next);
  if (!spawns) return;
  trigger.onclick = () => {
    // load the small game views only if the player opens the picker.
    if (!list.childElementCount) {
      for (const spot of spawns) {
        const button = document.createElement("button");
        button.type = "button";
        button.value = spot.path;
        if (spot.id !== undefined) {
          const image = document.createElement("img");
          image.alt = "";
          image.src = "/media/starts/" + (spot.id || "bremner") + ".jpg";
          button.append(image);
        }
        const title = document.createElement("strong");
        title.textContent = spot.title;
        const street = document.createElement("small");
        street.textContent = spot.street;
        button.append(title, street);
        button.onclick = () => {
          choose(spot.path);
          picker.close();
        };
        list.append(button);
      }
      choose(next);
    }
    picker.showModal();
    list.querySelector('[aria-pressed="true"]').focus();
  };
  el("start-close").onclick = () => picker.close();
}

function regionalLaunch({ city, next, player, subscribed }) {
  document.title = city + " | Open City Streets";
  el("identity").hidden = true;
  el("destination").hidden = false;
  el("city-name").textContent = city;
  el("city-driver").textContent = player.username || player.name;
  el("drive").href = next + "?online=0";
  el("drive").querySelector("small").textContent = "Drive or fly around " + city;
  el("join").hidden = true;
  el("multiplayer-alert").hidden = false;

  const button = el("notify");
  const label = el("notify-label");
  const detail = el("notify-detail");
  const error = el("auth-error");
  detail.after(error);
  function render() {
    button.classList.toggle("subscribed", subscribed);
    el("undo").hidden = !subscribed;
    label.textContent = subscribed ? "You’re on the list" : "Notify me about multiplayer";
    detail.textContent = subscribed
      ? "We’ll email you when multiplayer opens in " + city + "."
      : "Get one email when multiplayer opens in " + city + ".";
  }
  if (typeof subscribed !== "boolean") {
    label.textContent = "Retry notification status";
    detail.textContent = "We couldn’t check your request. You can still play solo.";
    button.onclick = () => location.reload();
    return;
  }
  render();
  button.onclick = async () => {
    const wanted = !subscribed;
    button.disabled = true;
    error.textContent = "";
    label.textContent = wanted ? "Saving…" : "Removing…";
    el("undo").hidden = true;
    try {
      const response = await fetch("/api/multiplayer-notifications", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ city: document.querySelector("[data-world]").dataset.world, subscribed: wanted }),
        redirect: "error", keepalive: true, signal: AbortSignal.timeout(10000),
      });
      if (response.status === 401) return location.reload();
      if (response.status === 429) error.textContent = "Please wait a minute before trying again.";
      else if (response.ok && (await response.json()).subscribed === wanted) subscribed = wanted;
      else error.textContent = "Couldn’t save your choice. Please try again.";
    } catch {
      error.textContent = "Couldn’t confirm your choice. Check your connection and try again.";
    } finally {
      render();
      button.disabled = false;
    }
  };
}

function account(state) {
  const next = state.next;
  const callbackURL = "/account/?next=" + encodeURIComponent(next);
  const error = el("auth-error");
  const address = el("address");
  const otp = el("otp");
  const draft = next === "/controller/" ? "" : suggestedName();
  if (draft) {
    for (const link of document.querySelectorAll(".back, .launch")) link.onclick = () => remember("");
  }

  async function request(path, body, fallback) {
    error.textContent = "";
    const controls = document.querySelectorAll("#login button,#member button");
    for (const button of controls) button.disabled = true;
    address.readOnly = otp.readOnly = true;
    try {
      const response = await fetch("/api/auth/" + path, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body), redirect: "error", signal: AbortSignal.timeout(15000)
      });
      if (response.ok) return response;
      if (response.status === 429) error.textContent = "Too many attempts. Wait a minute and try again.";
      else if (response.status >= 500) error.textContent = "Sign-in is unavailable right now. Try again shortly.";
      else error.textContent = fallback;
    } catch {
      error.textContent = "Couldn’t connect. Check your connection and try again.";
    } finally {
      for (const button of controls) button.disabled = false;
      address.readOnly = otp.readOnly = false;
    }
  }

  if (state.city || next === "/cities/") {
    document.title = (state.city || "Sign in") + " | Open City Streets";
    document.querySelector(".back").href = "https://opencitystreets.com/#next";
    document.querySelector(".back span").textContent = "All cities";
    document.querySelector(".entry").setAttribute("aria-label", "Open City Streets");
    document.querySelector("h1 img").hidden = true;
    el("city-brand").hidden = false;
    el("heading").textContent = state.city ? "Play " + state.city + " solo" : "Sign in to your account";
    el("world-detail").hidden = false;
  }
  if (state.player) {
    el("member").hidden = false;
    if (state.city) regionalLaunch(state);
    else {
      document.title = "Choose how to play | The 6ix";
      driverIdentity(state.player, draft, callbackURL, state.edition, state.memberSince);
      startingPoints(state);
      if (state.soloOnly) {
        el("join").hidden = true;
        el("drive").querySelector("small").textContent = "Multiplayer is temporarily unavailable";
      }
    }
    el("signout").onclick = async () => {
      if (await request("sign-out", {}, "Couldn’t sign out. Try again.")) {
        remember("");
        location.replace(callbackURL);
      }
    };
    return;
  }
  if (next === "/controller/") {
    document.title = "Phone controller | The 6ix";
    el("heading").textContent = "Connect your phone";
    el("manual").hidden = false;
  } else if (draft && !state.city && next !== "/cities/") {
    el("heading").textContent = "Claim your username";
    el("candidate").textContent = "@" + draft;
    el("draft").hidden = false;
  }
  el("login").hidden = false;
  el("providers").after(error);
  el("signin").hidden = !state.email;
  el("google").hidden = !state.google;
  el("divider").hidden = !state.google || !state.email;
  if (!state.google && !state.email) {
    error.textContent = "Sign-in is temporarily unavailable. Please try again later.";
    return;
  }
  if (new URLSearchParams(location.search).has("error")) {
    error.textContent = "Sign-in didn’t finish. Please try again.";
  }
  el("google").onclick = async () => {
    const failed = "Couldn’t start Google sign-in. Try again.";
    const response = await request("sign-in/social", { provider: "google", callbackURL }, failed);
    if (!response) return;
    const data = await response.json().catch(() => null);
    if (data?.url?.startsWith("https://accounts.google.com/")) location.assign(data.url);
    else error.textContent = failed;
  };
  function verification(show) {
    el("providers").hidden = show;
    el("verify").hidden = !show;
    (show ? otp : el("providers")).after(error);
    otp.value = "";
    otp.removeAttribute("aria-invalid");
    error.textContent = "";
    (show ? otp : address).focus();
  }
  async function send(event) {
    event.preventDefault();
    const email = address.value.trim();
    const response = await request("email-otp/send-verification-otp", { email, type: "sign-in" },
      "Couldn’t send a code. Check your email address and try again.");
    if (!response) return;
    el("sent").textContent = el("verify").hidden ? "We sent a code to" : "New code sent to";
    el("recipient").textContent = email;
    verification(true);
  }
  el("signin").onsubmit = send;
  el("change").onclick = () => verification(false);
  el("resend").onclick = send;
  el("verify").onsubmit = async event => {
    event.preventDefault();
    const response = await request("sign-in/email-otp", { email: address.value.trim(), otp: otp.value, next },
      "That code is incorrect or expired. Try again or request another code.");
    if (response) location.replace(callbackURL);
    else {
      otp.setAttribute("aria-invalid", "true");
      otp.focus();
      otp.select();
    }
  };
}
// a restored page can predate a sign-in or sign-out in this tab.
addEventListener("pageshow", event => {
  if (event.persisted && !scanning()) location.reload();
});
account(JSON.parse(document.getElementById("account-state").textContent));
