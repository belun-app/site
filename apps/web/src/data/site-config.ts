/**
 * Analytics accounts of belun.app, in one place.
 *
 * FORKS AND SELF-HOSTED COPIES: remove or replace these IDs before you deploy. Left as
 * they are, the page views of your visitors are sent to belun.app's Google Tag Manager,
 * Yandex Metrica and Cloudflare Web Analytics accounts. Set a value to `null` to turn
 * that service off: its component then renders nothing, and the cookie banner skips it.
 *
 * Read by components/GTM.astro, components/YandexMetrika.astro,
 * components/CloudflareAnalytics.astro and the privacy policy pages. The IDs are public by
 * design: every page that loads a service carries its ID.
 */
export interface AnalyticsConfig {
  /** Google Tag Manager container (GA4 runs inside it); loaded after consent. */
  gtmId: string | null;
  /** Yandex Metrica counter; loaded after consent. */
  metricaCounterId: number | null;
  /** Cloudflare Web Analytics site token; cookieless, loaded on every page. */
  cloudflareBeaconToken: string | null;
}

export const ANALYTICS: AnalyticsConfig = {
  gtmId: "GTM-MZW4LJBG",
  metricaCounterId: 114242282,
  cloudflareBeaconToken: "e8ba9af95817410a8adff49f7925cc7f",
};
