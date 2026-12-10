import type { ComponentProps } from "react";
// The standalone component test has no Next router; navigation is an ordinary link.
export default function TestLink(props: ComponentProps<"a">) {
  return <a {...props} />;
}
