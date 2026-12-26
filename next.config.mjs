const config = {
  serverExternalPackages: ["pdfkit", "fontkit"],
  outputFileTracingIncludes: {
    "/api/cron/course-completion-email": ["./assets/certificate/**/*"],
    "/api/courses/uploads": ["./assets/certificate/**/*"],
    "/admin/courses": ["./assets/certificate/**/*"],
    "/admin/courses/exam": ["./assets/certificate/**/*"],
    "/api/internship/completion": ["./assets/certificate/**/*"],
    "/courses/power-bi-applied-analytics/certificate": [
      "./assets/certificate/**/*",
    ],
  },
  experimental: { serverActions: { bodySizeLimit: "10mb" } },
  poweredByHeader: false,
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "no-referrer" },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=()",
          },
          {
            key: "Content-Security-Policy",
            value: "frame-ancestors 'none'; base-uri 'self'; object-src 'none'",
          },
        ],
      },
      {
        source: "/student/resource/:id",
        headers: [
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          {
            key: "Content-Security-Policy",
            value: "frame-ancestors 'self'; base-uri 'self'; object-src 'none'",
          },
        ],
      },
    ];
  },
};

export default config;
