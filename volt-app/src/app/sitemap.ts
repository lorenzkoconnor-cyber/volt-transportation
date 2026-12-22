import type { MetadataRoute } from "next";

const BASE_URL = "https://volt-transportation.com";

export default function sitemap(): MetadataRoute.Sitemap {
  const routes = [
    { url: "/", priority: 1.0, changeFrequency: "weekly" as const },
    { url: "/about", priority: 0.8, changeFrequency: "monthly" as const },
    { url: "/how-it-works", priority: 0.8, changeFrequency: "monthly" as const },
    { url: "/airport-shuttle-service", priority: 0.9, changeFrequency: "monthly" as const },
    { url: "/pricing", priority: 0.9, changeFrequency: "monthly" as const },
    { url: "/locations", priority: 0.8, changeFrequency: "monthly" as const },
    { url: "/atl-pickup", priority: 0.8, changeFrequency: "monthly" as const },
    { url: "/contact", priority: 0.7, changeFrequency: "monthly" as const },
    { url: "/military", priority: 0.7, changeFrequency: "monthly" as const },
    { url: "/fort-moore-graduation", priority: 0.7, changeFrequency: "monthly" as const },
    { url: "/safety-rules", priority: 0.6, changeFrequency: "monthly" as const },
    { url: "/terms", priority: 0.4, changeFrequency: "yearly" as const },
    { url: "/privacy-policy", priority: 0.4, changeFrequency: "yearly" as const },
    { url: "/manage-reservation", priority: 0.7, changeFrequency: "monthly" as const },
    { url: "/text-alerts", priority: 0.5, changeFrequency: "yearly" as const },
  ];

  return routes.map((route) => ({
    url: `${BASE_URL}${route.url}`,
    lastModified: new Date(),
    changeFrequency: route.changeFrequency,
    priority: route.priority,
  }));
}
