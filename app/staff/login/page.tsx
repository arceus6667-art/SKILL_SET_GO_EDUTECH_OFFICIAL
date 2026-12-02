import type { Metadata } from "next";
import { PortalAccess } from "@/components/portal-access";

export const metadata: Metadata = { title: "Staff login", robots: { index: false, follow: true } };

export default function StaffLogin() { return <PortalAccess staff />; }
