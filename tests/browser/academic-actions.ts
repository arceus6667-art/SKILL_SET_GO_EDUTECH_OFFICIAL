export async function examStaffAction(mode: string, _previous: unknown, form: FormData) {
  const response = await fetch("/fixture/grade", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ mode, fields: Object.fromEntries(form) }) });
  return response.json();
}
export async function requestCourseCredential() { return { message: "Fixture: publication issues the certificate automatically." }; }
const router = { refresh() {} };
export function useRouter() { return router; }
