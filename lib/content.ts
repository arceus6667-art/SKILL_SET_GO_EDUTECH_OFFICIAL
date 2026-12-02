export const name = "Skill Set Go Edutech";
export const tagline = "Learn. Build. Prove.";
export const description = "Build practical skills through structured virtual internships across 12 professional domains. Complete guided projects at your own pace and earn verifiable credentials upon successful completion.";

export const navigation = [
  { label: "Home", href: "/" },
  { label: "Internships", href: "/internships" },
  { label: "Courses", href: "/courses" },
  { label: "Verify", href: "/verify" },
] as const;

export const information = [
  { label: "FAQs", href: "/faq" },
  { label: "Contact", href: "/contact" },
  { label: "Privacy policy", href: "/privacy-policy" },
  { label: "Terms and conditions", href: "/terms-and-conditions" },
  { label: "Refund policy", href: "/refund-policy" },
  { label: "Staff login", href: "/staff/login" },
] as const;

export const categories = ["Data & Intelligence", "Software Development", "Infrastructure & Security", "Product & Design", "Business & Technology", "Engineering"] as const;
type Category = typeof categories[number];

export interface Programme {
  slug: string;
  title: string;
  category: Category;
  summary: string;
  project: string;
  duration: string;
  delivery: string;
  enrollmentEnabled: boolean;
}

function programme(slug: string, title: string, category: Category, summary: string, project: string): Programme {
  return { slug, title, category, summary, project, duration: "1 month", delivery: "Virtual · Self-paced", enrollmentEnabled: true };
}

export const programmes: readonly Programme[] = [
  programme("ai-machine-learning", "Artificial Intelligence & Machine Learning", "Data & Intelligence", "Train and evaluate machine learning models through guided experiments on real-world-style datasets.", "Compare a baseline and a trained model on a public dataset. Explain the evaluation results and limitations."),
  programme("data-science", "Data Science", "Data & Intelligence", "Turn raw data into useful insights through cleaning, visualisation and exploratory analysis.", "Create an exploratory notebook and a short report explaining the patterns in a public dataset."),
  programme("python-programming", "Python Programming", "Software Development", "Build practical Python scripts and small applications that solve everyday problems.", "Create a command-line tool that turns structured input into a useful report."),
  programme("web-development", "Web Development", "Software Development", "Build responsive, accessible websites and learn how frontends work with APIs.", "Build an accessible web interface that reads and displays data from a public API."),
  programme("mobile-app-development", "Mobile App Development", "Software Development", "Design mobile interfaces, build app flows and work with on-device data.", "Prototype a mobile task planner with a working navigation flow and local storage."),
  programme("cybersecurity", "Cybersecurity", "Infrastructure & Security", "Practise defensive security fundamentals, threat modelling and incident documentation.", "Review a fictional organisation’s security posture and propose defensive improvements."),
  programme("cloud-devops", "Cloud Computing & DevOps", "Infrastructure & Security", "Explore cloud environments, automated builds and dependable delivery workflows.", "Package a small application and document a repeatable build and deployment workflow."),
  programme("ui-ux-design", "UI/UX Design", "Product & Design", "Translate user needs into accessible interface designs and interactive prototypes.", "Design a prototype for a focused user task and explain changes made after usability feedback."),
  programme("blockchain-web3", "Blockchain & Web3", "Software Development", "Explore distributed ledgers, smart-contract concepts and decentralised application design.", "Prototype how a public record could be checked in a test environment."),
  programme("digital-marketing-seo", "Digital Marketing & SEO", "Business & Technology", "Plan a campaign and practise content strategy, search optimisation and measurement.", "Create an SEO and content plan with a measurement framework for a sample business."),
  programme("financial-engineering", "Financial Engineering", "Business & Technology", "Explore financial data, quantitative methods and models for comparing risk.", "Analyse historical data and explain how assumptions affect a simple risk model."),
  programme("mechatronics", "Mechatronics", "Engineering", "Explore how sensing, control and mechanical systems work together through simulation.", "Simulate a basic feedback control system and document how it responds to changes."),
];

export const journey = [
  { title: "Register and select a domain", text: "Choose a programme that matches the skills you want to build." },
  { title: "Receive portal access", text: "Use your enrollment instructions to access your learning workspace." },
  { title: "Complete guided assignments", text: "Work through the resources and submit your projects for review." },
  { title: "Earn approved credentials", text: "Receive eligible credentials after successful completion and approval." },
];

export const benefits = [
  { key: "resources", title: "Learning resources", text: "Materials to guide you through the work in your domain.", enabled: true },
  { key: "assignments", title: "Project assignments", text: "Practical tasks that give you a chance to apply what you learn.", enabled: true },
  { key: "credentials", title: "Verifiable credentials", text: "Approved credentials for learners who meet the completion requirements.", enabled: true },
  { key: "offers", title: "Internship offer letters", text: "Available for batches that include an approved offer letter.", enabled: false },
  { key: "certificates", title: "Completion certificates", text: "Available where a certificate is included in the approved batch.", enabled: false },
  { key: "community", title: "Community support", text: "Available for batches that include community access.", enabled: false },
] as const;

export const faq = [
  { question: "How are the internships delivered?", answer: "Internships run virtually, with resources and guided assignments you can work through at your own pace. Check your selected programme for its duration and the batch panel for registration dates." },
  { question: "Can I choose my internship domain?", answer: "Yes. Browse the internship catalogue, open a programme to see its focus, and select your preferred domain during registration." },
  { question: "When will I get portal access?", answer: "Follow the enrollment instructions for your batch. Portal access is provided after your enrollment is confirmed." },
  { question: "How do I earn a credential?", answer: "Complete the required assignments and meet the programme’s review criteria. Eligible credentials are issued after approval." },
];
