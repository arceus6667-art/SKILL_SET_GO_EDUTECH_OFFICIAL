import type { Metadata } from "next";
import { notFound, permanentRedirect } from "next/navigation";
import { ChevronDown, Mail } from "lucide-react";
import { ContentPage } from "@/components/content-page";
import { ContactForm } from "@/components/public-forms";
import { faq } from "@/lib/content";
import { getPolicies, type PolicyKind } from "@/lib/public-data";
import { contactContent, faqContent } from "@/lib/cms";
import { hasGateway } from "@/lib/supabase/server";

const pages = {
  faq: { title: "Frequently asked questions", description: "Find answers about enrollment, assignments, sign-in and credentials." },
  contact: { title: "Contact and support", description: "Get help with enrollment, portal access or issued credentials." },
  "privacy-policy": { title: "Privacy policy", kind: "privacy" },
  "terms-and-conditions": { title: "Terms and conditions", kind: "terms" },
  "refund-policy": { title: "Refund policy", kind: "refund" },
} as const;

const aliases = { privacy: "privacy-policy", terms: "terms-and-conditions", refund: "refund-policy" } as const;
const isInformation = (key: string): key is keyof typeof pages => Object.hasOwn(pages, key);
const isAlias = (key: string): key is keyof typeof aliases => Object.hasOwn(aliases, key);
type Props = { params: Promise<{ information: string }> };
export const dynamicParams = false;
export const revalidate = 60;

export function generateStaticParams() { return [...Object.keys(pages), ...Object.keys(aliases)].map((information) => ({ information })); }

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { information } = await params;
  return isInformation(information) ? { title: pages[information].title, alternates: { canonical: "/" + information } } : {};
}

const faqGroups = [
  { title: "Enrollment", questions: [...faq.slice(0, 3),
    { question: "Where can I check eligibility and fees?", answer: "Open the relevant internship details. Published eligibility, programme fees and batch information appear there when confirmed." }] },
  { title: "Sign-in and assignments", questions: [
    { question: "Can I sign in before my application is approved?", answer: "You can verify your identity with Google. Workspace access requires an approved enrollment and authorized profile." },
    { question: "How do I submit assignments?", answer: "Approved students will receive access instructions for the programme workspace. Follow the submission requirements for your domain." }] },
  { title: "Credentials and support", questions: [faq[3],
    { question: "How can I verify a document?", answer: "Enter the number on the Verify page or use the QR link printed on the issued document." },
    { question: "How can I contact support?", answer: "Use the Contact page and select the category that best matches your request." }] },
];

export default async function InformationPage({ params }: Props) {
  const { information } = await params;
  if (isAlias(information)) permanentRedirect("/" + aliases[information]);
  if (!isInformation(information)) notFound();
  const page = pages[information];
  const extra = information === "faq" ? await faqContent() : null;
  const email = information === "contact" ? (await contactContent()).email : undefined;
  const policy = "kind" in page ? (await getPolicies())?.find(({ kind }) => kind === (page.kind as PolicyKind)) : undefined;
  return <ContentPage label="Information" title={page.title} description={"description" in page ? page.description : undefined}>
    {information === "faq" && <div className="faq-list">{(extra ?? faqGroups).map(({ title, questions }) => <section key={title}><h2>{title}</h2>{questions.map(({ question, answer }) => <details key={question}><summary>{question}<ChevronDown size={19} aria-hidden="true" /></summary><p>{answer}</p></details>)}</section>)}</div>}
    {information === "contact" && <>
      {email && <a className="back-link" href={"mailto:" + email}><Mail size={17} aria-hidden="true" />{email}</a>}
      <ContactForm enabled={hasGateway} />
    </>}
    {"kind" in page && (policy ? <><p>Policy version {policy.version}</p><p className="policy-copy">{policy.body}</p></> : <p className="availability-message">The approved policy has yet to be published.</p>)}
  </ContentPage>;
}
