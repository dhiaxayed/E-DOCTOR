import type { MetadataRoute } from "next"

function getSiteUrl() {
  try {
    return new URL(process.env.SITE_URL ?? "http://localhost:3000")
  } catch {
    return new URL("http://localhost:3000")
  }
}

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: ["/api/", "/secretariat"],
    },
    sitemap: new URL("/sitemap.xml", getSiteUrl()).toString(),
  }
}
