export function usePathname() {
  return window.location.pathname;
}
const router = {
    push: (url: string) => window.location.assign(url),
    replace: (url: string) => window.location.replace(url),
    refresh: () => window.location.reload(),
};
export function useRouter() {
  return router;
}
