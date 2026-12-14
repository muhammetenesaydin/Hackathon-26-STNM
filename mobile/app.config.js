module.exports = ({ config }) => {
  if (process.env.EAS_BUILD === "true") {
    const value = process.env.EXPO_PUBLIC_API_URL?.trim();
    const url = URL.canParse(value) ? new URL(value) : null;
    if (!url || url.protocol !== "https:" || url.pathname !== "/" ||
        url.username || url.password || url.search || url.hash) {
      throw new Error(
        "EAS derlemesi için EXPO_PUBLIC_API_URL değişkenini HTTPS API adresiyle ayarlayın.",
      );
    }
  }

  return config;
};
