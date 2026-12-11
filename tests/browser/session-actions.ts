export async function signOut() {
  await fetch("/fixture/logout", { method: "POST" });
  window.location.assign(new URL("/login", window.location.origin).href);
}
