import { createRoot } from "react-dom/client";
import { CourseStore } from "../../components/course-store";
import { CourseTabs } from "../../components/course-tabs";
import type { StoreState } from "../../lib/store-model";
declare global {
  interface Window {
    STORE_FIXTURE: StoreState;
  }
}
createRoot(document.getElementById("root")!).render(
  <section className="frame course-area course-workspace">
    <p className="eyebrow">
      LOCAL TEST · FICTIONAL LEARNER · SIMULATED PAYMENT PROVIDER
    </p>
    <h1>Power BI Applied Analytics</h1>
    <p>Welcome, Local Test Learner · 28 estimated learning hours</p>
    <CourseTabs active="stores" />
    <CourseStore state={window.STORE_FIXTURE} mode="sandbox" />
  </section>,
);
