# Official internship content integration

The existing Next.js/TypeScript application, Google/account identity, Supabase Postgres and private Storage, Cashfree workflow and PDF credential engine are reused. No separate portal or student identities were created.

## Production content

Migration: `20261223212439_domain_handbook_content.sql`.

- 12 published internship domains.
- 13 private, actual PDFs (9,534,498 bytes), uploaded and downloaded with matching SHA-256 hashes.
- 48 published academic weekly groups for the existing January 2027 cohort.
- 187 source-derived task/evidence groups and 60 external credential recommendations.
- One universal Start Here document, plus the appropriate domain handbook per enrollment.
- The additional AI/ML detailed execution guide was not located in the supplied files. It has not been fabricated or represented as uploaded. A staff member can add it as another AI/ML resource when available.

| Domain slug | Primary source filename |
| --- | --- |
| ai-machine-learning | Skill_Set_Go_AI_ML_Guidance_External_Certifications_Jan_2027_Final.pdf |
| mobile-app-development | Skill_Set_Go_App_Development_Handbook_Jan_2027_Final.pdf |
| blockchain-web3 | Skill_Set_Go_Blockchain_Web3_Handbook_Jan_2027_Final.pdf |
| cloud-devops | Skill_Set_Go_Cloud_DevOps_Handbook_Jan_2027_Final.pdf |
| cybersecurity | Skill_Set_Go_Cybersecurity_Handbook_Jan_2027_Final.pdf |
| data-science | Skill_Set_Go_Data_Science_Handbook_Jan_2027_Final.pdf |
| digital-marketing-seo | Skill_Set_Go_Digital_Marketing_SEO_Handbook_Jan_2027_Final.pdf |
| financial-engineering | Skill_Set_Go_Financial_Engineering_Handbook_Jan_2027_Final.pdf |
| mechatronics | Skill_Set_Go_Mechatronics_Handbook_Jan_2027_Final.pdf |
| python-programming | Skill_Set_Go_Python_Development_Handbook_Jan_2027_Final.pdf |
| ui-ux-design | Skill_Set_Go_UI_UX_Design_Handbook_Jan_2027_Final.pdf |
| web-development | Skill_Set_Go_Web_Development_Handbook_Jan_2027_Final.pdf |

Common resource: `Skill_Set_Go_Guidance_for_Step_by_Step_Completion_of_Internship.pdf`.

`content/internship-handbooks-2027.json` records hashes, versions, source pages, roadmap sequence, evidence and recommendation links. Original binaries and their embedded hyperlinks remain unchanged. The portal explicitly supersedes older four-credential/progressive-issuance policy wording with the current three-credential/final-issuance rules.

The Mechatronics PDF calls its track a 16-task roadmap but supplies summary groups rather than 16 individual definitions. Its eleven semicolon-delimited source groups are preserved, including the complete integrated-capstone summary. Additional requirements were not invented. Other project/tool detail remains available in the full handbook. Cloud page 3 has a vertically centered row label; extraction explicitly preserves the verified Week 3/4 boundary.

## Student and staff behavior

Students receive universal and enrollment-scoped resources with Read Online and Download PDF actions. The PDF.js reader renders pages directly, provides page navigation, zoom, readable page text, original page links, reload and a fullscreen action with an honest fallback where browser fullscreen is unsupported. A protected server route authorizes each document request and renews short-lived upstream access. No storage service key or signed URL is exposed to the reader.

Weekly tasks include stable IDs, original evidence expectations and source-page links. A checklist, preview and persisted submission receipt distinguish readiness, submission and approval. Files must have completed upload and belong to the enrollment; marking ready alone cannot satisfy a proof requirement. Schedule a Meet from a task populates its week, stable identifier and title. The existing 24-hour advance rule and manual confirmation with a real meeting URL remain enforced.

The staff workspace supports PDF replacement with retained version history, private downloads, standard task-editing fields, deadlines, credential options and existing review workflows. An idempotent import retains IDs; changing requirements after student submissions requires explicit reconciliation. Archived PDFs remain staff-accessible but cannot be read by students through either the application or Storage policy.

Optional contributions remain separate from academic completion. Four approved weekly submissions, three distinct verified credentials, full duration, cohort completion and the 1 February 2027 global restriction govern final document eligibility. The existing engine creates the three final PDFs only from approved templates and verified data, with stable IDs, verification and retry-safe issuance.

## Validation and release limitations

Automated suite: 38 passing tests, including all twelve content mappings, four evidence-backed weekly submissions and approvals per domain, ownership denial, version replacement/history, idempotency, existing review/revision workflow, exactly three credentials, early issuance denial, deterministic three-document PDFs, QR/public verification, optional contributions, meetings and pricing. These tests use isolated database identities and controlled eligibility dates, not real student completion documents.

Browser checks used fictional local identities with the actual UI and SQL: mobile tasks, checklist, saved draft, submission receipt, approval remaining separate, task-specific meeting context, PDF rendering/page navigation/readable text/download, staff document version tools and desktop light/dark layout. Browser fullscreen was unavailable in the embedded test browser; the reader retains its fallback. A live authenticated internship student journey remains untested because production has no internship enrollments.

Production data checks preserve 73 Power BI enrollments, 3 course credentials and historical payment amounts. The 13 official storage objects match resource metadata and are private. New internship checkout remains 100000 paise (INR 1,000) for all domains; unrelated product prices and historical transactions are unchanged. No real payment was executed for testing.

January 2027 intake is now explicitly published by the owner, with registration closing at 14 January 2027, 23:59 IST. The older December cohort still needs its real completion date. Three institutional document templates are configured. Actual issuance still requires verified academic completion, full duration and the cohort completion date. Real invitation-email delivery and Cashfree payment tests require their corresponding live/test configuration; production keys must never be relabeled as test keys.

## Source maintenance

Run `scripts/inspect-internship-content.py` with the source folder, universal PDF and private inventory output. Then run `scripts/build-internship-content.py` to prepare a reviewed catalog/import snapshot. Never rewrite already-applied migrations for a new edition: create a new reviewed migration or use the staff version workflow. Keep original files and private extraction/upload material outside Git.

The build copies the matching PDF.js worker from the installed package into the generated public assets. The worker is not maintained as a separate committed binary.
