const value = process.env.EXPO_PUBLIC_API_URL?.trim();
const url = URL.canParse(value) ? new URL(value) : null;

if (!url || url.protocol !== "https:" || url.pathname !== "/" ||
    url.username || url.password || url.search || url.hash) {
  console.error(
    "EAS derlemesi i?in EXPO_PUBLIC_API_URL de?i?kenini HTTPS API adresiyle ayarlay?n.",
  );
  process.exitCode = 1;
}
