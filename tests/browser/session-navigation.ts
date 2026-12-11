export function usePathname() {
  return window.location.pathname;
}
const router = {
    replace: (url: string) => window.location.replace(url),
    refresh: () => window.location.reload(),
};
export function useRouter() {
  return router;
}
