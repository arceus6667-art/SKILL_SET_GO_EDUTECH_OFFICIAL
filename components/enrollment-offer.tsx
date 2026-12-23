import Link from "next/link";
import { offerBenefits } from "@/lib/offer";
import { Button } from "@/components/ui/button";
export function EnrollmentOffer() {
  return <section className="frame section enrollment-offer" aria-labelledby="offer-title">
    <div><p className="eyebrow">INR 1,000 enrollment · One month · Virtual</p><h2 id="offer-title">Your next chapter. Everything included.</h2><p>Build practical skills with Skill Set Go Edutech. Follow four structured weeks, submit your evidence and receive final documents after verified completion.</p>
      <ul>{offerBenefits.map(item=><li key={item}><span aria-hidden="true">✓</span> {item}</li>)}</ul>
      <p>Offer Letters and secure portal access credentials will be issued via email within 24 hours of successful payment confirmation and profile validation. A secure password change is required at first login for administrator-provisioned accounts.</p>
      <p className="offer-note">Completion credentials require successful fulfillment and approval. External certifications follow provider policies. Community access is available 24/7; individual response times may vary. No additional completion-document fee for paid candidates.</p>
      <Button asChild><Link href="/register">Explore programmes & enroll · ₹1,000</Link></Button>
    </div>
    <aside className="pramman-feature"><p className="eyebrow">An initiative of Skill Set Go Edutech</p><h3>Pramman Forensics Science Academy</h3><p>Explore forensic-science learning through the Digital Forensics Internship Program: a one-month virtual programme with four guided assignments and flexible completion timelines.</p><p>Discover six forensic learning domains, practical assignments, and a review-led path to completion credentials.</p><a className="back-link" href="https://prammanforensics.in/" target="_blank" rel="noopener noreferrer">Explore Pramman Forensics Academy</a><p className="offer-note">Forensic programme details and enrollment are available on the academy’s official website.</p></aside>
  </section>;
}
