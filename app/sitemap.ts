import type { MetadataRoute } from "next"

function getSiteUrl() {
  try {
    return new URL(process.env.SITE_URL ?? "http://localhost:3000")
  } catch {
    return new URL("http://localhost:3000")
  }
}

export default function sitemap(): MetadataRoute.Sitemap {
  const baseUrl = getSiteUrl()

  return [
    {
      url: new URL("/", baseUrl).toString(),
      lastModified: new Date(),
      changeFrequency: "weekly",
      priority: 1,
    },
  ]
}
