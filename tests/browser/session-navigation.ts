export function usePathname() {
  return window.location.pathname;
}
export function useRouter() {
  return {
    replace: (url: string) => window.location.replace(url),
    refresh: () => window.location.reload(),
  };
}
