// Configurazione dinamica: parte da app.json e, solo se richiesto, imposta il percorso base del sito web
// (es. EXPO_BASE_URL=/claude-code per GitHub Pages). Senza variabile non cambia nulla.
module.exports = ({ config }) => {
  const baseUrl = process.env.EXPO_BASE_URL;
  if (!baseUrl) return config;
  return { ...config, experiments: { ...(config.experiments ?? {}), baseUrl } };
};
