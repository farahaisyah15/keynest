(() => {
  "use strict";

  const $ = (selector) => document.querySelector(selector);
  const $$ = (selector) => document.querySelectorAll(selector);
  const config = window.KEYNEST_CONFIG;

  if (!window.supabase || !config) {
    $("#boot").textContent = "KeyNest could not load. Check your connection and that the site was built (see README).";
    return;
  }

  const FUNCTION_NAME = "keynest-update-password";
  const MIN_LENGTH = config.minPasswordLength;

  // sessionStorage: the session ends when the tab closes.
  // Own storageKey: avoids sharing a session with your other apps on the same domain.
  const client = window.supabase.createClient(config.supabaseUrl, config.publishableKey, {
    auth: { storage: window.sessionStorage, storageKey: "keynest-auth" },
  });

  let email = null; // null = signed out

  function showMessage(id, text, type = "error") {
    const box = $(id);
    box.textContent = text;
    box.className = `message ${type}`;
    box.hidden = !text;
  }

  function clearPasswords() {
    $$("#password, #new-password, #confirm-password").forEach((input) => (input.type = "password", input.value = ""));
    $$("[data-toggle]").forEach((button) => {
      button.textContent = "Show";
      button.setAttribute("aria-pressed", "false");
    });
  }

  function route() {
    if (!email) return;
    const page = location.hash === "#password" ? "password" : "dashboard";
    $$("[data-page]").forEach((el) => (el.hidden = el.dataset.page !== page));
    $$("[data-nav]").forEach((el) => el.toggleAttribute("aria-current", el.dataset.nav === page));
    clearPasswords();
    showMessage("#password-message", "");
  }

  function render(session) {
    const nextEmail = session?.user?.email ?? null;
    const changed = nextEmail !== email || !$("#boot").hidden;
    email = nextEmail;
    if (!changed) return; // e.g. a token refresh: keep what the user is typing
    $("#boot").hidden = true;
    $("#login-view").hidden = Boolean(email);
    $("#app-view").hidden = !email;
    $$("[data-email]").forEach((el) => (el.textContent = email ?? ""));
    $("[data-email-input]").value = email ?? "";
    clearPasswords();
    route();
  }

  // Sign out this browser only. The default ("global") would also sign out your other apps.
  const signOutHere = () => client.auth.signOut({ scope: "local" });

  async function busy(form, label, task) {
    const button = form.querySelector("[type=submit]");
    const original = button.textContent;
    button.disabled = true;
    button.textContent = label;
    try {
      await task();
    } finally {
      button.disabled = false;
      button.textContent = original;
    }
  }

  $("#login-form").addEventListener("submit", (event) => {
    event.preventDefault();
    showMessage("#login-message", "");
    busy(event.target, "Signing in…", async () => {
      const { error } = await client.auth.signInWithPassword({
        email: $("#email").value.trim(),
        password: $("#password").value,
      });
      if (error) {
        showMessage("#login-message", error.code === "invalid_credentials" ? "Wrong email or password." : `Could not sign in: ${error.message}`);
      }
    });
  });

  $("#password-form").addEventListener("submit", (event) => {
    event.preventDefault();
    const password = $("#new-password").value;
    const confirmation = $("#confirm-password").value;
    const fail = (text) => showMessage("#password-message", text);

    if ([...password].length < MIN_LENGTH) return fail(`Password must be at least ${MIN_LENGTH} characters.`);
    if (new TextEncoder().encode(password).length > 72) return fail("Password is too long (maximum 72 bytes).");
    if (password !== confirmation) return fail("The two passwords do not match.");
    showMessage("#password-message", "");

    busy(event.target, "Updating…", async () => {
      const { data, error } = await client.functions.invoke(FUNCTION_NAME, { body: { password } });

      if (error) {
        const response = error.context instanceof Response ? error.context : null;
        const body = response ? await response.json().catch(() => null) : null;
        if (body?.error) return fail(body.error);
        if (response?.status === 401) return fail("Your session has expired. Log out and sign in again.");
        if (response) return fail(`Password not confirmed as changed (server answered ${response.status}). Check that the function is deployed.`);
        return fail("Could not reach the password service. Your password may or may not have changed: try signing in with the new one before retrying.");
      }
      if (data?.ok !== true) return fail("Unexpected server response. Password change not confirmed.");

      // Supabase has now revoked every session for this account, including this one.
      clearPasswords();
      await signOutHere();
      render(null);
      history.replaceState(null, "", location.pathname);
      showMessage("#login-message", "Password updated. Sign in with your new password.", "success");
    });
  });

  $("#logout").addEventListener("click", async () => {
    const { error } = await signOutHere();
    if (error) return window.alert(`Could not log out: ${error.message}`);
    history.replaceState(null, "", location.pathname);
    showMessage("#login-message", "You have logged out.", "success");
  });

  $$("[data-toggle]").forEach((button) =>
    button.addEventListener("click", () => {
      const input = document.getElementById(button.dataset.toggle);
      const show = input.type === "password";
      input.type = show ? "text" : "password";
      button.textContent = show ? "Hide" : "Show";
      button.setAttribute("aria-pressed", String(show));
    }),
  );

  $$("[data-min-length]").forEach((el) => (el.textContent = MIN_LENGTH));
  window.addEventListener("hashchange", route);
  // Fires once on load with the saved session (or null), then on every sign-in and sign-out.
  client.auth.onAuthStateChange((_event, session) => render(session));
})();
